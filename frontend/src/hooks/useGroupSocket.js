import { useCallback, useEffect, useRef, useState } from "react";
import { createSocket } from "../lib/socket.js";
import { getDeviceId } from "../lib/format.js";
import { enqueue, outboxFor, pruneOutbox, readOutbox, removeFromOutbox } from "../lib/outbox.js";

const LAST_GROUP_KEY = "dsp.lastGroup";
const newLocalId = () => `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function saveLastGroup(state) {
  sessionStorage.setItem(LAST_GROUP_KEY, JSON.stringify({ code: state.code, name: state.name, hasPassword: state.hasPassword }));
}
function clearLastGroup() {
  sessionStorage.removeItem(LAST_GROUP_KEY);
}
function readLastGroup() {
  try {
    return JSON.parse(sessionStorage.getItem(LAST_GROUP_KEY) || "null");
  } catch {
    return null;
  }
}

/**
 * All realtime group state lives here. The Share page is a view over this hook.
 * Text, links and clipboard content are queued while offline and sent on reconnect.
 */
export function useGroupSocket() {
  const myId = getDeviceId();
  const socketRef = useRef(null);
  const codeRef = useRef(null);
  const [connection, setConnection] = useState("connecting");
  const [group, setGroup] = useState(null);
  const [idleMinutes, setIdleMinutes] = useState(null);
  const [pending, setPending] = useState([]);
  const [waiting, setWaiting] = useState(null);
  const [items, setItems] = useState([]);
  const [typing, setTyping] = useState([]);
  const [outboxCount, setOutboxCount] = useState(() => readOutbox().length);
  const [notice, setNotice] = useState(null);

  const pushItem = useCallback((item) => setItems((prev) => [...prev, item]), []);
  const patchItem = useCallback((id, patch) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i))), []);
  const refreshOutbox = useCallback(() => setOutboxCount(readOutbox().length), []);

  const request = useCallback(
    (event, payload = {}) =>
      new Promise((resolve, reject) => {
        const socket = socketRef.current;
        if (!socket?.connected) return reject(Object.assign(new Error("offline"), { code: "OFFLINE" }));
        socket.emit(event, payload, resolve);
      }),
    []
  );

  // Sends everything queued for this group, in order.
  const flushOutbox = useCallback(
    (code) => {
      for (const item of outboxFor(code)) {
        request("message:send", { code, ...item.payload })
          .then((res) => {
            if (res?.ok) {
              removeFromOutbox(item.id);
              patchItem(item.id, { status: "sent" });
            } else if (res?.error === "NOT_IN_SESSION") {
              // Still waiting for membership; keep it queued.
            } else {
              removeFromOutbox(item.id);
              patchItem(item.id, { status: "failed", error: res?.error });
            }
            refreshOutbox();
          })
          .catch(() => {});
      }
    },
    [patchItem, refreshOutbox, request]
  );

  const enterGroup = useCallback(
    (state, idle) => {
      if (codeRef.current !== state.code) setItems([]);
      codeRef.current = state.code;
      setGroup(state);
      setIdleMinutes(idle);
      setWaiting(null);
      saveLastGroup(state);
      flushOutbox(state.code);
    },
    [flushOutbox]
  );

  useEffect(() => {
    pruneOutbox();
    const socket = createSocket();
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnection("connected");
      const last = readLastGroup();
      // After a reconnect, rejoin automatically if the group has no password.
      if (last && !last.hasPassword) {
        socket.emit("pair:join", { code: last.code }, (res) => {
          if (res?.ok) enterGroup(res.state, res.idleMinutes);
          else if (res?.pending) setNotice({ tone: "info", text: `Waiting for the host to approve you back into ${last.name}.` });
          else {
            clearLastGroup();
            setNotice({ tone: "error", text: "Could not rejoin your last group. It may have closed." });
          }
        });
      } else if (last) {
        setNotice({ tone: "info", text: `Reconnected. Join ${last.name} again with its password to continue. Queued messages will send after you rejoin.` });
      }
    });
    socket.on("disconnect", () => {
      setConnection("disconnected");
      setGroup(null);
      setPending([]);
      setTyping([]);
    });
    socket.on("connect_error", () => setConnection("error"));
    socket.on("room:state", ({ state }) => {
      setGroup((g) => (g && g.code === state.code ? { ...g, ...state } : g));
    });
    socket.on("room:pending", ({ pending: list }) => setPending(list));
    socket.on("room:approved", ({ state, idleMinutes: idle }) => {
      enterGroup(state, idle);
      setNotice({ tone: "success", text: `You are in ${state.name}.` });
    });
    socket.on("room:denied", () => {
      setWaiting(null);
      setNotice({ tone: "error", text: "The host did not approve your request." });
    });
    socket.on("room:kicked", () => {
      clearLastGroup();
      codeRef.current = null;
      setGroup(null);
      setItems([]);
      setNotice({ tone: "error", text: "The host removed you from the group." });
    });
    socket.on("room:closed", () => {
      clearLastGroup();
      codeRef.current = null;
      setGroup(null);
      setItems([]);
      setPending([]);
      setWaiting(null);
      setTyping([]);
      setNotice({ tone: "info", text: "The host deleted this group." });
    });
    socket.on("room:notice", ({ text }) =>
      pushItem({ id: newLocalId(), kind: "notice", text, at: new Date().toISOString() })
    );
    socket.on("message:received", (m) => pushItem({ ...m, kind: "message", status: "received" }));
    socket.on("typing", ({ name, isTyping }) =>
      setTyping((prev) => (isTyping ? [...new Set([...prev, name])] : prev.filter((n) => n !== name)))
    );

    return () => socket.disconnect();
  }, [enterGroup, pushItem]);

  // ---- actions ----

  const createGroup = useCallback(
    async (options) => {
      const res = await request("pair:create", options);
      if (res.ok) enterGroup(res.state, res.idleMinutes);
      return res;
    },
    [enterGroup, request]
  );

  const joinGroup = useCallback(
    async (code, password) => {
      const res = await request("pair:join", { code, password: password || undefined });
      if (res.ok) enterGroup(res.state, res.idleMinutes);
      else if (res.pending) setWaiting({ code });
      return res;
    },
    [enterGroup, request]
  );

  const leaveGroup = useCallback(() => {
    const socket = socketRef.current;
    clearLastGroup();
    codeRef.current = null;
    setGroup(null);
    setItems([]);
    setPending([]);
    setWaiting(null);
    setTyping([]);
    socket?.disconnect();
    setTimeout(() => socket?.connect(), 50);
  }, []);

  const hostAction = useCallback(
    (event, payload) => request(event, { code: codeRef.current, ...payload }),
    [request]
  );
  const deleteGroup = useCallback(() => hostAction("room:delete", {}), [hostAction]);

  /** Sends text, a link or clipboard content. Offline, it is queued. */
  const sendText = useCallback(
    async ({ type, content, to }) => {
      const code = codeRef.current;
      if (!code) return;
      const localId = newLocalId();
      const payload = { type, content, to: to || null };
      pushItem({
        id: localId, kind: "message", type, content, file: null, from: myId, fromName: "You",
        to: payload.to, at: new Date().toISOString(), status: "sending",
      });
      try {
        const res = await request("message:send", { code, ...payload });
        if (res.ok) patchItem(localId, { status: "sent" });
        else patchItem(localId, { status: "failed", error: res.error });
      } catch {
        enqueue({ id: localId, code, payload });
        refreshOutbox();
        patchItem(localId, { status: "queued" });
      }
    },
    [myId, patchItem, pushItem, refreshOutbox, request]
  );

  /** Sends a file that has already been uploaded for this group. Files need a connection. */
  const sendFile = useCallback(
    async (file, { to }) => {
      const code = codeRef.current;
      const localId = newLocalId();
      pushItem({
        id: localId, kind: "message", type: "file", content: null, file, from: myId, fromName: "You",
        to: to || null, at: new Date().toISOString(), status: "sending",
      });
      try {
        const res = await request("message:send", { code, type: "file", fileId: file.id, to: to || null });
        if (res.ok) patchItem(localId, { status: "sent" });
        else patchItem(localId, { status: "failed", error: res.error });
      } catch {
        patchItem(localId, { status: "failed", error: "OFFLINE" });
      }
    },
    [myId, patchItem, pushItem, request]
  );

  const signalTyping = useCallback(
    (isTyping) => {
      if (codeRef.current) socketRef.current?.emit("typing", { code: codeRef.current, isTyping });
    },
    []
  );

  const isHost = Boolean(group?.members?.find((m) => m.deviceId === myId)?.isHost);

  return {
    myId, connection, group, idleMinutes, pending, waiting, items, typing, outboxCount, notice, setNotice, isHost,
    createGroup, joinGroup, leaveGroup, sendText, sendFile, signalTyping,
    deleteGroup,
    approve: (socketId) => hostAction("room:approve", { socketId }),
    deny: (socketId) => hostAction("room:deny", { socketId }),
    kick: (deviceId) => hostAction("room:kick", { deviceId }),
    setLocked: (locked) => hostAction("room:lock", { locked }),
  };
}
