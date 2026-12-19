import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Hand, Phase, PublicPlayer } from "shared";
import { findPowerCard, handValue } from "shared";
import { formatChips, handNet, handStatusLabel, playerNet, resultClass, resultLabel, signedChips } from "../ui";
import { CardView } from "./Card";

export type SeatSlot = "left" | "right" | "bottom" | "bottom-left" | "lower-right";

type Props = {
  player: PublicPlayer;
  ownId: string;
  phase: Phase;
  round: number;
  slot: SeatSlot;
  power?: boolean;
  dealDelays: number[];
};

/** Bahis sayacını sunucudan gelen yeni değere yumuşakça taşır. */
function useTween(target: number, duration = 360): number {
  const [display, setDisplay] = useState(target);
  const fromRef = useRef(target);

  useEffect(() => {
    const from = fromRef.current;
    if (from === target) return;
    let raf = 0;
    const started = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (target - from) * eased));
      if (t < 1) raf = window.requestAnimationFrame(step);
    };
    fromRef.current = target;
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [target, duration]);

  return display;
}

const DENOMINATIONS = [500, 100, 50, 25, 10, 5, 1] as const;
const MAX_STACK_CHIPS = 10;

function chipTone(value: number): string {
  if (value >= 500) return "500";
  if (value >= 100) return "100";
  if (value >= 50) return "50";
  if (value >= 25) return "50";
  return "10";
}

/** Bahsi büyükten küçüğe jeton kırılımına ayırır. */
function chipBreakdown(amount: number): Array<{ value: number; tone: string }> {
  let remaining = Math.max(0, Math.trunc(amount));
  const chips: Array<{ value: number; tone: string }> = [];
  for (const denom of DENOMINATIONS) {
    while (remaining >= denom && chips.length < MAX_STACK_CHIPS) {
      chips.push({ value: denom, tone: chipTone(denom) });
      remaining -= denom;
    }
  }
  return chips;
}

function HandView({
  hand,
  handIndex,
  active,
  phase,
  dealDelays,
  dealOffset,
}: {
  hand: Hand;
  handIndex: number;
  active: boolean;
  phase: Phase;
  dealDelays: number[];
  dealOffset: number;
}) {
  const total = handValue(hand.cards);
  const showResult = (phase === "settled" || phase === "over") && hand.result !== undefined;
  const status =
    showResult && hand.result
      ? `${resultLabel(hand)} ${signedChips(handNet(hand))}`
      : hand.fromSplit
        ? `Ayrı el · ${handStatusLabel(hand)}`
        : handStatusLabel(hand);

  return (
    <div
      className={`hand arden-hand${active ? " hand--active" : ""}${hand.status === "bust" ? " hand--bust" : ""}${showResult ? ` ${resultClass(hand)}` : ""}`}
      aria-label={`El ${handIndex + 1}, toplam ${total}`}
    >
      <span className={`hand-total${active ? " hand-total--active" : ""}`} aria-label={`El toplamı ${total}`}>
        {hand.cards.length > 0 ? total : "—"}
      </span>
      <div className="hand-cards">
        {hand.cards.map((card, cardIndex) => (
          <CardView
            key={`${card.rank}${card.suit}-${cardIndex}`}
            card={card}
            className="deal-card"
            style={{ "--deal-delay": `${dealDelays[dealOffset + cardIndex] ?? 0}ms` } as CSSProperties}
          />
        ))}
        {hand.cards.length === 0 && <span className="hand-placeholder" aria-hidden="true" />}
      </div>
      <span className={`hand-state${showResult ? ` ${resultClass(hand)}` : ""}`}>{status}</span>
    </div>
  );
}

export function Seat({ player, ownId, phase, round, slot, power = false, dealDelays }: Props) {
  const own = player.id === ownId;
  const settled = phase === "settled" || phase === "over";
  const net = playerNet(player);
  const wager = player.bet > 0 ? player.bet : player.hands.reduce((sum, hand) => sum + hand.stake, 0);
  const animatedWager = useTween(wager);
  const stack = chipBreakdown(animatedWager);
  const insurance = player.insurance;
  const insuranceVisible = phase === "insurance" || player.insurancePayout > 0 || (insurance ?? 0) > 0;
  const multi = player.hands.length > 1;
  const active = phase === "playing" && player.activeHand !== null;
  const initial = (player.name.trim().charAt(0) || "?").toLocaleUpperCase("tr-TR");
  const waiting =
    phase === "betting"
      ? player.ready
        ? "Hazır"
        : player.bet > 0
          ? "Bahsini onayla"
          : "Bahsini koy"
      : phase === "insurance"
        ? "Sigorta bekleniyor"
        : "El bekleniyor";

  return (
    <article
      className={`player arden-seat${own ? " player--self" : ""}${player.connected ? "" : " player--offline"}${active ? " player--active" : ""}${multi ? " player--multi" : ""}`}
      data-slot={slot}
      data-round={round}
      aria-label={`${player.name}${own ? ", senin koltuğun" : ""}`}
    >
      {player.hands.length > 0 ? (
        <div className={`player__hands${multi ? " player__hands--multi" : ""}`}>
          {player.hands.map((hand, index) => (
            <HandView
              key={`${player.id}-hand-${index}`}
              hand={hand}
              handIndex={index}
              active={phase === "playing" && player.activeHand === index}
              phase={phase}
              dealDelays={dealDelays}
              dealOffset={player.hands.slice(0, index).reduce((sum, previousHand) => sum + previousHand.cards.length, 0)}
            />
          ))}
        </div>
      ) : (
        <span className={`seat-waiting-note${player.ready ? " seat-waiting-note--ready" : ""}`}>{waiting}</span>
      )}

      <div
        className={`bet-stack arden-bet-stack${wager > 0 ? " bet-stack--live" : ""}`}
        data-bet-spot={player.id}
        role="img"
        aria-label={`${own ? "Senin bahsin" : `${player.name} bahsi`}: ${formatChips(wager)} jeton`}
      >
        {wager > 0 ? (
          <>
            <div className="bet-stack__chips" aria-hidden="true">
              {stack.map((chip, index) => (
                <span className={`chip chip--${chip.tone} chip--md`} key={`${chip.value}-${index}`}>
                  <span className="chip__value">{chip.value}</span>
                </span>
              ))}
            </div>
            <span className="bet-caption" aria-hidden="true">{formatChips(animatedWager)} jeton</span>
          </>
        ) : (
          <span className="bet-caption bet-caption--empty">Bahis yok</span>
        )}
      </div>

      {insuranceVisible && (
        <div className={`player-insurance${insurance === null ? " player-insurance--pending" : ""}`}>
          <span>Sigorta</span>
          <strong>{insurance === null ? "…" : insurance === 0 ? "geçti" : `${formatChips(insurance)} jeton`}</strong>
          {settled && insurance !== null && insurance > 0 && (
            <span className={player.insurancePayout > 0 ? "positive" : "negative"}>
              {signedChips(player.insurancePayout - insurance)}
            </span>
          )}
        </div>
      )}

      <div className={`player__identity arden-identity${active ? " player__identity--active" : ""}`}>
        <span className={`avatar arden-seat-avatar${own ? " avatar--self" : ""}`} aria-hidden="true">
          {initial}
        </span>
        <span className="player__copy">
          <span className="player__name">
            {player.name}
            {own && <span className="player__self"> · sen</span>}
          </span>
          <span className="player__wallet">
            {formatChips(player.chips)} jeton
            {power && <span> · ✦ {player.powerPoints}</span>}
            {power && player.powerUsed && (
              <span title={findPowerCard(player.powerUsed)?.name ?? player.powerUsed}> · {findPowerCard(player.powerUsed)?.name ?? "Güç"}</span>
            )}
          </span>
        </span>
        {!player.connected && <span className="player__offline">çevrimdışı</span>}
        {settled && <span className={`player__net ${net > 0 ? "positive" : net < 0 ? "negative" : ""}`}>{signedChips(net)}</span>}
        {active && <span className="turn-pip" aria-hidden="true" />}
      </div>
    </article>
  );
}
