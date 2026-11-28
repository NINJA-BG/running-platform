// "Live activity" for a run in a web app: a card on the lock screen that updates while you run.
// - Android: an ongoing, silent notification (same tag, replaced in place) with Pause/Resume buttons.
// - iPhone: the lock-screen media card (Media Session). It needs a silent audio track playing, which
//   pauses music from other apps, so it's opt-in there.
// Real iOS Live Activities / Dynamic Island need a native app; the web can't create them.

export type LiveState = { phase: "running" | "paused"; distanceM: number; seconds: number; pace: number | null; hr: number | null; title: string };

export const isIos = () => typeof navigator !== "undefined" && /iP(hone|ad|od)/.test(navigator.userAgent);
const TAG = "wing-live";

const fmtTime = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(x)}` : `${m}:${two(x)}`;
};
const fmtPace = (p: number | null) => (p && p > 0 && p < 3600 ? `${Math.floor(p / 60)}:${String(Math.round(p % 60)).padStart(2, "0")}` : "--:--");

export function liveLines(s: LiveState) {
  const km = (s.distanceM / 1000).toFixed(2);
  const title = `${s.phase === "paused" ? "พักอยู่ · " : ""}${km} กม. · ${fmtTime(s.seconds)}`;
  const body = `เพซ ${fmtPace(s.pace)} /กม.${s.hr ? ` · ❤ ${s.hr}` : ""} · ${s.title}`;
  return { title, body, km };
}

// ---------- Android notification ----------
export async function showLiveNotification(s: LiveState) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted" || !("serviceWorker" in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return false;
  const { title, body } = liveLines(s);
  await reg.showNotification(title, {
    body, tag: TAG, silent: true, requireInteraction: true, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png",
    data: { url: "/app/run", live: true },
    // `renotify: false` keeps updates silent; actions show as buttons on Android.
    ...({ renotify: false, actions: [{ action: s.phase === "running" ? "live-pause" : "live-resume", title: s.phase === "running" ? "พัก" : "วิ่งต่อ" }] } as object),
  });
  return true;
}

export async function clearLiveNotification() {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  for (const n of (await reg?.getNotifications({ tag: TAG })) ?? []) n.close();
}

// ---------- iPhone lock-screen media card ----------
let audio: HTMLAudioElement | null = null;

function silentWav(seconds = 2) {
  const rate = 8000, n = rate * seconds;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o: number, str: string) => [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

function artwork(s: LiveState) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0b0d0c"; g.fillRect(0, 0, 512, 512);
  g.fillStyle = s.phase === "paused" ? "#8a938e" : "#c6f432";
  g.textAlign = "center";
  g.font = "italic 800 150px Kanit, sans-serif";
  g.fillText((s.distanceM / 1000).toFixed(2), 256, 250);
  g.font = "600 44px Kanit, sans-serif";
  g.fillText("กม.", 256, 310);
  g.fillStyle = "#f4f6f2";
  g.font = "600 52px Kanit, sans-serif";
  g.fillText(`${fmtTime(s.seconds)}  ·  ${fmtPace(s.pace)}`, 256, 410);
  return c.toDataURL("image/png");
}

// Must be called from a tap (Start / the toggle) so iOS lets the audio play.
export async function startMediaCard(onPause: () => void, onResume: () => void) {
  if (!("mediaSession" in navigator)) return false;
  if (!audio) {
    audio = new Audio(silentWav());
    audio.loop = true;
  }
  try { await audio.play(); } catch { return false; }
  navigator.mediaSession.setActionHandler("pause", () => onPause());
  navigator.mediaSession.setActionHandler("play", () => onResume());
  return true;
}

export function updateMediaCard(s: LiveState) {
  if (!audio || !("mediaSession" in navigator)) return;
  const { title, body } = liveLines(s);
  navigator.mediaSession.metadata = new MediaMetadata({ title, artist: body, album: "Wing", artwork: [{ src: artwork(s), sizes: "512x512", type: "image/png" }] });
  navigator.mediaSession.playbackState = s.phase === "running" ? "playing" : "paused";
}

export function stopMediaCard() {
  if (audio) { audio.pause(); audio = null; }
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = null;
    for (const a of ["play", "pause"] as const) navigator.mediaSession.setActionHandler(a, null);
  }
}
