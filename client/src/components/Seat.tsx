import type { CSSProperties } from "react";
import type { ClientTable, Hand, Phase, PublicPlayer } from "shared";
import { handValue } from "shared";
import { CardView } from "./Card";
import {
  formatChips,
  handNet,
  handStatusLabel,
  playerNet,
  resultClass,
  resultLabel,
  signedChips,
} from "../ui";

type Props = {
  player: PublicPlayer;
  ownId: string;
  phase: Phase;
};

function HandView({ hand, active, phase }: { hand: Hand; active: boolean; phase: Phase }) {
  const total = handValue(hand.cards);
  const net = handNet(hand);
  const showResult = phase === "settled" || phase === "over";
  return (
    <div className={`hand ${active ? "hand-active" : ""} ${hand.result ? `hand-${hand.result}` : ""}`}>
      <div className="hand-cards">
        {hand.cards.map((card, index) => (
          <CardView card={card} small key={`${card.rank}-${card.suit}-${index}`} />
        ))}
      </div>
      <div className="hand-meta">
        <span className="hand-total">{total}</span>
        <span className="hand-status">{hand.fromSplit ? "split · " : ""}{handStatusLabel(hand)}</span>
        {active && <span className="active-badge">aktif</span>}
      </div>
      {showResult && hand.result && (
        <div className={`hand-result ${resultClass(hand)}`}>
          {resultLabel(hand)} <strong>{signedChips(net)}</strong>
        </div>
      )}
    </div>
  );
}

export function Seat({ player, ownId, phase }: Props) {
  const own = player.id === ownId;
  const insurance = player.insurance;
  const insuranceVisible =
    phase === "insurance" || player.insurancePayout > 0 || (insurance ?? 0) > 0;
  const net = playerNet(player);
  const settled = phase === "settled" || phase === "over";
  const style = { "--seat-color": player.color } as CSSProperties;

  return (
    <article className={`seat ${own ? "seat-own" : ""} ${player.connected ? "" : "seat-offline"}`} style={style}>
      <header className="seat-head">
        <span className="seat-color" aria-hidden="true" />
        <strong className="seat-name">{player.name}</strong>
        {own && <span className="you-badge">sen</span>}
        {!player.connected && <span className="offline-badge">bağlantı yok</span>}
        <span className="seat-chips">{formatChips(player.chips)} fiş</span>
      </header>

      {phase === "betting" && (
        <div className="seat-bet">
          <span>Bahis</span>
          <strong>{formatChips(player.bet)}</strong>
        </div>
      )}

      {insuranceVisible && (
        <div className={`seat-insurance ${player.insurance === null ? "pending" : ""}`}>
          <span>Sigorta</span>
          <strong>
            {player.insurance === null
              ? "bekliyor"
              : player.insurance === 0
                ? "geçti"
                : `${formatChips(player.insurance)} fiş`}
          </strong>
          {settled && insurance !== null && insurance > 0 && (
            <span className={`insurance-net ${player.insurancePayout > 0 ? "positive" : "negative"}`}>
              {signedChips(player.insurancePayout - insurance)}
            </span>
          )}
        </div>
      )}

      <div className="seat-hands">
        {player.hands.length > 0 ? (
          player.hands.map((hand, index) => (
            <HandView
              hand={hand}
              active={phase === "playing" && player.activeHand === index}
              phase={phase}
              key={`${player.id}-hand-${index}`}
            />
          ))
        ) : (
          <p className="seat-waiting">
            {phase === "betting"
              ? "Bahisini bekliyor"
              : phase === "insurance"
                ? "Sigorta kararı bekleniyor"
                : "El bekleniyor"}
          </p>
        )}
      </div>

      {settled && (
        <div className={`seat-net ${net > 0 ? "positive" : net < 0 ? "negative" : ""}`}>
          <span>Net</span>
          <strong>{signedChips(net)}</strong>
        </div>
      )}
    </article>
  );
}