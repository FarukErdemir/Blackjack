import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import type { DefaultEventsMap, Socket } from "socket.io";
import type { ClientToServerEvents, GameSettings, ServerToClientEvents, Table } from "shared";
import { TICK_MS, toClient } from "shared";
import {
  GameError,
  buyPower,
  chat,
  deal,
  declinePower,
  double,
  endGame,
  hit,
  insurance,
  nextRound,
  rebuy,
  restart,
  setBet,
  setReady,
  split,
  stand,
  start,
  toLobby,
  updateSettings,
  usePower,
} from "./game";
import { TableRegistry, isValidCode, normalizeCode } from "./tables";
import type { TickResult } from "./tables";

type SocketData = { code?: string; playerId?: string };
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;

const DIST = resolve(fileURLToPath(new URL("../../client/dist", import.meta.url)));
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const httpServer = createServer((request, response) => {
  void serveStatic(request, response);
});

const io = new Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>(
  httpServer,
  { cors: { origin: "*" } },
);
const registry = new TableRegistry();

function room(code: string): string {
  return `table:${code}`;
}

function fail(socket: GameSocket, message: string): void {
  socket.emit("error", message);
}

function errorMessage(error: unknown): string {
  if (error instanceof GameError) return error.message;
  console.error("Sunucu hatası:", error instanceof Error ? error.message : "bilinmeyen");
  return "Sunucu hatası";
}

function broadcastTables(): void {
  io.emit("tables", registry.summaries());
}

function broadcastState(code: string): void {
  const table = registry.get(code);
  if (!table) return;
  for (const player of table.players) {
    if (player.socketId) io.to(player.socketId).emit("state", toClient(table, player.id));
  }
}

function enterTable(socket: GameSocket, code: string, playerId: string, token: string): void {
  socket.data = { code, playerId };
  socket.join(room(code));
  socket.emit("session", { playerId, token, code });
  broadcastState(code);
  broadcastTables();
}

function parseName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 16 ? name : null;
}

function parseCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = normalizeCode(value);
  return isValidCode(code) ? code : null;
}

function parseToken(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value) ? value : null;
}

function isFiniteInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && Number.isFinite(value);
}

function parseSettings(patch: unknown): Partial<GameSettings> | null {
  if (patch === null || typeof patch !== "object" || Array.isArray(patch)) return null;
  const input = patch as Record<string, unknown>;
  const result: Partial<GameSettings> = {};
  for (const key of ["startingChips", "minBet", "maxBet"] as const) {
    if (key in input) {
      if (!isFiniteInt(input[key])) return null;
      result[key] = input[key];
    }
  }
  if ("dealerHitsSoft17" in input) {
    if (typeof input.dealerHitsSoft17 !== "boolean") return null;
    result.dealerHitsSoft17 = input.dealerHitsSoft17;
  }
  if ("mode" in input) {
    if (input.mode !== "classic" && input.mode !== "power") return null;
    result.mode = input.mode;
  }
  if ("powerMode" in input) {
    if (input.powerMode !== "shop" && input.powerMode !== "deck") return null;
    result.powerMode = input.powerMode;
  }
  return result;
}

function withMembership(socket: GameSocket, run: (table: Table, playerId: string) => void): void {
  const { code, playerId } = socket.data;
  if (!code || !playerId) {
    fail(socket, "Masa üyeliğiniz yok");
    return;
  }
  const table = registry.get(code);
  if (!table) {
    fail(socket, "Masa bulunamadı");
    return;
  }
  const player = table.players.find((candidate) => candidate.id === playerId);
  if (!player || player.socketId !== socket.id) {
    fail(socket, "Masa üyeliğiniz yok");
    return;
  }
  try {
    run(table, playerId);
    broadcastState(code);
    broadcastTables();
  } catch (error) {
    fail(socket, errorMessage(error));
  }
}

io.on("connection", (socket) => {
  socket.emit("tables", registry.summaries());

  socket.on("createTable", (name) => {
    if (socket.data.code) return fail(socket, "Zaten bir masadasınız");
    const parsed = parseName(name);
    if (!parsed) return fail(socket, "İsim 1-16 karakter olmalı");
    try {
      const result = registry.createTable(parsed, socket.id);
      enterTable(socket, result.table.code, result.player.id, result.token);
    } catch (error) {
      fail(socket, errorMessage(error));
    }
  });

  socket.on("joinTable", (code, name) => {
    if (socket.data.code) return fail(socket, "Zaten bir masadasınız");
    const parsedCode = parseCode(code);
    if (!parsedCode) return fail(socket, "Geçersiz masa kodu");
    const parsedName = parseName(name);
    if (!parsedName) return fail(socket, "İsim 1-16 karakter olmalı");
    try {
      const result = registry.joinTable(parsedCode, parsedName, socket.id);
      enterTable(socket, result.table.code, result.player.id, result.token);
    } catch (error) {
      fail(socket, errorMessage(error));
    }
  });

  socket.on("resume", (code, token) => {
    if (socket.data.code) return socket.emit("resumeFailed", "Zaten bir masadasınız");
    const parsedCode = parseCode(code);
    const parsedToken = parseToken(token);
    if (!parsedCode || !parsedToken) return socket.emit("resumeFailed", "Oturum geçersiz");
    try {
      const result = registry.resume(parsedCode, parsedToken, socket.id, Date.now());
      const previousSocketId = result.previousSocketId;
      if (previousSocketId && previousSocketId !== socket.id) {
        const previous = io.sockets.sockets.get(previousSocketId);
        if (previous) {
          previous.emit("sessionReplaced");
          previous.leave(room(result.table.code));
          previous.data = {};
          previous.disconnect(true);
        }
      }
      enterTable(socket, result.table.code, result.player.id, result.token);
    } catch (error) {
      socket.emit("resumeFailed", errorMessage(error));
    }
  });

  socket.on("leaveTable", () => {
    const { code, playerId } = socket.data;
    if (!code || !playerId) return fail(socket, "Masa üyeliğiniz yok");
    try {
      const result = registry.leave(code, playerId, Date.now());
      socket.leave(room(code));
      socket.data = {};
      if (result.table) broadcastState(result.code);
      broadcastTables();
    } catch (error) {
      fail(socket, errorMessage(error));
    }
  });

  socket.on("start", () => {
    withMembership(socket, (table, playerId) => start(table, playerId, Date.now()));
  });

  socket.on("updateSettings", (patch) => {
    const parsed = parseSettings(patch);
    if (!parsed) return fail(socket, "Geçersiz ayar");
    withMembership(socket, (table, playerId) => updateSettings(table, playerId, parsed));
  });

  socket.on("kick", (targetId) => {
    if (typeof targetId !== "string" || targetId.length === 0 || targetId.length > 64) {
      return fail(socket, "Geçersiz oyuncu");
    }
    withMembership(socket, (table, playerId) => {
      const result = registry.kick(table.code, playerId, targetId, Date.now());
      if (result.targetSocketId && result.targetSocketId !== socket.id) {
        const target = io.sockets.sockets.get(result.targetSocketId);
        if (target) {
          target.emit("kicked");
          target.leave(room(result.code));
          target.data = {};
        }
      }
    });
  });

  socket.on("setBet", (amount) => {
    if (!isFiniteInt(amount)) return fail(socket, "Geçersiz bahis");
    withMembership(socket, (table, playerId) => setBet(table, playerId, amount));
  });

  socket.on("setReady", (ready) => {
    if (typeof ready !== "boolean") return fail(socket, "Geçersiz hazır durumu");
    withMembership(socket, (table, playerId) => setReady(table, playerId, ready, Date.now()));
  });

  socket.on("deal", () => {
    withMembership(socket, (table, playerId) => deal(table, playerId, Date.now()));
  });

  socket.on("insurance", (amount) => {
    if (!isFiniteInt(amount)) return fail(socket, "Geçersiz sigorta");
    withMembership(socket, (table, playerId) => insurance(table, playerId, amount, Date.now()));
  });

  socket.on("split", () => {
    withMembership(socket, (table, playerId) => split(table, playerId, Date.now()));
  });

  socket.on("hit", () => {
    withMembership(socket, (table, playerId) => hit(table, playerId, Date.now()));
  });

  socket.on("stand", () => {
    withMembership(socket, (table, playerId) => stand(table, playerId, Date.now()));
  });

  socket.on("double", () => {
    withMembership(socket, (table, playerId) => double(table, playerId, Date.now()));
  });

  socket.on("buyPower", (cardId) => {
    if (cardId !== null && (typeof cardId !== "string" || cardId.length === 0 || cardId.length > 32)) {
      return fail(socket, "Geçersiz güç kartı");
    }
    withMembership(socket, (table, playerId) => buyPower(table, playerId, cardId, Date.now()));
  });

  socket.on("usePower", (cardId, targetPlayerId, targetHandIndex, targetCardIndex) => {
    if (typeof cardId !== "string" || cardId.length === 0 || cardId.length > 32) {
      return fail(socket, "Geçersiz güç kartı");
    }
    if (targetPlayerId !== undefined && (typeof targetPlayerId !== "string" || targetPlayerId.length === 0 || targetPlayerId.length > 64)) {
      return fail(socket, "Geçersiz hedef oyuncu");
    }
    if (targetHandIndex !== undefined && !isFiniteInt(targetHandIndex)) {
      return fail(socket, "Geçersiz hedef el");
    }
    if (targetCardIndex !== undefined && !isFiniteInt(targetCardIndex)) {
      return fail(socket, "Geçersiz hedef kart");
    }
    withMembership(socket, (table, playerId) =>
      usePower(table, playerId, cardId, Date.now(), targetPlayerId, targetHandIndex, targetCardIndex),
    );
  });

  socket.on("declinePower", () => {
    withMembership(socket, (table, playerId) => declinePower(table, playerId, Date.now()));
  });

  socket.on("nextRound", () => {
    withMembership(socket, (table, playerId) => nextRound(table, playerId, Date.now()));
  });

  socket.on("rebuy", () => {
    withMembership(socket, (table, playerId) => rebuy(table, playerId, Date.now()));
  });

  socket.on("chat", (text) => {
    if (typeof text !== "string") return fail(socket, "Geçersiz mesaj");
    const message = text.trim();
    if (message.length === 0 || message.length > 200) return fail(socket, "Mesaj 1-200 karakter olmalı");
    withMembership(socket, (table, playerId) => chat(table, playerId, message));
  });

  socket.on("restart", () => {
    withMembership(socket, (table, playerId) => restart(table, playerId, Date.now()));
  });

  socket.on("toLobby", () => {
    withMembership(socket, (table, playerId) => toLobby(table, playerId, Date.now()));
  });

  socket.on("endGame", () => {
    withMembership(socket, (table, playerId) => endGame(table, playerId, Date.now()));
  });

  socket.on("disconnect", () => {
    const { code, playerId } = socket.data;
    if (!code || !playerId) return;
    socket.data = {};
    try {
      const result = registry.detach(code, playerId, socket.id, Date.now());
      if (result?.changed) {
        broadcastState(code);
        broadcastTables();
      }
    } catch (error) {
      console.error("Bağlantı kapatma hatası:", error instanceof Error ? error.message : "bilinmeyen");
    }
  });
});

setInterval(() => {
  let result: TickResult;
  try {
    result = registry.tickAll(Date.now());
  } catch (error) {
    console.error("Zamanlayıcı hatası:", error instanceof Error ? error.message : "bilinmeyen");
    return;
  }
  for (const table of result.changed) {
    broadcastState(table.code);
  }
  if (result.changed.length > 0 || result.removed.length > 0) broadcastTables();
}, TICK_MS);

async function serveStatic(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const method = request.method ?? "GET";
  if (method !== "GET" && method !== "HEAD") {
    response.writeHead(405, { allow: "GET, HEAD" });
    response.end();
    return;
  }
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
  } catch {
    response.writeHead(400);
    response.end("Geçersiz istek");
    return;
  }
  if (pathname === "/" || pathname === "") pathname = "/index.html";
  if (pathname.includes("\0")) {
    response.writeHead(400);
    response.end("Geçersiz istek");
    return;
  }
  const filePath = resolve(DIST, `.${pathname}`);
  if (filePath !== DIST && !filePath.startsWith(DIST + sep)) {
    response.writeHead(403);
    response.end("Yasak");
    return;
  }
  try {
    const data = await readFile(filePath);
    const type = MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream";
    response.writeHead(200, {
      "content-type": type,
      "content-length": data.byteLength,
      "cache-control": "no-cache",
    });
    response.end(method === "HEAD" ? undefined : data);
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Bulunamadı");
  }
}

const configuredPort = Number(process.env.PORT ?? 3001);
const port = Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort < 65536 ? configuredPort : 3001;

httpServer.listen(port, () => {
  console.log(`Sunucu http://localhost:${port} adresinde`);
});
