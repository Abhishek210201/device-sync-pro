import { io } from "socket.io-client";
import { refreshSession, tokenStore } from "./api";

/**
 * Socket.IO client. The token is read at every (re)connect, so reconnects after
 * the 15-minute access token expires still authenticate.
 */
export function createSocket() {
  // Undefined means same origin (local dev through the Vite proxy).
  const url = import.meta.env.VITE_API_URL || undefined;
  const socket = io(url, {
    auth: (cb) => cb({ token: tokenStore.get() }),
    transports: ["websocket", "polling"],
    reconnectionAttempts: 8,
  });

  socket.on("connect_error", async (err) => {
    if (err.message === "UNAUTHORIZED") {
      try {
        await refreshSession();
        socket.connect();
      } catch {
        window.dispatchEvent(new Event("dsp:session-expired"));
        socket.disconnect();
      }
    } else if (err.message === "DEVICE_REVOKED") {
      window.dispatchEvent(new Event("dsp:session-expired"));
      socket.disconnect();
    }
  });

  return socket;
}
