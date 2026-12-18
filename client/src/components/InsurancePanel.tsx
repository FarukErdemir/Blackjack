import type { ClientTable, PublicPlayer } from "shared";
import { handValue } from "shared";
import type { GameSocket } from "../socket";
import { formatChips } from "../ui";
import { CardView } from "./Card";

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
    <>
      <div className="bet-summary insurance-summary">
        <span className="turn-dot" aria-hidden="true" />
        <div className="bet-summary__copy">
          <p className="bet-summary__turn">Krupiye A gösteriyor</p>
          <p className="bet-summary__stake">Sigorta ister misin?</p>
        </div>
      </div>

      <div className="insurance-upcard">
        <span>Krupiyenin açık kartı</span>
        {upcard && <CardView card={upcard} small />}
        {upcard && <strong>{handValue([upcard])} / 11</strong>}
      </div>

      {!decided ? (
        <>
          <p className="insurance-copy">
            Krupiyenin blackjack yapmasına karşı <strong>2:1</strong> öder. En fazla {formatChips(maxInsurance)} jeton.
          </p>
          <div className="action-group insurance-actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => socket.emit("insurance", maxInsurance)}
              disabled={!connected || maxInsurance <= 0}
            >
              Sigorta al · {formatChips(maxInsurance)} jeton
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => socket.emit("insurance", 0)} disabled={!connected}>
              Geç
            </button>
          </div>
          <p className="dock-inline-note">{pending} oyuncu karar bekliyor. Süre bitince otomatik geçilir.</p>
        </>
      ) : (
        <div className="decision-made">
          <p>
            Kararın: <strong>{own.insurance === 0 ? "sigorta yok" : `${formatChips(own.insurance ?? 0)} jeton sigorta`}</strong>
          </p>
          <p className="dock-inline-note">Diğer oyuncuların kararı bekleniyor…</p>
        </div>
      )}
    </>
  );
}
