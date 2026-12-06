import { useEffect, useState } from "react";

type Props = {
  deadline: number | null;
  label?: string;
};

export function Countdown({ deadline, label }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [deadline]);

  if (deadline === null) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return (
    <span className={`countdown ${seconds <= 5 ? "countdown-warn" : ""}`} aria-live="polite">
      {label ? `${label} ` : ""}
      {seconds} sn
    </span>
  );
}
