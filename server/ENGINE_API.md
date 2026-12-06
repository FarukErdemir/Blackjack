# Engine API (v1) — server/src/game.ts

All functions mutate the passed Table and throw GameError for invalid state/actor/input.
The registry and socket layer call only these. Do not import socket types in game.ts.

```ts
import type { GameSettings, Player, Table } from "shared";

export const CAPACITY = 4;
export const COLORS: readonly string[];
export type RandomInt = (maxExclusive: number) => number;
export class GameError extends Error {}

export function createTable(code: string, settings?: Partial<GameSettings>): Table;
// lobby, players [], dealer {cards:[], revealed:false}, shoe [], round 0,
// log [], deadline null, settings normalized from DEFAULT_SETTINGS.

export type NewPlayer = { id: string; name: string; tokenHash: string; socketId: string | null };
export function addPlayer(table: Table, input: NewPlayer): Player;
// lobby only, capacity 4, name trim 1..16, color unique, chips=startingChips.

export function removePlayer(table: Table, playerId: string, now: number): void;
// removes player + hands. If game phase and players<2 -> over, deadline null.
// Does not delete the table; registry deletes empty tables.

export function start(table: Table, actorId: string, now: number, randomInt?: RandomInt): void;
export function updateSettings(table: Table, actorId: string, patch: Partial<GameSettings>): void;
export function kick(table: Table, actorId: string, targetId: string, now: number): void;
export function setBet(table: Table, playerId: string, amount: number): void;
export function deal(table: Table, actorId: string, now: number, randomInt?: RandomInt): void;
export function insurance(table: Table, playerId: string, amount: number, now: number): void;
export function split(table: Table, playerId: string, now: number): void;
export function hit(table: Table, playerId: string, now: number): void;
export function stand(table: Table, playerId: string, now: number): void;
export function double(table: Table, playerId: string, now: number): void;
export function nextRound(table: Table, actorId: string, now: number): void;
export function rebuy(table: Table, playerId: string, now: number): void;
export function chat(table: Table, playerId: string, text: string): void;
export function restart(table: Table, actorId: string, now: number, randomInt?: RandomInt): void;
export function toLobby(table: Table, actorId: string, now: number): void;
export function endGame(table: Table, actorId: string, now: number): void;
export function attach(table: Table, playerId: string, socketId: string, now: number): void;
export function detach(table: Table, playerId: string, socketId: string, now: number): void;
// detach must ignore a stale socket: only act if player.socketId === socketId.

export function tick(table: Table, now: number): boolean;
// applies grace removal and phase deadlines. true if table changed.
```

Rules: PLAN.md sections 3 and 5. Engine owns all rule checks, payouts, log cap 60,
deadlines, shuffle, dealer draw, split/insurance. Registry owns codes, tokens, socket ids,
table map, token rotation and broadcasts.
