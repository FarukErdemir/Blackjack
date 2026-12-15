import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Card, ClientTable, PublicPlayer } from "shared";
import { cardLabel, handValue, isSoft } from "shared";
import type { GameSocket } from "../socket";
import { PHASE_LABEL, formatChips } from "../ui";
import { Actions } from "./Actions";
import { BetPanel } from "./BetPanel";
import type { CardFace } from "./Card";
import { CardView } from "./Card";
import { Chat } from "./Chat";
import { Countdown, phaseTotal } from "./Countdown";
import { InsurancePanel } from "./InsurancePanel";
import { Results } from "./Results";
import { BetPlate, Seat } from "./Seat";

type Props = {
  table: ClientTable;
  ownId: string;
  socket: GameSocket;
  connected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
};

type IconName = "sound" | "muted" | "chat" | "menu" | "close";

const TRAY_STACKS = [
  { value: 10, tone: "red" },
  { value: 25, tone: "green" },
  { value: 100, tone: "black" },
  { value: 500, tone: "violet" },
] as const;

const SUIT_SYMBOL: Record<Card["suit"], string> = { s: "♠", h: "♥", d: "♦", c: "♣" };

function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {name === "sound" && (
        <>
          <path d="M4 9.5v5h3.2L12 18.6V5.4L7.2 9.5H4z" fill="currentColor" stroke="none" />
          <path d="M15.3 9.2a4.2 4.2 0 0 1 0 5.6M18 6.8a7.6 7.6 0 0 1 0 10.4" />
        </>
      )}
      {name === "muted" && (
        <>
          <path d="M4 9.5v5h3.2L12 18.6V5.4L7.2 9.5H4z" fill="currentColor" stroke="none" />
          <path d="M16 10l4 4M20 10l-4 4" />
        </>
      )}
      {name === "chat" && <path d="M4.5 5.5h15v10.2H9.3L4.5 19V5.5z" />}
      {name === "menu" && <path d="M4 7h16M4 12h16M4 17h16" />}
      {name === "close" && <path d="M6 6l12 12M18 6L6 18" />}
    </svg>
  );
}

/** Masanın kumaşına basılmış gerçek casino yazıları. */
function FeltPrint({ table }: { table: ClientTable }) {
  const rule = table.settings.dealerHitsSoft17 ? "YUMUŞAK 17'DE ÇEKMELİ" : "TÜM 17'LERDE DURUR";
  return (
    <div className="felt-print" aria-hidden="true">
      <span className="felt-logo">Blackjack</span>
      <svg className="felt-arc" viewBox="0 0 900 60" preserveAspectRatio="none">
        <defs>
          <path id="felt-arc-path" d="M30 16 Q450 72 870 16" />
        </defs>
        <text>
          <textPath href="#felt-arc-path" startOffset="50%" textAnchor="middle">
            BLACKJACK 3:2 ÖDER · SİGORTA 2:1 ÖDER
          </textPath>
        </text>
      </svg>
      <span className="felt-rule">
        KRUPİYE 16'DA ÇEKMELİ · {rule} · BAHİS {formatChips(table.settings.minBet)}–{formatChips(table.settings.maxBet)} FİŞ
        {table.settings.mode === "power"
          ? ` · GÜÇ · ${table.settings.powerMode === "deck" ? "DESTE" : "MAĞAZA"}`
          : ""}
      </span>
    </div>
  );
}

/** Yeni gelen kartları ayakkabıdan (shoe) çıkarıp yerine kaydırır. */
function useDealAnimation(feltRef: RefObject<HTMLDivElement | null>) {
  const seen = useRef(new Set<string>());

  useLayoutEffect(() => {
    const felt = feltRef.current;
    if (!felt) return;
    const shoe = felt.querySelector<HTMLElement>(".shoe");
    if (!shoe) return;
    const shoeRect = shoe.getBoundingClientRect();
    const originX = shoeRect.left + shoeRect.width / 2;
    const originY = shoeRect.top + shoeRect.height / 2;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const allSlots = Array.from(felt.querySelectorAll<HTMLElement>("[data-deal-key]"));
    if (allSlots.length === 0) {
      seen.current.clear(); // yeni tur/sıfırlama sonrası aynı anahtarlar yeniden animasyon görsün
      return;
    }

    const slots = allSlots
      .filter((element) => {
        const key = element.dataset.dealKey;
        return key !== undefined && !seen.current.has(key);
      })
      .sort((a, b) => Number(a.dataset.dealOrder ?? 0) - Number(b.dataset.dealOrder ?? 0));

    slots.forEach((element, index) => {
      const key = element.dataset.dealKey;
      if (key !== undefined) seen.current.add(key);
      if (reduce) return;
      const rect = element.getBoundingClientRect();
      const dx = originX - (rect.left + rect.width / 2);
      const dy = originY - (rect.top + rect.height / 2);
      const lift = Math.min(110, Math.max(46, Math.abs(dx) * 0.16));
      element.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) rotate(${dx > 0 ? -24 : 24}deg) scale(.78)`, opacity: 0, offset: 0 },
          {
            transform: `translate(${dx * 0.45}px, ${dy * 0.42 - lift}px) rotate(-5deg) scale(.97)`,
            opacity: 1,
            offset: 0.58,
          },
          { transform: "translate(0, 0) rotate(0) scale(1)", opacity: 1, offset: 1 },
        ],
        { duration: 900, delay: index * 320, easing: "cubic-bezier(.2,.85,.25,1)", fill: "backwards" },
      );
    });
  });
}

function DealerArea({ table }: { table: ClientTable }) {
  const cards = table.dealer.cards;
  const revealed = table.dealer.revealed;
  const shown: CardFace[] = revealed ? cards : cards.length > 0 ? [cards[0], "hidden"] : [];
  const total = handValue(cards);
  const totalLabel = revealed ? String(total) : cards.length > 0 ? `${handValue([cards[0]])} + ?` : "—";
  const peeking = revealed && table.phase === "playing";
  const note = peeking
    ? "kapalı kart açık"
    : revealed
      ? total > 21
        ? "battı"
        : cards.length === 2 && total === 21
          ? "blackjack"
          : isSoft(cards)
            ? `yumuşak ${total}`
            : "durdu"
      : cards.length > 0
        ? "kapalı kart"
        : "bekliyor";

  return (
    <div className="dealer-area" aria-label="Krupiye">
      <div className="dealer-plate">
        <span className="dealer-label">KRUPİYE</span>
        <strong className="dealer-total">{totalLabel}</strong>
        {revealed && total === 21 && cards.length === 2 && <span className="dealer-badge">BLACKJACK</span>}
        <span className="dealer-note">{note}</span>
      </div>
      <div className="dealer-hand">
        {shown.map((face, index) => {
          const key = `dealer-${index}`;
          return (
            <div
              className="deal-slot dealer-slot"
              key={key}
              data-deal-key={`${table.round}|dealer|${index}`}
              data-deal-order={index === 0 ? 5 : 10}
            >
              <CardView card={face} className={index === 1 && revealed ? "card-reveal" : undefined} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OverPanel({ table, socket, onLeave }: { table: ClientTable; socket: GameSocket; onLeave: () => void }) {
  const winner = table.players.find((player) => player.id === table.winner);
  const ranking = [...table.players].sort((a, b) => b.chips - a.chips);

  return (
    <section className="action-panel over-panel" aria-label="Oyun sonucu">
      <div className="action-head">
        <p className="eyebrow">Oyun bitti</p>
        <h2>{winner ? `${winner.name} kazandı` : "Berabere"}</h2>
      </div>
      <div className="ranking">
        {ranking.map((player, index) => (
          <div className="ranking-row" key={player.id}>
            <span className="ranking-place">{index + 1}.</span>
            <span className="ranking-name" style={{ color: player.color }}>
              {player.name}
            </span>
            <strong>{formatChips(player.chips)} fiş</strong>
          </div>
        ))}
      </div>
      <div className="action-buttons">
        <button type="button" className="button button-primary" onClick={() => socket.emit("restart")}>
          Yeniden oyna
        </button>
        <button type="button" className="button" onClick={() => socket.emit("toLobby")}>
          Lobiye dön
        </button>
        <button type="button" className="button button-ghost" onClick={onLeave}>
          Masadan ayrıl
        </button>
      </div>
      <p className="form-note">Yeniden oynanınca fişler başlangıç değerine döner.</p>
    </section>
  );
}

function ChatDrawer({ table, ownId, socket, connected, onClose }: { table: ClientTable; ownId: string; socket: GameSocket; connected: boolean; onClose: () => void }) {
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
      <aside className="chat-drawer" role="dialog" aria-modal="true" aria-label="Masa günlüğü">
        <div className="chat-drawer-head">
          <span>Sohbet</span>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Sohbeti kapat" autoFocus>
            <Icon name="close" />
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
  const [shoePulse, setShoePulse] = useState(false);
  const feltRef = useRef<HTMLDivElement>(null);
  const cardCount = table.dealer.cards.length + table.players.reduce((sum, player) => sum + player.hands.reduce((handSum, hand) => handSum + hand.cards.length, 0), 0);
  const prevCardCount = useRef(cardCount);
  const own = table.players.find((player) => player.id === ownId);
  const emptySeats = Math.max(0, 4 - table.players.length);

  useDealAnimation(feltRef);

  useEffect(() => {
    if (cardCount > prevCardCount.current) {
      setShoePulse(true);
      const timer = window.setTimeout(() => setShoePulse(false), 560);
      return () => window.clearTimeout(timer);
    }
  }, [cardCount]);

  useEffect(() => {
    prevCardCount.current = cardCount;
  }, [cardCount]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  // Hızlı çip tıklamalarında sunucu yanıtını beklemeden bahsi ilerlet.
  const trayAcks = useRef(0);
  const trayBetRef = useRef<number | null>(null);
  const [trayBet, setTrayBet] = useState<number | null>(null);

  useEffect(() => {
    if (table.phase !== "betting") {
      trayAcks.current = 0;
      trayBetRef.current = null;
      setTrayBet(null);
      return;
    }
    if (trayAcks.current > 0) {
      trayAcks.current -= 1;
      return;
    }
    trayBetRef.current = null;
    setTrayBet(null);
  }, [own?.bet, table.phase]);

  if (!own) {
    return (
      <main className="game">
        <div className="panel empty-state">
          <p>Masa bilgisi güncelleniyor…</p>
        </div>
      </main>
    );
  }

  const copyCode = () => {
    void navigator.clipboard?.writeText(table.code).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const confirmAction = (message: string, action: () => void) => {
    if (window.confirm(message)) {
      action();
      setMenuOpen(false);
    }
  };

  const maxAvailable = Math.min(table.settings.maxBet, own.chips);
  const trayValue = trayBet ?? own.bet;
  const trayLive = table.phase === "betting" && connected && !own.ready && trayValue < maxAvailable;

  // Kasadaki çipten oyuncunun bahis noktasına kayan disk.
  const addFromTray = (value: number, origin: HTMLElement) => {
    const current = trayBetRef.current ?? own.bet;
    if (table.phase !== "betting" || !connected || own.ready || current >= maxAvailable) return;
    const next = Math.min(maxAvailable, current + value);
    trayBetRef.current = next;
    trayAcks.current += 1;
    setTrayBet(next);
    socket.emit("setBet", next);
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
        { transform: "translate3d(0,0,0) scale(1.1)", opacity: 0.95 },
        { transform: `translate3d(${dx * 0.55}px, ${dy * 0.62 - 34}px, 0) scale(.95)`, opacity: 1, offset: 0.55 },
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(.62)`, opacity: 0.8 },
      ],
      { duration: 560, easing: "cubic-bezier(.22,.85,.3,1)" },
    );
    animation.onfinish = () => chip.remove();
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
      <p className="form-note console-note">Lobiye dönülüyor…</p>
    );

  return (
    <main className={`game game-${table.phase}`}>
      <header className="game-top">
        <div className="game-brand">
          <span className="brand-mark" aria-hidden="true">♠</span>
          <div className="game-brand-copy">
            <strong>Blackjack</strong>
            <p className="game-meta">
              <button type="button" className="code-copy code-copy-small" onClick={copyCode} title="Masa kodunu kopyala">
                {table.code}
              </button>
              <span className="copied-note" role="status">{copied ? "Kopyalandı" : ""}</span>
              <span className="dot-sep" aria-hidden="true">·</span>
              <span>El {table.round}</span>
            </p>
          </div>
        </div>

        <div className="game-top-right">
          <span className={`phase-pill phase-${table.phase}`} aria-live="polite">
            {PHASE_LABEL[table.phase]}
          </span>
          <Countdown deadline={table.deadline} total={phaseTotal(table.phase)} />
          <button
            type="button"
            className={`icon-button${muted ? " icon-active" : ""}`}
            onClick={onToggleMute}
            aria-label={muted ? "Sesi aç" : "Sesi kapat"}
            aria-pressed={muted}
          >
            <Icon name={muted ? "muted" : "sound"} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => setChatOpen(true)}
            aria-label="Masa günlüğünü aç"
            aria-haspopup="dialog"
          >
            <Icon name="chat" />
          </button>
          <button type="button" className="icon-button" onClick={() => setMenuOpen(true)} aria-label="Masa menüsü" aria-haspopup="dialog">
            <Icon name="menu" />
          </button>
        </div>
      </header>

      <section className="table-stage">
        <div className="table-wrap">
          <div className={`felt felt-phase-${table.phase}`} ref={feltRef} aria-label="Blackjack masası">
            <FeltPrint table={table} />

            <div className="dealer-tray" data-dealer-tray role="group" aria-label="Çip kutusu — bahsine çip eklemek için dokun">
              {TRAY_STACKS.map((stack) => (
                <button
                  type="button"
                  className={`tray-stack tray-${stack.tone}`}
                  key={stack.value}
                  onClick={(event) => addFromTray(stack.value, event.currentTarget)}
                  disabled={!trayLive}
                  aria-label={`Bahsine ${formatChips(stack.value)} fiş ekle`}
                  title={`+${formatChips(stack.value)} fiş`}
                >
                  <i />
                  <i />
                  <i />
                  <i className="tray-chip-top">
                    <span>{stack.value}</span>
                  </i>
                </button>
              ))}
            </div>

            <div className={`shoe${shoePulse ? " shoe-pulse" : ""}`} aria-hidden="true">
              <span className="shoe-stack">
                <i />
                <i />
                <i />
              </span>
              <span className="shoe-lip" />
              <span className="shoe-cut" />
            </div>

            <DealerArea table={table} />

            <div className="players">
              {Array.from({ length: emptySeats }, (_, index) => (
                <div className="seat seat-empty" key={`empty-${index}`} aria-hidden="true">
                  <BetPlate ghost />
                  <span>Boş koltuk</span>
                </div>
              ))}
              {[...table.players].reverse().map((player, reversedIndex) => (
                <Seat
                  key={player.id}
                  player={player}
                  ownId={ownId}
                  phase={table.phase}
                  round={table.round}
                  seatIndex={table.players.length - 1 - reversedIndex}
                  seatCount={table.players.length}
                  power={table.settings.mode === "power"}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="console" aria-label="Oyun paneli">
        {table.phase === "playing" && table.deckPreview && table.deckPreview.length > 0 && (
          <div className="deck-preview" role="status" aria-label="Deste Gözcüsü: sıradaki kartlar">
            <span className="deck-preview-label">Deste sırası</span>
            {table.deckPreview.map((card, index) => (
              <span
                className={`deck-preview-card${card.suit === "h" || card.suit === "d" ? " deck-preview-red" : ""}`}
                key={`${card.rank}-${card.suit}-${index}`}
                title={cardLabel(card)}
              >
                {card.rank}
                {SUIT_SYMBOL[card.suit]}
              </span>
            ))}
          </div>
        )}
        {panel}
        <div className="console-meta">
          {table.settings.mode === "power" && (
            <>
              <span className="mode-badge">
                ✦ Güç · {table.settings.powerMode === "deck" ? "Deste" : "Mağaza"}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>Bahis {formatChips(table.settings.minBet)}–{formatChips(table.settings.maxBet)} fiş</span>
          <span aria-hidden="true">·</span>
          <span>{table.players.length}/4 oyuncu</span>
          <span aria-hidden="true">·</span>
          <span>6 deste · {table.settings.dealerHitsSoft17 ? "H17" : "S17"} · blackjack 3:2</span>
        </div>
      </section>

      {chatOpen && (
        <ChatDrawer table={table} ownId={ownId} socket={socket} connected={connected} onClose={() => setChatOpen(false)} />
      )}

      {menuOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMenuOpen(false);
          }}
        >
          <div className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="menu-title">
            <div className="modal-head">
              <h2 id="menu-title">Masa menüsü</h2>
              <button type="button" className="icon-button" onClick={() => setMenuOpen(false)} aria-label="Menüyü kapat">
                <Icon name="close" />
              </button>
            </div>
            <div className="menu-actions">
              <button type="button" className="button" onClick={onToggleMute}>
                {muted ? "Sesi aç" : "Sesi kapat"}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => confirmAction("Yeni oyun başlasın ve tüm fişler sıfırlansın mı?", () => socket.emit("restart"))}
              >
                Yeni oyun
              </button>
              <button
                type="button"
                className="button"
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
