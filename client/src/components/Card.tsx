import type { CSSProperties } from "react";
import type { Card, Suit } from "shared";
import { cardLabel } from "shared";

/** "hidden" kapalı kart; null/undefined boş slot; Card ise açık kart. */
export type CardFace = Card | null | "hidden";

type CardProps = {
  card?: CardFace;
  small?: boolean;
  className?: string;
  style?: CSSProperties;
};

const SUIT_PATH: Record<Suit, string> = {
  h: "M12 21.1c-1.2-1-8.9-6.7-8.9-12.1C3.1 6 5.5 3.6 8.5 3.6c1.6 0 3 .8 3.5 2 .5-1.2 1.9-2 3.5-2 3 0 5.4 2.4 5.4 5.4 0 5.4-7.7 11.1-8.9 12.1Z",
  d: "M12 2.2 20.4 12 12 21.8 3.6 12 12 2.2Z",
  c: "M12 2.9a4.1 4.1 0 0 0-4.1 4.1c0 .65.14 1.26.4 1.8A4.1 4.1 0 0 0 7.4 18.1c1.36 0 2.58-.66 3.34-1.68-.14 1.9-.99 3.45-2.74 4.58v.5h8v-.5c-1.75-1.13-2.6-2.68-2.74-4.58a4.1 4.1 0 1 0 .74-8.32c.26-.54.4-1.15.4-1.8A4.1 4.1 0 0 0 12 2.9Z",
  s: "M12 2c-3.1 4-9 7.2-9 11.3 0 2.6 2 4.5 4.5 4.5 1.4 0 2.7-.65 3.5-1.65 0 2.15-.85 3.95-2.5 5.25v.6h7v-.6c-1.65-1.3-2.5-3.1-2.5-5.25.8 1 2.1 1.65 3.5 1.65 2.5 0 4.5-1.9 4.5-4.5 0-4.1-5.9-7.3-9-11.3Z",
};

function SuitGlyph({ suit, className }: { suit: Suit; className?: string }) {
  return (
    <svg className={className ?? "suit"} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={SUIT_PATH[suit]} fill="currentColor" stroke="none" />
    </svg>
  );
}

export function CardView({ card, small = false, className, style }: CardProps) {
  if (card === null || card === undefined) {
    return <span className={`card-slot-empty${small ? " playing-card--small" : ""}${className ? ` ${className}` : ""}`} aria-hidden="true" />;
  }

  if (card === "hidden") {
    return (
      <div
        className={`playing-card playing-card--back${small ? " playing-card--small" : ""}${className ? ` ${className}` : ""}`}
        style={style}
        role="img"
        aria-label="Kapalı kart"
      />
    );
  }

  const red = card.suit === "h" || card.suit === "d";
  const classes = [
    "playing-card",
    red ? "playing-card--red" : "playing-card--black",
    small ? "playing-card--small" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} style={style} role="img" aria-label={cardLabel(card)}>
      <span className="playing-card__corner playing-card__corner--tl" aria-hidden="true">
        <span className="playing-card__rank">{card.rank}</span>
        <SuitGlyph suit={card.suit} />
      </span>
      <SuitGlyph suit={card.suit} className="playing-card__pip" />
      <span className="playing-card__corner playing-card__corner--br" aria-hidden="true">
        <span className="playing-card__rank">{card.rank}</span>
        <SuitGlyph suit={card.suit} />
      </span>
    </div>
  );
}
