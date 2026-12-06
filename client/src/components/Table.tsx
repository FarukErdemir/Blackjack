import { useState } from "react";
import type { ClientTable } from "shared";
import { handValue } from "shared";
import type { GameSocket } from "../socket";
import { PHASE_LABEL, formatChips } from "../ui";
import { Actions } from "./Actions";
import { BetPanel } from "./BetPanel";
import { CardView } from "./Card";
import { Chat } from "./Chat";
import { Countdown } from "./Countdown";
import { InsurancePanel } from "./InsurancePanel";
import { Results } from "./Results";
import { Seat } from "./Seat";

type Props = {
  table: ClientTable;
  ownId: string;
  socket: GameSocket;
  connected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
};

function Dealer({ table }: { table: ClientTable }) {
  const cards = table.dealer.cards;
  const revealed = table.dealer.revealed;
  const total = handValue(cards);
  const upcard = cards[0];
  const showBack = cards.length > 0 && !revealed;
  const empty = cards.length === 0;

  return (
    <section className="dealer-area" aria-label="Krupiye">
      <div className="dealer-head">
        <span className="dealer-name">Krupiye</span>
        <span className="dealer-total">
          {revealed ? total : upcard ? `${handValue([upcard])} + kapalı` : "—"}
        </span>
        {revealed && total > 21 && <span className="bust-badge">battı</span>}
      </div>
      <div className="dealer-cards">
        {empty ? (
          <>
            <CardView hidden />
            <CardView hidden />
          </>
        ) : (
          cards.map((card, index) => <CardView card={card} key={`dealer-${index}`} />)
        )}
        {showBack && <CardView hidden />}
      </div>
      <p className="dealer-hint">
        {table.phase === "insurance"
          ? "Krupiyenin kapalı kartı sigorta kararından sonra açılır."
          : revealed
            ? "Krupiye eli açık."
            : "Krupiyenin kapalı kartı gizli."}
      </p>
    </section>
  );
}

function OverPanel({ table, socket, connected, onLeave }: { table: ClientTable; socket: GameSocket; connected: boolean; onLeave: () => void }) {
  const winner = table.winner ? table.players.find((player) => player.id === table.winner) : undefined;
  const ranking = [...table.players].sort((a, b) => b.chips - a.chips);
  return (
    <section className="action-panel over-panel" aria-label="Oyun sonucu">
      <p className="eyebrow">Oyun bitti</p>
      <h2>{winner ? `${winner.name} kazandı` : "Berabere"}</h2>
      <div className="ranking">
        {ranking.map((player, index) => (
          <div className="ranking-row" key={player.id}>
            <span className="ranking-place">{index + 1}</span>
            <span className="ranking-name" style={{ color: player.color }}>{player.name}</span>
            <strong>{formatChips(player.chips)} fiş</strong>
          </div>
        ))}
      </div>
      <div className="action-buttons">
        <button type="button" className="button button-primary" onClick={() => socket.emit("restart")} disabled={!connected}>
          Yeniden oyna
        </button>
        <button type="button" className="button" onClick={() => socket.emit("toLobby")} disabled={!connected}>
          Lobiye dön
        </button>
        <button type="button" className="button button-ghost" onClick={onLeave}>
          Masadan ayrıl
        </button>
      </div>
      <p className="form-note">Yeniden oyna tüm fişleri başlangıç değerine döndürür; lobiye dönünce yeni oyuncular katılabilir.</p>
    </section>
  );
}

export function GameTable({ table, ownId, socket, connected, muted, onToggleMute, onLeave }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(() => window.innerWidth >= 1024);
  const [copied, setCopied] = useState(false);
  const own = table.players.find((player) => player.id === ownId);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(table.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const confirmAction = (message: string, action: () => void) => {
    if (!window.confirm(message)) return;
    action();
    setMenuOpen(false);
  };

  if (!own) {
    return (
      <main className="game">
        <div className="panel empty-state">
          <p>Masa bilgisi güncelleniyor…</p>
        </div>
      </main>
    );
  }

  const emptySeats = Math.max(0, 4 - table.players.length);

  return (
    <main className="game">
      <header className="game-top">
        <div className="game-brand">
          <span className="brand-mark" aria-hidden="true">♠</span>
          <div>
            <strong>Blackjack</strong>
            <span className="game-meta">
              Masa <button type="button" className="code-copy code-copy-small" onClick={() => void copyCode()} title="Masa kodunu kopyala">{table.code}</button>
              {copied && <span className="copied-note">Kopyalandı</span>}
              <span className="dot-sep" aria-hidden="true">·</span> El {table.round}
            </span>
          </div>
        </div>
        <div className="game-top-right">
          <span className={`phase-pill phase-${table.phase}`}>{PHASE_LABEL[table.phase]}</span>
          <Countdown deadline={table.deadline} />
          <button
            type="button"
            className="icon-button"
            onClick={onToggleMute}
            title={muted ? "Sesi aç" : "Sesi kapat"}
            aria-label={muted ? "Sesi aç" : "Sesi kapat"}
            aria-pressed={muted}
          >
            {muted ? "🔇" : "🔊"}
          </button>
          <button
            type="button"
            className={`icon-button ${chatOpen ? "icon-active" : ""}`}
            onClick={() => setChatOpen((open) => !open)}
            title="Sohbeti aç/kapat"
            aria-label="Sohbeti aç/kapat"
            aria-pressed={chatOpen}
          >
            💬
          </button>
          <button type="button" className="icon-button" onClick={() => setMenuOpen(true)} title="Masa menüsü" aria-label="Masa menüsü">
            ☰
          </button>
        </div>
      </header>

      <div className={`game-main ${chatOpen ? "chat-visible" : ""}`}>
        <section className="table-wrap">
          <div className="felt">
            <Dealer table={table} />

            <div className="felt-center" aria-hidden="true">
              <span>BLACKJACK</span>
              <strong>3 : 2</strong>
              <small>{table.settings.dealerHitsSoft17 ? "KRUPİYE YUMUŞAK 17'DE ÇEKER" : "KRUPİYE 17'DE DURUR"}</small>
            </div>

            <div className="seats" aria-label="Oyuncular">
              {table.players.map((player) => (
                <Seat player={player} ownId={ownId} phase={table.phase} key={player.id} />
              ))}
              {Array.from({ length: emptySeats }).map((_, index) => (
                <div className="seat seat-empty" key={`empty-seat-${index}`}>
                  <span>Boş koltuk</span>
                </div>
              ))}
            </div>

            <div className="table-action">
              {table.phase === "betting" && <BetPanel table={table} own={own} socket={socket} connected={connected} />}
              {table.phase === "insurance" && <InsurancePanel table={table} own={own} socket={socket} connected={connected} />}
              {table.phase === "playing" && <Actions table={table} own={own} socket={socket} connected={connected} />}
              {table.phase === "settled" && <Results table={table} own={own} socket={socket} connected={connected} />}
              {table.phase === "over" && <OverPanel table={table} socket={socket} connected={connected} onLeave={onLeave} />}
              {table.phase === "lobby" && <p className="form-note">Lobiye dönülüyor…</p>}
            </div>
          </div>
          <div className="table-under">
            <span>Bahis {formatChips(table.settings.minBet)}–{formatChips(table.settings.maxBet)} fiş</span>
            <span>6 deste · {table.settings.dealerHitsSoft17 ? "H17" : "S17"} · blackjack 3:2</span>
            <span>{table.players.filter((player) => player.connected).length}/{table.players.length} çevrimiçi</span>
          </div>
        </section>

        <aside className={`game-chat ${chatOpen ? "game-chat-open" : "game-chat-closed"}`} aria-hidden={!chatOpen}>
          <Chat table={table} ownId={ownId} socket={socket} connected={connected} />
        </aside>
      </div>

      {menuOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setMenuOpen(false);
        }}>
          <div className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="menu-title">
            <div className="modal-head">
              <h2 id="menu-title">Masa menüsü</h2>
              <button type="button" className="icon-button" onClick={() => setMenuOpen(false)} aria-label="Menüyü kapat">×</button>
            </div>
            <div className="menu-actions">
              <button type="button" className="button" onClick={onToggleMute}>
                {muted ? "Sesi aç" : "Sesi kapat"}
              </button>
              <button
                type="button"
                className="button"
                disabled={!connected}
                onClick={() => confirmAction("Yeni oyun başlasın ve tüm fişler sıfırlansın mı?", () => socket.emit("restart"))}
              >
                Yeni oyun
              </button>
              <button
                type="button"
                className="button"
                disabled={!connected}
                onClick={() => confirmAction("Lobiye dönülsün mü? Eller ve fişler sıfırlanır.", () => socket.emit("toLobby"))}
              >
                Lobiye dön
              </button>
              <button
                type="button"
                className="button button-ghost"
                disabled={!connected || table.phase === "over"}
                onClick={() => confirmAction("Oyun bitsin mi? Kazanan fişe göre belirlenir.", () => socket.emit("endGame"))}
              >
                Oyunu bitir
              </button>
              <button type="button" className="button button-danger" onClick={onLeave}>
                Masadan ayrıl
              </button>
            </div>
            <p className="form-note">Menüdeki işlemler tüm oyuncuları etkiler.</p>
          </div>
        </div>
      )}
    </main>
  );
}
