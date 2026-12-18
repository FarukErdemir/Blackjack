import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { Server } from "socket.io";
import { io as createClient } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { ClientTable } from "shared";
import { TableRegistry } from "../src/tables";
import { attachSocketHandlers } from "../src/socket";

function waitFor<T>(socket: Socket, event: string, timeoutMs = 3000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function createHarness(): Promise<{
  url: string;
  registry: TableRegistry;
  close: () => Promise<void>;
}> {
  const server = createServer();
  const io = new Server(server, { cors: { origin: "*" } });
  const registry = new TableRegistry();
  attachSocketHandlers(io, registry);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    registry,
    close: async () => {
      await io.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function connect(url: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const client = createClient(url, { forceNew: true, transports: ["websocket"] });
    client.once("connect", () => resolve(client));
    client.once("connect_error", reject);
  });
}

test("socket: deal olayı kayıtlı değildir ve taşlarla herkes hazır beklemeden dağıtım başlatılamaz", async () => {
  const harness = await createHarness();
  const clients: Socket[] = [];
  try {
    const c1 = await connect(harness.url);
    const c2 = await connect(harness.url);
    clients.push(c1, c2);

    const s1 = waitFor<{ code: string; playerId: string }>(c1, "session");
    c1.emit("createTable", "Mert");
    const session1 = await s1;

    const s2 = waitFor<{ code: string; playerId: string }>(c2, "session");
    c2.emit("joinTable", session1.code, "Deniz");
    const session2 = await s2;

    const started = waitFor<ClientTable>(c1, "state");
    c1.emit("start");
    await started;

    c1.emit("setBet", 50);
    c2.emit("setBet", 50);

    const state1Ready = waitFor<ClientTable>(c1, "state");
    c1.emit("setReady", true);
    const afterReady = await state1Ready;
    assert.equal(afterReady.phase, "betting");

    // Eski deal olayı gönderilse bile sunucu onu işlemez (kayıtlı olay değil).
    c1.emit("deal" as never);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const table = harness.registry.get(session1.code)!;
    assert.equal(table.phase, "betting");
    assert.equal(table.players[0].ready, true);
    assert.equal(table.players[1].ready, false);

    // İkinci oyuncu da hazır olunca oyun dağıtılır.
    const playing = waitFor<ClientTable>(c1, "state");
    c2.emit("setReady", true);
    const playingState = await playing;
    assert.equal(playingState.phase === "playing" || playingState.phase === "insurance" || playingState.phase === "settled", true);
    assert.ok(session2.playerId);
  } finally {
    for (const client of clients) client.disconnect();
    await harness.close();
  }
});

test("socket: restart lobide bağlantısız oyuncu varken hata döndürür ve masayı başlatmaz", async () => {
  const harness = await createHarness();
  const clients: Socket[] = [];
  try {
    const c1 = await connect(harness.url);
    const c2 = await connect(harness.url);
    clients.push(c1, c2);

    const s1 = waitFor<{ code: string; playerId: string }>(c1, "session");
    c1.emit("createTable", "Mert");
    const session1 = await s1;

    const s2 = waitFor<{ code: string; playerId: string }>(c2, "session");
    c2.emit("joinTable", session1.code, "Deniz");
    const session2 = await s2;

    const table = harness.registry.get(session1.code)!;
    const player2 = table.players.find((p) => p.id === session2.playerId)!;
    player2.connected = false;
    player2.socketId = null;

    const errPromise = waitFor<string>(c1, "error");
    c1.emit("restart");
    const message = await errPromise;
    assert.match(message, /Tüm oyuncular bağlı olmalı/);
    assert.equal(table.phase, "lobby");
  } finally {
    for (const client of clients) client.disconnect();
    await harness.close();
  }
});
