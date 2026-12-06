import type { Card } from "shared";
import { cardLabel } from "shared";

const SUIT: Record<Card["suit"], string> = { s: "♠", h: "♥", d: "♦", c: "♣" };

type Props = {
  card?: Card;
  hidden?: boolean;
  small?: boolean;
};

export function CardView({ card, hidden = false, small = false }: Props) {
  if (hidden) {
    return (
      <div className={`card card-back ${small ? "small" : ""}`} aria-label="Kapalı kart">
        <span className="card-back-mark">♠</span>
      </div>
    );
  }
  if (!card) {
    return <div className={`card card-empty ${small ? "small" : ""}`} aria-hidden="true" />;
  }
  const red = card.suit === "h" || card.suit === "d";
  return (
    <div className={`card ${red ? "red" : "black"} ${small ? "small" : ""}`} aria-label={cardLabel(card)}>
      <span className="card-corner">
        {card.rank}
        <br />
        {SUIT[card.suit]}
      </span>
      <span className="card-center">{SUIT[card.suit]}</span>
    </div>
  );
}
