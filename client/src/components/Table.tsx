import { useEffect, useState } from "react";
import type { Card, ClientTable, PublicPlayer } from "shared";
import { cardLabel, handValue, isSoft } from "shared";
import type { GameSocket } from "../socket";
import { PHASE_LABEL, formatChips, playerNet, signedChips } from "../ui";
import { Actions } from "./Actions";
import { BetPanel } from "./BetPanel";
import { CardView } from "./Card";
import { Chat } from "./Chat";
import { Countdown, phaseTotal } from "./Countdown";
import { InsurancePanel } from "./InsurancePanel";
import { Results } from "./Results";
import { Seat } from "./Seat";
import type { SeatSlot } from "./Seat";
import { TopBar } from "./TopBar";

type Props = {
  table: ClientTable;
  ownId: string;
  socket: GameSocket;
  connected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
};

type RailIconName = "users" | "deck" | "more" | "invite";

function RailIcon({ name }: { name: RailIconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {name === "users" && (
        <>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M2.8 19.5v-1.4a5 5 0 0 1 5-5h2.4a5 5 0 0 1 5 5v1.4M16 5.2a3.2 3.2 0 0 1 0 6M17.5 13.3a4.4 4.4 0 0 1 3.7 4.4v1.8" />
        </>
      )}
      {name === "deck" && (
        <>
          <rect x="4.5" y="6.5" width="11.5" height="14.5" rx="2" />
          <path d="M8.5 3.5h9a2 2 0 0 1 2 2v11" />
        </>
      )}
      {name === "more" && (
        <>
          <circle cx="5" cy="12" r="1.35" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
          <circle cx="19" cy="12" r="1.35" fill="currentColor" stroke="none" />
        </>
      )}
      {name === "invite" && (
        <>
          <circle cx="10" cy="8" r="3.5" />
          <path d="M3.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" />
        </>
      )}
    </svg>
  );
}

function DealerArea({ table }: { table: ClientTable }) {
  const cards = table.dealer.cards;
  const revealed = table.dealer.revealed;
  const shown: Array<Card | "hidden"> = revealed
    ? cards
    : cards.length > 0
      ? [cards[0], "hidden"]
      : [];
  const total = handValue(cards);
  const note = revealed
    ? total > 21
      ? `battı · ${total}`
      : cards.length === 2 && total === 21
        ? "blackjack"
        : isSoft(cards)
          ? `yumuşak ${total}`
          : `durdu · ${total}`
    : cards.length > 0
      ? `açık kart ${handValue([cards[0]])}`
      : "bekliyor";

  return (
    <section className="dealer arden-dealer" aria-label="Krupiye">
      <div className="dealer__identity">
        <span className="avatar avatar--dealer" aria-hidden="true">K</span>
        <span className="dealer__name">
          <strong>Krupiye</strong>
          <small>{note}</small>
        </span>
      </div>
      <div className="dealer__cards dealer-hand" role="group" aria-label="Krupiyenin kartları">
        {shown.map((face, index) => (
          <CardView
            key={`dealer-${index}`}
            card={face}
            className={`playing-card--dealer deal-card${index === 1 && revealed ? " card-reveal" : ""}`}
          />
        ))}
      </div>
    </section>
  );
}

function seatLayout(players: PublicPlayer[], ownId: string): Array<{ player: PublicPlayer; slot: SeatSlot }> {
  const ownIndex = Math.max(0, players.findIndex((player) => player.id === ownId));
  const rotated = [...players.slice(ownIndex), ...players.slice(0, ownIndex)];
  const own = rotated[0];
  const others = rotated.slice(1);
  const slots: SeatSlot[] =
    others.length >= 3 ? ["left", "right", "lower-right"] : others.length === 2 ? ["left", "right"] : ["left"];

  return [
    ...others.map((player, index) => ({ player, slot: slots[index] ?? "right" })),
    { player: own, slot: others.length >= 3 ? "bottom-left" : "bottom" },
  ];
}

function OverPanel({ table, socket, onLeave }: { table: ClientTable; socket: GameSocket; onLeave: () => void }) {
  const winner = table.players.find((player) => player.id === table.winner);
  const ranking = [...table.players].sort((a, b) => b.chips - a.chips);

  return (
    <>
      <div className="bet-summary over-summary">
        <span className="turn-dot" aria-hidden="true" />
        <div className="bet-summary__copy">
          <p className="bet-summary__turn">Oyun bitti</p>
          <p className="bet-summary__stake">
            {winner ? <strong>{winner.name} kazandı</strong> : <strong>Berabere</strong>}
          </p>
        </div>
      </div>
      <div className="over-ranking" aria-label="Final sıralaması">
        {ranking.map((player, index) => (
          <div className="over-ranking__row" key={player.id}>
            <span>{index + 1}.</span>
            <strong>{player.name}</strong>
            <span>{formatChips(player.chips)} jeton</span>
            <b>{signedChips(playerNet(player))}</b>
          </div>
        ))}
      </div>
      <div className="action-group over-actions">
        <button type="button" className="btn btn--primary" onClick={() => socket.emit("restart")}>
          Yeniden oyna
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => socket.emit("toLobby")}>
          Lobiye dön
        </button>
        <button type="button" className="btn btn--ghost" onClick={onLeave}>
          Masadan ayrıl
        </button>
      </div>
    </>
  );
}

function ChatDrawer({
  table,
  ownId,
  socket,
  connected,
  onClose,
}: {
  table: ClientTable;
  ownId: string;
  socket: GameSocket;
  connected: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="chat-drawer arden-chat-drawer" role="dialog" aria-modal="true" aria-label="Masa günlüğü">
        <div className="chat-drawer-head">
          <span>Masa sohbeti</span>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Sohbeti kapat" autoFocus>
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <Chat table={table} ownId={ownId} socket={socket} connected={connected} />
      </aside>
    </>
  );
}

export function GameTable({ table, ownId, socket, connected, muted, onToggleMute, onLeave }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const own = table.players.find((player) => player.id === ownId);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  if (!own) {
    return (
      <div className="arden-game-shell">
        <TopBar connected={connected} playerName="Oyuncu" meta="Masa yükleniyor" />
        <main className="boot">
          <div className="boot-panel arden-empty-panel">
            <span className="brand-mark" aria-hidden="true">A</span>
            <h1>Masaya dönülüyor…</h1>
            <p className="muted">Masa bilgisi güncelleniyor.</p>
          </div>
        </main>
      </div>
    );
  }

  const layout = seatLayout(table.players, ownId);
  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(table.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1700);
    } catch {
      setCopied(false);
    }
  };

  const confirmAction = (message: string, action: () => void) => {
    if (window.confirm(message)) {
      action();
      setMenuOpen(false);
    }
  };

  const panel =
    table.phase === "betting" ? (
      <BetPanel table={table} own={own} socket={socket} connected={connected} />
    ) : table.phase === "insurance" ? (
      <InsurancePanel table={table} own={own} socket={socket} connected={connected} />
    ) : table.phase === "playing" ? (
      <Actions table={table} own={own} socket={socket} connected={connected} />
    ) : table.phase === "settled" ? (
      <Results table={table} own={own} socket={socket} connected={connected} />
    ) : table.phase === "over" ? (
      <OverPanel table={table} socket={socket} onLeave={onLeave} />
    ) : (
      <p className="form-note">Lobiye dönülüyor…</p>
    );

  return (
    <div className={`app-shell arden-game-shell game-${table.phase}`}>
      <TopBar
        balance={own.chips}
        playerName={own.name}
        connected={connected}
        meta={`Masa ${table.code} · El ${table.round}`}
        muted={muted}
        onToggleMute={onToggleMute}
        onChat={() => setChatOpen(true)}
        onMenu={() => setMenuOpen(true)}
      />

      <main className="arena arden-arena">
        <section className="table-stage arden-table-stage" id="oyun-alani" aria-label="Blackjack masası">
          <div className="stage-backdrop" aria-hidden="true">
            <div className="stage-orbit stage-orbit--outer" />
            <div className="stage-orbit stage-orbit--inner" />
            <div className="stage-glow" />
          </div>

          <div className="stage-meta arden-stage-meta">
            <p className="stage-meta__variant">
              <span className="stage-meta__pip" aria-hidden="true">♠</span>
              Blackjack <span className="stage-meta__sep" aria-hidden="true">·</span> 6 deste
              {table.settings.mode === "power" && (
                <> <span className="stage-meta__sep">·</span> ✦ Güç</>
              )}
            </p>
            <div className="stage-runtime">
              <span className={`phase-pill design-phase phase-${table.phase}`}>{PHASE_LABEL[table.phase]}</span>
              <Countdown deadline={table.deadline} total={phaseTotal(table.phase)} />
              <p className="stage-meta__limit">
                Limit <strong>{formatChips(table.settings.minBet)}–{formatChips(table.settings.maxBet)} jeton</strong>
              </p>
            </div>
          </div>

          <div className="table-scene arden-table-scene" data-players={table.players.length} role="group" aria-label="Krupiye ve oyuncular">
            <div className="table-frame" aria-hidden="true" />
            <div className="table-felt" aria-hidden="true">
              <div className="felt-ring" />
              <div className="felt-inlay">
                <span className="felt-inlay__flourish" />
                <p className="felt-inlay__brand">ARDEN</p>
                <p className="felt-inlay__rules">Blackjack <span>·</span> 3'e 2 öder</p>
                <span className="felt-inlay__flourish felt-inlay__flourish--low" />
              </div>
            </div>

            <DealerArea table={table} />

            {layout.map(({ player, slot }) => (
              <Seat
                key={player.id}
                player={player}
                ownId={ownId}
                phase={table.phase}
                round={table.round}
                slot={slot}
                power={table.settings.mode === "power"}
              />
            ))}
          </div>

          <div className={`action-dock arden-command-dock command-${table.phase}`} aria-label="Oyun paneli">
            {table.phase === "playing" && table.deckPreview && table.deckPreview.length > 0 && (
              <div className="deck-preview" role="status" aria-label="Deste Gözcüsü: sıradaki kartlar">
                <span className="deck-preview-label">Deste sırası</span>
                {table.deckPreview.map((card, index) => (
                  <span
                    className={`deck-preview-card${card.suit === "h" || card.suit === "d" ? " deck-preview-red" : ""}`}
                    key={`${card.rank}-${card.suit}-${index}`}
                    title={cardLabel(card)}
                  >
                    {card.rank}{({ s: "♠", h: "♥", d: "♦", c: "♣" } as const)[card.suit]}
                  </span>
                ))}
              </div>
            )}
            {panel}
            <div className="dock-meta">
              {table.settings.mode === "power" && (
                <span>✦ {table.settings.powerMode === "deck" ? "Güç destesi" : "Güç mağazası"}</span>
              )}
              <span>{table.players.length}/4 oyuncu</span>
              <span>{table.settings.dealerHitsSoft17 ? "H17" : "S17"}</span>
              <span>blackjack 3:2</span>
            </div>
          </div>
        </section>

        <aside className="social-rail arden-social-rail" aria-label="Masa ve sohbet">
          <header className="rail-header">
            <div className="rail-heading">
              <div>
                <p className="rail-status">
                  <span className="rail-status__dot" aria-hidden="true" />
                  {PHASE_LABEL[table.phase]}
                </p>
                <h1>Zümrüt Salon</h1>
                <p className="rail-subtitle">Masa {table.code} · El {table.round}</p>
              </div>
              <button
                type="button"
                className="icon-button rail-menu"
                onClick={() => setMenuOpen(true)}
                aria-label="Masa seçenekleri"
                aria-haspopup="dialog"
              >
                <RailIcon name="more" />
              </button>
            </div>
            <div className="rail-facts" aria-label="Masa bilgileri">
              <span className="fact-pill">
                <RailIcon name="users" />
                {table.players.length} oyuncu
              </span>
              <span className="fact-pill">
                <RailIcon name="deck" />
                6 deste
              </span>
              {table.settings.mode === "power" && (
                <span className="fact-pill">✦ {table.settings.powerMode === "deck" ? "Deste" : "Mağaza"}</span>
              )}
            </div>
          </header>

          <section className="rail-section players-panel" aria-labelledby="masadakiler-baslik">
            <div className="section-head">
              <h2 id="masadakiler-baslik">Masadakiler</h2>
              <span className="section-count" aria-label={`4 kişilik masada ${table.players.length} kişi`}>
                {table.players.length}/4
              </span>
            </div>
            <ul className="people-list arden-people-list">
              {table.players.map((player) => {
                const self = player.id === ownId;
                return (
                  <li className={`person${self ? " person--self" : ""}`} key={player.id}>
                    <span className={`avatar avatar--sm arden-person-avatar${self ? " avatar--self" : ""}`} aria-hidden="true">
                      {(player.name.trim().charAt(0) || "?").toLocaleUpperCase("tr-TR")}
                    </span>
                    <span className="person__copy">
                      <span className="person__name">{player.name}</span>
                      <span className="person__meta">{formatChips(player.chips)} jeton</span>
                    </span>
                    <span className={`person__state${self ? " person__state--self" : ""}${player.connected ? "" : " person__state--offline"}`}>
                      {!player.connected ? "Çevrimdışı" : self ? "Sen" : player.ready ? "Hazır" : "Masada"}
                    </span>
                  </li>
                );
              })}
            </ul>
            <button className="invite-button" type="button" onClick={() => void copyInvite()}>
              <RailIcon name="invite" />
              {copied ? "Masa kodu kopyalandı" : "Arkadaşını davet et"}
            </button>
          </section>

          <section className="rail-section chat-panel arden-chat-panel" aria-labelledby="sohbet-baslik">
            <div className="section-head">
              <h2 id="sohbet-baslik">Sohbet</h2>
              <span className="chat-presence">
                <span className="chat-presence__dot" aria-hidden="true" />
                Canlı
              </span>
            </div>
            <Chat table={table} ownId={ownId} socket={socket} connected={connected} showHeader={false} />
          </section>

          <p className="rail-note">Bu bir sosyal oyun masasıdır. Jetonların nakit karşılığı yoktur.</p>
        </aside>
      </main>

      {chatOpen && (
        <ChatDrawer
          table={table}
          ownId={ownId}
          socket={socket}
          connected={connected}
          onClose={() => setChatOpen(false)}
        />
      )}

      {menuOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMenuOpen(false);
          }}
        >
          <div className="modal-panel arden-modal-panel" role="dialog" aria-modal="true" aria-labelledby="menu-title">
            <div className="modal-head">
              <div>
                <p className="modal-eyebrow">Masa {table.code}</p>
                <h2 id="menu-title">Masa seçenekleri</h2>
              </div>
              <button type="button" className="icon-button" onClick={() => setMenuOpen(false)} aria-label="Menüyü kapat">
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <div className="menu-actions">
              <button type="button" className="btn btn--secondary" onClick={onToggleMute}>
                {muted ? "Sesi aç" : "Sesi kapat"}
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => confirmAction("Yeni oyun başlasın ve tüm jetonlar sıfırlansın mı?", () => socket.emit("restart"))}
              >
                Yeni oyun
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => confirmAction("Lobiye dönülsün mü? Eller ve jetonlar sıfırlanır.", () => socket.emit("toLobby"))}
              >
                Lobiye dön
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                disabled={!connected || table.phase === "over"}
                onClick={() => confirmAction("Oyun bitsin mi? Kazanan jetona göre belirlenir.", () => socket.emit("endGame"))}
              >
                Oyunu bitir
              </button>
              <button type="button" className="btn btn--danger" onClick={onLeave}>
                Masadan ayrıl
              </button>
            </div>
            <p className="form-note">Menüdeki işlemler tüm oyuncuları etkiler.</p>
          </div>
        </div>
      )}
    </div>
  );
}
