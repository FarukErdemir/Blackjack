import { randomInt as cryptoRandomInt } from "node:crypto";
import type { Card, GameSettings, Hand, HandResult, LogEntry, Player, PowerCardId, Table } from "shared";
import {
  BET_MS,
  GRACE_MS,
  INSURANCE_MS,
  PLAY_MS,
  RESHUFFLE_BELOW,
  SETTLE_MS,
  POWER_BLACKJACK_POINTS,
  POWER_DECK_COST,
  POWER_WIN_POINTS,
  cardLabel,
  createShoe,
  createPowerDeck,
  findPowerCard,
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

function formatFinalHand(cards: Card[]): string {
  return `${cards.map(cardLabel).join(", ")} · ${handValue(cards)}`;
}

function formatHandStatus(hand: Hand): string {
  if (hand.status === "blackjack") return "blackjack";
  if (hand.status === "bust") return "battı";
  return "durdu";
}

function formatHandNet(hand: Hand): string {
  if (hand.result === "push") return "berabere · 0 fiş";
  const net = (hand.payout ?? 0) - hand.stake;
  if (net > 0) return `kazandı · +${net} fiş`;
  if (net < 0) return `kaybetti · ${net} fiş`;
  return "0 fiş";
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

function hasLiveHand(table: Table): boolean {
  return table.players.some((player) =>
    player.hands.some((hand) => hand.status === "stand" || hand.status === "blackjack"),
  );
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
  for (const player of table.players) {
    player.activeHand = null;
    player.powerPrompt = null;
    player.seesDealer = false;
    player.seesDeck = false;
  }
}

function beginSession(table: Table, now: number, randomInt: RandomInt): void {
  for (const player of table.players) {
    player.chips = table.settings.startingChips;
    player.bet = 0;
    player.ready = false;
    player.hands = [];
    player.activeHand = null;
    player.insurance = null;
    player.insurancePayout = 0;
    player.powerPoints = 0;
    player.powerCards = [];
    player.powerUsed = null;
    player.powerPrompt = null;
    player.powerNet = 0;
    player.seesDealer = false;
    player.seesDeck = false;
    player.betStealHand = null;
  }
  table.dealer = { cards: [], revealed: false };
  delete table.turnOrder;
  delete table.betStealLedger;
  table.shoe = shuffledShoe(randomInt);
  table.powerDeck =
    table.settings.mode === "power" && table.settings.powerMode === "deck"
      ? createPowerDeck(randomInt)
      : [];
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
    powerDeck: [],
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
    ready: false,
    hands: [],
    activeHand: null,
    insurance: null,
    insurancePayout: 0,
    connected: socketId !== null,
    powerPoints: 0,
    powerCards: [],
    powerUsed: null,
    powerPrompt: null,
    powerNet: 0,
    tokenHash: input.tokenHash,
    seesDealer: false,
    seesDeck: false,
    betStealHand: null,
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
  } else if (table.phase === "playing") {
    if (allHandsDone(table)) settle(table, now, false);
    else if (table.players.every((candidate) => candidate.activeHand === null)) beginTurn(table, null, now);
  }
  return true;
}

export function removePlayer(table: Table, playerId: string, now: number): void {
  requirePlayer(table, playerId);
  dropPlayer(table, playerId, now, "masadan ayrıldı");
}

function requireStartablePlayers(table: Table): void {
  if (table.players.length < 2) throw new GameError("En az 2 oyuncu gerekli");
  if (table.players.some((player) => !player.connected)) throw new GameError("Tüm oyuncular bağlı olmalı");
}

export function start(table: Table, actorId: string, now: number, randomInt: RandomInt = defaultRandomInt): void {
  requirePlayer(table, actorId);
  if (table.phase !== "lobby") throw new GameError("Oyun zaten başladı");
  requireStartablePlayers(table);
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
  player.ready = false;
}

export function setReady(
  table: Table,
  playerId: string,
  ready: boolean,
  now: number,
  randomInt: RandomInt = defaultRandomInt,
): void {
  if (table.phase !== "betting") throw new GameError("Bahis fazında değil");
  const player = requirePlayer(table, playerId);
  if (typeof ready !== "boolean") throw new GameError("Geçersiz hazır durumu");
  if (ready) {
    if (player.bet < table.settings.minBet) throw new GameError("Önce minimum bahsi koyun");
    if (player.bet > player.chips) throw new GameError("Yetersiz fiş");
    if (player.bet > table.settings.maxBet) throw new GameError("Bahis üst sınırı aşıldı");
  }
  player.ready = ready;
  if (ready && table.players.length >= 2 && table.players.every((candidate) => candidate.ready)) {
    dealInternal(table, now, randomInt);
  }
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
    player.ready = false;
    player.hands = [{ cards: [], stake, status: "active", doubled: false, fromSplit: false }];
    player.activeHand = null;
    player.insurance = null;
    player.insurancePayout = 0;
    player.powerUsed = null;
    player.powerPrompt = null;
    player.powerNet = 0;
    player.seesDealer = false;
    player.seesDeck = false;
    player.betStealHand = null;
  }
  const offset = turnStartIndex(table);
  const dealOrder = table.players.map((_, index) => table.players[(index + offset) % table.players.length]);
  table.turnOrder = dealOrder.map((player) => player.id);
  table.betStealLedger = [];
  for (let pass = 0; pass < 2; pass++) {
    for (const player of dealOrder) player.hands[0].cards.push(drawCard(table));
  }
  table.dealer.cards.push(drawCard(table));
  table.dealer.cards.push(drawCard(table));
  for (const player of table.players) {
    const hand = player.hands[0];
    if (!hand.fromSplit && isBlackjack(hand.cards)) hand.status = "blackjack";
    player.activeHand = null;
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
  if (table.players.length < 2) throw new GameError("En az 2 oyuncu gerekli");
  if (!table.players.every((player) => player.ready)) throw new GameError("Tüm oyuncular hazır olmalı");
  dealInternal(table, now, randomInt);
}

function activeHandIndex(player: Player): number {
  return player.hands.findIndex((hand) => hand.status === "active");
}

function nextActiveOpponent(table: Table, playerId: string): Player | undefined {
  const count = table.players.length;
  const from = table.players.findIndex((player) => player.id === playerId);
  if (from < 0) return undefined;
  for (let step = 1; step < count; step++) {
    const candidate = table.players[(from + step) % count];
    if (activeHandIndex(candidate) >= 0) return candidate;
  }
  return undefined;
}

function offerTransfer(table: Table, player: Player): boolean {
  if (table.settings.mode !== "power") return false;
  if (player.powerUsed !== null || player.powerPrompt !== null) return false;
  if (!player.powerCards.includes("transfer")) return false;
  if (nextActiveOpponent(table, player.id) === undefined) return false;
  player.powerPrompt = "transfer";
  return true;
}

function offerEqualizer(table: Table, player: Player): boolean {
  if (table.settings.mode !== "power") return false;
  if (player.powerUsed !== null || player.powerPrompt !== null) return false;
  if (!player.powerCards.includes("equalizer")) return false;
  player.powerPrompt = "equalizer";
  return true;
}

/** Güç modunda ilk sıra her elde bir oyuncu kayar; klasik modda sıra sabittir. */
function turnStartIndex(table: Table): number {
  if (table.settings.mode !== "power" || table.players.length === 0) return 0;
  return (table.round - 1) % table.players.length;
}

/** Dağıtımda kilitlenen sırayı izler; oyuncu ayrılsa bile yarım kalan elin sırası kaymaz. */
function beginTurn(table: Table, afterId: string | null, now: number): void {
  for (const player of table.players) player.activeHand = null;
  const order = table.turnOrder && table.turnOrder.length > 0
    ? table.turnOrder
    : table.players.map((player) => player.id);
  if (order.length === 0) {
    settle(table, now, false);
    return;
  }
  const afterIndex = afterId === null ? -1 : order.indexOf(afterId);
  let index = (afterIndex + 1) % order.length;
  for (let step = 0; step < order.length; step++) {
    const candidate = table.players.find((player) => player.id === order[index]);
    index = (index + 1) % order.length;
    if (!candidate) continue;
    const active = activeHandIndex(candidate);
    if (active < 0) continue;
    const hand = candidate.hands[active];
    if (handValue(hand.cards) > 21) {
      // Kart Aktarımı ile hedefe giden el sırası gelince savunma hakkını burada sorar.
      if (candidate.powerUsed === "equalizer") {
        hand.status = "stand";
        pushLog(table, `${candidate.name} Eşitleme sayesinde batmadı`);
        continue;
      }
      if (offerEqualizer(table, candidate) || offerTransfer(table, candidate)) {
        candidate.activeHand = active;
        return;
      }
      hand.status = "bust";
      continue;
    }
    candidate.activeHand = active;
    return;
  }
  settle(table, now, false);
}

function enterPlaying(table: Table, now: number): void {
  table.phase = "playing";
  table.deadline = now + PLAY_MS;
  beginTurn(table, null, now);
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
  if (player.powerPrompt !== null) throw new GameError("Güç kartı kararı bekleniyor");
  if (player.activeHand === null) {
    throw new GameError(activeHandIndex(player) >= 0 ? "Sıra sende değil" : "Aktif el yok");
  }
  const index = player.activeHand;
  const hand = player.hands[index];
  if (!hand || hand.status !== "active") throw new GameError("Aktif el yok");
  return { player, hand, index };
}

function advance(table: Table, player: Player, now: number): void {
  const next = activeHandIndex(player);
  if (next >= 0) {
    player.activeHand = next;
    return;
  }
  beginTurn(table, player.id, now);
}

function handleBust(table: Table, player: Player, hand: Hand, total: number, now: number): boolean {
  if (total <= 21) return false;
  if (player.powerUsed === "equalizer") {
    hand.status = "stand";
    pushLog(table, `${player.name} Eşitleme sayesinde batmadı`);
    advance(table, player, now);
    return true;
  }
  if (offerEqualizer(table, player)) return true;
  if (offerTransfer(table, player)) return true;
  hand.status = "bust";
  advance(table, player, now);
  return true;
}

export function hit(table: Table, playerId: string, now: number): void {
  const { player, hand } = requireActiveHand(table, playerId);
  hand.cards.push(drawCard(table));
  const total = handValue(hand.cards);
  if (handleBust(table, player, hand, total, now)) return;
  if (total === 21) hand.status = "stand";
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
  const total = handValue(hand.cards);
  if (handleBust(table, player, hand, total, now)) return;
  hand.status = "stand";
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

function evaluateHand(player: Player, hand: Hand, dealerBlackjack: boolean, dealerBust: boolean, dealerTotal: number): { result: HandResult; payout: number } {
  if (hand.status === "bust") return { result: "lose", payout: 0 };
  if (player.powerUsed === "equalizer") {
    // Eşitleme: batmayan el, krupiyenin toplamından bağımsız olarak kazanır.
    return { result: "win", payout: hand.status === "blackjack" ? hand.stake + Math.floor(hand.stake * 1.5) : hand.stake * 2 };
  }
  if (dealerBlackjack) {
    if (hand.status === "blackjack") return { result: "push", payout: hand.stake };
    return { result: "lose", payout: 0 };
  }
  if (dealerBust) return { result: "win", payout: hand.status === "blackjack" ? hand.stake + Math.floor(hand.stake * 1.5) : hand.stake * 2 };
  if (hand.status === "blackjack") return { result: "win", payout: hand.stake + Math.floor(hand.stake * 1.5) };
  const total = handValue(hand.cards);
  if (total > dealerTotal) return { result: "win", payout: hand.stake * 2 };
  if (total < dealerTotal) return { result: "lose", payout: 0 };
  return { result: "push", payout: hand.stake };
}

function betStealLedger(table: Table): NonNullable<Table["betStealLedger"]> {
  if (!table.betStealLedger) table.betStealLedger = [];
  return table.betStealLedger;
}

function moveBetStealChips(table: Table, from: Player, to: Player, requested: number): number {
  const amount = Math.min(requested, Math.max(0, from.chips));
  if (amount <= 0) return 0;
  from.chips -= amount;
  to.chips += amount;
  from.powerNet -= amount;
  to.powerNet += amount;
  betStealLedger(table).push({ from: from.id, to: to.id, amount });
  return amount;
}

function reverseBetSteal(table: Table): void {
  const ledger = table.betStealLedger ?? [];
  for (let index = ledger.length - 1; index >= 0; index--) {
    const entry = ledger[index];
    const from = table.players.find((candidate) => candidate.id === entry.from);
    const to = table.players.find((candidate) => candidate.id === entry.to);
    if (!from || !to) continue;
    from.chips += entry.amount;
    to.chips -= entry.amount;
  }
  table.betStealLedger = [];
}

function applyBetSteal(table: Table, player: Player, rescored = false): void {
  const hand = player.betStealHand === null ? undefined : player.hands[player.betStealHand];
  if (!hand || !hand.result || hand.result === "push") return;
  const amount = hand.stake;
  if (amount <= 0) return;
  const opponents = table.players.filter((candidate) => candidate.id !== player.id);
  if (opponents.length === 0) return;
  if (hand.result === "win") {
    let total = 0;
    for (const opponent of opponents) {
      total += moveBetStealChips(table, opponent, player, amount);
    }
    const full = total === amount * opponents.length;
    pushLog(
      table,
      full
        ? rescored
          ? `${player.name} Bahis Hırsızı etkisi yeniden hesaplandı: her rakipten ${amount} fiş kazandı`
          : `${player.name} Bahis Hırsızı ile her rakipten ${amount} fiş çaldı`
        : rescored
          ? `${player.name} Bahis Hırsızı etkisi yeniden hesaplandı: rakiplerden toplam ${total} fiş kazandı`
          : `${player.name} Bahis Hırsızı ile rakiplerden toplam ${total} fiş çaldı`,
    );
  } else {
    let total = 0;
    for (const opponent of opponents) {
      total += moveBetStealChips(table, player, opponent, amount);
    }
    const full = total === amount * opponents.length;
    pushLog(
      table,
      full
        ? rescored
          ? `${player.name} Bahis Hırsızı etkisi yeniden hesaplandı: her rakibe ${amount} fiş ödedi`
          : `${player.name} Bahis Hırsızı yüzünden her rakibe ${amount} fiş ödedi`
        : rescored
          ? `${player.name} Bahis Hırsızı etkisi yeniden hesaplandı: rakiplere toplam ${total} fiş ödedi`
          : `${player.name} Bahis Hırsızı yüzünden rakiplere toplam ${total} fiş ödedi`,
    );
  }
}

function logFinalHands(table: Table): void {
  for (const player of table.players) {
    player.hands.forEach((hand, index) => {
      const label = player.hands.length > 1 ? ` (${index + 1}. el)` : "";
      pushLog(
        table,
        `${player.name}${label}: ${formatFinalHand(hand.cards)} · ${formatHandStatus(hand)} · ${formatHandNet(hand)}`,
      );
    });
  }
}

function settle(table: Table, now: number, dealerBlackjack: boolean): void {
  if (table.phase === "settled" || table.phase === "over") return;
  table.dealer.revealed = true;
  const dealerFrozen = table.players.some((player) => player.powerUsed === "freeze");
  if (!dealerBlackjack && !dealerFrozen && hasLiveHand(table)) playDealer(table);
  const dealerTotal = handValue(table.dealer.cards);
  const dealerBust = dealerTotal > 21;
  for (const player of table.players) {
    if (player.powerPrompt !== null) {
      const pending = player.activeHand !== null ? player.hands[player.activeHand] : undefined;
      if (pending && pending.status === "active") pending.status = "bust";
      player.powerPrompt = null;
    }
    player.activeHand = null;
    player.insurancePayout = dealerBlackjack ? (player.insurance ?? 0) * 3 : 0;
    player.chips += player.insurancePayout;
    for (const hand of player.hands) {
      const { result, payout } = evaluateHand(player, hand, dealerBlackjack, dealerBust, dealerTotal);
      hand.result = result;
      hand.payout = payout;
      player.chips += payout;
      if (table.settings.mode === "power" && result === "win") {
        player.powerPoints += hand.status === "blackjack" ? POWER_BLACKJACK_POINTS : POWER_WIN_POINTS;
      }
    }
  }
  table.betStealLedger = [];
  for (const player of table.players) {
    if (player.powerUsed === "betsteal") applyBetSteal(table, player);
  }
  table.phase = "settled";
  table.deadline = now + SETTLE_MS;
  pushLog(table, dealerBlackjack ? "Krupiye blackjack yaptı" : dealerBust ? "Krupiye battı" : "El tamamlandı");
  pushLog(
    table,
    `Krupiye: ${formatFinalHand(table.dealer.cards)} · ${dealerBlackjack ? "blackjack" : dealerBust ? "battı" : "durdu"}`,
  );
  logFinalHands(table);
}

function applySettledShuffle(table: Table, randomInt: RandomInt): void {
  const entries = table.players.flatMap((player) =>
    player.hands.map((hand) => ({
      player,
      hand,
      status: hand.status,
      result: hand.result,
      payout: hand.payout ?? 0,
      count: hand.cards.length,
    })),
  );
  reverseBetSteal(table);
  for (const player of table.players) player.powerNet = 0;
  const cards = entries.flatMap((entry) => entry.hand.cards);
  for (let index = cards.length - 1; index > 0; index--) {
    const swap = randomInt(index + 1);
    const card = cards[index]!;
    cards[index] = cards[swap]!;
    cards[swap] = card;
  }
  let offset = 0;
  for (const entry of entries) {
    const dealt = cards.slice(offset, offset + entry.count);
    offset += entry.count;
    const { player, hand } = entry;
    hand.cards = dealt;
    const total = handValue(dealt);
    if (total > 21) hand.status = player.powerUsed === "equalizer" ? "stand" : "bust";
    else if (total === 21 && dealt.length === 2 && !hand.fromSplit) hand.status = "blackjack";
    else hand.status = "stand";
  }
  const dealerFrozen = table.players.some((player) => player.powerUsed === "freeze");
  const dealerBlackjack = dealerHasBlackjack(table);
  if (!dealerBlackjack && !dealerFrozen && hasLiveHand(table)) playDealer(table);
  const dealerTotal = handValue(table.dealer.cards);
  const dealerBust = dealerTotal > 21;
  for (const entry of entries) {
    const { player, hand } = entry;
    const { result, payout } = evaluateHand(player, hand, dealerBlackjack, dealerBust, dealerTotal);
    player.chips += payout - entry.payout;
    const oldPoints =
      table.settings.mode === "power" && entry.result === "win"
        ? entry.status === "blackjack"
          ? POWER_BLACKJACK_POINTS
          : POWER_WIN_POINTS
        : 0;
    const newPoints =
      table.settings.mode === "power" && result === "win"
        ? hand.status === "blackjack"
          ? POWER_BLACKJACK_POINTS
          : POWER_WIN_POINTS
        : 0;
    player.powerPoints = Math.max(0, player.powerPoints + newPoints - oldPoints);
    hand.result = result;
    hand.payout = payout;
  }
  for (const player of table.players) {
    if (player.powerUsed === "betsteal") applyBetSteal(table, player, true);
  }
  pushLog(table, `Krupiye: ${formatFinalHand(table.dealer.cards)} · ${dealerBlackjack ? "blackjack" : dealerBust ? "battı" : "durdu"}`);
  logFinalHands(table);
}

function nextRoundInternal(table: Table, now: number): void {
  for (const player of table.players) {
    player.hands = [];
    player.activeHand = null;
    player.bet = 0;
    player.ready = false;
    player.insurance = null;
    player.insurancePayout = 0;
    player.powerUsed = null;
    player.powerPrompt = null;
    player.powerNet = 0;
    player.seesDealer = false;
    player.seesDeck = false;
    player.betStealHand = null;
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

function requirePowerMode(table: Table): void {
  if (table.settings.mode !== "power") throw new GameError("Bu masada güç kartları kapalı");
}

export function buyPower(
  table: Table,
  playerId: string,
  cardId: string | null,
  _now: number,
  randomInt: RandomInt = defaultRandomInt,
): void {
  requirePowerMode(table);
  if (table.phase !== "betting") throw new GameError("Güç kartı yalnızca bahis turunda alınır");
  const player = requirePlayer(table, playerId);
  if (table.settings.powerMode === "deck") {
    if (player.powerPoints < POWER_DECK_COST) throw new GameError("Yeterli güç puanın yok");
    if (table.powerDeck.length === 0) table.powerDeck = createPowerDeck(randomInt);
    const drawnId = table.powerDeck.pop();
    const drawn = drawnId ? findPowerCard(drawnId) : undefined;
    if (!drawn) throw new GameError("Bilinmeyen güç kartı");
    player.powerPoints -= POWER_DECK_COST;
    player.powerCards.push(drawn.id);
    pushLog(table, `${player.name} desteden ${drawn.name} güç kartı çekti`);
    return;
  }
  const card = typeof cardId === "string" ? findPowerCard(cardId) : undefined;
  if (!card) throw new GameError("Bilinmeyen güç kartı");
  if (player.powerPoints < card.cost) throw new GameError("Yeterli güç puanın yok");
  player.powerPoints -= card.cost;
  player.powerCards.push(card.id);
  pushLog(table, `${player.name} ${card.name} güç kartı aldı`);
}

export function usePower(
  table: Table,
  playerId: string,
  cardId: string,
  now: number,
  targetPlayerId?: string,
  targetHandIndex?: number,
  targetCardIndex?: number,
  randomInt: RandomInt = defaultRandomInt,
): void {
  requirePowerMode(table);
  if (cardId === "shuffle") {
    const player = requirePlayer(table, playerId);
    const card = findPowerCard(cardId);
    if (!card) throw new GameError("Bilinmeyen güç kartı");
    if (table.phase !== "settled") throw new GameError("Kart Karıştırma yalnızca el sonuçlandıktan sonra kullanılır");
    if (player.powerUsed !== null) throw new GameError("Bu tur zaten bir güç kartı kullandın");
    const index = player.powerCards.indexOf(card.id);
    if (index < 0) throw new GameError("Bu güç kartı envanterinde yok");
    player.powerCards.splice(index, 1);
    player.powerUsed = card.id;
    player.powerPrompt = null;
    pushLog(table, `${player.name} ${card.name} güç kartıyla herkesin elini karıştırdı`);
    applySettledShuffle(table, randomInt);
    return;
  }
  if (table.phase !== "playing") throw new GameError("Güç kartı yalnızca oyun sırasında kullanılır");
  const player = requirePlayer(table, playerId);
  const activeHand = player.activeHand;
  if (activeHand === null || player.hands[activeHand]?.status !== "active") throw new GameError("Aktif elin yok");
  if (player.powerUsed !== null) throw new GameError("Bu tur zaten bir güç kartı kullandın");
  const card = findPowerCard(cardId);
  if (!card) throw new GameError("Bilinmeyen güç kartı");
  if (player.powerPrompt !== null && card.id !== player.powerPrompt) {
    throw new GameError("Güç kartı kararı bekleniyor");
  }
  if (card.id === "transfer" && player.powerPrompt !== "transfer") {
    throw new GameError("Kart yalnızca patlama anında kullanılır");
  }
  const index = player.powerCards.indexOf(card.id);
  if (index < 0) throw new GameError("Bu güç kartı envanterinde yok");
  if (card.id === "transfer") {
    const target = nextActiveOpponent(table, player.id);
    if (!target) throw new GameError("Aktarılacak rakip yok");
    const targetHand = target.hands[activeHandIndex(target)];
    const hand = player.hands[activeHand];
    if (!hand || !targetHand) throw new GameError("Aktarılacak kart yok");
    const movedCard = hand.cards[hand.cards.length - 1];
    if (!movedCard) throw new GameError("Aktarılacak kart yok");
    hand.cards.pop();
    targetHand.cards.push(movedCard);
    const targetTotal = handValue(targetHand.cards);
    // Hedef henüz sırada değil: 21'i geçen el active kalır, savunma sırası gelince beginTurn'de sorulur.
    if (targetTotal === 21) targetHand.status = "stand";
    player.powerPrompt = null;
    player.powerCards.splice(index, 1);
    player.powerUsed = card.id;
    pushLog(table, `${player.name}, ${card.name} güç kartıyla son çekilen kartı ${target.name} oyuncusuna aktardı`);
    if (hand.doubled || handValue(hand.cards) === 21) {
      hand.status = "stand";
      advance(table, player, now);
    }
    return;
  }
  if (card.id === "equalizer" && player.powerPrompt === "equalizer") {
    const hand = player.hands[activeHand];
    if (!hand) throw new GameError("Aktif el yok");
    player.powerPrompt = null;
    hand.status = "stand";
    player.powerCards.splice(index, 1);
    player.powerUsed = card.id;
    pushLog(table, `${player.name} ${card.name} güç kartıyla batmaktan kurtuldu`);
    advance(table, player, now);
    return;
  }
  let stealTarget: Player | undefined;
  let stolenHand: Hand | undefined;
  let stolenCard: Card | undefined;
  let stolenCardIndex: number | undefined;
  if (card.id === "steal") {
    if (typeof targetPlayerId !== "string" || targetPlayerId.length === 0) {
      throw new GameError("Hedef oyuncu seçilmedi");
    }
    if (targetPlayerId === playerId) throw new GameError("Kendinden kart çalamazsın");
    const target = table.players.find((candidate) => candidate.id === targetPlayerId);
    if (!target) throw new GameError("Hedef oyuncu bulunamadı");
    if (targetHandIndex === undefined) throw new GameError("Hedef el seçilmedi");
    if (targetCardIndex === undefined) throw new GameError("Çalınacak kart seçilmedi");
    const targetHand = target.hands[targetHandIndex];
    if (!targetHand) throw new GameError("Hedef el bulunamadı");
    const targetCard = targetHand.cards[targetCardIndex];
    if (!targetCard) throw new GameError("Hedefte bu kart yok");
    stealTarget = target;
    stolenHand = targetHand;
    stolenCard = targetCard;
    stolenCardIndex = targetCardIndex;
  }
  if (card.id === "peek") player.seesDealer = true;
  if (card.id === "deckpeek") player.seesDeck = true;
  if (card.id === "betsteal") player.betStealHand = activeHand;
  player.powerCards.splice(index, 1);
  if (stealTarget && stolenHand && stolenCard && stolenCardIndex !== undefined) {
    const hand = player.hands[activeHand];
    if (!hand) throw new GameError("Aktif el yok");
    stolenHand.cards.splice(stolenCardIndex, 1);
    const stolenTotal = handValue(stolenHand.cards);
    if (stolenTotal > 21) stolenHand.status = "bust";
    else if (stolenHand.status === "bust" || stolenHand.status === "blackjack") stolenHand.status = "stand";
    else if (stolenHand.status === "active" && stolenTotal === 21) stolenHand.status = "stand";
    hand.cards.push(stolenCard);
    const total = handValue(hand.cards);
    if (total > 21) hand.status = "bust";
    else if (total === 21) hand.status = "stand";
    player.powerUsed = card.id;
    pushLog(table, `${player.name}, ${stealTarget.name} oyuncusunun elinden ${cardLabel(stolenCard)} çaldı`);
    if (hand.status !== "active") advance(table, player, now);
    return;
  } else if (card.id === "deckpeek") {
    pushLog(table, `${player.name} destenin sıradaki kartlarına baktı`);
  } else if (card.id === "peek") {
    pushLog(table, `${player.name} krupiyenin kapalı kartına baktı`);
  } else {
    pushLog(table, `${player.name} ${card.name} güç kartını kullandı`);
  }
  player.powerUsed = card.id;
}

export function declinePower(table: Table, playerId: string, now: number): void {
  if (table.phase !== "playing") throw new GameError("Oyun fazında değil");
  const player = requirePlayer(table, playerId);
  const prompt = player.powerPrompt;
  if (prompt !== "transfer" && prompt !== "equalizer") throw new GameError("Güç kartı kararı yok");
  const hand = player.activeHand !== null ? player.hands[player.activeHand] : undefined;
  if (!hand || hand.status !== "active") throw new GameError("Aktif el yok");
  player.powerPrompt = null;
  if (prompt === "equalizer" && offerTransfer(table, player)) return;
  hand.status = "bust";
  pushLog(table, `${player.name} güç kartını kullanmadı`);
  advance(table, player, now);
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
  if (table.phase === "lobby") {
    requireStartablePlayers(table);
  } else if (table.players.length < 2) {
    throw new GameError("En az 2 oyuncu gerekli");
  }
  beginSession(table, now, randomInt);
  pushLog(table, "Oyun yeniden başlatıldı");
}

export function toLobby(table: Table, actorId: string, _now: number): void {
  requirePlayer(table, actorId);
  for (const player of table.players) {
    player.chips = table.settings.startingChips;
    player.bet = 0;
    player.ready = false;
    player.hands = [];
    player.activeHand = null;
    player.insurance = null;
    player.insurancePayout = 0;
    player.powerPoints = 0;
    player.powerCards = [];
    player.powerUsed = null;
    player.powerPrompt = null;
    player.powerNet = 0;
    player.seesDealer = false;
    player.seesDeck = false;
    player.betStealHand = null;
  }
  table.dealer = { cards: [], revealed: false };
  table.shoe = [];
  table.powerDeck = [];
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
        if (player.powerPrompt !== null) {
          const pending = player.activeHand !== null ? player.hands[player.activeHand] : undefined;
          if (pending && pending.status === "active") pending.status = "bust";
          player.powerPrompt = null;
        }
        for (const hand of player.hands) {
          if (hand.status !== "active") continue;
          hand.status = handValue(hand.cards) > 21 ? "bust" : "stand";
        }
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
