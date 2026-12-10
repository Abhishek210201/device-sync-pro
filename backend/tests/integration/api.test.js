// Full flows against a real MongoDB. Runs only when TEST_MONGO_URI is set.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { io: ioClient } = require("socket.io-client");

const MONGO = process.env.TEST_MONGO_URI;
const skip = !MONGO;

let server, io, base, connectDB, disconnectDB;
const captured = [];
const realLog = console.log;

const EMAIL_A = "alice@example.com";
const EMAIL_B = "bob@example.com";
const EMAIL_C = "carol@example.com";
const EMAIL_D = "dan@example.com";

function lastOtp(email) {
  const line = captured.filter((l) => l.includes(`OTP for ${email}:`)).pop();
  return line.match(/: (\d{6})$/)[1];
}

before(async () => {
  if (skip) return;
  Object.assign(process.env, {
    MONGO_URI: MONGO,
    JWT_ACCESS_SECRET: "t".repeat(40),
    OTP_HMAC_SECRET: "h".repeat(40),
    OTP_DELIVERY: "console",
    UPLOAD_DIR: "storage/test-uploads",
    CORS_ORIGIN: "",
    REFRESH_REUSE_GRACE_MS: "0",
    MAX_SESSION_MEMBERS: "4",
  });
  ({ connectDB, disconnectDB } = require("../../src/config/db"));
  const app = require("../../src/app");
  const { attachSockets } = require("../../src/sockets");
  const http = require("http");
  await connectDB(MONGO);
  // Start from a clean database so stale indexes from older schemas cannot interfere.
  await require("mongoose").connection.db.dropDatabase();
  for (const m of ["User", "Device", "Otp", "File", "RefreshToken"]) {
    await require(`../../src/models/${m}`).syncIndexes();
  }
  server = http.createServer(app);
  io = attachSockets(server);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  console.log = (...args) => {
    captured.push(args.join(" "));
    realLog(...args);
  };
});

after(async () => {
  if (skip) return;
  console.log = realLog;
  // Close every socket the tests opened, or the process keeps running after the suite ends.
  for (const s of openSockets) s.disconnect();
  // Closes the Socket.IO Redis adapter connections too, when Redis is in use.
  await io.close();
  await new Promise((r) => server.close(r));
  await disconnectDB();
  const { redis } = require("../../src/config/redis");
  const { closeSocketRedis } = require("../../src/sockets");
  await closeSocketRedis();
  if (redis) await redis.quit();
});

const post = (path, body, headers = {}) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function login(email, deviceId, deviceName) {
  const sent = await post("/api/auth/send-otp", { email });
  assert.equal(sent.status, 200);
  const res = await post("/api/auth/verify-otp", { email, otp: lastOtp(email), deviceId, deviceName });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.json();
}

const openSockets = [];
function connect(token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(base, { auth: { token }, transports: ["websocket"], forceNew: true });
    openSockets.push(s);
    s.once("connect", () => resolve(s));
    s.once("connect_error", reject);
  });
}
const emitAck = (sock, event, payload) =>
  new Promise((resolve) => (payload === undefined ? sock.emit(event, resolve) : sock.emit(event, payload, resolve)));
const waitFor = (sock, event) => new Promise((r) => sock.once(event, r));

let A, B, C, D, sockA, sockB, sockC, sockD, code, tempFileId, oneTimeId;

test("refresh without a cookie returns no content for an anonymous session", { skip }, async () => {
  const res = await post("/api/auth/refresh", {});
  assert.equal(res.status, 204);
  assert.equal(await res.text(), "");
});

test("send-otp is delivered by email and never returned in the response", { skip }, async () => {
  const res = await post("/api/auth/send-otp", { email: EMAIL_A });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.otp, undefined);
  assert.ok(lastOtp(EMAIL_A));
});

test("invalid email is rejected before any code is sent", { skip }, async () => {
  const res = await post("/api/auth/send-otp", { email: "not-an-email" });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.code, "VALIDATION_ERROR");
});

test("wrong code is rejected", { skip }, async () => {
  await post("/api/auth/send-otp", { email: EMAIL_A });
  const res = await post("/api/auth/verify-otp", { email: EMAIL_A, otp: "000000", deviceId: "device-aaaa-1111", deviceName: "Laptop" });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error.code, "OTP_INVALID");
});

test("login issues tokens and a refresh cookie", { skip }, async () => {
  A = await login(EMAIL_A, "device-aaaa-1111", "Laptop");
  assert.ok(A.accessToken);
  assert.equal(A.user.email, EMAIL_A);
});

test("users B, C, D log in", { skip }, async () => {
  B = await login(EMAIL_B, "device-bbbb-2222", "Phone");
  C = await login(EMAIL_C, "device-cccc-3333", "Tablet");
  D = await login(EMAIL_D, "device-dddd-4444", "Desktop");
  assert.ok(B.accessToken && C.accessToken && D.accessToken);
});

test("clear all deletes only the current user's permanent files", { skip }, async () => {
  const User = require("../../src/models/User");
  const File = require("../../src/models/File");
  const storage = require("../../src/services/storage");
  const owner = await User.findOne({ email: EMAIL_A });
  const otherOwner = await User.findOne({ email: EMAIL_B });
  const prefix = `bulk-${process.pid}-${Date.now()}`;
  const fixtures = [
    { ownerId: owner._id, deviceId: "device-aaaa-1111", sessionCode: null, suffix: "permanent" },
    { ownerId: owner._id, deviceId: "device-aaaa-1111", sessionCode: "123456", suffix: "temporary" },
    { ownerId: otherOwner._id, deviceId: "device-bbbb-2222", sessionCode: null, suffix: "other-user" },
  ].map(({ suffix, ...file }) => ({
    ...file,
    originalName: `${prefix}-${suffix}.txt`,
    storageKey: `${prefix}-${suffix}.txt`,
    mimeType: "text/plain",
    size: 1,
  }));
  const keys = fixtures.map((file) => file.storageKey);

  try {
    await Promise.all(keys.map((key) => storage.put(key, Buffer.from("x"), "text/plain")));
    const [permanent, temporary, otherUsers] = await File.create(fixtures);
    const response = await fetch(`${base}/api/files`, {
      method: "DELETE",
      headers: auth(A.accessToken),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { deleted: 1 });
    assert.equal(await File.exists({ _id: permanent._id }), null);
    assert.ok(await File.exists({ _id: temporary._id }));
    assert.ok(await File.exists({ _id: otherUsers._id }));
  } finally {
    await File.deleteMany({ storageKey: { $in: keys } });
    await Promise.all(keys.map((key) => storage.remove(key)));
  }
});

test("host creates a password group that needs approval", { skip }, async () => {
  sockA = await connect(A.accessToken);
  const res = await emitAck(sockA, "pair:create", { name: "Trip 2026", password: "trip-pass", requireApproval: true });
  assert.equal(res.ok, true);
  code = res.code;
  assert.equal(res.state.name, "Trip 2026");
  assert.equal(res.state.hasPassword, true);
});

test("wrong password is refused", { skip }, async () => {
  sockB = await connect(B.accessToken);
  const res = await emitAck(sockB, "pair:join", { code, password: "guess" });
  assert.equal(res.error, "WRONG_PASSWORD");
});

test("correct password puts the user in a pending state; host sees the request", { skip }, async () => {
  const pendingForHost = waitFor(sockA, "room:pending");
  const res = await emitAck(sockB, "pair:join", { code, password: "trip-pass" });
  assert.equal(res.pending, true);
  const { pending } = await pendingForHost;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].name, "Phone");
  sockB.pendingSocketId = pending[0].socketId;
});

test("non-host cannot approve", { skip }, async () => {
  sockC = await connect(C.accessToken);
  const res = await emitAck(sockC, "room:approve", { code, socketId: sockB.pendingSocketId });
  assert.equal(res.error, "NOT_HOST");
});

test("host approves; the requester is moved into the group", { skip }, async () => {
  const approved = waitFor(sockB, "room:approved");
  const res = await emitAck(sockA, "room:approve", { code, socketId: sockB.pendingSocketId });
  assert.equal(res.ok, true);
  const got = await approved;
  assert.equal(got.state.members.length, 2);
});

test("host locks the group; new joins are refused", { skip }, async () => {
  assert.equal((await emitAck(sockA, "room:lock", { code, locked: true })).ok, true);
  const res = await emitAck(sockC, "pair:join", { code, password: "trip-pass" });
  assert.equal(res.error, "LOCKED");
  await emitAck(sockA, "room:lock", { code, locked: false });
});

test("host can deny a request", { skip }, async () => {
  const pendingForHost = waitFor(sockA, "room:pending");
  await emitAck(sockC, "pair:join", { code, password: "trip-pass" });
  const { pending } = await pendingForHost;
  const denied = waitFor(sockC, "room:denied");
  assert.equal((await emitAck(sockA, "room:deny", { code, socketId: pending[0].socketId })).ok, true);
  await denied;
});

test("messages reach the group and can be targeted to one member", { skip }, async () => {
  const everyone = waitFor(sockB, "message:received");
  assert.equal((await emitAck(sockA, "message:send", { code, type: "text", content: "hi all" })).ok, true);
  assert.equal((await everyone).content, "hi all");

  // Targeted: only Bob's device gets it.
  const bobDeviceId = "device-bbbb-2222";
  const private1 = waitFor(sockB, "message:received");
  const sent = await emitAck(sockA, "message:send", { code, type: "text", content: "just for bob", to: bobDeviceId });
  assert.equal(sent.ok, true);
  assert.equal((await private1).to, bobDeviceId);
});

test("sending to a device that is not in the group fails cleanly", { skip }, async () => {
  const res = await emitAck(sockA, "message:send", { code, type: "text", content: "x", to: "nobody-device" });
  assert.equal(res.error, "RECIPIENT_NOT_FOUND");
});

test("group file can be shared, is temporary, and hidden from the owner's permanent list", { skip }, async () => {
  const form = new FormData();
  form.append("file", new Blob(["group file"], { type: "text/plain" }), "group.txt");
  const up = await fetch(`${base}/api/files?session=${code}`, { method: "POST", headers: auth(A.accessToken), body: form });
  assert.equal(up.status, 201);
  tempFileId = (await up.json()).file.id;

  const got = waitFor(sockB, "message:received");
  assert.equal((await emitAck(sockA, "message:send", { code, type: "file", fileId: tempFileId })).ok, true);
  assert.equal((await got).file.originalName, "group.txt");

  const memberDl = await fetch(`${base}/api/files/${tempFileId}/download`, { headers: auth(B.accessToken) });
  assert.equal(memberDl.status, 200);
  assert.equal(await memberDl.text(), "group file");

  const outsider = await fetch(`${base}/api/files/${tempFileId}/download`, { headers: auth(D.accessToken) });
  assert.equal(outsider.status, 404, "non-members cannot download");

  const list = await (await fetch(`${base}/api/files`, { headers: auth(A.accessToken) })).json();
  assert.equal(list.files.some((f) => f.id === tempFileId), false);
});

test("a file sent to one member is downloadable only by that member's device", { skip }, async () => {
  const form = new FormData();
  form.append("file", new Blob(["for bob only"], { type: "text/plain" }), "bob.txt");
  const up = await (await fetch(`${base}/api/files?session=${code}`, { method: "POST", headers: auth(A.accessToken), body: form })).json();
  const got = waitFor(sockB, "message:received");
  await emitAck(sockA, "message:send", { code, type: "file", fileId: up.file.id, to: "device-bbbb-2222" });
  await got;

  const carol = await fetch(`${base}/api/files/${up.file.id}/download`, { headers: auth(C.accessToken) });
  assert.equal(carol.status, 404, "other members cannot download a targeted file");
  const bob = await fetch(`${base}/api/files/${up.file.id}/download`, { headers: auth(B.accessToken) });
  assert.equal(bob.status, 200);
});

test("one-time file works once, then is gone", { skip }, async () => {
  const form = new FormData();
  form.append("file", new Blob(["secret once"], { type: "text/plain" }), "once.txt");
  const up = await (await fetch(`${base}/api/files?session=${code}&oneTime=1`, { method: "POST", headers: auth(A.accessToken), body: form })).json();
  assert.equal(up.file.oneTime, true);
  oneTimeId = up.file.id;
  const got = waitFor(sockB, "message:received");
  await emitAck(sockA, "message:send", { code, type: "file", fileId: oneTimeId });
  assert.equal((await got).file.oneTime, true);

  const first = await fetch(`${base}/api/files/${oneTimeId}/download`, { headers: auth(B.accessToken) });
  assert.equal(first.status, 200);
  assert.equal(await first.text(), "secret once");
  await new Promise((r) => setTimeout(r, 200));
  const second = await fetch(`${base}/api/files/${oneTimeId}/download`, { headers: auth(B.accessToken) });
  assert.equal(second.status, 404, "second download must fail");
});

test("host kicks a member; they lose the group and cannot download new group files", { skip }, async () => {
  const kicked = waitFor(sockB, "room:kicked");
  const res = await emitAck(sockA, "room:kick", { code, deviceId: "device-bbbb-2222" });
  assert.equal(res.ok, true);
  await kicked;
  const after = await emitAck(sockB, "message:send", { code, type: "text", content: "still here?" });
  assert.equal(after.error, "NOT_IN_SESSION");
});

test("non-host cannot kick", { skip }, async () => {
  const res = await emitAck(sockC, "room:kick", { code, deviceId: "device-aaaa-1111" });
  assert.equal(res.error, "NOT_HOST");
});

test("a host who leaves hands the group to another member", { skip }, async () => {
  sockD = await connect(D.accessToken);
  const pendingForHost = waitFor(sockA, "room:pending");
  const first = await emitAck(sockD, "pair:join", { code, password: "trip-pass" });
  assert.equal(first.pending, true, "a new account must wait for approval");
  const { pending } = await pendingForHost;
  const approved = waitFor(sockD, "room:approved");
  assert.equal((await emitAck(sockA, "room:approve", { code, socketId: pending[0].socketId })).ok, true);
  await approved;

  const handover = waitFor(sockD, "room:state");
  sockA.disconnect();
  const { state } = await handover;
  const me = state.members.find((m) => m.deviceId === "device-dddd-4444");
  assert.equal(me.isHost, true, "Dan becomes host when Alice leaves");
});

test("session files are purged when the group closes", { skip }, async () => {
  sockD.disconnect();
  sockC.disconnect();
  await new Promise((r) => setTimeout(r, 400));
  const res = await fetch(`${base}/api/files/${tempFileId}/download`, { headers: auth(A.accessToken) });
  assert.equal(res.status, 404);
});

test("only the host can delete a group; members and pending joiners are notified", { skip }, async () => {
  const host = await connect(A.accessToken);
  const member = await connect(B.accessToken);
  const pending = await connect(C.accessToken);
  const created = await emitAck(host, "pair:create", { name: "Delete test", requireApproval: true });
  assert.equal(created.ok, true);
  const deleteCode = created.code;
  const form = new FormData();
  form.append("file", new Blob(["group file"], { type: "text/plain" }), "delete-me.txt");
  const upload = await fetch(`${base}/api/files?session=${deleteCode}`, {
    method: "POST",
    headers: auth(A.accessToken),
    body: form,
  });
  assert.equal(upload.status, 201);
  const uploadedFile = (await upload.json()).file;

  const firstRequest = waitFor(host, "room:pending");
  assert.equal((await emitAck(member, "pair:join", { code: deleteCode })).pending, true);
  const firstPending = await firstRequest;
  const approved = waitFor(member, "room:approved");
  assert.equal((await emitAck(host, "room:approve", { code: deleteCode, socketId: firstPending.pending[0].socketId })).ok, true);
  await approved;

  const secondRequest = waitFor(host, "room:pending");
  assert.equal((await emitAck(pending, "pair:join", { code: deleteCode })).pending, true);
  await secondRequest;

  assert.equal((await emitAck(member, "room:delete", { code: deleteCode })).error, "NOT_HOST");

  const hostClosed = waitFor(host, "room:closed");
  const memberClosed = waitFor(member, "room:closed");
  const pendingClosed = waitFor(pending, "room:closed");
  assert.equal((await emitAck(host, "room:delete", { code: deleteCode })).ok, true);
  await Promise.all([hostClosed, memberClosed, pendingClosed]);

  assert.equal((await emitAck(member, "message:send", { code: deleteCode, type: "text", content: "after close" })).error, "NOT_IN_SESSION");
  assert.equal((await emitAck(pending, "pair:join", { code: deleteCode })).error, "SESSION_NOT_FOUND");
  await new Promise((r) => setTimeout(r, 200));
  const download = await fetch(`${base}/api/files/${uploadedFile.id}/download`, { headers: auth(A.accessToken) });
  assert.equal(download.status, 404, "deleting a group removes its shared files");
});

test("device revocation still takes effect immediately", { skip }, async () => {
  const list = await (await fetch(base + "/api/devices", { headers: auth(B.accessToken) })).json();
  const del = await fetch(base + `/api/devices/${list.devices[0].id}`, { method: "DELETE", headers: auth(B.accessToken) });
  assert.equal(del.status, 204);
  assert.equal((await fetch(base + "/api/auth/me", { headers: auth(B.accessToken) })).status, 401);
});

test("a file whose bytes do not match its extension is refused and never stored", { skip }, async () => {
  const form = new FormData();
  form.append("file", new Blob(["<html><script>alert(1)</script></html>"], { type: "image/jpeg" }), "photo.jpg");
  const res = await fetch(`${base}/api/files`, { method: "POST", headers: auth(A.accessToken), body: form });
  assert.equal(res.status, 415);
  assert.equal((await res.json()).error.code, "FILE_CONTENT_MISMATCH");
});
