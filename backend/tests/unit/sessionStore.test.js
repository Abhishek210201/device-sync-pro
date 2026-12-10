const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { SessionStore, JOIN_FAIL_LIMIT } = require("../../src/sessions/sessionStore");
const { MemoryKv, RedisKv } = require("../../src/sessions/kv");

const m = (socketId, userId, deviceId = `dev-${socketId}`) => ({ socketId, userId, deviceId, name: `Device ${socketId}` });
const store = (extra = {}) =>
  new SessionStore({ kv: new MemoryKv(), maxMembers: 8, idleMs: 60000, ...extra });

test("open group: any user joins with the code", async () => {
  const s = store();
  const g = await s.create({ member: m("s1", "alice"), name: "Trip", requireApproval: false });
  assert.equal((await s.join(g.code, m("s2", "bob"))).alreadyIn, false);
  assert.equal((await s.publicState(g.code)).members.length, 2);
});

test("approval mode: new joiners wait, host can approve", async () => {
  const s = store();
  const g = await s.create({ member: m("s1", "alice"), name: "Team", requireApproval: true });
  assert.equal((await s.join(g.code, m("s2", "bob"))).pending, true);
  assert.equal((await s.pendingList(g.code)).length, 1);
  assert.equal((await s.approve(g.code, "s2")).member.name, "Device s2");
  assert.equal((await s.publicState(g.code)).members.length, 2);
});

test("host account joins its own group without approval", async () => {
  const s = store();
  const g = await s.create({ member: m("s1", "alice"), name: "Team", requireApproval: true });
  assert.equal((await s.join(g.code, m("s2", "alice"))).alreadyIn, false);
  assert.equal((await s.pendingList(g.code)).length, 0);
});

test("password is required when set, and wrong passwords are refused", async () => {
  const s = store();
  const g = await s.create({ member: m("s1", "alice"), name: "Private", password: "secret-pw", requireApproval: false });
  assert.equal((await s.join(g.code, m("s2", "bob"), "nope")).error, "WRONG_PASSWORD");
  assert.equal((await s.join(g.code, m("s2", "bob"), "secret-pw")).alreadyIn, false);
});

test("locked group refuses new members; unlocking allows them again", async () => {
  const s = store();
  const g = await s.create({ member: m("s1", "alice"), name: "Locked", requireApproval: false });
  await s.setLocked(g.code, true);
  assert.equal((await s.join(g.code, m("s2", "bob"))).error, "LOCKED");
  await s.setLocked(g.code, false);
  assert.equal((await s.join(g.code, m("s2", "bob"))).alreadyIn, false);
});

test("kick removes a member but never the host", async () => {
  const s = store();
  const g = await s.create({ member: m("s1", "alice", "host-dev"), name: "G", requireApproval: false });
  await s.join(g.code, m("s2", "bob", "bob-dev"));
  assert.equal(await s.kick(g.code, "host-dev"), null, "host cannot be kicked");
  assert.equal(await s.kick(g.code, "bob-dev"), "s2");
  assert.equal(await s.isMember(g.code, "s2"), false);
});

test("room is capped at maxMembers", async () => {
  const s = store({ maxMembers: 2 });
  const g = await s.create({ member: m("s1", "alice"), name: "Small", requireApproval: false });
  await s.join(g.code, m("s2", "bob"));
  assert.equal((await s.join(g.code, m("s3", "carol"))).error, "ROOM_FULL");
});

test("public state never leaks user IDs or the password hash", async () => {
  const s = store();
  const g = await s.create({ member: m("s1", "alice"), name: "G", password: "abcd1234", requireApproval: false });
  const json = JSON.stringify(await s.publicState(g.code));
  assert.equal(json.includes("alice"), false);
  assert.equal(json.includes("passwordHash"), false);
  assert.equal((await s.publicState(g.code)).hasPassword, true);
});

test("if the host leaves, another member becomes host", async () => {
  const s = store();
  const g = await s.create({ member: m("s1", "alice"), name: "G", requireApproval: false });
  await s.join(g.code, m("s2", "bob"));
  await s.leave("s1");
  assert.equal(await s.isHost(g.code, "s2"), true);
});

test("closing the last member removes the group and runs cleanup once", async () => {
  const closed = [];
  const s = store({ onClose: (c) => closed.push(c) });
  const g = await s.create({ member: m("s1", "alice"), name: "G", requireApproval: false });
  await s.leave("s1");
  assert.deepEqual(closed, [g.code]);
  assert.equal(await s.exists(g.code), false);
});

test("host can explicitly close a group and runs cleanup once", async () => {
  const closed = [];
  const s = store({ onClose: (c) => closed.push(c) });
  const g = await s.create({ member: m("s1", "alice"), name: "G" });

  assert.equal((await s.close(g.code)).code, g.code);
  assert.equal(await s.close(g.code), null);
  assert.equal(await s.exists(g.code), false);
  assert.deepEqual(closed, [g.code]);
});

test("a socket in several groups is removed from all of them on disconnect", async () => {
  const s = store();
  const a = await s.create({ member: m("s1", "alice"), name: "A", requireApproval: false });
  const b = await s.create({ member: m("s1", "alice"), name: "B", requireApproval: false });
  await s.join(a.code, m("s2", "bob"));
  await s.join(b.code, m("s2", "bob"));
  const remaining = await s.leave("s2");
  assert.deepEqual(remaining.sort(), [a.code, b.code].sort());
  assert.equal(await s.isMember(a.code, "s2"), false);
  assert.equal(await s.isMember(b.code, "s2"), false);
});

test("repeated wrong codes lock a user out of joining", async () => {
  const s = store();
  for (let i = 0; i < JOIN_FAIL_LIMIT; i++) await s.recordJoinFailure("mallory");
  assert.equal(await s.isJoinBlocked("mallory"), true);
  assert.equal(await s.isJoinBlocked("alice"), false);
});

test("concurrent joins never exceed the room cap", async () => {
  const s = store({ maxMembers: 3 });
  const g = await s.create({ member: m("s1", "alice"), name: "Race", requireApproval: false });
  const results = await Promise.all(
    ["s2", "s3", "s4", "s5", "s6"].map((id) => s.join(g.code, m(id, `user-${id}`)))
  );
  const joined = results.filter((r) => r.alreadyIn === false).length;
  assert.equal(joined, 2, "only two more members fit");
  assert.equal((await s.publicState(g.code)).members.length, 3);
});

test("two store instances sharing one key-value store see the same groups", async () => {
  const kv = new MemoryKv();
  const instanceA = new SessionStore({ kv, maxMembers: 8, idleMs: 60000 });
  const instanceB = new SessionStore({ kv, maxMembers: 8, idleMs: 60000 });
  const g = await instanceA.create({ member: m("s1", "alice"), name: "Shared", requireApproval: false });
  assert.equal((await instanceB.join(g.code, m("s2", "bob"))).alreadyIn, false);
  assert.equal((await instanceA.publicState(g.code)).members.length, 2);
});

// Real Redis: proves groups survive a "restart" (a new store instance) and work across instances.
// Runs only when TEST_REDIS_URL is set.
const REDIS_URL = process.env.TEST_REDIS_URL;
const redisTest = REDIS_URL ? test : (name, fn) => test(name, { skip: "set TEST_REDIS_URL to run" }, fn);
const Redis = REDIS_URL ? require("ioredis") : null;
const redisClient = REDIS_URL ? new Redis(REDIS_URL, { lazyConnect: false }) : null;
after(async () => {
  if (redisClient) await redisClient.quit();
});

redisTest("Redis: groups survive a restart and are shared between instances", async () => {
  const kv = new RedisKv(redisClient);
  const a = new SessionStore({ kv, maxMembers: 8, idleMs: 60000 });
  const g = await a.create({ member: m("r1", "alice"), name: "Persist", requireApproval: false });

  const b = new SessionStore({ kv: new RedisKv(redisClient), maxMembers: 8, idleMs: 60000 });
  assert.equal((await b.join(g.code, m("r2", "bob"))).alreadyIn, false);
  assert.equal((await a.publicState(g.code)).members.length, 2);
  await a.close(g.code);
});

redisTest("Redis: concurrent joins from two instances respect the room cap", async () => {
  const kv = new RedisKv(redisClient);
  const a = new SessionStore({ kv, maxMembers: 3, idleMs: 60000 });
  const b = new SessionStore({ kv, maxMembers: 3, idleMs: 60000 });
  const g = await a.create({ member: m("q1", "alice"), name: "Cap", requireApproval: false });
  const results = await Promise.all([
    a.join(g.code, m("q2", "u2")),
    b.join(g.code, m("q3", "u3")),
    a.join(g.code, m("q4", "u4")),
    b.join(g.code, m("q5", "u5")),
  ]);
  assert.equal(results.filter((r) => r.alreadyIn === false).length, 2);
  assert.equal((await a.publicState(g.code)).members.length, 3);
  await a.close(g.code);
});
