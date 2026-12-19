import { useEffect, useState } from "react";
import type { ClientTable, PublicPlayer } from "shared";
import { POWER_BLACKJACK_POINTS, POWER_CARDS, POWER_DECK_COPIES, POWER_DECK_COST, POWER_WIN_POINTS } from "shared";
import type { GameSocket } from "../socket";
import { formatChips } from "../ui";

const CHIPS = [1, 5, 10, 25, 50, 100, 500] as const;
const CHIP_TONES: Record<number, string> = { 1: "pearl", 5: "wine", 10: "red", 25: "green", 50: "blue", 100: "black", 500: "gold" };

type Props = {
  table: ClientTable;
  own: PublicPlayer;
  socket: GameSocket;
  connected: boolean;
};

export function BetPanel({ table, own, socket, connected }: Props) {
  const [value, setValue] = useState(String(own.bet));
  const maxAvailable = Math.min(table.settings.maxBet, own.chips);
  const canReady =
    connected &&
    !own.ready &&
    own.bet >= table.settings.minBet &&
    own.bet <= own.chips &&
    own.bet <= table.settings.maxBet;
  const chips = CHIPS.filter((chip) => chip <= table.settings.maxBet);

  useEffect(() => {
    setValue(String(own.bet));
  }, [own.bet]);

  const sendBet = (amount: number) => {
    const clamped = Math.min(Math.max(0, Math.trunc(amount)), maxAvailable);
    socket.emit("setBet", clamped);
    setValue(String(clamped));
  };

  const commit = () => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      setValue(String(own.bet));
      return;
    }
    sendBet(parsed);
  };

  return (
    <section className="bet-panel arden-bet-panel" aria-label="Bahis">
      <div className="bet-panel__intro">
        <div>
          <p className="modal-eyebrow">Bahisler açık</p>
          <h2>Bahsini seç</h2>
        </div>
        <div className="bet-readout">
          <span>Bahsin</span>
          <strong>{formatChips(own.bet)} <small>jeton</small></strong>
          <em>Kullanılabilir {formatChips(own.chips)}</em>
        </div>
      </div>

      <div className="chip-row arden-chip-row" aria-label="Hızlı bahis jetonları">
        {chips.map((chip) => (
          <button
            type="button"
            className={`bet-quick-chip bet-quick-chip--${CHIP_TONES[chip] ?? "gold"}`}
            key={chip}
            aria-label={`Bahsine ${formatChips(chip)} jeton ekle`}
            title={`+${formatChips(chip)} jeton`}
            onClick={() => sendBet(own.bet + chip)}
            disabled={!connected || own.ready || own.bet >= maxAvailable}
          >
            +{chip}
          </button>
        ))}
        <button
          type="button"
          className="bet-quick-chip bet-quick-chip--max"
          onClick={() => sendBet(maxAvailable)}
          disabled={!connected || own.ready || maxAvailable < table.settings.minBet}
        >
          Maks
        </button>
        <button
          type="button"
          className="bet-quick-chip bet-quick-chip--clear"
          onClick={() => sendBet(0)}
          disabled={!connected || own.ready || own.bet === 0}
        >
          Temizle
        </button>
      </div>

      <div className="bet-input-row">
        <label className="field bet-input arden-field">
          <span>Tam tutar</span>
          <input
            type="number"
            min={0}
            max={maxAvailable}
            step={1}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") commit();
            }}
            disabled={!connected || own.ready}
          />
        </label>
        <button type="button" className="btn btn--secondary btn--compact" onClick={commit} disabled={!connected || own.ready}>
          Uygula
        </button>
      </div>

      <div className="bet-ready-row">
        <p>
          {own.ready
            ? "Hazırsın. Diğer oyuncuların hazır olması bekleniyor."
            : `Bahsin ${formatChips(table.settings.minBet)}–${formatChips(table.settings.maxBet)} jeton arasında olmalı.`}
        </p>
        {own.chips < table.settings.minBet && !own.ready && (
          <button type="button" className="btn btn--ghost btn--compact" onClick={() => socket.emit("rebuy")} disabled={!connected}>
            Jeton al
          </button>
        )}
        {own.ready ? (
          <button type="button" className="btn btn--secondary" onClick={() => socket.emit("setReady", false)} disabled={!connected}>
            Hazırı geri al
          </button>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => socket.emit("setReady", true)} disabled={!canReady}>
            Hazır
          </button>
        )}
      </div>
    </section>
  );
}

export function PowerShop({ table, own, socket, connected }: Props) {
  if (table.settings.mode !== "power") return null;

  return (
    <section
      className="rail-section power-shop arden-power-shop"
      aria-label={table.settings.powerMode === "deck" ? "Güç destesi" : "Güç jetonu dükkânı"}
    >
      {table.settings.powerMode === "deck" ? (
        <>
          <div className="power-shop-head">
            <h3>✦ Güç destesi</h3>
            <span className="power-points">{own.powerPoints} puan</span>
          </div>
          <div className="power-deck-draw">
            <div>
              <strong>Desteden rastgele kart çek</strong>
              <p>Hangi kartın geleceği belli olmaz; ücret her zaman sabit.</p>
            </div>
            <button
              type="button"
              className="btn btn--primary btn--compact"
              onClick={() => socket.emit("buyPower", null)}
              disabled={!connected || own.powerPoints < POWER_DECK_COST}
            >
              Kart çek · ✦ {POWER_DECK_COST}
            </button>
          </div>
          <div className="power-list">
            {POWER_CARDS.map((card) => {
              const owned = own.powerCards.filter((id) => id === card.id).length;
              return (
                <article className="power-card" key={card.id} title={card.description}>
                  <div className="power-card-title">
                    <strong>{card.name}</strong>
                    <span className="power-cost">{owned > 0 ? `${owned} adet` : "—"}</span>
                  </div>
                  <p>{card.description}</p>
                </article>
              );
            })}
          </div>
          <p className="power-hint">
            Her çekim {POWER_DECK_COST} puan. Destede her karttan {POWER_DECK_COPIES} adet var. Kazanılan el {POWER_WIN_POINTS}, blackjack {POWER_BLACKJACK_POINTS} puan verir.
          </p>
        </>
      ) : (
        <>
          <div className="power-shop-head">
            <h3>✦ Güç dükkânı</h3>
            <span className="power-points">{own.powerPoints} puan</span>
          </div>
          <div className="power-list">
            {POWER_CARDS.map((card) => {
              const owned = own.powerCards.filter((id) => id === card.id).length;
              return (
                <article className="power-card" key={card.id}>
                  <div className="power-card-title">
                    <strong>{card.name}</strong>
                    <span className="power-cost">✦ {card.cost}</span>
                  </div>
                  <p>{card.description}</p>
                  <div className="power-card-foot">
                    <button
                      type="button"
                      className="btn btn--secondary btn--compact"
                      onClick={() => socket.emit("buyPower", card.id)}
                      disabled={!connected || own.powerPoints < card.cost}
                    >
                      Satın al
                    </button>
                    {owned > 0 && <span>{owned} adet</span>}
                  </div>
                </article>
              );
            })}
          </div>
          <p className="power-hint">
            Kazanılan her el {POWER_WIN_POINTS}, blackjack {POWER_BLACKJACK_POINTS} güç puanı verir. Kartlar sıran geldiğinde kullanılır.
          </p>
        </>
      )}
    </section>
  );
}
