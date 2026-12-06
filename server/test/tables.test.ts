import assert from "node:assert/strict";
import test from "node:test";
import { GRACE_MS } from "shared";
import { GameError } from "../src/game";
import { CODE_ALPHABET, TableRegistry, isValidCode, normalizeCode } from "../src/tables";
import { createToken, hashToken, verifyToken } from "../src/tokens";

function makeRegistry(): TableRegistry {
  let id = 0;
  // mulberry32: deterministic and long enough to keep 20 generated codes unique (LCG mod 32 repeats every 16).
  let seed = 0x9e3779b9;
  return new TableRegistry({
    createId: () => `p${++id}`,
    randomInt: (max) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let value = seed;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      const fraction = ((value ^ (value >>> 14)) >>> 0) / 4294967296;
      return Math.floor(fraction * max);
    },
  });
}

test("token üretimi ve doğrulama", () => {
  const { token, tokenHash } = createToken();
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.match(tokenHash, /^[0-9a-f]{64}$/);
  assert.equal(hashToken(token), tokenHash);
  assert.equal(verifyToken(token, tokenHash), true);
  assert.equal(verifyToken(token + "0", tokenHash), false);
  assert.equal(verifyToken("", tokenHash), false);
  assert.equal(verifyToken(token, tokenHash.slice(0, 63)), false);
  assert.equal(verifyToken(token, "not-a-hash"), false);
});

test("token rotation eski tokenı geçersiz kılar", () => {
  const first = createToken();
  const second = createToken();
  assert.notEqual(first.token, second.token);
  assert.equal(verifyToken(first.token, first.tokenHash), true);
  assert.equal(verifyToken(first.token, second.tokenHash), false);
  assert.equal(verifyToken(second.token, first.tokenHash), false);
});

test("masa kodu alfabesi, büyük harf normalizasyonu ve benzersizlik", () => {
  assert.equal(CODE_ALPHABET.includes("I"), false);
  assert.equal(CODE_ALPHABET.includes("O"), false);
  assert.equal(CODE_ALPHABET.includes("0"), false);
  assert.equal(CODE_ALPHABET.includes("1"), false);

  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  assert.match(created.table.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(isValidCode(created.table.code), true);
  assert.equal(normalizeCode(` ${created.table.code.toLowerCase()} `), created.table.code);
  assert.equal(registry.get(created.table.code.toLowerCase())?.code, created.table.code);

  const joined = registry.joinTable(created.table.code.toLowerCase(), "Veli", "s2");
  assert.equal(joined.table.code, created.table.code);
  assert.equal(joined.player.connected, true);
});

test("kod üretimi çakışmada yeniden dener", () => {
  const values = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];
  let id = 0;
  const registry = new TableRegistry({
    createId: () => `p${++id}`,
    randomInt: () => values.shift() ?? 0,
  });
  const first = registry.createTable("Ali", "s1");
  const second = registry.createTable("Veli", "s2");
  assert.equal(first.table.code, "AAAAAA");
  assert.equal(second.table.code, "BAAAAA");
  assert.equal(registry.size, 2);
});

test("en fazla 20 masa açılabilir", () => {
  const registry = makeRegistry();
  for (let index = 0; index < 20; index++) {
    registry.createTable(`M${index}`, `s${index}`);
  }
  assert.equal(registry.size, 20);
  assert.throws(() => registry.createTable("Fazla", "s99"), GameError);
});

test("masa kapasitesi 4 oyuncudur", () => {
  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  for (let index = 2; index <= 4; index++) {
    registry.joinTable(created.table.code, `Oyuncu${index}`, `s${index}`);
  }
  assert.equal(registry.get(created.table.code)?.players.length, 4);
  assert.throws(() => registry.joinTable(created.table.code, "Fazla", "s5"), GameError);
});

test("oyun sürerken yeni oyuncu katılamaz", () => {
  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  registry.joinTable(created.table.code, "Veli", "s2");
  created.table.phase = "playing";
  assert.throws(() => registry.joinTable(created.table.code, "Can", "s3"), GameError);
});

test("resume geçerli tokenı döndürür ve tokenı rotate eder", () => {
  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  const playerId = created.player.id;

  const resumed = registry.resume(created.table.code, created.token, "s2", 5_000);
  assert.equal(resumed.player.id, playerId);
  assert.equal(resumed.previousSocketId, "s1");
  assert.notEqual(resumed.token, created.token);
  assert.equal(verifyToken(created.token, resumed.player.tokenHash), false);
  assert.equal(verifyToken(resumed.token, resumed.player.tokenHash), true);
  assert.equal(resumed.player.socketId, "s2");
  assert.equal(resumed.player.connected, true);

  assert.throws(
    () => registry.resume(created.table.code, created.token, "s3", 6_000),
    GameError,
  );
  assert.throws(() => registry.resume(created.table.code, "0".repeat(64), "s3", 6_000), GameError);
  assert.throws(() => registry.resume("ZZZZZZ", resumed.token, "s3", 6_000), GameError);
});

test("son bağlantı kazanır ve eski soketin ayrılması yeni oyuncuyu düşürmez", () => {
  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  const code = created.table.code;
  const playerId = created.player.id;

  const first = registry.resume(code, created.token, "s2", 1_000);
  const second = registry.resume(code, first.token, "s3", 2_000);
  assert.equal(second.previousSocketId, "s2");

  const stale = registry.detach(code, playerId, "s2", 3_000);
  assert.ok(stale);
  assert.equal(stale.changed, false);
  assert.equal(second.player.socketId, "s3");
  assert.equal(second.player.connected, true);

  const current = registry.detach(code, playerId, "s3", 4_000);
  assert.ok(current);
  assert.equal(current.changed, true);
  assert.equal(current.table.players[0].connected, false);
});

test("leave oyuncuyu çıkarır ve boş masayı siler", () => {
  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  const code = created.table.code;
  const joined = registry.joinTable(code, "Veli", "s2");

  const first = registry.leave(code, joined.player.id, 1_000);
  assert.ok(first.table);
  assert.equal(first.table.players.length, 1);
  assert.equal(registry.size, 1);

  const last = registry.leave(code, created.player.id, 2_000);
  assert.equal(last.table, null);
  assert.equal(registry.size, 0);
  assert.throws(() => registry.resume(code, created.token, "s3", 3_000), GameError);
});

test("kick oyuncuyu çıkarır, tokenı geçersiz kılar ve boşalan masayı siler", () => {
  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  const code = created.table.code;
  const joined = registry.joinTable(code, "Veli", "s2");

  const kicked = registry.kick(code, created.player.id, joined.player.id, 1_000);
  assert.equal(kicked.targetSocketId, "s2");
  assert.ok(kicked.table);
  assert.equal(kicked.table.players.length, 1);
  assert.throws(() => registry.resume(code, joined.token, "s3", 2_000), GameError);

  registry.leave(code, created.player.id, 3_000);
  assert.equal(registry.size, 0);
});

test("tickAll grace süresi dolan oyuncuyu çıkarır ve değişen masayı döndürür", () => {
  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  const code = created.table.code;
  registry.joinTable(code, "Veli", "s2");
  const start = 10_000;

  const early = registry.detach(code, created.player.id, "s1", start);
  assert.ok(early);
  assert.equal(early.changed, true);
  assert.equal(registry.tickAll(start + GRACE_MS - 1).changed.length, 0);

  const result = registry.tickAll(start + GRACE_MS + 1);
  assert.equal(result.removed.length, 0);
  assert.equal(result.changed.length, 1);
  assert.equal(result.changed[0].code, code);
  assert.equal(result.changed[0].players.length, 1);

  const again = registry.tickAll(start + GRACE_MS + 2);
  assert.equal(again.changed.length, 0);
  assert.equal(again.removed.length, 0);
});

test("tickAll boşalan masaları siler", () => {
  const registry = makeRegistry();
  const created = registry.createTable("Ali", "s1");
  const code = created.table.code;
  const joined = registry.joinTable(code, "Veli", "s2");
  const start = 20_000;

  registry.detach(code, created.player.id, "s1", start);
  registry.detach(code, joined.player.id, "s2", start);

  const result = registry.tickAll(start + GRACE_MS + 1);
  assert.equal(result.changed.length, 0);
  assert.deepEqual(result.removed, [code]);
  assert.equal(registry.size, 0);
});
