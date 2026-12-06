import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "shared";

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const envUrl = import.meta.env.VITE_SERVER_URL as string | undefined;
const fallback = import.meta.env.DEV
  ? `${location.protocol}//${location.hostname}:3001`
  : location.origin;

// socket.io-client 4.8.4 tip tanımında io() generic değil; sınıf generic olduğu için tek noktada cast.
export const socket = io(url(), {
  autoConnect: false,
  reconnectionDelay: 500,
  reconnectionDelayMax: 5000,
}) as unknown as GameSocket;

function url(): string {
  return typeof envUrl === "string" && envUrl.length > 0 ? envUrl : fallback;
}
