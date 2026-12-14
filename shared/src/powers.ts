import type { PowerCardId } from "./types";

export type PowerCard = {
  id: PowerCardId;
  name: string;
  description: string;
  cost: number;
};

export const POWER_WIN_POINTS = 2;
export const POWER_BLACKJACK_POINTS = 3;
export const POWER_DECK_COST = 3;
export const POWER_DECK_COPIES = 2;

export const POWER_CARDS: readonly PowerCard[] = [
  {
    id: "equalizer",
    name: "Eşitleme",
    description: "Bu tur batmazsın; 21'i geçsen bile elin kendi toplamına göre kazanır. Patlama anında da kullanılabilir.",
    cost: 4,
  },
  {
    id: "freeze",
    name: "Krupiye Kilidi",
    description: "Bu tur krupiye kart çekmez; 17'nin altında kalsa bile durur.",
    cost: 3,
  },
  {
    id: "steal",
    name: "Kart Hırsızı",
    description: "Sıran geldiğinde bir rakibin elinden seçtiğin kartı alıp kendi eline eklersin.",
    cost: 4,
  },
  {
    id: "transfer",
    name: "Kart Aktarımı",
    description: "Patladığında son çekilen kartı sonraki rakibe aktarmayı sorar; kabul edersen kart rakibin eline geçer.",
    cost: 4,
  },
  {
    id: "peek",
    name: "Krupiye Gözcüsü",
    description: "Krupiyenin kapalı kartını yalnızca sen görürsün; el sonuçlanana kadar açık kalır.",
    cost: 3,
  },
  {
    id: "deckpeek",
    name: "Deste Gözcüsü",
    description: "Sıran geldiğinde bu el boyunca destenin sıradaki 5 kartını yalnızca sen görürsün.",
    cost: 4,
  },
  {
    id: "shuffle",
    name: "Kart Karıştırma",
    description: "El sonuçlandıktan sonra oyuncuların el kartları rastgele karıştırılır; her elin kart sayısı korunur. Kazananlar dahil tüm eller yeniden değerlendirilir; kazanamayanın önceki kazancı geri alınır.",
    cost: 4,
  },
  {
    id: "betsteal",
    name: "Bahis Hırsızı",
    description: "Kartı kullandığın el kazanırsa her rakipten senin bahsin kadar fiş çalarsın. Kaybedersen kendi bahsini kaybeder, ayrıca her rakibe senin bahsin kadar ödersin. Beraberlikte ek ödeme olmaz.",
    cost: 4,
  },
];

export function findPowerCard(id: string): PowerCard | undefined {
  return POWER_CARDS.find((card) => card.id === id);
}

export function createPowerDeck(randomInt: (maxExclusive: number) => number): PowerCardId[] {
  const deck = POWER_CARDS.flatMap((card) =>
    Array.from({ length: POWER_DECK_COPIES }, () => card.id),
  );
  for (let index = deck.length - 1; index > 0; index--) {
    const swap = randomInt(index + 1);
    const card = deck[index]!;
    deck[index] = deck[swap]!;
    deck[swap] = card;
  }
  return deck;
}
