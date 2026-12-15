import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Hand, Phase, PublicPlayer } from "shared";
import { findPowerCard, handValue } from "shared";
import { formatChips, handNet, handStatusLabel, playerNet, resultClass, resultLabel, signedChips } from "../ui";
import { CardView } from "./Card";

type Props = {
  player: PublicPlayer;
  ownId: string;
  phase: Phase;
  round: number;
  seatIndex: number;
  seatCount: number;
  power?: boolean;
};

/** Bahis/chip sayacını yumuşakça kaydırır. */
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
const CHIP_TONES: Record<number, string> = {
  500: "violet",
  100: "black",
  50: "blue",
  25: "green",
  10: "red",
  5: "orange",
  1: "silver",
};
const MAX_STACK_CHIPS = 10;

type StackChip = { value: number; tone: string };

/** Bahsi büyükten küçüğe çip kırılımına ayırır (340 → 100×3, 25, 10, 5). */
function chipBreakdown(amount: number): StackChip[] {
  let remaining = Math.max(0, Math.trunc(amount));
  const chips: StackChip[] = [];
  for (const denom of DENOMINATIONS) {
    while (remaining >= denom && chips.length < MAX_STACK_CHIPS) {
      chips.push({ value: denom, tone: CHIP_TONES[denom] });
      remaining -= denom;
    }
  }
  return chips;
}

/** Kumar masasındaki ev plakası (home plate) bahis alanı. */
export function BetPlate({ ghost = false }: { ghost?: boolean }) {
  return (
    <svg
      className={`bet-plate${ghost ? " bet-plate-ghost" : ""}`}
      viewBox="0 0 100 74"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        className="bet-plate-outer"
        d="M50 3 L95 27 V62 Q95 70 87 70 H13 Q5 70 5 62 V27 Z"
        vectorEffect="non-scaling-stroke"
      />
      <path
        className="bet-plate-inner"
        d="M50 11 L87 31 V60 Q87 63 83 63 H17 Q13 63 13 60 V31 Z"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function HandView({
  hand,
  handIndex,
  active,
  phase,
  player,
  round,
  seatIndex,
}: {
  hand: Hand;
  handIndex: number;
  active: boolean;
  phase: Phase;
  player: PublicPlayer;
  round: number;
  seatIndex: number;
}) {
  const total = handValue(hand.cards);
  const showResult = (phase === "settled" || phase === "over") && hand.result !== undefined;
  const count = hand.cards.length;
  const spread = count <= 3 ? 7 : count <= 5 ? 5 : 3.6;
  const step = count <= 3 ? 0.6 : count <= 5 ? 0.52 : 0.42;
  const center = (count - 1) / 2;

  return (
    <div
      className={`hand${active ? " hand-active" : ""}${hand.fromSplit ? " hand-split" : ""}${hand.status === "bust" ? " hand-bust" : ""}${showResult ? ` ${resultClass(hand)}` : ""}`}
      aria-label={`El ${handIndex + 1}, toplam ${total}`}
    >
      <div className="hand-fan">
        {hand.cards.map((card, index) => {
          const offset = index - center;
          return (
            <div
              className="deal-slot"
              key={`${card.rank}${card.suit}-${index}`}
              data-deal-key={`${round}|${player.id}|${handIndex}|${index}`}
              data-deal-order={1 + (handIndex + index) * 5 + seatIndex}
              style={{ zIndex: index + 1, marginLeft: index === 0 ? 0 : `calc(var(--card-w) * -${step})` } as CSSProperties}
            >
              <div
                className="fan"
                style={{ "--fan-rot": `${offset * spread}deg`, "--fan-lift": `${Math.abs(offset) * 3.6}px` } as CSSProperties}
              >
                <CardView card={card} />
              </div>
            </div>
          );
        })}
        {count === 0 && <span className="hand-empty" aria-hidden="true" />}
      </div>

      <div className="hand-meta">
        <span className="hand-total">{total}</span>
        <span className="hand-state">{hand.fromSplit ? `split · ${handStatusLabel(hand)}` : handStatusLabel(hand)}</span>
        {active && <span className="hand-turn">SIRA</span>}
        {showResult && (
          <span className={`hand-result ${resultClass(hand)}`}>
            {resultLabel(hand)} <strong>{signedChips(handNet(hand))}</strong>
          </span>
        )}
      </div>
    </div>
  );
}

export function Seat({ player, ownId, phase, round, seatIndex, seatCount, power = false }: Props) {
  const own = player.id === ownId;
  const settled = phase === "settled" || phase === "over";
  const net = playerNet(player);
  const dealSeat = power && seatCount > 0 ? (seatIndex - ((round - 1) % seatCount) + seatCount) % seatCount : seatIndex;
  // stake moves into hands after the deal; keep chips on the spot all round
  const wager = player.bet > 0 ? player.bet : player.hands.reduce((sum, hand) => sum + hand.stake, 0);
  const animatedWager = useTween(wager);
  const stack = chipBreakdown(wager);
  const insurance = player.insurance;
  const insuranceVisible = phase === "insurance" || player.insurancePayout > 0 || (insurance ?? 0) > 0;
  const multi = player.hands.length > 1;
  const style = { "--seat-color": player.color } as CSSProperties;

  return (
    <article
      className={`seat${own ? " seat-own" : ""}${player.connected ? "" : " seat-offline"}${multi ? " seat-multi" : ""}`}
      style={style}
      aria-label={`${player.name} koltuğu`}
    >
      <div className="seat-hand-zone">
        {player.hands.length > 0 ? (
          <div className={`seat-hands${multi ? " seat-hands-multi" : ""}`}>
            {player.hands.map((hand, index) => (
              <HandView
                key={`${player.id}-hand-${index}`}
                hand={hand}
                handIndex={index}
                active={phase === "playing" && player.activeHand === index}
                phase={phase}
                player={player}
                round={round}
                seatIndex={dealSeat}
              />
            ))}
          </div>
        ) : (
          <p className="seat-waiting">
            {phase === "betting"
              ? player.ready
                ? "Hazır"
                : player.bet > 0
                  ? "Bahsini onayla"
                  : "Bahsini koy"
              : phase === "insurance"
                ? "Sigorta bekleniyor"
                : "El bekleniyor"}
          </p>
        )}
      </div>

      <div
        className={`seat-bet${wager > 0 ? " seat-bet-live" : ""}`}
        data-bet-spot={player.id}
        aria-label={`${player.name} bahsi ${formatChips(wager)} fiş`}
      >
        <BetPlate />
        {wager > 0 ? (
          <>
            <span className="chip-stack" key={wager} aria-hidden="true">
              {stack.map((chip, index) => (
                <span
                  className={`bet-chip chip-stack-${chip.tone}`}
                  key={`${chip.value}-${index}`}
                  style={{ "--chip-index": index, zIndex: index + 1 } as CSSProperties}
                />
              ))}
            </span>
            <span className="seat-bet-amount">{formatChips(animatedWager)}</span>
          </>
        ) : (
          <span className="bet-empty">BAHİS</span>
        )}
      </div>

      {insuranceVisible && (
        <div className={`seat-insurance${insurance === null ? " pending" : ""}`}>
          <span>Sigorta</span>
          <strong>{insurance === null ? "…" : insurance === 0 ? "geçti" : `${formatChips(insurance)} fiş`}</strong>
          {settled && insurance !== null && insurance > 0 && (
            <span className={player.insurancePayout > 0 ? "positive" : "negative"}>{signedChips(player.insurancePayout - insurance)}</span>
          )}
        </div>
      )}

      <div className="seat-plate">
        <span className="seat-dot" aria-hidden="true" />
        <span className="seat-name">{player.name}</span>
        {own && <span className="you-badge">sen</span>}
        {!player.connected && <span className="offline-badge">çevrimdışı</span>}
        <span className="seat-chips">
          {formatChips(player.chips)} <small>fiş</small>
        </span>
        {power && (
          <span className="seat-power" title="Güç puanı">
            ✦ {player.powerPoints}
          </span>
        )}
        {power && player.powerUsed && (
          <span className="seat-power-used" title={`Bu tur kullanıldı: ${findPowerCard(player.powerUsed)?.name ?? player.powerUsed}`}>
            ⚡
          </span>
        )}
        {settled && <span className={`seat-net ${net > 0 ? "positive" : net < 0 ? "negative" : ""}`}>{signedChips(net)}</span>}
      </div>
    </article>
  );
}