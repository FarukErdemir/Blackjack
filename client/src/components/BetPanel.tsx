import { useEffect, useState } from "react";
import type { ClientTable, PublicPlayer } from "shared";
import { POWER_BLACKJACK_POINTS, POWER_CARDS, POWER_DECK_COPIES, POWER_DECK_COST, POWER_WIN_POINTS } from "shared";
import type { GameSocket } from "../socket";
import { formatChips } from "../ui";

const CHIPS = [10, 25, 50, 100, 500];
const CHIP_TONES: Record<number, string> = { 10: "red", 25: "green", 50: "blue", 100: "black", 500: "violet" };

type Props = {
  table: ClientTable;
  own: PublicPlayer;
  socket: GameSocket;
  connected: boolean;
};

export function BetPanel({ table, own, socket, connected }: Props) {
  const [value, setValue] = useState(String(own.bet));
  const maxAvailable = Math.min(table.settings.maxBet, own.chips);
  const canReady = connected && !own.ready && own.bet >= table.settings.minBet && own.bet <= own.chips && own.bet <= table.settings.maxBet;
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

  const addChip = (chip: number) => {
    sendBet(own.bet + chip);
  };

  // Çipten oyuncunun bahis noktasına uçan disk; motion azaltma tercihine saygılı.
  const flyChip = (origin: HTMLElement) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(own.id) : own.id;
    const spot = document.querySelector<HTMLElement>(`[data-bet-spot="${escaped}"]`);
    if (!spot) return;
    const from = origin.getBoundingClientRect();
    const to = spot.getBoundingClientRect();
    const chip = document.createElement("span");
    chip.className = "fly-chip";
    chip.setAttribute("aria-hidden", "true");
    chip.style.left = `${from.left + from.width / 2 - 11}px`;
    chip.style.top = `${from.top + from.height / 2 - 11}px`;
    document.body.appendChild(chip);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const animation = chip.animate(
      [
        { transform: "translate3d(0,0,0) scale(1)", opacity: 1 },
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(.6)`, opacity: 0.85 },
      ],
      { duration: 460, easing: "cubic-bezier(.2,.9,.3,1)" },
    );
    animation.onfinish = () => chip.remove();
  };

  return (
    <section className="action-panel bet-panel" aria-label="Bahis">
      <div className="action-head">
        <p className="eyebrow">Bahisler açık</p>
        <h2>Bahsini seç</h2>
      </div>

      <div className="bet-summary">
        <div className="bet-summary-main">
          <span className="bet-label">Bahsin</span>
          <strong className="bet-amount">{formatChips(own.bet)} <small>fiş</small></strong>
        </div>
        <span className="bet-available">Kullanılabilir <b>{formatChips(own.chips)}</b></span>
      </div>

      <div className="chip-row" aria-label="Hızlı bahis çipleri">
        {chips.map((chip) => (
          <button
            type="button"
            className={`chip chip-denom chip-${CHIP_TONES[chip] ?? "gold"}`}
            key={chip}
            aria-label={`Bahsine ${formatChips(chip)} fiş ekle`}
            title={`+${formatChips(chip)} fiş`}
            onClick={(event) => {
              addChip(chip);
              const tray = document.querySelector<HTMLElement>("[data-dealer-tray]");
              flyChip(tray && tray.offsetParent ? tray : event.currentTarget);
            }}
            disabled={!connected || own.ready || own.bet >= maxAvailable}
          >
            <span>+{chip}</span>
          </button>
        ))}
        <button
          type="button"
          className="chip chip-max"
          onClick={() => sendBet(maxAvailable)}
          disabled={!connected || own.ready || maxAvailable < table.settings.minBet}
        >
          Maks
        </button>
        <button type="button" className="chip chip-clear" onClick={() => sendBet(0)} disabled={!connected || own.ready || own.bet === 0}>
          Temizle
        </button>
      </div>

      <div className="bet-input-row">
        <label className="field bet-input">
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
        <button type="button" className="button button-small" onClick={commit} disabled={!connected || own.ready}>
          Uygula
        </button>
        {own.chips < table.settings.minBet && (
          <button type="button" className="button button-ghost" onClick={() => socket.emit("rebuy")} disabled={!connected}>
            Fiş al
          </button>
        )}
      </div>

      <div className="bet-footer">
        <div className="bet-footer-copy">
          <p className="form-note">
            {own.ready
              ? "Hazırsın. Diğer oyuncuların hazır olması bekleniyor."
              : "Bahsini koy ve Hazır'a bas. Herkes hazır olunca el otomatik dağıtılır."}
          </p>
          <p className="form-note bet-limits">
            Bahis {formatChips(table.settings.minBet)}–{formatChips(table.settings.maxBet)} fiş arasında olmalı.
          </p>
        </div>
        {own.ready ? (
          <button type="button" className="button button-deal" onClick={() => socket.emit("setReady", false)} disabled={!connected}>
            Hazırı geri al
          </button>
        ) : (
          <button type="button" className="button button-primary button-deal" onClick={() => socket.emit("setReady", true)} disabled={!canReady}>
            Hazır
          </button>
        )}
      </div>

      {table.settings.mode === "power" && table.settings.powerMode === "deck" && (
        <section className="power-shop power-deck-shop" aria-label="Güç destesi">
          <div className="power-shop-head">
            <h3>✦ Güç destesi</h3>
            <span className="power-points" title="Güç puanın">{own.powerPoints} puan</span>
          </div>
          <div className="power-deck-draw">
            <div>
              <strong>Desteden rastgele kart çek</strong>
              <p>Hangi güç kartının geleceği belli olmaz; ücret her zaman sabit.</p>
            </div>
            <button
              type="button"
              className="button button-small power-buy"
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
                <article className="power-card" key={card.id}>
                  <div className="power-card-title">
                    <strong>{card.name}</strong>
                    <span className="power-cost">{owned > 0 ? `${owned} adet` : "—"}</span>
                  </div>
                  <p>{card.description}</p>
                </article>
              );
            })}
          </div>
          <p className="form-note power-hint">
            Her çekim {POWER_DECK_COST} puan. Destede her karttan {POWER_DECK_COPIES} adet var; deste bitince yeniden karılır. Kazanılan her el {POWER_WIN_POINTS}, blackjack {POWER_BLACKJACK_POINTS} güç puanı verir. Kartlar sıran geldiğinde kullanılır.
          </p>
        </section>
      )}
      {table.settings.mode === "power" && table.settings.powerMode === "shop" && (
        <section className="power-shop" aria-label="Güç kartı dükkânı">
          <div className="power-shop-head">
            <h3>✦ Güç dükkânı</h3>
            <span className="power-points" title="Güç puanın">{own.powerPoints} puan</span>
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
                      className="button button-small power-buy"
                      onClick={() => socket.emit("buyPower", card.id)}
                      disabled={!connected || own.powerPoints < card.cost}
                    >
                      Satın al
                    </button>
                    {owned > 0 && <span className="power-owned">{owned} adet</span>}
                  </div>
                </article>
              );
            })}
          </div>
          <p className="form-note power-hint">
            Kazanılan her el {POWER_WIN_POINTS}, blackjack {POWER_BLACKJACK_POINTS} güç puanı verir. Kartlar sıran geldiğinde kullanılır.
          </p>
        </section>
      )}
    </section>
  );
}
