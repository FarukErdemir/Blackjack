import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { TICK_MS } from "shared";
import type { TickResult } from "./tables";
import { TableRegistry } from "./tables";
import { attachSocketHandlers, broadcastState, broadcastTables } from "./socket";
import type { GameServer } from "./socket";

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

const io: GameServer = new Server(httpServer, { cors: { origin: "*" } });
const registry = new TableRegistry();
attachSocketHandlers(io, registry);

setInterval(() => {
  let result: TickResult;
  try {
    result = registry.tickAll(Date.now());
  } catch (error) {
    console.error("Zamanlayıcı hatası:", error instanceof Error ? error.message : "bilinmeyen");
    return;
  }
  for (const table of result.changed) {
    broadcastState(io, registry, table.code);
  }
  if (result.changed.length > 0 || result.removed.length > 0) broadcastTables(io, registry);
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
