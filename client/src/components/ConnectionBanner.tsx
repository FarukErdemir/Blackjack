type Props = {
  connected: boolean;
  everConnected: boolean;
  grace: number | null;
};

export default function ConnectionBanner({ connected, everConnected, grace }: Props) {
  if (connected) return null;
  return (
    <div className="connection-banner" role="status">
      <span className="connection-spinner" aria-hidden="true" />
      <span>
        <strong>{everConnected ? "Bağlantı koptu." : "Sunucuya bağlanılıyor…"}</strong>{" "}
        {everConnected ? "Yeniden bağlanmayı deniyoruz." : "Masa listesi birazdan gelir."}
      </span>
      {grace !== null && grace > 0 && (
        <span className="connection-grace" aria-hidden="true">
          Oturum {grace} sn daha korunuyor
        </span>
      )}
      <span className="sr-only">Yeniden bağlanılıyor. Lütfen bekleyin.</span>
    </div>
  );
}
