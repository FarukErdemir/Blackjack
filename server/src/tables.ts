import { randomInt, randomUUID } from "node:crypto";
import type { Player, Table, TableSummary } from "shared";
import { toSummary } from "shared";
import {
  GameError,
  addPlayer,
  attach,
  createTable as engineCreateTable,
  detach,
  kick,
  removePlayer,
  tick,
} from "./game";
import { createToken, verifyToken } from "./tokens";

export const MAX_TABLES = 20;
export const CODE_LENGTH = 6;
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const CODE_ATTEMPTS = 1000;

export type JoinResult = { table: Table; player: Player; token: string };
export type ResumeResult = JoinResult & { previousSocketId: string | null };
export type KickResult = { table: Table | null; code: string; targetSocketId: string | null };
export type LeaveResult = { table: Table | null; code: string };
export type DetachResult = { table: Table; changed: boolean };
export type TickResult = { changed: Table[]; removed: string[] };

export type RegistryOptions = {
  randomInt?: (maxExclusive: number) => number;
  createId?: () => string;
};

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

export function isValidCode(code: string): boolean {
  return CODE_PATTERN.test(code);
}

export class TableRegistry {
  private readonly tables = new Map<string, Table>();
  private readonly randomInt: (maxExclusive: number) => number;
  private readonly createId: () => string;

  constructor(options: RegistryOptions = {}) {
    this.randomInt = options.randomInt ?? randomInt;
    this.createId = options.createId ?? randomUUID;
  }

  get size(): number {
    return this.tables.size;
  }

  get(code: string): Table | undefined {
    return this.tables.get(normalizeCode(code));
  }

  summaries(): TableSummary[] {
    return [...this.tables.values()].map(toSummary);
  }

  createTable(name: string, socketId: string | null): JoinResult {
    if (this.tables.size >= MAX_TABLES) {
      throw new GameError(`En fazla ${MAX_TABLES} masa açılabilir`);
    }
    const table = engineCreateTable(this.generateCode());
    const credentials = createToken();
    const player = addPlayer(table, {
      id: this.createId(),
      name,
      tokenHash: credentials.tokenHash,
      socketId,
    });
    this.tables.set(table.code, table);
    return { table, player, token: credentials.token };
  }

  joinTable(code: string, name: string, socketId: string | null): JoinResult {
    const table = this.require(code);
    const credentials = createToken();
    const player = addPlayer(table, {
      id: this.createId(),
      name,
      tokenHash: credentials.tokenHash,
      socketId,
    });
    return { table, player, token: credentials.token };
  }

  resume(code: string, token: string, socketId: string, now: number): ResumeResult {
    const table = this.require(code);
    const player = table.players.find((candidate) => verifyToken(token, candidate.tokenHash));
    if (!player) throw new GameError("Oturum geçersiz");
    const previousSocketId = player.socketId;
    attach(table, player.id, socketId, now);
    const credentials = createToken();
    player.tokenHash = credentials.tokenHash;
    return { table, player, token: credentials.token, previousSocketId };
  }

  leave(code: string, playerId: string, now: number): LeaveResult {
    const table = this.require(code);
    removePlayer(table, playerId, now);
    const empty = table.players.length === 0;
    if (empty) this.tables.delete(table.code);
    return { table: empty ? null : table, code: table.code };
  }

  kick(code: string, actorId: string, targetId: string, now: number): KickResult {
    const table = this.require(code);
    const target = table.players.find((player) => player.id === targetId);
    const targetSocketId = target?.socketId ?? null;
    kick(table, actorId, targetId, now);
    const empty = table.players.length === 0;
    if (empty) this.tables.delete(table.code);
    return { table: empty ? null : table, code: table.code, targetSocketId };
  }

  detach(code: string, playerId: string, socketId: string, now: number): DetachResult | null {
    const table = this.get(code);
    if (!table) return null;
    const player = table.players.find((candidate) => candidate.id === playerId);
    if (!player) return null;
    const changed = player.connected && player.socketId === socketId;
    detach(table, playerId, socketId, now);
    return { table, changed };
  }

  tickAll(now: number): TickResult {
    const changed: Table[] = [];
    const removed: string[] = [];
    for (const [code, table] of this.tables) {
      const didChange = tick(table, now);
      if (table.players.length === 0) {
        this.tables.delete(code);
        removed.push(code);
      } else if (didChange) {
        changed.push(table);
      }
    }
    return { changed, removed };
  }

  private require(code: string): Table {
    const normalized = normalizeCode(code);
    const table = this.tables.get(normalized);
    if (!table) throw new GameError("Masa bulunamadı");
    return table;
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
      let code = "";
      for (let index = 0; index < CODE_LENGTH; index++) {
        code += CODE_ALPHABET[this.randomInt(CODE_ALPHABET.length)];
      }
      if (!this.tables.has(code)) return code;
    }
    throw new GameError("Masa kodu üretilemedi");
  }
}
