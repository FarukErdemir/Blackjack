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
  const stealTargets = table.players.filter((player) => player.id !== own.id && player.hands.some((hand) => hand.cards.length > 0));
  const transferPrompt = own.powerPrompt === "transfer";
  const equalizerPrompt = own.powerPrompt === "equalizer";

  return (
    <section className="action-panel actions-panel" aria-label="Oyun aksiyonları">
      <div className="action-head">
        <p className="eyebrow">{own.powerPrompt ? "Güç kartı kararı" : active ? "Sıra sende" : "Bekleniyor"}</p>
        <h2>{transferPrompt || equalizerPrompt ? "Patladın!" : active ? `El ${activeIndex! + 1} / ${own.hands.length}` : otherActive ? "Sıra diğer oyuncuda" : "Eller değerlendiriliyor"}</h2>
      </div>

      {active ? (
        transferPrompt ? (
          <div className="power-prompt" role="alertdialog" aria-label="Kart Aktarımı kararı">
            <p>
              Patladın! Son çekilen kartı sonraki rakibe aktarmak için <strong>Kart Aktarımı</strong> güç kartını kullanmak ister misin?
            </p>
            <div className="action-buttons">
              <button
                type="button"
                className="button button-primary"
                onClick={() => socket.emit("usePower", "transfer")}
                disabled={!connected}
              >
                Evet, kartı aktar
              </button>
              <button
                type="button"
                className="button"
                onClick={() => socket.emit("declinePower")}
                disabled={!connected}
              >
                Hayır, batır
              </button>
            </div>
          </div>
        ) : equalizerPrompt ? (
          <div className="power-prompt" role="alertdialog" aria-label="Eşitleme kararı">
            <p>
              Patladın! Batmamak için <strong>Eşitleme</strong> güç kartını kullanmak ister misin?
            </p>
            <div className="action-buttons">
              <button
                type="button"
                className="button button-primary"
                onClick={() => socket.emit("usePower", "equalizer")}
                disabled={!connected}
              >
                Evet, batma
              </button>
              <button
                type="button"
                className="button"
                onClick={() => socket.emit("declinePower")}
                disabled={!connected}
              >
                Hayır, batır
              </button>
            </div>
          </div>
        ) : (
        <>
          <div className="active-hand-summary">
            <span>El toplamı</span>
            <strong>{handValue(active.cards)}</strong>
            <span className="muted">{active.doubled ? "ikiye katlandı" : active.fromSplit ? "ayrılmış el" : "normal el"}</span>
          </div>
          <div className="action-buttons">
            <button type="button" className="button button-primary" onClick={() => socket.emit("hit")} disabled={!connected}>
              Kart çek
            </button>
            <button type="button" className="button" onClick={() => socket.emit("stand")} disabled={!connected}>
              Dur
            </button>
            <button
              type="button"
              className="button"
              onClick={() => socket.emit("double")}
              disabled={!connected || !canDouble}
              title={canDouble ? "Bahsi ikiye katla ve tek kart çek" : "İkiye katlamak için iki kart ve yeterli fiş gerekir"}
            >
              İkiye katla
            </button>
            <button
              type="button"
              className="button"
              onClick={() => socket.emit("split")}
              disabled={!connected || !canSplit}
              title={canSplit ? "Aynı ranktaki kartları ayır" : "Ayırmak için aynı rankta iki kart ve yeterli fiş gerekir"}
            >
              Ayır
            </button>
          </div>
          {powerMode && (
            <div className="power-tray">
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
                      className="button button-small power-use"
                      key={id}
                      onClick={() => {
                        if (id === "steal") setStealOpen((open) => !open);
                        else socket.emit("usePower", id);
                      }}
                      disabled={!connected}
                      title={card.description}
                    >
                      {card.name} kullan
                    </button>
                  );
                })
              )}
              {!own.powerUsed && stealOpen && powerInventory.includes("steal") && (
                <div className="power-steal">
                  <span className="power-note">Çalınacak kartı seç:</span>
                  {stealTargets.length === 0 ? (
                    <span className="power-note">Rakiplerde çalınacak kart yok.</span>
                  ) : (
                    stealTargets.flatMap((opponent) =>
                      opponent.hands.flatMap((hand, handIndex) =>
                        hand.cards.map((stolenCard, cardIndex) => (
                          <button
                            type="button"
                            className="button button-small power-use"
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
          <p className="form-note action-note">
            {active.cards.length === 2
              ? "Kart çekebilir, durabilir, ikiye katlayabilir veya aynı ranktaki kartları ayırabilirsin."
              : "Kart çektikten sonra yalnızca dur veya devam edebilirsin."}
          </p>
        </>
        )
      ) : (
        <div className="waiting-state">
          <span className="waiting-spinner" aria-hidden="true" />
          <p>{otherActive ? "Diğer oyuncular oynuyor…" : "Eller değerlendiriliyor…"}</p>
          <p className="form-note">Süre sonunda aktif eller otomatik durur.</p>
        </div>
      )}
    </section>
  );
}
