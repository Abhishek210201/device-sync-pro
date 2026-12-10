const { randomPairCode } = require("../utils/secureHash");
const { hashPassword, verifyPassword } = require("../utils/password");

const JOIN_FAIL_LIMIT = 5;
const JOIN_FAIL_WINDOW_MS = 10 * 60 * 1000;
const SOCKET_INDEX_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 10;

const groupKey = (code) => `grp:${code}`;
const socketKey = (socketId) => `sock:${socketId}`;
const failKey = (userId) => `joinfail:${userId}`;

class ContentionError extends Error {
  constructor(code) {
    super(`Group ${code} is busy, try again`);
    this.name = "ContentionError";
  }
}

/**
 * Groups shared across every server instance.
 *
 * Each group is one JSON document in the key-value store (Redis in production), with an
 * expiry that is refreshed on activity. Every change is a compare-and-set: if another
 * instance changed the group first, the change is re-applied to the latest copy. So joins,
 * approvals and kicks stay correct when several instances handle requests at once.
 *
 * A group has a 6-digit code, an optional password, an optional approval step, a host
 * (the creator's account) and a lock.
 */
class SessionStore {
  constructor({ kv, maxMembers, idleMs, onClose = () => {} }) {
    this.kv = kv;
    this.maxMembers = maxMembers;
    this.idleMs = idleMs;
    this.onClose = onClose;
  }

  async _read(code) {
    const raw = await this.kv.get(groupKey(code));
    return raw === null ? null : JSON.parse(raw);
  }

  /**
   * Applies `mutate` to the latest copy of a group and saves it atomically.
   * `mutate` changes the state in place and returns a result. Returns null if the group is gone.
   */
  async _update(code, mutate) {
    const key = groupKey(code);
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const raw = await this.kv.get(key);
      if (raw === null) return null;
      const state = JSON.parse(raw);
      const result = mutate(state);
      if (await this.kv.compareAndSet(key, raw, JSON.stringify(state), this.idleMs)) return result;
    }
    throw new ContentionError(code);
  }

  async _indexSocket(socketId, code) {
    await this.kv.sadd(socketKey(socketId), code, SOCKET_INDEX_TTL_MS);
  }

  /** member: { socketId, userId, deviceId, name } */
  async create({ member, name, password, requireApproval }) {
    const now = Date.now();
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const code = randomPairCode();
      const state = {
        code,
        name,
        hostUserId: member.userId,
        passwordHash: password ? hashPassword(password) : null,
        requireApproval: Boolean(requireApproval),
        locked: false,
        createdAt: now,
        lastActiveAt: now,
        members: [member],
        pending: [],
      };
      if (await this.kv.setIfAbsent(groupKey(code), JSON.stringify(state), this.idleMs)) {
        await this._indexSocket(member.socketId, code);
        return state;
      }
    }
    throw new ContentionError("new");
  }

  /** Returns { alreadyIn } | { pending: true } | { error }. */
  async join(code, member, password) {
    const result = await this._update(code, (s) => {
      if (s.members.some((m) => m.socketId === member.socketId)) return { alreadyIn: true };
      if (s.locked) return { error: "LOCKED" };
      if (s.passwordHash && !verifyPassword(password || "", s.passwordHash)) {
        return { error: "WRONG_PASSWORD" };
      }

      const isHostAccount = member.userId === s.hostUserId;
      if (s.requireApproval && !isHostAccount) {
        s.pending = s.pending.filter((m) => m.socketId !== member.socketId).concat(member);
        s.lastActiveAt = Date.now();
        return { pending: true };
      }
      if (s.members.length >= this.maxMembers) return { error: "ROOM_FULL" };

      s.members.push(member);
      s.lastActiveAt = Date.now();
      return { alreadyIn: false };
    });

    if (result === null) return { error: "SESSION_NOT_FOUND" };
    if (!result.error) await this._indexSocket(member.socketId, code);
    return result;
  }

  /** Host-only actions. Each returns the affected member, or an error. */
  async approve(code, socketId) {
    const result = await this._update(code, (s) => {
      const member = s.pending.find((m) => m.socketId === socketId);
      if (!member) return { error: "NOT_PENDING" };
      if (s.members.length >= this.maxMembers) return { error: "ROOM_FULL" };
      s.pending = s.pending.filter((m) => m.socketId !== socketId);
      s.members.push(member);
      s.lastActiveAt = Date.now();
      return { member };
    });
    if (result === null) return { error: "NOT_PENDING" };
    return result;
  }

  async deny(code, socketId) {
    const result = await this._update(code, (s) => {
      const member = s.pending.find((m) => m.socketId === socketId);
      if (!member) return { error: "NOT_PENDING" };
      s.pending = s.pending.filter((m) => m.socketId !== socketId);
      return { member };
    });
    if (result === null) return { error: "NOT_PENDING" };
    return result;
  }

  /** Removes a member (never the host). Returns the removed socket ID, or null. */
  async kick(code, deviceId) {
    const socketId = await this._update(code, (s) => {
      const target = s.members.find((m) => m.deviceId === deviceId && m.userId !== s.hostUserId);
      if (!target) return null;
      s.members = s.members.filter((m) => m !== target);
      return target.socketId;
    });
    return socketId ?? null;
  }

  async setLocked(code, locked) {
    const ok = await this._update(code, (s) => {
      s.locked = Boolean(locked);
      return true;
    });
    return ok === true;
  }

  async close(code) {
    const session = await this._read(code);
    if (!session) return null;
    const removed = await this.kv.del(groupKey(code));
    if (!removed) return null;
    this.onClose(code);
    return session;
  }

  async exists(code) {
    return this.kv.exists(groupKey(code));
  }

  async isHost(code, socketId) {
    const s = await this._read(code);
    const m = s?.members.find((x) => x.socketId === socketId);
    return Boolean(m && m.userId === s.hostUserId);
  }

  async hostSocketIds(code) {
    const s = await this._read(code);
    if (!s) return [];
    return s.members.filter((m) => m.userId === s.hostUserId).map((m) => m.socketId);
  }

  async pendingList(code) {
    const s = await this._read(code);
    if (!s) return [];
    return s.pending.map((m) => ({ socketId: m.socketId, deviceId: m.deviceId, name: m.name }));
  }

  async socketIdOfDevice(code, deviceId) {
    const s = await this._read(code);
    return s?.members.find((m) => m.deviceId === deviceId)?.socketId ?? null;
  }

  /** Keeps the group alive. Errors are ignored: a missed touch only shortens the idle window. */
  async touch(code) {
    try {
      await this._update(code, (s) => {
        s.lastActiveAt = Date.now();
      });
    } catch {
      // Busy group: the next activity will refresh it.
    }
  }

  async isMember(code, socketId) {
    const s = await this._read(code);
    return Boolean(s && s.members.some((m) => m.socketId === socketId));
  }

  async hasUser(code, userId) {
    const s = await this._read(code);
    return Boolean(s && s.members.some((m) => m.userId === userId));
  }

  /** Safe for clients: no user IDs, no password hash. */
  async publicState(code) {
    const s = await this._read(code);
    if (!s) return null;
    return {
      code: s.code,
      name: s.name,
      locked: s.locked,
      requireApproval: s.requireApproval,
      hasPassword: Boolean(s.passwordHash),
      maxMembers: this.maxMembers,
      members: s.members.map((m) => ({
        deviceId: m.deviceId,
        name: m.name,
        isHost: m.userId === s.hostUserId,
      })),
    };
  }

  /**
   * Removes a socket from every group it joined (and any pending request).
   * Transfers host if the host left. Closes groups left empty.
   * Returns the codes of groups that are still open.
   */
  async leave(socketId) {
    const codes = await this.kv.smembers(socketKey(socketId));
    await this.kv.del(socketKey(socketId));

    const remaining = [];
    for (const code of codes) {
      const result = await this._update(code, (s) => {
        const wasMember = s.members.some((m) => m.socketId === socketId);
        const wasPending = s.pending.some((m) => m.socketId === socketId);
        if (!wasMember && !wasPending) return null;

        s.members = s.members.filter((m) => m.socketId !== socketId);
        s.pending = s.pending.filter((m) => m.socketId !== socketId);
        if (s.members.length === 0) return { close: true };
        if (!s.members.some((m) => m.userId === s.hostUserId)) {
          s.hostUserId = s.members[0].userId;
        }
        s.lastActiveAt = Date.now();
        return { close: false };
      });

      if (!result) continue;
      if (result.close) {
        if (await this.kv.del(groupKey(code))) this.onClose(code);
      } else {
        remaining.push(code);
      }
    }
    return remaining;
  }

  async recordJoinFailure(userId) {
    await this.kv.incr(failKey(userId), JOIN_FAIL_WINDOW_MS);
  }

  async isJoinBlocked(userId) {
    const count = Number((await this.kv.get(failKey(userId))) || 0);
    return count >= JOIN_FAIL_LIMIT;
  }
}

module.exports = { SessionStore, JOIN_FAIL_LIMIT, ContentionError };
