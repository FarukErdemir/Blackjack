import type { ClientTable, PublicPlayer } from "shared";
import { findPowerCard, handValue, isSoft, POWER_BLACKJACK_POINTS, POWER_WIN_POINTS } from "shared";
import type { GameSocket } from "../socket";
import { formatChips, handNet, playerNet, resultClass, resultLabel, signedChips } from "../ui";
import { CardView } from "./Card";

type Props = {
  table: ClientTable;
  own: PublicPlayer;
  socket: GameSocket;
  connected: boolean;
};

export function Results({ table, own, socket, connected }: Props) {
  const dealerTotal = handValue(table.dealer.cards);
  const dealerNatural = table.dealer.cards.length === 2 && dealerTotal === 21;
  const dealerNote = dealerTotal > 21 ? "battı" : dealerNatural ? "blackjack" : isSoft(table.dealer.cards) ? `yumuşak ${dealerTotal}` : "durdu";
  const net = playerNet(own);
  const insurance = own.insurance ?? 0;
  const insuranceNet = own.insurancePayout - insurance;
  const powerMode = table.settings.mode === "power";
  const shuffleCard = findPowerCard("shuffle");
  const canShuffle = powerMode && own.powerUsed === null && own.powerCards.includes("shuffle");

  return (
    <section className="action-panel results-panel" aria-label="El sonuçları">
      <div className="action-head">
        <p className="eyebrow">El {table.round} bitti</p>
        <h2>Sonuçlar</h2>
      </div>

      <div className="dealer-summary">
        <div>
          <span className="muted">Krupiye</span>
          <strong>{dealerTotal}</strong>
          <span className="muted">{dealerNote}</span>
        </div>
        <div className="dealer-mini-cards">
          {table.dealer.cards.map((card, index) => (
            <CardView card={card} small key={`dealer-${index}`} />
          ))}
        </div>
      </div>

      <div className="result-rows">
        {own.hands.map((hand, index) => (
          <div className={`result-row ${resultClass(hand)}`} key={`result-${index}`}>
            <span>El {index + 1}</span>
            <span>
              {handValue(hand.cards)} puan · {formatChips(hand.stake)} fiş
            </span>
            <strong>
              {resultLabel(hand)}
              {powerMode && hand.result === "win" && (
                <span className="result-power">
                  {" "}+{hand.status === "blackjack" ? POWER_BLACKJACK_POINTS : POWER_WIN_POINTS} ✦
                </span>
              )}
            </strong>
            <span>{signedChips(handNet(hand))}</span>
          </div>
        ))}
        {insurance > 0 && (
          <div className={`result-row ${insuranceNet > 0 ? "result-win" : "result-lose"}`}>
            <span>Sigorta</span>
            <span>{formatChips(insurance)} fiş</span>
            <strong>{insuranceNet > 0 ? "Kazandı" : "Kaybetti"}</strong>
            <span>{signedChips(insuranceNet)}</span>
          </div>
        )}
      </div>

      <div className={`total-result ${net > 0 ? "positive" : net < 0 ? "negative" : ""}`}>
        <span>Bu elin neti</span>
        <strong>{signedChips(net)}</strong>
        <span>{formatChips(own.chips)} fişin var</span>
        {powerMode && <span className="power-total">✦ {own.powerPoints} güç puanı</span>}
      </div>

      <div className="bet-footer">
        <p className="form-note">Herhangi bir oyuncu yeni eli başlatabilir. Süre bitince otomatik başlar.</p>
        <div className="action-buttons">
          {canShuffle && (
            <button
              type="button"
              className="button"
              onClick={() => socket.emit("usePower", "shuffle")}
              disabled={!connected}
              title={shuffleCard?.description}
            >
              {shuffleCard?.name ?? "Kart Karıştırma"} kullan
            </button>
          )}
          <button type="button" className="button button-primary" onClick={() => socket.emit("nextRound")} disabled={!connected}>
            Yeni el
          </button>
        </div>
      </div>
    </section>
  );
}
