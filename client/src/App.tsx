import { useEffect, useRef, useState } from "react";
import type { ClientTable, Session, TableSummary } from "shared";
import { GRACE_MS } from "shared";
import ConnectionBanner from "./components/ConnectionBanner";
import { GameTable } from "./components/Table";
import { Lobby } from "./components/Lobby";
import { Menu } from "./components/Menu";
import Toast, { type Notice } from "./components/Toast";
import { clearSession, loadPlayerName, loadSession, savePlayerName, saveSession } from "./session";
import { socket } from "./socket";
import { DEAL_STAGGER_MS, getVolume, initAudio, isMuted, playSound, setMuted, setVolume } from "./sound";
import { playerNet } from "./ui";

function cardCount(table: ClientTable): number {
  return table.dealer.cards.length + table.players.reduce((sum, player) => sum + player.hands.reduce((handSum, hand) => handSum + hand.cards.length, 0), 0);
}

export function App() {
  const [tables, setTables] = useState<TableSummary[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [table, setTable] = useState<ClientTable | null>(null);
  const [connected, setConnected] = useState(false);
  const [everConnected, setEverConnected] = useState(false);
  const [disconnectedAt, setDisconnectedAt] = useState<number | null>(null);
  const [grace, setGrace] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const [volume, setVolumeState] = useState(getVolume);
  const [defaultName, setDefaultName] = useState(loadPlayerName);
  const [restoring, setRestoring] = useState(() => loadSession() !== null);
  const previousTable = useRef<ClientTable | null>(null);
  const noticeId = useRef(0);

  const pushNotice = (text: string, tone: Notice["tone"] = "info") => {
    noticeId.current += 1;
    setNotice({ id: noticeId.current, text, tone });
  };

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      setEverConnected(true);
      setDisconnectedAt(null);
      const saved = loadSession();
      if (saved) {
        socket.emit("resume", saved.code, saved.token);
      } else {
        setRestoring(false);
      }
    };

    const onDisconnect = () => {
      setConnected(false);
      setDisconnectedAt(Date.now());
    };

    const onTables = (nextTables: TableSummary[]) => setTables(nextTables);

    const onSession = (nextSession: Session) => {
      saveSession(nextSession);
      setSession(nextSession);
      setRestoring(true);
    };

    const onState = (nextTable: ClientTable) => {
      setTable(nextTable);
      setRestoring(false);
    };

    const onError = (message: string) => {
      pushNotice(message, "error");
      playSound("error");
    };

    const onResumeFailed = (message: string) => {
      clearSession();
      setSession(null);
      setTable(null);
      setRestoring(false);
      pushNotice(message, "error");
    };

    const onKicked = () => {
      clearSession();
      setSession(null);
      setTable(null);
      setRestoring(false);
      pushNotice("Masadan çıkarıldın.", "error");
    };

    const onSessionReplaced = () => {
      clearSession();
      setSession(null);
      setTable(null);
      setRestoring(false);
      pushNotice("Bu oyun başka bir sekmede açıldı. Bu sekmeden devam edemezsin.", "info");
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("tables", onTables);
    socket.on("session", onSession);
    socket.on("state", onState);
    socket.on("error", onError);
    socket.on("resumeFailed", onResumeFailed);
    socket.on("kicked", onKicked);
    socket.on("sessionReplaced", onSessionReplaced);
    socket.connect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("tables", onTables);
      socket.off("session", onSession);
      socket.off("state", onState);
      socket.off("error", onError);
      socket.off("resumeFailed", onResumeFailed);
      socket.off("kicked", onKicked);
      socket.off("sessionReplaced", onSessionReplaced);
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    const unlock = () => initAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), notice.tone === "error" ? 6000 : 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (connected || disconnectedAt === null) {
      setGrace(null);
      return;
    }
    const tick = () => {
      setGrace(Math.max(0, Math.ceil((disconnectedAt + GRACE_MS - Date.now()) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [connected, disconnectedAt]);

  useEffect(() => {
    const previous = previousTable.current;
    if (previous && table && session) {
      const ownId = session.playerId;
      const beforeOwn = previous.players.find((player) => player.id === ownId);
      const own = table.players.find((player) => player.id === ownId);

      const added = cardCount(table) - cardCount(previous);
      const dealing = table.phase === "insurance" || table.phase === "playing" || (previous.phase === "betting" && table.phase === "settled");
      if (added > 0 && dealing) {
        // kartlar masaya sırayla değdiği için sesleri de aynı ritimde çal
        for (let index = 0; index < added; index += 1) {
          window.setTimeout(() => playSound("deal"), index * DEAL_STAGGER_MS);
        }
      }

      const revealedNow = !previous.dealer.revealed && table.dealer.revealed;
      if (revealedNow) playSound("flip");

      const lastPreviousLog = previous.log[previous.log.length - 1];
      const lastLog = table.log[table.log.length - 1];
      if (lastLog && lastLog !== lastPreviousLog && lastLog.chat && lastLog.pid !== ownId) playSound("chat");

      if (own && beforeOwn) {
        if (table.phase === "betting" && previous.phase === "betting") {
          if (own.bet !== beforeOwn.bet) playSound("chip");
          if (!beforeOwn.ready && own.ready) playSound("ready");
          if (own.powerCards.length > beforeOwn.powerCards.length) playSound("buyPower");
          else if (own.chips > beforeOwn.chips) playSound("buyPower");
        }

        if (table.phase === "insurance" && beforeOwn.insurance === null && own.insurance !== null && own.insurance > 0) {
          playSound("insurance");
        }

        if (table.phase === "playing") {
          if (beforeOwn.activeHand === null && own.activeHand !== null) playSound("turn");
          if (beforeOwn.powerPrompt === null && own.powerPrompt !== null) playSound("prompt");

          // Aksiyon çıkarımı yalnızca oyun fazı içindeki değişimlere bakar; ilk dağıtımda eller sıfırdan oluşur.
          if (previous.phase === "playing") {
            const usedPower = own.powerUsed !== null && own.powerUsed !== beforeOwn.powerUsed;
            const splitHappened = own.hands.length > beforeOwn.hands.length;
            const doubled = own.hands.some((hand, index) => {
              const beforeHand = beforeOwn.hands[index];
              return beforeHand !== undefined && hand.stake > beforeHand.stake;
            });
            const busted = own.hands.some((hand, index) => {
              const beforeHand = beforeOwn.hands[index];
              return hand.status === "bust" && beforeHand?.status !== "bust";
            });
            const cardTotal = (hands: { cards: unknown[] }[]) => hands.reduce((sum, hand) => sum + hand.cards.length, 0);
            const addedToOwn = cardTotal(own.hands) - cardTotal(beforeOwn.hands);
            const stood = own.hands.some((hand, index) => {
              const beforeHand = beforeOwn.hands[index];
              return beforeHand !== undefined && beforeHand.status === "active" && hand.status === "stand" && hand.cards.length === beforeHand.cards.length;
            });

            if (usedPower) {
              playSound("power");
              if (busted) playSound("bust");
            } else if (splitHappened) {
              playSound("split");
              if (busted) playSound("bust");
            } else if (doubled) {
              playSound("double");
              if (busted) playSound("bust");
            } else if (addedToOwn > 0) {
              playSound(busted ? "bust" : "hit");
            } else if (busted) {
              playSound("bust");
            } else if (stood) {
              playSound("stand");
            }
          }
        }
      }

      if (previous.phase !== "settled" && table.phase === "settled" && own) {
        const net = playerNet(own);
        const blackjack = own.hands.some((hand) => hand.status === "blackjack" && hand.result === "win");
        const cue = blackjack ? "blackjack" : net > 0 ? "win" : net < 0 ? "lose" : "push";
        // krupiyenin kapalı kartı önce açılsın, sonuç jingle'ı hemen ardından gelsin
        if (revealedNow) window.setTimeout(() => playSound(cue), 160);
        else playSound(cue);
      }

      if (previous.phase === "settled" && table.phase === "settled" && own && beforeOwn && own.powerUsed === "shuffle" && beforeOwn.powerUsed !== "shuffle") {
        playSound("shuffle");
      }
      if (previous.phase === "settled" && table.phase === "betting") playSound("round");
    }
    previousTable.current = table;
  }, [table, session]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest("button, input[type='radio'], input[type='checkbox']");
      if (!control || (control as HTMLButtonElement).disabled) return;
      playSound("click");
    };
    // Yakalama fazında dinle: sessize alma butonu sesi açtıktan sonra tıklama sesi duyulsun.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  const createTable = (name: string) => {
    savePlayerName(name);
    setDefaultName(name);
    if (connected) socket.emit("createTable", name);
  };

  const joinTable = (code: string, name: string) => {
    savePlayerName(name);
    setDefaultName(name);
    if (connected) socket.emit("joinTable", code, name);
  };

  const leaveTable = () => {
    if (connected) socket.emit("leaveTable");
    clearSession();
    setSession(null);
    setTable(null);
    setRestoring(false);
    previousTable.current = null;
  };

  const toggleMute = () => {
    const next = !muted;
    setMutedState(next);
    setMuted(next);
    if (!next) playSound("click");
  };

  const changeVolume = (value: number) => {
    setVolumeState(value);
    setVolume(value);
    playSound("chip");
  };

  const ownId = session?.playerId ?? null;

  return (
    <div className="app">
      <ConnectionBanner connected={connected} everConnected={everConnected} grace={grace} />
      {restoring && !table ? (
        <main className="boot">
          <div className="panel boot-panel">
            <span className="brand-mark" aria-hidden="true">♠</span>
            <h1>Masaya dönülüyor…</h1>
            <p className="muted">Oturumun doğrulanıyor. Masa bulunamazsa ana menüye yönlendirileceksin.</p>
          </div>
        </main>
      ) : table && ownId ? (
        table.phase === "lobby" ? (
          <Lobby table={table} ownId={ownId} socket={socket} connected={connected} onLeave={leaveTable} />
        ) : (
          <GameTable
            table={table}
            ownId={ownId}
            socket={socket}
            connected={connected}
            muted={muted}
            onToggleMute={toggleMute}
            volume={volume}
            onVolumeChange={changeVolume}
            onLeave={leaveTable}
          />
        )
      ) : (
        <Menu
          tables={tables}
          connected={connected}
          everConnected={everConnected}
          defaultName={defaultName}
          onCreate={createTable}
          onJoin={joinTable}
        />
      )}
      <Toast notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
}
