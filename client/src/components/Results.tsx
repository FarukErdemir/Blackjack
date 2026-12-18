import type { ClientTable, PublicPlayer } from "shared";
import { findPowerCard, handValue, isSoft, POWER_BLACKJACK_POINTS, POWER_WIN_POINTS } from "shared";
import type { GameSocket } from "../socket";
import { formatChips, handNet, playerNet, resultClass, resultLabel, signedChips } from "../ui";

type Props = {
  table: ClientTable;
  own: PublicPlayer;
  socket: GameSocket;
  connected: boolean;
};

export function Results({ table, own, socket, connected }: Props) {
  const dealerTotal = handValue(table.dealer.cards);
  const dealerNatural = table.dealer.cards.length === 2 && dealerTotal === 21;
  const dealerNote = dealerTotal > 21
    ? "battı"
    : dealerNatural
      ? "blackjack"
      : isSoft(table.dealer.cards)
        ? `yumuşak ${dealerTotal}`
        : "durdu";
  const net = playerNet(own);
  const insurance = own.insurance ?? 0;
  const insuranceNet = own.insurancePayout - insurance;
  const powerMode = table.settings.mode === "power";
  const shuffleCard = findPowerCard("shuffle");
  const canShuffle = powerMode && own.powerUsed === null && own.powerCards.includes("shuffle");

  return (
    <>
      <div className="bet-summary result-turn">
        <span className="turn-dot" aria-hidden="true" />
        <div className="bet-summary__copy">
          <p className="bet-summary__turn">El {table.round} bitti</p>
          <p className="bet-summary__stake">
            Krupiye <strong>{dealerTotal} · {dealerNote}</strong>
          </p>
        </div>
      </div>

      <div className="result-rows arden-result-rows">
        {own.hands.map((hand, index) => (
          <div className={`result-row ${resultClass(hand)}`} key={`result-${index}`}>
            <span>El {index + 1}</span>
            <span>{handValue(hand.cards)} puan · {formatChips(hand.stake)} jeton</span>
            <strong>
              {resultLabel(hand)}
              {powerMode && hand.result === "win" && (
                <span className="result-power">
                  {" "}+{hand.status === "blackjack" ? POWER_BLACKJACK_POINTS : POWER_WIN_POINTS} ✦
                </span>
              )}
            </strong>
            <b>{signedChips(handNet(hand))}</b>
          </div>
        ))}
        {insurance > 0 && (
          <div className={`result-row ${insuranceNet > 0 ? "result-win" : "result-lose"}`}>
            <span>Sigorta</span>
            <span>{formatChips(insurance)} jeton</span>
            <strong>{insuranceNet > 0 ? "Kazandı" : "Kaybetti"}</strong>
            <b>{signedChips(insuranceNet)}</b>
          </div>
        )}
      </div>

      <div className="result-total">
        <span>Bu elin neti</span>
        <strong>{signedChips(net)}</strong>
        <small>{formatChips(own.chips)} jetonun var{powerMode ? ` · ✦ ${own.powerPoints}` : ""}</small>
      </div>

      <div className="result-actions">
        {canShuffle && (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => socket.emit("usePower", "shuffle")}
            disabled={!connected}
            title={shuffleCard?.description}
          >
            {shuffleCard?.name ?? "Kart Karıştırma"}
          </button>
        )}
        <button type="button" className="btn btn--primary" onClick={() => socket.emit("nextRound")} disabled={!connected}>
          Yeni el
        </button>
      </div>
    </>
  );
}
