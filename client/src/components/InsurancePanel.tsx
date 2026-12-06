import type { ClientTable, PublicPlayer } from "shared";
import { handValue } from "shared";
import type { GameSocket } from "../socket";
import { formatChips } from "../ui";
import { CardView } from "./Card";
import { Countdown } from "./Countdown";

type Props = {
  table: ClientTable;
  own: PublicPlayer;
  socket: GameSocket;
  connected: boolean;
};

export function InsurancePanel({ table, own, socket, connected }: Props) {
  const upcard = table.dealer.cards[0];
  const firstHand = own.hands[0];
  const maxInsurance = firstHand ? Math.min(Math.floor(firstHand.stake / 2), own.chips) : 0;
  const pending = table.players.filter((player) => player.insurance === null).length;
  const decided = own.insurance !== null;

  return (
    <section className="action-panel insurance-panel" aria-label="Sigorta">
      <div className="action-head">
        <div>
          <p className="eyebrow">Krupiye A gösteriyor</p>
          <h2>Sigorta ister misin?</h2>
        </div>
        <Countdown deadline={table.deadline} label="Kalan" />
      </div>

      <div className="dealer-upcard">
        <span>Krupiyenin açık kartı</span>
        {upcard ? <CardView card={upcard} small /> : null}
        {upcard && <strong>{handValue([upcard])} / 11</strong>}
      </div>

      {!decided ? (
        <>
          <p className="insurance-copy">
            Sigorta, krupiyenin blackjack yapmasına karşı <strong>3:1</strong> öder. Bahis, ilk elinin yarısı
            kadardır (en fazla {formatChips(maxInsurance)} fiş).
          </p>
          <div className="action-buttons">
            <button
              type="button"
              className="button button-primary"
              onClick={() => socket.emit("insurance", maxInsurance)}
              disabled={!connected || maxInsurance <= 0}
            >
              Sigorta al ({formatChips(maxInsurance)} fiş)
            </button>
            <button type="button" className="button" onClick={() => socket.emit("insurance", 0)} disabled={!connected}>
              Geç
            </button>
          </div>
          <p className="form-note">{pending} oyuncu karar bekliyor. Karar vermezsen süre sonunda otomatik geçilir.</p>
        </>
      ) : (
        <div className="decision-made">
          <p>
            Kararın:{" "}
            <strong>{own.insurance === 0 ? "sigorta yok" : `${formatChips(own.insurance ?? 0)} fiş sigorta`}</strong>
          </p>
          <p className="form-note">Diğer oyuncuların kararı bekleniyor…</p>
        </div>
      )}
    </section>
  );
}
