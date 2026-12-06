let context: AudioContext | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return localStorage.getItem("blackjack.muted") === "1";
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem("blackjack.muted", value ? "1" : "0");
  } catch {
    // private mode
  }
  if (!value) initAudio();
}

export function initAudio(): void {
  if (typeof window === "undefined") return;
  if (!context) {
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    context = new AudioCtor();
  }
  if (context.state === "suspended") void context.resume();
}

function tone(at: number, frequency: number, duration: number, type: OscillatorType, volume: number): void {
  if (!context) return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.03);
}

export type SoundName = "click" | "deal" | "win" | "blackjack" | "lose" | "error" | "chat";

export function playSound(name: SoundName): void {
  if (muted || !context || context.state !== "running") return;
  const at = context.currentTime;
  if (name === "click") tone(at, 440, 0.06, "sine", 0.025);
  else if (name === "deal") {
    tone(at, 280, 0.08, "triangle", 0.035);
    tone(at + 0.07, 420, 0.08, "triangle", 0.025);
  } else if (name === "win") {
    [523.25, 659.25, 783.99].forEach((frequency, index) => tone(at + index * 0.08, frequency, 0.18, "sine", 0.035));
  } else if (name === "blackjack") {
    [659.25, 783.99, 987.77, 1318.51].forEach((frequency, index) => tone(at + index * 0.07, frequency, 0.22, "triangle", 0.035));
  } else if (name === "lose") {
    tone(at, 220, 0.16, "sine", 0.03);
    tone(at + 0.12, 174.61, 0.22, "sine", 0.025);
  } else if (name === "error") {
    tone(at, 160, 0.18, "square", 0.02);
  } else if (name === "chat") {
    tone(at, 880, 0.05, "sine", 0.018);
  }
}
