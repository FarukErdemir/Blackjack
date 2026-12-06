import assert from "node:assert/strict";
import test from "node:test";
import type { Card, GameSettings, Player, Rank, Suit, Table } from "shared";
import {
  BET_MS,
  GRACE_MS,
  INSURANCE_MS,
  PLAY_MS,
  SETTLE_MS,
  SHOE_SIZE,
  createShoe,
  handValue,
  isBlackjack,
  toClient,
} from "shared";
import type { RandomInt } from "../src/game";
import {
  CAPACITY,
  COLORS,
  GameError,
  addPlayer,
  attach,
  chat,
  createTable,
  deal,
  detach,
  double,
  endGame,
  hit,
  insurance,
  kick,
  nextRound,
  rebuy,
  removePlayer,
  restart,
  setBet,
  split,
  stand,
  start,
  tick,
  toLobby,
  updateSettings,
} from "../src/game";

const NOW = 1_700_000_000_000;

function c(rank: Rank, suit: Suit = "s"): Card {
  return { rank, suit };
}

function seeded(seed = 1): RandomInt {
  let state = seed >>> 0;
  return (max) => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    const fraction = ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    return Math.floor(fraction * max);
  };
}

function makeTable(settings: Partial<GameSettings> = {}): Table {
  return createTable("TST123", settings);
}

function seat(table: Table, id: string, name = id, socketId: string | null = `sock-${id}`): Player {
  return addPlayer(table, { id, name, tokenHash: `hash-${id}`, socketId });
}

function seatTwo(table: Table): [Player, Player] {
  return [seat(table, "p1"), seat(table, "p2")];
}

// Places known cards on top of the draw pile (draw uses pop), padded so no reshuffle happens.
function stack(table: Table, drawOrder: Card[], size = 80): void {
  assert.ok(drawOrder.length <= size, "draw order must fit in the shoe");
  const pad: Card[] = [];
  for (let index = 0; index < size - drawOrder.length; index++) pad.push(c("2"));
  table.shoe = pad.concat(drawOrder.slice().reverse());
}

function startAndDeal(table: Table, drawOrder: Card[], bets?: number[]): void {
  start(table, table.players[0].id, NOW, seeded(1));
  const amounts = bets ?? table.players.map(() => table.settings.minBet);
  table.players.forEach((player, index) => setBet(table, player.id, amounts[index]));
  stack(table, drawOrder);
  deal(table, table.players[0].id, NOW, seeded(2));
}

function total(table: Table, playerIndex: number, handIndex = 0): number {
  return handValue(table.players[playerIndex].hands[handIndex].cards);
}

test("ayakkabı 6 destedir ve 78 altına düşünce yeniden karılır", () => {
  const table = makeTable();
  seatTwo(table);
  start(table, "p1", NOW, seeded(3));
  assert.equal(table.shoe.length, SHOE_SIZE);
  const counts = new Map<string, number>();
  for (const card of table.shoe) {
    const key = `${card.rank}${card.suit}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  assert.equal(counts.size, 52);
  for (const count of counts.values()) assert.equal(count, 6);

  // 78 kart tam sınır: yeniden karılmaz, bilinen sıra dağıtılır.
  const boundary = makeTable();
  seatTwo(boundary);
  start(boundary, "p1", NOW, seeded(4));
  setBet(boundary, "p1", 10);
  setBet(boundary, "p2", 10);
  stack(boundary, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")], 78);
  deal(boundary, "p1", NOW, seeded(5));
  assert.deepEqual(boundary.players[0].hands[0].cards, [c("10"), c("6")]);
  assert.deepEqual(boundary.players[1].hands[0].cards, [c("9"), c("8")]);
  assert.deepEqual(boundary.dealer.cards, [c("6"), c("10")]);
  assert.equal(boundary.shoe.length, 72);

  // 77 kart: dağıtımdan önce yeniden karılır, deste bütünlüğü korunur.
  const reshuffle = makeTable();
  seatTwo(reshuffle);
  start(reshuffle, "p1", NOW, seeded(6));
  setBet(reshuffle, "p1", 10);
  setBet(reshuffle, "p2", 10);
  reshuffle.shoe = createShoe().slice(0, 77);
  deal(reshuffle, "p1", NOW, seeded(7));
  assert.equal(reshuffle.shoe.length, SHOE_SIZE - 6);
  const dealt: Card[] = [
    ...reshuffle.players.flatMap((player) => player.hands.flatMap((hand) => hand.cards)),
    ...reshuffle.dealer.cards,
  ];
  assert.equal(dealt.length + reshuffle.shoe.length, SHOE_SIZE);
  const ranks = new Map<Rank, number>();
  for (const card of [...dealt, ...reshuffle.shoe]) ranks.set(card.rank, (ranks.get(card.rank) ?? 0) + 1);
  for (const count of ranks.values()) assert.equal(count, 24);
});

test("handValue ve isBlackjack yumuşak/sert as ve 21 sınırları", () => {
  assert.equal(handValue([c("A"), c("6")]), 17);
  assert.equal(handValue([c("A"), c("A"), c("9")]), 21);
  assert.equal(handValue([c("A"), c("A"), c("A")]), 13);
  assert.equal(handValue([c("K"), c("Q"), c("A")]), 21);
  assert.equal(handValue([c("10"), c("9"), c("5")]), 24);
  assert.equal(isBlackjack([c("A"), c("K")]), true);
  assert.equal(isBlackjack([c("A"), c("K"), c("5")]), false);
  assert.equal(isBlackjack([c("10"), c("9"), c("2")]), false);
  assert.equal(isBlackjack([c("10"), c("9")]), false);
});

test("createTable varsayılanları ve ayar normalizasyonu", () => {
  const table = createTable("ABC234");
  assert.equal(table.code, "ABC234");
  assert.equal(table.phase, "lobby");
  assert.deepEqual(table.players, []);
  assert.deepEqual(table.settings, {
    startingChips: 1000,
    minBet: 10,
    maxBet: 500,
    dealerHitsSoft17: false,
  });
  assert.deepEqual(table.dealer, { cards: [], revealed: false });
  assert.deepEqual(table.shoe, []);
  assert.equal(table.round, 0);
  assert.deepEqual(table.log, []);
  assert.equal(table.deadline, null);
  assert.equal("winner" in table, false);

  const custom = createTable("ABC235", { startingChips: 500, minBet: 50 });
  assert.deepEqual(custom.settings, {
    startingChips: 500,
    minBet: 50,
    maxBet: 500,
    dealerHitsSoft17: false,
  });
});

test("addPlayer isim, renk, kapasite ve lobi kuralları", () => {
  const table = makeTable();
  const p1 = seat(table, "p1", "  Ali  ");
  assert.equal(p1.name, "Ali");
  assert.equal(p1.chips, 1000);
  assert.equal(p1.color, COLORS[0]);
  assert.equal(p1.connected, true);
  assert.equal(p1.socketId, "sock-p1");
  assert.equal(p1.disconnectedAt, null);
  assert.equal(p1.insurance, null);
  assert.equal(p1.insurancePayout, 0);
  assert.deepEqual(p1.hands, []);
  assert.equal(p1.activeHand, null);

  assert.throws(() => seat(table, "bad", "   "), GameError);
  assert.throws(() => seat(table, "bad", "A".repeat(17)), GameError);
  assert.throws(() => seat(table, "p1"), GameError);

  const p2 = seat(table, "p2");
  const p3 = seat(table, "p3");
  const p4 = seat(table, "p4", "Dort");
  assert.equal(new Set([p1.color, p2.color, p3.color, p4.color]).size, COLORS.length);
  assert.equal(table.players.length, CAPACITY);
  assert.throws(() => seat(table, "p5"), GameError);

  const offline = makeTable();
  const ghost = addPlayer(offline, { id: "g1", name: "Hayalet", tokenHash: "h", socketId: null });
  assert.equal(ghost.connected, false);
  assert.equal(ghost.socketId, null);

  table.phase = "playing";
  assert.throws(() => seat(table, "p6"), GameError);
});

test("start 2 oyuncu ve tüm oyuncular bağlıyken yeni oturum açar", () => {
  const table = makeTable();
  seatTwo(table);
  table.players[0].chips = 123;
  table.players[1].chips = 456;
  table.winner = "p1";

  start(table, "p1", NOW, seeded(8));
  assert.equal(table.phase, "betting");
  assert.equal(table.deadline, NOW + BET_MS);
  assert.equal(table.round, 0);
  assert.deepEqual(table.dealer, { cards: [], revealed: false });
  assert.equal(table.shoe.length, SHOE_SIZE);
  assert.equal(table.players[0].chips, 1000);
  assert.equal(table.players[1].chips, 1000);
  assert.equal("winner" in table, false);
  assert.equal(table.log.at(-1)?.text, "Oyun başladı");
  assert.throws(() => start(table, "p1", NOW), GameError);

  const alone = makeTable();
  seat(alone, "p1");
  assert.throws(() => start(alone, "p1", NOW), GameError);

  const offline = makeTable();
  seatTwo(offline);
  offline.players[1].connected = false;
  assert.throws(() => start(offline, "p1", NOW), GameError);

  const stranger = makeTable();
  seatTwo(stranger);
  assert.throws(() => start(stranger, "p3", NOW), GameError);
});

test("updateSettings yalnızca lobide, kayıtlı oyuncu tarafından ve normalize edilir", () => {
  const table = makeTable();
  seatTwo(table);
  updateSettings(table, "p1", { startingChips: 50, minBet: 500, maxBet: 999_999 });
  assert.deepEqual(table.settings, {
    startingChips: 100,
    minBet: 100,
    maxBet: 100_000,
    dealerHitsSoft17: false,
  });
  updateSettings(table, "p2", { dealerHitsSoft17: true });
  assert.equal(table.settings.dealerHitsSoft17, true);

  assert.throws(() => updateSettings(table, "p3", { minBet: 10 }), GameError);
  start(table, "p1", NOW, seeded(9));
  assert.throws(() => updateSettings(table, "p1", { minBet: 10 }), GameError);
});

test("bahis sınırları ve dağıtımda fişten düşme", () => {
  const lobby = makeTable();
  seat(lobby, "p1");
  assert.throws(() => setBet(lobby, "p1", 10), GameError);

  const table = makeTable();
  seatTwo(table);
  start(table, "p1", NOW, seeded(10));

  assert.throws(() => setBet(table, "p1", -1), GameError);
  assert.throws(() => setBet(table, "p1", 5.5), GameError);
  assert.throws(() => setBet(table, "p1", 501), GameError);
  assert.throws(() => setBet(table, "p1", 1001), GameError);
  setBet(table, "p1", 500);
  assert.equal(table.players[0].bet, 500);
  assert.equal(table.players[0].chips, 1000);
  setBet(table, "p1", 0);
  assert.equal(table.players[0].bet, 0);

  setBet(table, "p1", 0);
  setBet(table, "p2", 10);
  assert.throws(() => deal(table, "p1", NOW), GameError);

  setBet(table, "p1", 10);
  stack(table, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")]);
  deal(table, "p2", NOW);
  assert.equal(table.players[0].chips, 990);
  assert.equal(table.players[1].chips, 990);
  assert.equal(table.players[0].bet, 0);
  assert.equal(table.players[0].hands[0].stake, 10);
  assert.equal(table.players[0].hands[0].cards.length, 2);
  assert.throws(() => setBet(table, "p1", 10), GameError);
});

test("dağıtım soldan sağa iki kart, krupiye açık + kapalı; gizli kart maskelenir", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")]);
  assert.equal(table.phase, "playing");
  assert.equal(table.deadline, NOW + PLAY_MS);
  assert.equal(table.round, 1);
  assert.deepEqual(table.players[0].hands[0].cards, [c("10"), c("6")]);
  assert.deepEqual(table.players[1].hands[0].cards, [c("9"), c("8")]);
  assert.deepEqual(table.dealer.cards, [c("6"), c("10")]);
  assert.equal(table.dealer.revealed, false);
  assert.equal(table.players[0].activeHand, 0);
  assert.equal(table.players[0].hands[0].status, "active");
  const view = toClient(table);
  assert.equal(view.dealer.cards.length, 1);
  assert.equal(JSON.stringify(view).includes("shoe"), false);

  // Doğal blackjack: aktif el yok, aksiyon alamaz.
  const natural = makeTable();
  seatTwo(natural);
  startAndDeal(natural, [c("A"), c("9"), c("K"), c("8"), c("6"), c("10")]);
  assert.equal(natural.players[0].hands[0].status, "blackjack");
  assert.equal(natural.players[0].activeHand, null);
  assert.equal(natural.players[1].hands[0].status, "active");
  assert.throws(() => hit(natural, "p1", NOW), GameError);

  // Upcard 10: kapalı kart hemen kontrol edilir, BJ yoksa oyun sürer.
  const noDealerBj = makeTable();
  seatTwo(noDealerBj);
  startAndDeal(noDealerBj, [c("10"), c("9"), c("6"), c("8"), c("10"), c("9")]);
  assert.equal(noDealerBj.phase, "playing");
  assert.equal(noDealerBj.dealer.revealed, false);
});

test("upcard 10'da krupiye BJ hemen öder; upcard A sigorta açar", () => {
  const dealerBj = makeTable();
  seatTwo(dealerBj);
  startAndDeal(dealerBj, [c("A"), c("9"), c("K"), c("8"), c("10"), c("A")]);
  assert.equal(dealerBj.phase, "settled");
  assert.equal(dealerBj.dealer.revealed, true);
  assert.equal(dealerBj.deadline, NOW + SETTLE_MS);
  assert.equal(dealerBj.players[0].hands[0].result, "push");
  assert.equal(dealerBj.players[0].hands[0].payout, 10);
  assert.equal(dealerBj.players[1].hands[0].result, "lose");
  assert.equal(dealerBj.players[1].hands[0].payout, 0);
  assert.equal(dealerBj.players[0].chips, 1000);
  assert.equal(dealerBj.players[1].chips, 990);

  const insurancePhase = makeTable();
  seatTwo(insurancePhase);
  startAndDeal(insurancePhase, [c("10"), c("9"), c("9"), c("8"), c("A"), c("6")]);
  assert.equal(insurancePhase.phase, "insurance");
  assert.equal(insurancePhase.deadline, NOW + INSURANCE_MS);
  assert.equal(insurancePhase.dealer.revealed, false);
  assert.equal(insurancePhase.players[0].insurance, null);
  assert.equal(insurancePhase.players[1].insurance, null);
  assert.throws(() => hit(insurancePhase, "p1", NOW), GameError);
  assert.throws(() => split(insurancePhase, "p1", NOW), GameError);
});

test("sigorta üst sınırı, tek karar ve kararlar tamamlanınca çözüm", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("9"), c("8"), c("A"), c("6")]);

  assert.throws(() => insurance(table, "p1", 6, NOW), GameError);
  assert.throws(() => insurance(table, "p1", -1, NOW), GameError);
  assert.throws(() => insurance(table, "p1", 1.5, NOW), GameError);
  insurance(table, "p1", 5, NOW);
  assert.equal(table.players[0].insurance, 5);
  assert.equal(table.players[0].chips, 985);
  assert.throws(() => insurance(table, "p1", 0, NOW), GameError);
  assert.equal(table.phase, "insurance");

  insurance(table, "p2", 0, NOW);
  assert.equal(table.phase, "playing");
  assert.equal(table.deadline, NOW + PLAY_MS);
  assert.equal(table.dealer.revealed, false);
  assert.equal(table.deadline, NOW + PLAY_MS);

  stand(table, "p1", NOW);
  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.dealer.revealed, true);
  assert.equal(table.players[0].insurancePayout, 0);
  assert.equal(table.players[0].hands[0].result, "win");
  assert.equal(table.players[0].chips, 1005);
  assert.equal(table.players[1].insurancePayout, 0);
  assert.equal(table.players[1].hands[0].result, "push");
  assert.equal(table.players[1].chips, 1000);

  // floor(stake/2) sınırı 11 fişte 5'tir.
  const floored = makeTable();
  seatTwo(floored);
  startAndDeal(floored, [c("10"), c("9"), c("9"), c("8"), c("A"), c("6")], [11, 10]);
  assert.throws(() => insurance(floored, "p1", 6, NOW), GameError);
  insurance(floored, "p1", 5, NOW);
  assert.equal(floored.players[0].insurance, 5);

  // Sigorta üst sınırı chips ile de sınırlıdır.
  const broke = makeTable({ startingChips: 100, minBet: 10, maxBet: 500 });
  seatTwo(broke);
  startAndDeal(broke, [c("10"), c("9"), c("9"), c("8"), c("A"), c("6")], [100, 100]);
  assert.equal(broke.players[0].chips, 0);
  assert.throws(() => insurance(broke, "p1", 1, NOW), GameError);
  insurance(broke, "p1", 0, NOW);
  assert.equal(broke.players[0].insurance, 0);
});

test("krupiye BJ sigortada 3x öder, doğal blackjack push olur", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("A"), c("9"), c("K"), c("8"), c("A"), c("K")]);
  assert.equal(table.players[0].hands[0].status, "blackjack");
  insurance(table, "p1", 5, NOW);
  insurance(table, "p2", 0, NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.deadline, NOW + SETTLE_MS);
  assert.equal(table.dealer.revealed, true);
  assert.equal(table.players[0].insurance, 5);
  assert.equal(table.players[0].insurancePayout, 15);
  assert.equal(table.players[0].hands[0].result, "push");
  assert.equal(table.players[0].hands[0].payout, 10);
  assert.equal(table.players[0].chips, 1010);
  assert.equal(table.players[1].insurancePayout, 0);
  assert.equal(table.players[1].hands[0].result, "lose");
  assert.equal(table.players[1].chips, 990);
});

test("sigorta zaman aşımında kararsızlar geçer, BJ yoksa kapalı kart açılmaz", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("9"), c("8"), c("A"), c("6")]);
  insurance(table, "p1", 5, NOW);
  assert.equal(tick(table, NOW + INSURANCE_MS - 1), false);
  assert.equal(tick(table, NOW + INSURANCE_MS), true);
  assert.equal(table.phase, "playing");
  assert.equal(table.players[0].insurance, 5);
  assert.equal(table.players[1].insurance, 0);
  assert.equal(table.players[0].insurancePayout, 0);
  assert.equal(table.dealer.revealed, false);
  assert.equal(table.deadline, NOW + INSURANCE_MS + PLAY_MS);
});

test("hit 21'de otomatik durur, bust olur; süre aksiyonla uzamaz", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10"), c("5"), c("K"), c("5")]);
  const deadline = table.deadline;
  hit(table, "p1", NOW);
  assert.equal(total(table, 0), 21);
  assert.equal(table.players[0].hands[0].status, "stand");
  assert.equal(table.players[0].activeHand, null);
  assert.equal(table.deadline, deadline);
  assert.equal(table.phase, "playing");
  assert.throws(() => hit(table, "p1", NOW), GameError);

  hit(table, "p2", NOW);
  assert.equal(total(table, 1), 27);
  assert.equal(table.players[1].hands[0].status, "bust");
  assert.equal(table.phase, "settled");
  assert.equal(table.dealer.cards.length, 3);
  assert.equal(handValue(table.dealer.cards), 21);
  assert.equal(table.players[0].hands[0].result, "push");
  assert.equal(table.players[0].chips, 1000);
  assert.equal(table.players[1].hands[0].result, "lose");
  assert.equal(table.players[1].chips, 990);

  const stopper = makeTable();
  seatTwo(stopper);
  startAndDeal(stopper, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")]);
  stand(stopper, "p1", NOW);
  assert.equal(stopper.players[0].hands[0].status, "stand");
  assert.equal(stopper.players[0].activeHand, null);
  assert.equal(stopper.phase, "playing");
});

test("double yalnızca iki kartta, yeterli fişle; 21 blackjack sayılmaz", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("5"), c("9"), c("6"), c("8"), c("6"), c("10"), c("10"), c("5")]);
  double(table, "p1", NOW);
  assert.equal(table.players[0].chips, 980);
  assert.equal(table.players[0].hands[0].stake, 20);
  assert.equal(table.players[0].hands[0].doubled, true);
  assert.equal(table.players[0].hands[0].status, "stand");
  assert.equal(total(table, 0), 21);
  assert.equal(table.players[0].activeHand, null);
  assert.equal(table.phase, "playing");

  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.players[0].hands[0].result, "push");
  assert.equal(table.players[0].hands[0].payout, 20);
  assert.equal(table.players[0].chips, 1000);

  const late = makeTable();
  seatTwo(late);
  startAndDeal(late, [c("5"), c("9"), c("6"), c("8"), c("6"), c("10"), c("2")]);
  hit(late, "p1", NOW);
  assert.throws(() => double(late, "p1", NOW), GameError);

  const broke = makeTable({ startingChips: 100, minBet: 10, maxBet: 500 });
  seatTwo(broke);
  startAndDeal(broke, [c("5"), c("9"), c("6"), c("8"), c("6"), c("10")], [100, 100]);
  assert.equal(broke.players[0].chips, 0);
  assert.throws(() => double(broke, "p1", NOW), GameError);
});

test("split aynı rank, ek stake, her ele bir kart ve sıralı eller", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("8"), c("9"), c("8"), c("8"), c("6"), c("10"), c("3"), c("2"), c("10")]);
  split(table, "p1", NOW);
  assert.equal(table.players[0].chips, 980);
  assert.equal(table.players[0].hands.length, 2);
  assert.deepEqual(table.players[0].hands[0].cards, [c("8"), c("3")]);
  assert.deepEqual(table.players[0].hands[1].cards, [c("8"), c("2")]);
  assert.equal(table.players[0].hands[0].stake, 10);
  assert.equal(table.players[0].hands[1].stake, 10);
  assert.equal(table.players[0].hands[0].fromSplit, true);
  assert.equal(table.players[0].hands[1].fromSplit, true);
  assert.equal(table.players[0].activeHand, 0);

  stand(table, "p1", NOW);
  assert.equal(table.players[0].activeHand, 1);
  assert.equal(table.phase, "playing");
  stand(table, "p1", NOW);
  assert.equal(table.players[0].activeHand, null);
  assert.equal(table.phase, "playing");

  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.dealer.cards.length, 3);
  assert.equal(handValue(table.dealer.cards), 26);
  assert.equal(table.players[0].hands[0].result, "win");
  assert.equal(table.players[0].hands[1].result, "win");
  assert.equal(table.players[0].hands[0].payout, 20);
  assert.equal(table.players[0].hands[1].payout, 20);
  assert.equal(table.players[0].chips, 1020);
  assert.equal(table.players[1].chips, 1010);

  const mixed = makeTable();
  seatTwo(mixed);
  startAndDeal(mixed, [c("10"), c("9"), c("K"), c("8"), c("6"), c("10")]);
  assert.throws(() => split(mixed, "p1", NOW), GameError);
});

test("10-10 split blackjack sayılmaz, 21'de durur ve 2x ödenir", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("10"), c("8"), c("6"), c("10"), c("A"), c("A"), c("10")]);
  split(table, "p1", NOW);
  assert.equal(table.players[0].hands.length, 2);
  for (const hand of table.players[0].hands) {
    assert.equal(handValue(hand.cards), 21);
    assert.equal(hand.status === "blackjack", false);
    assert.equal(hand.status, "stand");
    assert.equal(isBlackjack(hand.cards), true);
    assert.equal(hand.fromSplit, true);
  }
  assert.equal(table.players[0].activeHand, null);
  assert.equal(table.players[0].chips, 980);

  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.players[0].hands[0].payout, 20);
  assert.equal(table.players[0].hands[1].payout, 20);
  assert.equal(table.players[0].hands[0].result, "win");
  assert.equal(table.players[0].chips, 1020);
});

test("split aslar bir kart alır, otomatik durur, yeniden split edilemez", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("A"), c("9"), c("A"), c("8"), c("6"), c("10"), c("10"), c("9"), c("10")]);
  split(table, "p1", NOW);
  assert.equal(table.players[0].hands.length, 2);
  assert.equal(table.players[0].hands[0].status === "blackjack", false);
  assert.equal(table.players[0].hands[1].status === "blackjack", false);
  assert.equal(table.players[0].hands[0].status, "stand");
  assert.equal(table.players[0].hands[1].status, "stand");
  assert.equal(total(table, 0, 0), 21);
  assert.equal(total(table, 0, 1), 20);
  assert.equal(table.players[0].activeHand, null);
  assert.throws(() => split(table, "p1", NOW), GameError);

  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.players[0].hands[0].payout, 20);
  assert.equal(table.players[0].hands[1].payout, 20);
  assert.equal(table.players[0].chips, 1020);
});

test("resplit ve en fazla 4 el", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [
    c("8"), c("9"), c("8"), c("8"), c("6"), c("10"),
    c("8"), c("2"), c("8"), c("2"), c("8"), c("2"),
  ]);
  split(table, "p1", NOW);
  split(table, "p1", NOW);
  split(table, "p1", NOW);
  assert.equal(table.players[0].hands.length, 4);
  assert.equal(table.players[0].activeHand, 0);
  assert.equal(table.players[0].chips, 960);
  assert.deepEqual(table.players[0].hands[0].cards, [c("8"), c("8")]);
  assert.throws(() => split(table, "p1", NOW), GameError);
  assert.equal(table.players[0].hands.length, 4);
});

test("split sonrası double serbest, el başına ödeme", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [
    c("8"), c("9"), c("8"), c("8"), c("6"), c("10"),
    c("3"), c("2"), c("10"), c("10"),
  ]);
  split(table, "p1", NOW);
  assert.equal(table.players[0].chips, 980);
  assert.equal(table.players[0].activeHand, 0);
  double(table, "p1", NOW);
  assert.equal(table.players[0].chips, 970);
  assert.equal(table.players[0].hands[0].stake, 20);
  assert.equal(table.players[0].hands[0].doubled, true);
  assert.equal(total(table, 0, 0), 21);
  assert.equal(table.players[0].activeHand, 1);
  stand(table, "p1", NOW);
  assert.equal(table.players[0].activeHand, null);
  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.players[0].hands[0].payout, 40);
  assert.equal(table.players[0].hands[1].payout, 20);
  assert.equal(table.players[0].chips, 1030);
  assert.equal(table.players[1].chips, 1010);

  const late = makeTable();
  seatTwo(late);
  startAndDeal(late, [c("8"), c("9"), c("8"), c("8"), c("6"), c("10"), c("3")]);
  hit(late, "p1", NOW);
  assert.throws(() => split(late, "p1", NOW), GameError);
});

test("normal kazanç 2x, push stake, kayıp 0; ödeme bir kez eklenir", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("10"), c("7"), c("10"), c("7")]);
  stand(table, "p1", NOW);
  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.players[0].hands[0].result, "win");
  assert.equal(table.players[0].hands[0].payout, 20);
  assert.equal(table.players[0].chips, 1010);
  assert.equal(table.players[1].hands[0].result, "lose");
  assert.equal(table.players[1].hands[0].payout, 0);
  assert.equal(table.players[1].chips, 990);

  const chips = [table.players[0].chips, table.players[1].chips];
  assert.equal(tick(table, NOW + 500), false);
  assert.deepEqual([table.players[0].chips, table.players[1].chips], chips);

  const push = makeTable();
  seatTwo(push);
  startAndDeal(push, [c("10"), c("9"), c("8"), c("9"), c("10"), c("8")]);
  stand(push, "p1", NOW);
  stand(push, "p2", NOW);
  assert.equal(push.players[0].hands[0].result, "push");
  assert.equal(push.players[0].hands[0].payout, 10);
  assert.equal(push.players[0].chips, 1000);
  assert.equal(push.players[1].chips, 1000);
});

test("blackjack 3:2 ve floor yuvarlama; krupiye bust tüm canlı ellere öder", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("A"), c("9"), c("K"), c("8"), c("6"), c("10"), c("5")], [11, 11]);
  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.players[0].hands[0].status, "blackjack");
  assert.equal(table.players[0].hands[0].payout, 27);
  assert.equal(table.players[0].chips, 1016);
  assert.equal(table.players[1].hands[0].result, "lose");
  assert.equal(table.players[1].chips, 989);

  const bust = makeTable();
  seatTwo(bust);
  startAndDeal(bust, [c("10"), c("9"), c("8"), c("8"), c("10"), c("6"), c("10")]);
  stand(bust, "p1", NOW);
  stand(bust, "p2", NOW);
  assert.equal(handValue(bust.dealer.cards), 26);
  assert.equal(bust.players[0].hands[0].result, "win");
  assert.equal(bust.players[0].hands[0].payout, 20);
  assert.equal(bust.players[1].hands[0].result, "win");
  assert.equal(bust.players[1].hands[0].payout, 20);
  assert.equal(bust.players[0].chips, 1010);
  assert.equal(bust.players[1].chips, 1010);
});

test("paralel oyuncular birbirini beklemez; sırasız aksiyon reddedilir", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("5"), c("6"), c("6"), c("6"), c("10"), c("10"), c("5")]);
  hit(table, "p2", NOW);
  assert.equal(total(table, 1), 21);
  assert.equal(table.players[1].activeHand, null);
  assert.equal(table.players[0].activeHand, 0);
  assert.equal(table.phase, "playing");
  assert.throws(() => hit(table, "p2", NOW), GameError);

  stand(table, "p1", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(table.players[0].hands[0].result, "lose");
  assert.equal(table.players[1].hands[0].result, "push");
  assert.equal(table.players[0].chips, 990);
  assert.equal(table.players[1].chips, 1000);
  assert.throws(() => hit(table, "p1", NOW), GameError);
});

test("krupiye S17 soft 17'de durur, H17 yumuşak 17'de çeker, sert 17'de durur", () => {
  const s17 = makeTable();
  seatTwo(s17);
  startAndDeal(s17, [c("10"), c("9"), c("9"), c("8"), c("A"), c("6")]);
  insurance(s17, "p1", 0, NOW);
  insurance(s17, "p2", 0, NOW);
  stand(s17, "p1", NOW);
  stand(s17, "p2", NOW);
  assert.equal(s17.phase, "settled");
  assert.equal(s17.dealer.cards.length, 2);
  assert.equal(handValue(s17.dealer.cards), 17);
  assert.equal(s17.players[0].hands[0].result, "win");
  assert.equal(s17.players[0].chips, 1010);
  assert.equal(s17.players[1].hands[0].result, "push");
  assert.equal(s17.players[1].chips, 1000);

  const h17 = makeTable({ dealerHitsSoft17: true });
  seatTwo(h17);
  startAndDeal(h17, [c("10"), c("9"), c("9"), c("8"), c("A"), c("6"), c("4")]);
  insurance(h17, "p1", 0, NOW);
  insurance(h17, "p2", 0, NOW);
  stand(h17, "p1", NOW);
  stand(h17, "p2", NOW);
  assert.equal(h17.phase, "settled");
  assert.equal(h17.dealer.cards.length, 3);
  assert.equal(handValue(h17.dealer.cards), 21);
  assert.equal(h17.players[0].hands[0].result, "lose");
  assert.equal(h17.players[1].hands[0].result, "lose");
  assert.equal(h17.players[0].chips, 990);
  assert.equal(h17.players[1].chips, 990);

  const hard = makeTable({ dealerHitsSoft17: true });
  seatTwo(hard);
  startAndDeal(hard, [c("10"), c("9"), c("8"), c("8"), c("10"), c("7"), c("5")]);
  stand(hard, "p1", NOW);
  stand(hard, "p2", NOW);
  assert.equal(hard.dealer.cards.length, 2);
  assert.equal(handValue(hard.dealer.cards), 17);
  assert.equal(hard.players[0].hands[0].result, "win");
  assert.equal(hard.players[1].hands[0].result, "push");
});

test("karşılaştırma gerekmeyen elde krupiye kart çekmez", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("A"), c("10"), c("K"), c("6"), c("6"), c("10"), c("K")]);
  assert.equal(table.players[0].hands[0].status, "blackjack");
  const shoeBefore = table.shoe.length;
  hit(table, "p2", NOW);
  assert.equal(table.players[1].hands[0].status, "bust");
  assert.equal(table.phase, "settled");
  assert.equal(table.dealer.cards.length, 2);
  assert.equal(table.shoe.length, shoeBefore - 1);
  assert.equal(table.players[0].hands[0].result, "win");
  assert.equal(table.players[0].hands[0].payout, 25);
  assert.equal(table.players[0].chips, 1015);
  assert.equal(table.players[1].chips, 990);
});

test("betting zaman aşımı rebuy, minBet ve otomatik dağıtım yapar", () => {
  const table = makeTable();
  seatTwo(table);
  start(table, "p1", NOW, seeded(11));
  table.players[0].chips = 0;
  stack(table, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")]);
  assert.equal(tick(table, NOW + BET_MS - 1), false);
  assert.equal(tick(table, NOW + BET_MS), true);
  assert.equal(table.phase, "playing");
  assert.equal(table.players[0].chips, 990);
  assert.equal(table.players[1].chips, 990);
  assert.equal(table.players[0].bet, 0);
  assert.equal(table.players[1].bet, 0);
  assert.equal(table.players[0].hands[0].cards.length, 2);
  assert.equal(table.deadline, NOW + BET_MS + PLAY_MS);
  assert.ok(table.log.some((entry) => entry.text.includes("fiş aldı")));
  assert.equal(tick(table, NOW + BET_MS), false);
});

test("playing zaman aşımı tüm aktif elleri durdurur, krupiye oynar ve settle olur", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("9"), c("8"), c("6"), c("10"), c("5")]);
  const playingDeadline = table.deadline;
  assert.equal(tick(table, playingDeadline! - 1), false);
  assert.equal(tick(table, playingDeadline!), true);
  assert.equal(table.phase, "settled");
  assert.equal(table.players[0].hands[0].status, "stand");
  assert.equal(table.players[1].hands[0].status, "stand");
  assert.equal(table.players[0].activeHand, null);
  assert.equal(table.players[1].activeHand, null);
  assert.equal(handValue(table.dealer.cards), 21);
  assert.equal(table.deadline, playingDeadline! + SETTLE_MS);
  assert.equal(table.players[0].chips, 990);
  assert.equal(table.players[1].chips, 990);
  assert.equal(tick(table, playingDeadline!), false);
});

test("settled zaman aşımı nextRound'u başlatır; lobby/over süresizdir", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("10"), c("9"), c("10"), c("7")]);
  stand(table, "p1", NOW);
  stand(table, "p2", NOW);
  const settleDeadline = table.deadline!;
  const chips = [table.players[0].chips, table.players[1].chips];
  assert.equal(tick(table, settleDeadline), true);
  assert.equal(table.phase, "betting");
  assert.equal(table.deadline, settleDeadline + BET_MS);
  assert.deepEqual(table.players[0].hands, []);
  assert.deepEqual(table.players[1].hands, []);
  assert.deepEqual([table.players[0].chips, table.players[1].chips], chips);
  assert.equal(tick(table, settleDeadline), false);

  const lobby = makeTable();
  seatTwo(lobby);
  assert.equal(tick(lobby, NOW + 10_000_000), false);
  assert.equal(lobby.deadline, null);

  const over = makeTable();
  seatTwo(over);
  start(over, "p1", NOW, seeded(12));
  endGame(over, "p1", NOW);
  assert.equal(over.phase, "over");
  assert.equal(over.deadline, null);
  assert.equal(tick(over, NOW + 10_000_000), false);
});

test("nextRound elleri/krupiyeyi temizler, fişleri korur", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("10"), c("9"), c("10"), c("7")]);
  stand(table, "p1", NOW);
  stand(table, "p2", NOW);
  const chips = [table.players[0].chips, table.players[1].chips];
  nextRound(table, "p2", NOW + 1_000);
  assert.equal(table.phase, "betting");
  assert.equal(table.deadline, NOW + 1_000 + BET_MS);
  assert.deepEqual(table.dealer, { cards: [], revealed: false });
  assert.deepEqual(table.players[0].hands, []);
  assert.equal(table.players[0].activeHand, null);
  assert.equal(table.players[0].insurance, null);
  assert.equal(table.players[0].insurancePayout, 0);
  assert.equal(table.players[0].bet, 0);
  assert.deepEqual([table.players[0].chips, table.players[1].chips], chips);
  assert.equal(table.round, 1);
  assert.equal("winner" in table, false);
  assert.throws(() => nextRound(table, "p1", NOW), GameError);
  assert.throws(() => nextRound(table, "p3", NOW), GameError);
});

test("rebuy yalnızca bahis fazında ve chips < minBet iken", () => {
  const table = makeTable();
  seatTwo(table);
  assert.throws(() => rebuy(table, "p1", NOW), GameError);
  start(table, "p1", NOW, seeded(13));
  table.players[0].chips = 9;
  rebuy(table, "p1", NOW);
  assert.equal(table.players[0].chips, 1000);
  assert.ok(table.log.some((entry) => entry.text.includes("fiş aldı")));
  assert.throws(() => rebuy(table, "p1", NOW), GameError);
  assert.throws(() => rebuy(table, "p2", NOW), GameError);
});

test("restart fişleri sıfırlar, ayarları ve oyuncuları korur", () => {
  const table = makeTable({ startingChips: 500, minBet: 20, maxBet: 200 });
  seatTwo(table);
  start(table, "p1", NOW, seeded(14));
  setBet(table, "p1", 20);
  setBet(table, "p2", 20);
  stack(table, [c("10"), c("9"), c("10"), c("9"), c("10"), c("7")]);
  deal(table, "p1", NOW);
  assert.equal(table.players[0].chips, 480);
  table.winner = "p1";
  const tokens = [table.players[0].tokenHash, table.players[1].tokenHash];
  const sockets = [table.players[0].socketId, table.players[1].socketId];

  restart(table, "p2", NOW + 1_000, seeded(15));
  assert.equal(table.phase, "betting");
  assert.equal(table.deadline, NOW + 1_000 + BET_MS);
  assert.equal(table.round, 0);
  assert.equal(table.shoe.length, SHOE_SIZE);
  assert.deepEqual(table.dealer, { cards: [], revealed: false });
  assert.deepEqual(table.players[0].hands, []);
  assert.equal(table.players[0].chips, 500);
  assert.equal(table.players[1].chips, 500);
  assert.deepEqual(table.settings, {
    startingChips: 500,
    minBet: 20,
    maxBet: 200,
    dealerHitsSoft17: false,
  });
  assert.deepEqual([table.players[0].tokenHash, table.players[1].tokenHash], tokens);
  assert.deepEqual([table.players[0].socketId, table.players[1].socketId], sockets);
  assert.equal("winner" in table, false);

  const alone = makeTable();
  seat(alone, "p1");
  assert.throws(() => restart(alone, "p1", NOW), GameError);
});

test("toLobby oyuncuları ve ayarları korur, fişleri sıfırlar", () => {
  const table = makeTable({ startingChips: 500, minBet: 20, maxBet: 200 });
  seatTwo(table);
  start(table, "p1", NOW, seeded(16));
  setBet(table, "p1", 20);
  setBet(table, "p2", 20);
  stack(table, [c("10"), c("9"), c("10"), c("9"), c("10"), c("7")]);
  deal(table, "p1", NOW);
  const token = table.players[0].tokenHash;
  const socket = table.players[0].socketId;

  toLobby(table, "p2", NOW + 1_000);
  assert.equal(table.phase, "lobby");
  assert.equal(table.deadline, null);
  assert.equal(table.round, 0);
  assert.deepEqual(table.shoe, []);
  assert.deepEqual(table.dealer, { cards: [], revealed: false });
  assert.deepEqual(table.players[0].hands, []);
  assert.equal(table.players[0].chips, 500);
  assert.equal(table.players[1].chips, 500);
  assert.equal(table.players[0].tokenHash, token);
  assert.equal(table.players[0].socketId, socket);
  assert.deepEqual(table.settings, {
    startingChips: 500,
    minBet: 20,
    maxBet: 200,
    dealerHitsSoft17: false,
  });
  assert.equal(table.players.length, 2);
  assert.equal("winner" in table, false);
});

test("endGame winner'ı fişe göre seçer, eşitlikte yok; stake iadesi yok", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")]);
  table.players[0].chips = 1010;
  endGame(table, "p1", NOW);
  assert.equal(table.phase, "over");
  assert.equal(table.deadline, null);
  assert.equal(table.winner, "p1");
  assert.equal(table.players[0].chips, 1010);
  assert.equal(table.players[1].chips, 990);
  assert.equal(table.players[0].hands[0].stake, 10);
  assert.throws(() => endGame(table, "p1", NOW), GameError);
  assert.throws(() => seat(table, "p3"), GameError);

  restart(table, "p2", NOW + 1_000, seeded(17));
  assert.equal(table.phase, "betting");
  assert.equal(table.players[0].chips, 1000);

  const tie = makeTable();
  seatTwo(tie);
  startAndDeal(tie, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")]);
  endGame(tie, "p1", NOW);
  assert.equal("winner" in tie, false);

  const lobby = makeTable();
  seatTwo(lobby);
  assert.throws(() => endGame(lobby, "p1", NOW), GameError);
});

test("2'den az oyuncu oyun fazında oyunu bitirir", () => {
  const table = makeTable();
  seatTwo(table);
  start(table, "p1", NOW, seeded(18));
  removePlayer(table, "p2", NOW);
  assert.equal(table.players.length, 1);
  assert.equal(table.phase, "over");
  assert.equal(table.deadline, null);
  assert.equal(table.winner, "p1");
  assert.ok(table.log.some((entry) => entry.text.includes("Yetersiz oyuncu")));
  assert.throws(() => removePlayer(table, "p2", NOW), GameError);
});

test("kick oyuncuyu çıkarır; kendini atma reddedilir; oyun 2'nin altına düşerse biter", () => {
  const lobby = makeTable();
  seat(lobby, "p1");
  seat(lobby, "p2");
  seat(lobby, "p3");
  assert.throws(() => kick(lobby, "p1", "p1", NOW), GameError);
  assert.throws(() => kick(lobby, "p1", "p9", NOW), GameError);
  kick(lobby, "p1", "p2", NOW);
  assert.equal(lobby.players.length, 2);
  assert.equal(lobby.players.some((player) => player.id === "p2"), false);
  assert.ok(lobby.log.some((entry) => entry.text.includes("masadan atıldı")));

  const game = makeTable();
  seatTwo(game);
  start(game, "p1", NOW, seeded(19));
  kick(game, "p1", "p2", NOW);
  assert.equal(game.players.length, 1);
  assert.equal(game.phase, "over");
  assert.equal(game.deadline, null);
});

test("attach/detach taze soket kuralı; grace sonunda oyuncu çıkar", () => {
  const table = makeTable();
  seatTwo(table);
  detach(table, "p1", "sock-p1", NOW);
  assert.equal(table.players[0].connected, false);
  assert.equal(table.players[0].socketId, null);
  assert.equal(table.players[0].disconnectedAt, NOW);

  attach(table, "p1", "sock-new", NOW + 5_000);
  assert.equal(table.players[0].connected, true);
  assert.equal(table.players[0].socketId, "sock-new");
  assert.equal(table.players[0].disconnectedAt, null);

  detach(table, "p1", "sock-p1", NOW + 6_000);
  assert.equal(table.players[0].connected, true);
  assert.equal(table.players[0].socketId, "sock-new");

  detach(table, "p1", "sock-new", NOW + 7_000);
  assert.equal(table.players[0].connected, false);
  assert.equal(table.players[0].disconnectedAt, NOW + 7_000);

  assert.equal(tick(table, NOW + 7_000 + GRACE_MS - 1), false);
  assert.equal(table.players.length, 2);
  assert.equal(tick(table, NOW + 7_000 + GRACE_MS), true);
  assert.equal(table.players.length, 1);
  assert.equal(tick(table, NOW + 7_000 + GRACE_MS), false);

  const game = makeTable();
  seatTwo(game);
  startAndDeal(game, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")]);
  const deadline = game.deadline;
  detach(game, "p1", "sock-p1", NOW);
  assert.equal(game.deadline, deadline);
  attach(game, "p1", "sock-p1", NOW + 10_000);
  assert.equal(game.deadline, deadline);
  assert.equal(game.players[0].connected, true);

  detach(game, "p1", "sock-p1", NOW + 20_000);
  assert.equal(tick(game, NOW + 20_000 + GRACE_MS), true);
  assert.equal(game.players.length, 1);
  assert.equal(game.phase, "over");
  assert.equal(game.deadline, null);
  assert.equal(game.winner, "p2");

  assert.throws(() => attach(game, "p1", "sock-x", NOW), GameError);
});

test("chat trim, 200 karakter, her fazda açık; log son 60 kayıt", () => {
  const table = makeTable();
  seat(table, "p1");
  chat(table, "p1", "  merhaba  ");
  assert.equal(table.log.at(-1)?.text, "merhaba");
  assert.equal(table.log.at(-1)?.chat, true);
  assert.equal(table.log.at(-1)?.pid, "p1");
  assert.throws(() => chat(table, "p1", "   "), GameError);
  assert.throws(() => chat(table, "p1", "x".repeat(201)), GameError);
  chat(table, "p1", `  ${"x".repeat(200)}  `);
  assert.equal(table.log.at(-1)?.text.length, 200);

  for (let index = 0; index < 70; index++) chat(table, "p1", `m${index}`);
  assert.equal(table.log.length, 60);
  assert.equal(table.log[0].text, "m10");
  assert.equal(table.log[59].text, "m69");

  const game = makeTable();
  seatTwo(game);
  startAndDeal(game, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")]);
  chat(game, "p1", "gg");
  assert.equal(game.log.at(-1)?.chat, true);
});

test("log ve istemci görünümü shoe, token, socket ve kapalı kartı sızdırmaz", () => {
  const table = makeTable();
  seatTwo(table);
  startAndDeal(table, [c("10"), c("9"), c("6"), c("8"), c("6"), c("10")], [10, 10]);
  chat(table, "p1", "selam");
  const hiddenView = toClient(table);
  assert.equal(hiddenView.dealer.cards.length, 1);
  assert.equal(hiddenView.dealer.cards[0].rank, "6");
  const serialized = JSON.stringify(hiddenView);
  assert.equal(serialized.includes("shoe"), false);
  assert.equal(serialized.includes("tokenHash"), false);
  assert.equal(serialized.includes("socketId"), false);
  assert.equal(serialized.includes("disconnectedAt"), false);

  const logText = JSON.stringify(table.log);
  assert.equal(logText.includes("hash-p1"), false);
  assert.equal(logText.includes("hash-p2"), false);
  assert.equal(logText.includes("sock-p1"), false);
  assert.equal(logText.includes("sock-p2"), false);

  stand(table, "p1", NOW);
  stand(table, "p2", NOW);
  assert.equal(table.phase, "settled");
  assert.equal(toClient(table).dealer.cards.length, 3);
  assert.equal(JSON.stringify(table.log).includes("hash-p1"), false);
});
