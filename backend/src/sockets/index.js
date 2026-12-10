const { Server } = require("socket.io");
const { createAdapter } = require("@socket.io/redis-adapter");
const { z } = require("zod");
const config = require("../config");
const { redis } = require("../config/redis");
const Device = require("../models/Device");
const File = require("../models/File");
const sessions = require("../sessions");
const { verifyAccessToken } = require("../services/token.service");
const { randomToken } = require("../utils/secureHash");

const codeSchema = z.string().regex(/^\d{6}$/);
const createSchema = z.object({
  name: z.string().trim().min(1).max(40),
  password: z.string().max(64).optional(),
  requireApproval: z.boolean().optional(),
});
const joinSchema = z.object({ code: codeSchema, password: z.string().max(64).optional() });
const sendSchema = z
  .object({
    code: codeSchema,
    type: z.enum(["text", "link", "clipboard", "file"]),
    content: z.string().max(10000).optional(),
    fileId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    to: z.string().max(64).nullable().optional(),
  })
  .refine((d) => d.type !== "file" || Boolean(d.fileId), { message: "fileId required" })
  .refine((d) => d.type === "file" || d.content !== undefined, { message: "content required" });
const typingSchema = z.object({ code: codeSchema, isTyping: z.boolean() });

const roomOf = (code) => `group:${code}`;

// Redis connections opened for the Socket.IO adapter. They must be closed on shutdown.
const adapterClients = [];

/**
 * Real-time layer. Every connection needs a valid access token.
 * Files never travel over sockets: only file IDs do. Members download them over REST.
 *
 * Group state lives in Redis. With REDIS_URL set, the Socket.IO Redis adapter carries
 * events between instances, so a member connected to one instance still gets events
 * sent from another.
 */
function attachSockets(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: config.corsOrigins, credentials: true },
    maxHttpBufferSize: 1024 * 1024,
  });

  if (redis) {
    const pub = redis.duplicate();
    const sub = redis.duplicate();
    // Without an error listener, a dropped Redis connection crashes the whole process.
    for (const client of [pub, sub]) {
      client.on("error", (err) => console.error("Socket.IO Redis adapter error:", err.message));
    }
    adapterClients.push(pub, sub);
    io.adapter(createAdapter(pub, sub));
  }

  io.use(async (socket, next) => {
    try {
      const payload = verifyAccessToken(socket.handshake.auth?.token, config.jwtAccessSecret);
      const device = await Device.findOne({ userId: payload.sub, deviceId: payload.did, revokedAt: null }).lean();
      if (!device) return next(new Error("DEVICE_REVOKED"));
      socket.data.userId = payload.sub;
      socket.data.deviceId = payload.did;
      socket.data.deviceName = device.name;
      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  const idleMinutes = Math.round(config.sessionIdleMs / 60000);

  // Sends the full group state to everyone in the group.
  const broadcastState = async (code) => {
    const state = await sessions.publicState(code);
    if (state) io.to(roomOf(code)).emit("room:state", { state });
    await notifyHosts(code);
  };
  // Pending join requests are sent only to the host's devices.
  const notifyHosts = async (code) => {
    const pending = await sessions.pendingList(code);
    for (const sid of await sessions.hostSocketIds(code)) io.to(sid).emit("room:pending", { pending });
  };
  const notice = (code, text) => io.to(roomOf(code)).emit("room:notice", { text });
  // Moves any socket (on any instance) in or out of a group room.
  const addToRoom = (socketId, code) => io.in(socketId).socketsJoin(roomOf(code));
  const removeFromRoom = (socketId, code) => io.in(socketId).socketsLeave(roomOf(code));

  io.on("connection", (socket) => {
    const { userId, deviceId, deviceName } = socket.data;
    socket.join(`user:${userId}`);

    const me = () => ({ socketId: socket.id, userId, deviceId, name: deviceName });
    const reply = (cb, payload) => typeof cb === "function" && cb(payload);
    const hostOnly = async (code, cb, action) => {
      if (!(await sessions.isHost(code, socket.id))) return reply(cb, { ok: false, error: "NOT_HOST" });
      await action();
    };

    socket.on("pair:create", async (payload, cb) => {
      try {
        const parsed = createSchema.safeParse(payload ?? {});
        if (!parsed.success) return reply(cb, { ok: false, error: "INVALID_GROUP" });
        const { name, password, requireApproval } = parsed.data;
        const session = await sessions.create({
          member: me(),
          name,
          password: password || undefined,
          requireApproval: requireApproval ?? true,
        });
        socket.join(roomOf(session.code));
        reply(cb, {
          ok: true,
          code: session.code,
          state: await sessions.publicState(session.code),
          idleMinutes,
        });
      } catch (err) {
        console.error("pair:create failed:", err);
        reply(cb, { ok: false, error: "SERVER_BUSY" });
      }
    });

    socket.on("pair:join", async (payload, cb) => {
      try {
        const parsed = joinSchema.safeParse(payload ?? {});
        if (!parsed.success) return reply(cb, { ok: false, error: "INVALID_CODE" });
        if (await sessions.isJoinBlocked(userId)) return reply(cb, { ok: false, error: "TOO_MANY_ATTEMPTS" });

        const { code, password } = parsed.data;
        const result = await sessions.join(code, me(), password);

        if (result.error) {
          if (["SESSION_NOT_FOUND", "WRONG_PASSWORD"].includes(result.error)) {
            await sessions.recordJoinFailure(userId);
          }
          return reply(cb, { ok: false, error: result.error });
        }
        if (result.pending) {
          await notifyHosts(code);
          return reply(cb, { ok: false, pending: true, error: "PENDING_APPROVAL" });
        }

        socket.join(roomOf(code));
        if (!result.alreadyIn) {
          await broadcastState(code);
          notice(code, `${deviceName} joined`);
        }
        reply(cb, { ok: true, code, state: await sessions.publicState(code), idleMinutes });
      } catch (err) {
        console.error("pair:join failed:", err);
        reply(cb, { ok: false, error: "SERVER_BUSY" });
      }
    });

    // Host: approve or deny a pending join request.
    socket.on("room:approve", (payload, cb) =>
      withErrors(cb, async () => {
        const parsed = z.object({ code: codeSchema, socketId: z.string().max(64) }).safeParse(payload);
        if (!parsed.success) return reply(cb, { ok: false, error: "INVALID" });
        const { code, socketId } = parsed.data;
        await hostOnly(code, cb, async () => {
          const result = await sessions.approve(code, socketId);
          if (result.error) return reply(cb, { ok: false, error: result.error });
          addToRoom(socketId, code);
          io.to(socketId).emit("room:approved", {
            code,
            state: await sessions.publicState(code),
            idleMinutes,
          });
          await broadcastState(code);
          notice(code, `${result.member.name} joined`);
          reply(cb, { ok: true });
        });
      })
    );

    socket.on("room:deny", (payload, cb) =>
      withErrors(cb, async () => {
        const parsed = z.object({ code: codeSchema, socketId: z.string().max(64) }).safeParse(payload);
        if (!parsed.success) return reply(cb, { ok: false, error: "INVALID" });
        const { code, socketId } = parsed.data;
        await hostOnly(code, cb, async () => {
          const result = await sessions.deny(code, socketId);
          if (result.error) return reply(cb, { ok: false, error: result.error });
          io.to(socketId).emit("room:denied", { code });
          await notifyHosts(code);
          reply(cb, { ok: true });
        });
      })
    );

    // Host: remove a member. They can rejoin only with the code (and approval, if enabled).
    socket.on("room:kick", (payload, cb) =>
      withErrors(cb, async () => {
        const parsed = z.object({ code: codeSchema, deviceId: z.string().max(64) }).safeParse(payload);
        if (!parsed.success) return reply(cb, { ok: false, error: "INVALID" });
        const { code, deviceId: target } = parsed.data;
        await hostOnly(code, cb, async () => {
          const socketId = await sessions.kick(code, target);
          if (!socketId) return reply(cb, { ok: false, error: "NOT_FOUND" });
          removeFromRoom(socketId, code);
          io.to(socketId).emit("room:kicked", { code });
          await broadcastState(code);
          notice(code, "A member was removed by the host");
          reply(cb, { ok: true });
        });
      })
    );

    // Host: lock or unlock the group. A locked group accepts no new members.
    socket.on("room:lock", (payload, cb) =>
      withErrors(cb, async () => {
        const parsed = z.object({ code: codeSchema, locked: z.boolean() }).safeParse(payload);
        if (!parsed.success) return reply(cb, { ok: false, error: "INVALID" });
        const { code, locked } = parsed.data;
        await hostOnly(code, cb, async () => {
          await sessions.setLocked(code, locked);
          await broadcastState(code);
          notice(code, locked ? "Group locked by the host" : "Group unlocked");
          reply(cb, { ok: true });
        });
      })
    );

    socket.on("room:delete", (payload, cb) =>
      withErrors(cb, async () => {
        const parsed = z.object({ code: codeSchema }).safeParse(payload);
        if (!parsed.success) return reply(cb, { ok: false, error: "INVALID" });
        const { code } = parsed.data;
        await hostOnly(code, cb, async () => {
          const session = await sessions.close(code);
          if (!session) return reply(cb, { ok: false, error: "SESSION_NOT_FOUND" });

          io.to(roomOf(code)).emit("room:closed", { code });
          for (const member of session.members) removeFromRoom(member.socketId, code);
          for (const member of session.pending) io.to(member.socketId).emit("room:closed", { code });
          reply(cb, { ok: true });
        });
      })
    );

    socket.on("message:send", async (payload, cb) => {
      try {
        const parsed = sendSchema.safeParse(payload);
        if (!parsed.success) return reply(cb, { ok: false, error: "INVALID_MESSAGE" });

        const { code, type, content, fileId, to } = parsed.data;
        if (!(await sessions.isMember(code, socket.id))) return reply(cb, { ok: false, error: "NOT_IN_SESSION" });
        await sessions.touch(code);

        let targetSocket = null;
        if (to) {
          targetSocket = await sessions.socketIdOfDevice(code, to);
          if (!targetSocket) return reply(cb, { ok: false, error: "RECIPIENT_NOT_FOUND" });
        }

        let fileInfo = null;
        if (type === "file") {
          const file = await File.findOne({
            _id: fileId,
            ownerId: userId,
            sessionCode: code,
            deletedAt: null,
            consumedAt: null,
            expiresAt: { $gt: new Date() },
          }).lean();
          if (!file) return reply(cb, { ok: false, error: "FILE_NOT_FOUND" });
          if (to) await File.updateOne({ _id: file._id }, { $set: { sharedTo: to } });
          fileInfo = {
            id: String(file._id),
            originalName: file.originalName,
            size: file.size,
            mimeType: file.mimeType,
            oneTime: file.oneTime,
            expiresAt: file.expiresAt,
          };
        }

        const message = {
          id: randomToken(12),
          type,
          content: content ?? null,
          file: fileInfo,
          from: deviceId,
          fromName: deviceName,
          to: to ?? null,
          at: new Date().toISOString(),
        };

        if (targetSocket) io.to(targetSocket).emit("message:received", message);
        else socket.to(roomOf(code)).emit("message:received", message);
        reply(cb, { ok: true, id: message.id });
      } catch (err) {
        console.error("message:send failed:", err);
        reply(cb, { ok: false, error: "SEND_FAILED" });
      }
    });

    socket.on("typing", async (payload) => {
      const parsed = typingSchema.safeParse(payload);
      if (!parsed.success || !(await sessions.isMember(parsed.data.code, socket.id))) return;
      socket.to(roomOf(parsed.data.code)).emit("typing", {
        from: deviceId,
        name: deviceName,
        isTyping: parsed.data.isTyping,
      });
    });

    socket.on("disconnect", async () => {
      try {
        for (const code of await sessions.leave(socket.id)) {
          await broadcastState(code);
          notice(code, `${deviceName} left`);
        }
      } catch (err) {
        console.error("disconnect cleanup failed:", err);
      }
    });
  });

  return io;
}

// Runs a handler and turns unexpected errors into a SERVER_BUSY ack instead of an unhandled rejection.
async function withErrors(cb, fn) {
  try {
    await fn();
  } catch (err) {
    console.error("socket handler failed:", err);
    if (typeof cb === "function") cb({ ok: false, error: "SERVER_BUSY" });
  }
}

/** Closes the adapter's Redis connections. Call on shutdown, and in tests, or the process will not exit. */
async function closeSocketRedis() {
  await Promise.all(adapterClients.splice(0).map((c) => c.quit().catch(() => {})));
}

module.exports = { attachSockets, closeSocketRedis };
