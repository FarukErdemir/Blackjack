import type { Hand, Phase, PublicPlayer } from "shared";

export const PHASE_LABEL: Record<Phase, string> = {
  lobby: "Lobi",
  betting: "Bahisler",
  insurance: "Sigorta",
  playing: "Oyun",
  settled: "Sonuçlar",
  over: "Oyun bitti",
};

export function formatChips(value: number): string {
  return Math.max(0, Math.trunc(value)).toLocaleString("tr-TR");
}

export function signedChips(value: number): string {
  const amount = formatChips(Math.abs(value));
  return value > 0 ? `+${amount}` : value < 0 ? `-${amount}` : "0";
}

export function handNet(hand: Hand): number {
  return (hand.payout ?? 0) - hand.stake;
}

export function playerNet(player: PublicPlayer): number {
  const hands = player.hands.reduce((sum, hand) => sum + handNet(hand), 0);
  return hands + player.insurancePayout - (player.insurance ?? 0) + player.powerNet;
}

export function handStatusLabel(hand: Hand): string {
  if (hand.status === "blackjack") return "Blackjack";
  if (hand.status === "bust") return "Battı";
  if (hand.status === "stand") return "Durdu";
  return "Oynuyor";
}

export function resultLabel(hand: Hand): string {
  if (hand.result === "win") return "Kazandı";
  if (hand.result === "lose") return "Kaybetti";
  if (hand.result === "push") return "Berabere";
  return handStatusLabel(hand);
}

export function resultClass(hand: Hand): string {
  return hand.result ? `result-${hand.result}` : "";
}
