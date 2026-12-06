import { randomInt as cryptoRandomInt } from "node:crypto";
import type { Card, GameSettings, Hand, HandResult, LogEntry, Player, Table } from "shared";
import {
  BET_MS,
  GRACE_MS,
  INSURANCE_MS,
  PLAY_MS,
  RESHUFFLE_BELOW,
  SETTLE_MS,
  createShoe,
  handValue,
  isBlackjack,
  isSoft,
  normalizeSettings,
} from "shared";

export const CAPACITY = 4;
export const COLORS: readonly string[] = ["#38bdf8", "#fb7185", "#fbbf24", "#a78bfa"];

export type RandomInt = (maxExclusive: number) => number;

export class GameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GameError";
  }
}

export type NewPlayer = { id: string; name: string; tokenHash: string; socketId: string | null };

const LOG_LIMIT = 60;
const CHAT_LIMIT = 200;
const NAME_LIMIT = 16;
const GAME_PHASES = new Set(["betting", "insurance", "playing", "settled"]);

const defaultRandomInt: RandomInt = (maxExclusive) => cryptoRandomInt(maxExclusive);

function shuffledShoe(randomInt: RandomInt): Card[] {
  const shoe = createShoe();
  for (let index = shoe.length - 1; index > 0; index--) {
    const swap = randomInt(index + 1);
    const card = shoe[index];
    shoe[index] = shoe[swap];
    shoe[swap] = card;
  }
  return shoe;
}

// shortcut: a shoe that empties mid-round is reshuffled; with 312 cards this needs a pathological session.
function drawCard(table: Table): Card {
  if (table.shoe.length === 0) table.shoe = shuffledShoe(defaultRandomInt);
  return table.shoe.pop() as Card;
}

function pushLog(table: Table, text: string, pid?: string, chat = false): void {
  const entry: LogEntry = { text };
  if (pid !== undefined) entry.pid = pid;
  if (chat) entry.chat = true;
  table.log.push(entry);
  if (table.log.length > LOG_LIMIT) table.log.splice(0, table.log.length - LOG_LIMIT);
}

function requirePlayer(table: Table, playerId: string): Player {
  const player = table.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new GameError("Oyuncu bulunamadı");
  return player;
}

function isGamePhase(table: Table): boolean {
  return GAME_PHASES.has(table.phase);
}

function isTen(rank: string): boolean {
  return rank === "10" || rank === "J" || rank === "Q" || rank === "K";
}

function dealerHasBlackjack(table: Table): boolean {
  return table.dealer.cards.length === 2 && isBlackjack(table.dealer.cards);
}

function allHandsDone(table: Table): boolean {
  return table.players.every((player) => player.hands.every((hand) => hand.status !== "active"));
}

function hasLiveStandHand(table: Table): boolean {
  return table.players.some((player) => player.hands.some((hand) => hand.status === "stand"));
}

function chipLeader(table: Table): string | undefined {
  let best = Number.NEGATIVE_INFINITY;
  let leader: string | undefined;
  let tied = false;
  for (const player of table.players) {
    if (player.chips > best) {
      best = player.chips;
      leader = player.id;
      tied = false;
    } else if (player.chips === best) {
      tied = true;
    }
  }
  return tied ? undefined : leader;
}

function finishOver(table: Table): void {
  table.phase = "over";
  table.deadline = null;
  const winner = chipLeader(table);
  if (winner === undefined) delete table.winner;
  else table.winner = winner;
  for (const player of table.players) player.activeHand = null;
}

function beginSession(table: Table, now: number, randomInt: RandomInt): void {
  for (const player of table.players) {
    player.chips = table.settings.startingChips;
    player.bet = 0;
    player.hands = [];
    player.activeHand = null;
    player.insurance = null;
    player.insurancePayout = 0;
  }
  table.dealer = { cards: [], revealed: false };
  table.shoe = shuffledShoe(randomInt);
  table.round = 0;
  table.phase = "betting";
  table.deadline = now + BET_MS;
  delete table.winner;
}

export function createTable(code: string, settings: Partial<GameSettings> = {}): Table {
  return {
    code,
    phase: "lobby",
    players: [],
    settings: normalizeSettings(settings),
    dealer: { cards: [], revealed: false },
    shoe: [],
    round: 0,
    log: [],
    deadline: null,
  };
}

export function addPlayer(table: Table, input: NewPlayer): Player {
  if (table.phase !== "lobby") throw new GameError("Oyun sürerken masaya katılınamaz");
  if (table.players.length >= CAPACITY) throw new GameError("Masa dolu");
  if (!input || typeof input.id !== "string" || input.id.length === 0) throw new GameError("Geçersiz oyuncu");
  if (table.players.some((player) => player.id === input.id)) throw new GameError("Oyuncu zaten masada");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > NAME_LIMIT) throw new GameError("İsim 1-16 karakter olmalı");
  const color = COLORS.find((candidate) => !table.players.some((player) => player.color === candidate));
  if (!color) throw new GameError("Masa dolu");
  const socketId = typeof input.socketId === "string" && input.socketId.length > 0 ? input.socketId : null;
  const player: Player = {
    id: input.id,
    name,
    color,
    chips: table.settings.startingChips,
    bet: 0,
    hands: [],
    activeHand: null,
    insurance: null,
    insurancePayout: 0,
    connected: socketId !== null,
    tokenHash: input.tokenHash,
    socketId,
    disconnectedAt: null,
  };
  table.players.push(player);
  pushLog(table, `${name} masaya katıldı`);
  return player;
}

function dropPlayer(table: Table, playerId: string, now: number, reason: string): boolean {
  const index = table.players.findIndex((player) => player.id === playerId);
  if (index < 0) return false;
  const [player] = table.players.splice(index, 1);
  pushLog(table, `${player.name} ${reason}`);
  if (isGamePhase(table) && table.players.length < 2) {
    finishOver(table);
    pushLog(table, "Yetersiz oyuncu, oyun sona erdi");
    return true;
  }
  if (table.phase === "insurance" && table.players.every((candidate) => candidate.insurance !== null)) {
    resolveInsurance(table, now);
  } else if (table.phase === "playing" && allHandsDone(table)) {
    settle(table, now, false);
  }
  return true;
}

export function removePlayer(table: Table, playerId: string, now: number): void {
  requirePlayer(table, playerId);
  dropPlayer(table, playerId, now, "masadan ayrıldı");
}

export function start(table: Table, actorId: string, now: number, randomInt: RandomInt = defaultRandomInt): void {
  requirePlayer(table, actorId);
  if (table.phase !== "lobby") throw new GameError("Oyun zaten başladı");
  if (table.players.length < 2) throw new GameError("En az 2 oyuncu gerekli");
  if (table.players.some((player) => !player.connected)) throw new GameError("Tüm oyuncular bağlı olmalı");
  beginSession(table, now, randomInt);
  pushLog(table, "Oyun başladı");
}

export function updateSettings(table: Table, actorId: string, patch: Partial<GameSettings>): void {
  requirePlayer(table, actorId);
  if (table.phase !== "lobby") throw new GameError("Ayarlar yalnızca lobide değiştirilebilir");
  if (patch === null || typeof patch !== "object" || Array.isArray(patch)) throw new GameError("Geçersiz ayar");
  table.settings = normalizeSettings(patch, table.settings);
  pushLog(table, "Ayarlar güncellendi");
}

export function kick(table: Table, actorId: string, targetId: string, now: number): void {
  requirePlayer(table, actorId);
  if (actorId === targetId) throw new GameError("Kendinizi masadan atamazsınız");
  requirePlayer(table, targetId);
  dropPlayer(table, targetId, now, "masadan atıldı");
}

export function setBet(table: Table, playerId: string, amount: number): void {
  if (table.phase !== "betting") throw new GameError("Bahis fazında değil");
  const player = requirePlayer(table, playerId);
  if (!Number.isInteger(amount) || amount < 0) throw new GameError("Geçersiz bahis");
  if (amount > player.chips) throw new GameError("Yetersiz fiş");
  if (amount > table.settings.maxBet) throw new GameError("Bahis üst sınırı aşıldı");
  player.bet = amount;
}

function dealInternal(table: Table, now: number, randomInt: RandomInt): void {
  if (table.players.length < 2) throw new GameError("En az 2 oyuncu gerekli");
  for (const player of table.players) {
    if (!Number.isInteger(player.bet) || player.bet < table.settings.minBet) {
      throw new GameError("Tüm bahisler en az minimum bahis olmalı");
    }
    if (player.bet > player.chips) throw new GameError("Yetersiz fiş");
    if (player.bet > table.settings.maxBet) throw new GameError("Bahis üst sınırı aşıldı");
  }
  if (table.shoe.length < RESHUFFLE_BELOW) table.shoe = shuffledShoe(randomInt);
  table.round += 1;
  table.dealer = { cards: [], revealed: false };
  table.deadline = null;
  delete table.winner;
  for (const player of table.players) {
    const stake = player.bet;
    player.chips -= stake;
    player.bet = 0;
    player.hands = [{ cards: [], stake, status: "active", doubled: false, fromSplit: false }];
    player.activeHand = null;
    player.insurance = null;
    player.insurancePayout = 0;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (const player of table.players) player.hands[0].cards.push(drawCard(table));
  }
  table.dealer.cards.push(drawCard(table));
  table.dealer.cards.push(drawCard(table));
  for (const player of table.players) {
    const hand = player.hands[0];
    if (!hand.fromSplit && isBlackjack(hand.cards)) hand.status = "blackjack";
    player.activeHand = hand.status === "active" ? 0 : null;
  }
  pushLog(table, `${table.round}. el dağıtıldı`);
  const upcard = table.dealer.cards[0];
  if (upcard.rank === "A") {
    table.phase = "insurance";
    table.deadline = now + INSURANCE_MS;
    return;
  }
  if (isTen(upcard.rank) && dealerHasBlackjack(table)) {
    settle(table, now, true);
    return;
  }
  enterPlaying(table, now);
}

export function deal(table: Table, actorId: string, now: number, randomInt: RandomInt = defaultRandomInt): void {
  requirePlayer(table, actorId);
  if (table.phase !== "betting") throw new GameError("Bahis fazında değil");
  dealInternal(table, now, randomInt);
}

function enterPlaying(table: Table, now: number): void {
  table.phase = "playing";
  table.deadline = now + PLAY_MS;
  if (allHandsDone(table)) settle(table, now, false);
}

function resolveInsurance(table: Table, now: number): void {
  if (table.phase !== "insurance") return;
  for (const player of table.players) if (player.insurance === null) player.insurance = 0;
  if (dealerHasBlackjack(table)) {
    settle(table, now, true);
    return;
  }
  enterPlaying(table, now);
}

export function insurance(table: Table, playerId: string, amount: number, now: number): void {
  if (table.phase !== "insurance") throw new GameError("Sigorta fazında değil");
  const player = requirePlayer(table, playerId);
  if (player.insurance !== null) throw new GameError("Sigorta kararı zaten verildi");
  if (!Number.isInteger(amount) || amount < 0) throw new GameError("Geçersiz sigorta");
  const first = player.hands[0];
  if (!first) throw new GameError("Sigorta için el yok");
  const limit = Math.min(Math.floor(first.stake / 2), player.chips);
  if (amount > limit) throw new GameError("Sigorta üst sınırı aşıldı");
  player.insurance = amount;
  player.chips -= amount;
  if (table.players.every((candidate) => candidate.insurance !== null)) resolveInsurance(table, now);
}

type ActiveHand = { player: Player; hand: Hand; index: number };

function requireActiveHand(table: Table, playerId: string): ActiveHand {
  if (table.phase !== "playing") throw new GameError("Oyun fazında değil");
  const player = requirePlayer(table, playerId);
  if (player.activeHand === null) throw new GameError("Aktif el yok");
  const index = player.activeHand;
  const hand = player.hands[index];
  if (!hand || hand.status !== "active") throw new GameError("Aktif el yok");
  return { player, hand, index };
}

function advance(table: Table, player: Player, now: number): void {
  const next = player.hands.findIndex((hand) => hand.status === "active");
  player.activeHand = next >= 0 ? next : null;
  if (allHandsDone(table)) settle(table, now, false);
}

export function hit(table: Table, playerId: string, now: number): void {
  const { player, hand } = requireActiveHand(table, playerId);
  hand.cards.push(drawCard(table));
  const total = handValue(hand.cards);
  if (total > 21) hand.status = "bust";
  else if (total === 21) hand.status = "stand";
  advance(table, player, now);
}

export function stand(table: Table, playerId: string, now: number): void {
  const { player, hand } = requireActiveHand(table, playerId);
  hand.status = "stand";
  advance(table, player, now);
}

export function double(table: Table, playerId: string, now: number): void {
  const { player, hand } = requireActiveHand(table, playerId);
  if (hand.cards.length !== 2) throw new GameError("İkiye katlama yalnızca iki kartta yapılabilir");
  if (player.chips < hand.stake) throw new GameError("Yetersiz fiş");
  player.chips -= hand.stake;
  hand.stake *= 2;
  hand.doubled = true;
  hand.cards.push(drawCard(table));
  hand.status = handValue(hand.cards) > 21 ? "bust" : "stand";
  advance(table, player, now);
}

export function split(table: Table, playerId: string, now: number): void {
  const { player, hand, index } = requireActiveHand(table, playerId);
  if (hand.cards.length !== 2) throw new GameError("Kartlar yalnızca iki kartken ayrılabilir");
  const splitRank = hand.cards[0].rank;
  if (splitRank !== hand.cards[1].rank) throw new GameError("Yalnızca aynı ranktaki kartlar ayrılabilir");
  if (player.hands.length >= CAPACITY) throw new GameError(`En fazla ${CAPACITY} el ayrılabilir`);
  if (player.chips < hand.stake) throw new GameError("Yetersiz fiş");
  const moved: Hand = {
    cards: [hand.cards.pop() as Card],
    stake: hand.stake,
    status: "active",
    doubled: false,
    fromSplit: true,
  };
  hand.fromSplit = true;
  player.chips -= hand.stake;
  player.hands.splice(index + 1, 0, moved);
  hand.cards.push(drawCard(table));
  moved.cards.push(drawCard(table));
  for (const splitHand of [hand, moved]) {
    if (splitRank === "A" || handValue(splitHand.cards) === 21) splitHand.status = "stand";
  }
  pushLog(table, `${player.name} kartları ayırdı`);
  advance(table, player, now);
}

function playDealer(table: Table): void {
  while (true) {
    const total = handValue(table.dealer.cards);
    if (total < 17) {
      table.dealer.cards.push(drawCard(table));
      continue;
    }
    if (total === 17 && table.settings.dealerHitsSoft17 && isSoft(table.dealer.cards)) {
      table.dealer.cards.push(drawCard(table));
      continue;
    }
    break;
  }
}

function settle(table: Table, now: number, dealerBlackjack: boolean): void {
  if (table.phase === "settled" || table.phase === "over") return;
  table.dealer.revealed = true;
  if (!dealerBlackjack && hasLiveStandHand(table)) playDealer(table);
  const dealerTotal = handValue(table.dealer.cards);
  const dealerBust = dealerTotal > 21;
  for (const player of table.players) {
    player.activeHand = null;
    player.insurancePayout = dealerBlackjack ? (player.insurance ?? 0) * 3 : 0;
    player.chips += player.insurancePayout;
    for (const hand of player.hands) {
      const total = handValue(hand.cards);
      let result: HandResult;
      let payout: number;
      if (dealerBlackjack) {
        if (hand.status === "blackjack") {
          result = "push";
          payout = hand.stake;
        } else {
          result = "lose";
          payout = 0;
        }
      } else if (hand.status === "bust") {
        result = "lose";
        payout = 0;
      } else if (dealerBust) {
        result = "win";
        payout = hand.status === "blackjack" ? hand.stake + Math.floor(hand.stake * 1.5) : hand.stake * 2;
      } else if (hand.status === "blackjack") {
        result = "win";
        payout = hand.stake + Math.floor(hand.stake * 1.5);
      } else if (total > dealerTotal) {
        result = "win";
        payout = hand.stake * 2;
      } else if (total < dealerTotal) {
        result = "lose";
        payout = 0;
      } else {
        result = "push";
        payout = hand.stake;
      }
      hand.result = result;
      hand.payout = payout;
      player.chips += payout;
    }
  }
  table.phase = "settled";
  table.deadline = now + SETTLE_MS;
  pushLog(table, dealerBlackjack ? "Krupiye blackjack yaptı" : dealerBust ? "Krupiye battı" : "El tamamlandı");
}

function nextRoundInternal(table: Table, now: number): void {
  for (const player of table.players) {
    player.hands = [];
    player.activeHand = null;
    player.bet = 0;
    player.insurance = null;
    player.insurancePayout = 0;
  }
  table.dealer = { cards: [], revealed: false };
  table.phase = "betting";
  table.deadline = now + BET_MS;
  delete table.winner;
  pushLog(table, "Yeni el için bahisler açıldı");
}

export function nextRound(table: Table, actorId: string, now: number): void {
  requirePlayer(table, actorId);
  if (table.phase !== "settled") throw new GameError("El henüz bitmedi");
  nextRoundInternal(table, now);
}

export function rebuy(table: Table, playerId: string, _now: number): void {
  if (table.phase !== "betting") throw new GameError("Bahis fazında değil");
  const player = requirePlayer(table, playerId);
  if (player.chips >= table.settings.minBet) throw new GameError("Fiş almak için yeterli fişiniz var");
  player.chips = table.settings.startingChips;
  pushLog(table, `${player.name} fiş aldı`);
}

export function chat(table: Table, playerId: string, text: string): void {
  const player = requirePlayer(table, playerId);
  if (typeof text !== "string") throw new GameError("Geçersiz mesaj");
  const message = text.trim();
  if (message.length === 0 || message.length > CHAT_LIMIT) throw new GameError("Mesaj 1-200 karakter olmalı");
  pushLog(table, message, player.id, true);
}

export function restart(table: Table, actorId: string, now: number, randomInt: RandomInt = defaultRandomInt): void {
  requirePlayer(table, actorId);
  if (table.players.length < 2) throw new GameError("En az 2 oyuncu gerekli");
  beginSession(table, now, randomInt);
  pushLog(table, "Oyun yeniden başlatıldı");
}

export function toLobby(table: Table, actorId: string, _now: number): void {
  requirePlayer(table, actorId);
  for (const player of table.players) {
    player.chips = table.settings.startingChips;
    player.bet = 0;
    player.hands = [];
    player.activeHand = null;
    player.insurance = null;
    player.insurancePayout = 0;
  }
  table.dealer = { cards: [], revealed: false };
  table.shoe = [];
  table.round = 0;
  table.phase = "lobby";
  table.deadline = null;
  delete table.winner;
  pushLog(table, "Masa lobisine dönüldü");
}

export function endGame(table: Table, actorId: string, _now: number): void {
  requirePlayer(table, actorId);
  if (!isGamePhase(table)) throw new GameError("Oyun fazında değil");
  finishOver(table);
  pushLog(table, "Oyun sona erdi");
}

export function attach(table: Table, playerId: string, socketId: string, _now: number): void {
  const player = requirePlayer(table, playerId);
  if (typeof socketId !== "string" || socketId.length === 0) throw new GameError("Geçersiz bağlantı");
  player.socketId = socketId;
  player.connected = true;
  player.disconnectedAt = null;
}

export function detach(table: Table, playerId: string, socketId: string, now: number): void {
  const player = table.players.find((candidate) => candidate.id === playerId);
  if (!player) return;
  if (player.socketId !== socketId) return;
  player.socketId = null;
  player.connected = false;
  player.disconnectedAt = now;
}

export function tick(table: Table, now: number): boolean {
  let changed = false;
  const stale = table.players.filter(
    (player) => !player.connected && player.disconnectedAt !== null && now - player.disconnectedAt >= GRACE_MS,
  );
  for (const player of stale) {
    if (dropPlayer(table, player.id, now, "bağlantı zaman aşımına uğradı")) changed = true;
  }
  if (table.deadline === null || now < table.deadline) return changed;
  switch (table.phase) {
    case "betting": {
      for (const player of table.players) {
        if (player.chips < table.settings.minBet) {
          player.chips = table.settings.startingChips;
          pushLog(table, `${player.name} fiş aldı`);
        }
        if (player.bet < table.settings.minBet) player.bet = table.settings.minBet;
      }
      if (table.players.length >= 2) dealInternal(table, now, defaultRandomInt);
      else finishOver(table);
      changed = true;
      break;
    }
    case "insurance": {
      for (const player of table.players) if (player.insurance === null) player.insurance = 0;
      resolveInsurance(table, now);
      changed = true;
      break;
    }
    case "playing": {
      for (const player of table.players) {
        for (const hand of player.hands) if (hand.status === "active") hand.status = "stand";
        player.activeHand = null;
      }
      settle(table, now, false);
      changed = true;
      break;
    }
    case "settled": {
      nextRoundInternal(table, now);
      changed = true;
      break;
    }
    default:
      break;
  }
  return changed;
}
