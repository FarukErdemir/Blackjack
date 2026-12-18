import { useState } from "react";
import type { ClientTable, PublicPlayer } from "shared";
import { cardLabel, findPowerCard, handValue } from "shared";
import type { GameSocket } from "../socket";

type Props = {
  table: ClientTable;
  own: PublicPlayer;
  socket: GameSocket;
  connected: boolean;
};

export function Actions({ table, own, socket, connected }: Props) {
  const activeIndex = own.activeHand;
  const active = activeIndex !== null ? own.hands[activeIndex] : undefined;
  const canSplit =
    active !== undefined &&
    active.cards.length === 2 &&
    active.cards[0].rank === active.cards[1].rank &&
    own.hands.length < 4 &&
    own.chips >= active.stake;
  const canDouble = active !== undefined && active.cards.length === 2 && own.chips >= active.stake;
  const otherActive = table.players.some(
    (player) => player.id !== own.id && player.activeHand !== null && player.hands[player.activeHand]?.status === "active",
  );
  const powerMode = table.settings.mode === "power";
  const powerInventory = [...new Set(own.powerCards)];
  const [stealOpen, setStealOpen] = useState(false);
  const stealTargets = table.players.filter(
    (player) => player.id !== own.id && player.hands.some((hand) => hand.cards.length > 0),
  );
  const transferPrompt = own.powerPrompt === "transfer";
  const equalizerPrompt = own.powerPrompt === "equalizer";

  const headline = transferPrompt || equalizerPrompt
    ? "Patladın!"
    : active
      ? `El ${activeIndex! + 1} / ${own.hands.length}`
      : otherActive
        ? "Sıra diğer oyuncuda"
        : "Eller değerlendiriliyor";
  const detail = active
    ? `El toplamı ${handValue(active.cards)} · ${active.doubled ? "ikiye katlandı" : active.fromSplit ? "ayrılmış el" : "normal el"}`
    : otherActive
      ? "Diğer oyuncunun kararı bekleniyor"
      : "Krupiye sırası hazırlanıyor";

  return (
    <>
      <div className="bet-summary">
        <span className={`turn-dot${active || transferPrompt || equalizerPrompt ? "" : " turn-dot--quiet"}`} aria-hidden="true" />
        <div className="bet-summary__copy">
          <p className="bet-summary__turn">{headline}</p>
          <p className="bet-summary__stake">{detail}</p>
        </div>
      </div>

      <div className="action-group" role="group" aria-label="Blackjack aksiyonları">
        {transferPrompt ? (
          <>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => socket.emit("usePower", "transfer")}
              disabled={!connected}
            >
              Kartı aktar
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => socket.emit("declinePower")} disabled={!connected}>
              Batır
            </button>
          </>
        ) : equalizerPrompt ? (
          <>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => socket.emit("usePower", "equalizer")}
              disabled={!connected}
            >
              Eşitlemeyi kullan
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => socket.emit("declinePower")} disabled={!connected}>
              Batır
            </button>
          </>
        ) : active ? (
          <>
            <button type="button" className="btn btn--secondary" onClick={() => socket.emit("hit")} disabled={!connected}>
              Kart İste
            </button>
            <button type="button" className="btn btn--primary" onClick={() => socket.emit("stand")} disabled={!connected}>
              Dur
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => socket.emit("double")}
              disabled={!connected || !canDouble}
              title={canDouble ? "Bahsi ikiye katla ve tek kart çek" : "İkiye katlamak için iki kart ve yeterli jeton gerekir"}
            >
              İkiye Katla
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => socket.emit("split")}
              disabled={!connected || !canSplit}
              title={canSplit ? "Aynı ranktaki kartları ayır" : "Ayırmak için aynı rankta iki kart ve yeterli jeton gerekir"}
            >
              Böl
            </button>
          </>
        ) : (
          <span className="action-wait-message">{otherActive ? "Diğer oyuncular oynuyor…" : "Eller değerlendiriliyor…"}</span>
        )}
      </div>

      {active && !transferPrompt && !equalizerPrompt && powerMode && (
        <div className="power-tray arden-power-tray">
          <span className="power-tray-label">✦ {own.powerPoints} güç puanı</span>
          {own.powerUsed ? (
            <span className="power-note">
              Bu tur kullandın: {findPowerCard(own.powerUsed)?.name ?? own.powerUsed}
            </span>
          ) : powerInventory.length === 0 ? (
            <span className="power-note">
              {table.settings.powerMode === "deck"
                ? "Bahis turunda desteden güç kartı çekebilirsin."
                : "Bahis turunda güç kartı alabilirsin."}
            </span>
          ) : (
            powerInventory.map((id) => {
              const card = findPowerCard(id);
              if (!card) return null;
              if (card.id === "transfer") {
                return (
                  <span className="power-note" key={id} title={card.description}>
                    {card.name}: patlama anında sorulur
                  </span>
                );
              }
              if (card.id === "shuffle") {
                return (
                  <span className="power-note" key={id} title={card.description}>
                    {card.name}: el sonuçlandıktan sonra kullanılır
                  </span>
                );
              }
              return (
                <button
                  type="button"
                  className="btn btn--secondary power-use"
                  key={id}
                  onClick={() => {
                    if (id === "steal") setStealOpen((open) => !open);
                    else socket.emit("usePower", id);
                  }}
                  disabled={!connected}
                  title={card.description}
                >
                  {card.name}
                </button>
              );
            })
          )}
          {!own.powerUsed && stealOpen && powerInventory.includes("steal") && (
            <div className="power-steal arden-power-steal">
              <span className="power-note">Çalınacak kartı seç:</span>
              {stealTargets.length === 0 ? (
                <span className="power-note">Rakiplerde çalınacak kart yok.</span>
              ) : (
                stealTargets.flatMap((opponent) =>
                  opponent.hands.flatMap((hand, handIndex) =>
                    hand.cards.map((stolenCard, cardIndex) => (
                      <button
                        type="button"
                        className="btn btn--ghost power-use"
                        key={`${opponent.id}-${handIndex}-${cardIndex}`}
                        onClick={() => {
                          socket.emit("usePower", "steal", opponent.id, handIndex, cardIndex);
                          setStealOpen(false);
                        }}
                        disabled={!connected}
                        title={cardLabel(stolenCard)}
                      >
                        {opponent.name} · El {handIndex + 1}: {cardLabel(stolenCard)}
                      </button>
                    )),
                  ),
                )
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
