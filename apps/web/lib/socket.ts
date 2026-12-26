import { io, Socket } from "socket.io-client";
import { getAccessToken } from "./auth-token";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:4000";

let socket: Socket | null = null;

/**
 * Single shared Socket.IO connection per browser tab. Socket.IO handles transport
 * fallback, heartbeats and exponential-backoff reconnection; match-level replay is
 * handled by the stream hook using the last acknowledged sequence number.
 */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(WS_URL, {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000,
      randomizationFactor: 0.3,
      auth: (cb) => cb({ token: getAccessToken() }),
    });
  }
  return socket;
}

/** Re-handshake so the socket picks up a newly issued (or cleared) access token. */
export function refreshSocketAuth(): void {
  const s = getSocket();
  if (s.connected) s.disconnect();
  s.connect();
}
