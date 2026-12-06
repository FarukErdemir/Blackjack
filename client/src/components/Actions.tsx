import type { ClientTable, PublicPlayer } from "shared";
import { handValue } from "shared";
import type { GameSocket } from "../socket";
import { Countdown } from "./Countdown";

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

  return (
    <section className="action-panel actions-panel" aria-label="Oyun aksiyonları">
      <div className="action-head">
        <div>
          <p className="eyebrow">Sıra sende</p>
          <h2>{active ? `El ${activeIndex! + 1} / ${own.hands.length}` : "Oynuyorsun"}</h2>
        </div>
        <Countdown deadline={table.deadline} label="Kalan" />
      </div>

      {active ? (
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
          <p className="form-note">
            {active.cards.length === 2
              ? "Kart çekebilir, durabilir, ikiye katlayabilir veya aynı ranktaki kartları ayırabilirsin."
              : "Kart çektikten sonra yalnızca dur veya devam edebilirsin."}
          </p>
        </>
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
