import type { Card } from "shared";
import { cardLabel } from "shared";

/** "hidden" kapalı kart; null/undefined boş slot; Card ise açık kart. */
export type CardFace = Card | null | "hidden";

type CardProps = {
  card?: CardFace;
  small?: boolean;
  className?: string;
};

const SUIT: Record<Card["suit"], string> = { s: "♠", h: "♥", d: "♦", c: "♣" };

export function CardView({ card, small = false, className }: CardProps) {
  if (card === null || card === undefined) {
    return <div className={`card card-empty${small ? " small" : ""}${className ? ` ${className}` : ""}`} aria-hidden="true" />;
  }

  const hidden = card === "hidden";
  const face = hidden ? null : card;
  const red = face ? face.suit === "h" || face.suit === "d" : false;
  const classes = ["card", face ? (red ? "red" : "black") : "", hidden ? "back-hidden" : "", small ? "small" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} role="img" aria-label={face ? cardLabel(face) : "Kapalı kart"}>
      <div className="card-face card-front">
        {face && (
          <>
            <span className="card-corner">
              <span>{face.rank}</span>
              <span>{SUIT[face.suit]}</span>
            </span>
            <span className="card-center">{SUIT[face.suit]}</span>
          </>
        )}
      </div>
      <div className="card-face card-back-face">
        <span className="card-back-mark">♠</span>
      </div>
    </div>
  );
}
