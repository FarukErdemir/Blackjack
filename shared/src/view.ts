import type { Card, ClientTable, Hand, PublicPlayer, Table, TableSummary } from "./types";

function cloneCard(card: Card): Card {
  return { rank: card.rank, suit: card.suit };
}

function cloneHand(hand: Hand): Hand {
  return {
    cards: hand.cards.map(cloneCard),
    stake: hand.stake,
    status: hand.status,
    doubled: hand.doubled,
    fromSplit: hand.fromSplit,
    ...(hand.result !== undefined ? { result: hand.result } : {}),
    ...(hand.payout !== undefined ? { payout: hand.payout } : {}),
  };
}

function publicPlayer(player: PublicPlayer): PublicPlayer {
  return {
    id: player.id,
    name: player.name,
    color: player.color,
    chips: player.chips,
    bet: player.bet,
    hands: player.hands.map(cloneHand),
    activeHand: player.activeHand,
    insurance: player.insurance,
    insurancePayout: player.insurancePayout,
    connected: player.connected,
  };
}

export function toClient(table: Table): ClientTable {
  const dealerCards = table.dealer.revealed
    ? table.dealer.cards.map(cloneCard)
    : table.dealer.cards.slice(0, 1).map(cloneCard);

  return {
    code: table.code,
    phase: table.phase,
    players: table.players.map(publicPlayer),
    settings: { ...table.settings },
    dealer: { cards: dealerCards, revealed: table.dealer.revealed },
    round: table.round,
    log: table.log.map((entry) => ({ ...entry })),
    deadline: table.deadline,
    ...(table.winner !== undefined ? { winner: table.winner } : {}),
  };
}

export function toSummary(table: Table): TableSummary {
  return {
    code: table.code,
    phase: table.phase,
    players: table.players.length,
    online: table.players.filter((player) => player.connected).length,
    capacity: 4,
    minBet: table.settings.minBet,
    maxBet: table.settings.maxBet,
  };
}
