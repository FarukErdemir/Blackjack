import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { ClientTable } from "shared";
import type { GameSocket } from "../socket";

type Props = {
  table: ClientTable;
  ownId: string | null;
  socket: GameSocket;
  connected: boolean;
  showHeader?: boolean;
};

export function Chat({ table, ownId, socket, connected, showHeader = true }: Props) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const element = listRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [table.log.length]);

  const playerOf = (pid?: string) => (pid ? table.players.find((player) => player.id === pid) : undefined);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (!message || !connected) return;
    socket.emit("chat", message);
    setText("");
  };

  return (
    <div className="chat arden-chat">
      {showHeader && (
        <div className="chat-head arden-chat-head">
          <h3>Masa sohbeti</h3>
          <span className="chat-presence">
            <span className="chat-presence__dot" aria-hidden="true" />
            Canlı
          </span>
        </div>
      )}

      <ol className="chat-log arden-chat-log" ref={listRef} role="log" aria-live="polite" aria-label="Masa sohbeti">
        {table.log.map((entry, index) => {
          const player = playerOf(entry.pid);
          const own = entry.pid === ownId;
          if (!entry.chat) {
            return (
              <li className="chat-system-line" key={`system-${index}-${entry.text.slice(0, 10)}`}>
                <span>{entry.text}</span>
              </li>
            );
          }

          const initial = (player?.name.trim().charAt(0) || "O").toLocaleUpperCase("tr-TR");
          return (
            <li className={`chat-message${own ? " chat-message--self" : ""}`} key={`chat-${index}-${entry.text.slice(0, 12)}`}>
              <span className="avatar avatar--xs arden-chat-avatar" aria-hidden="true">{initial}</span>
              <div className="chat-message__body">
                <div className="chat-message__meta">
                  <strong>{player?.name ?? "Oyuncu"}</strong>
                  <time>şimdi</time>
                </div>
                <p>{entry.text}</p>
              </div>
            </li>
          );
        })}
        {table.log.length === 0 && <li className="chat-empty">Henüz mesaj yok. İlk sözü sen söyle.</li>}
      </ol>

      <form className="chat-form arden-chat-form" onSubmit={submit}>
        <label className="sr-only" htmlFor={`chat-input-${showHeader ? "drawer" : "rail"}`}>Sohbete mesaj yaz</label>
        <input
          id={`chat-input-${showHeader ? "drawer" : "rail"}`}
          className="chat-form__input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={200}
          placeholder={connected ? "Masaya bir şey söyle..." : "Bağlantı bekleniyor…"}
          autoComplete="off"
          enterKeyHint="send"
          disabled={!connected}
        />
        <button type="submit" className="send-button" disabled={!connected || !text.trim()} aria-label="Mesajı gönder">
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20.5 3.5 3.8 10.2l6.7 3.3 3.3 6.7 6.7-16.7Z" />
            <path d="m10.5 13.5 4.7-4.7" />
          </svg>
        </button>
      </form>
    </div>
  );
}
