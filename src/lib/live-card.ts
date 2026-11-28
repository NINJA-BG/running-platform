// Live activity for a run, as far as the web allows:
// - Android (Chrome / installed app): an ongoing, silent notification that shows a live card image
//   (distance, time, pace, heart rate, mini route) with Pause/Resume buttons. It never touches audio,
//   so music from other apps keeps playing. Shown automatically while a run is recording.
// - iPhone: web apps can't create Live Activities / Dynamic Island cards or keep GPS running with the
//   screen locked; that needs a native iOS app. The run screen keeps the screen awake instead.

export type LiveState = {
  phase: "running" | "paused"; distanceM: number; seconds: number; pace: number | null; hr: number | null;
  title: string; sport: string; track: { lat: number; lng: number }[];
};

export const isIos = () => typeof navigator !== "undefined" && /iP(hone|ad|od)/.test(navigator.userAgent);
const TAG = "wing-live";

export const fmtTime = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = Math.floor(s % 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(x)}` : `${m}:${two(x)}`;
};
export const fmtPace = (p: number | null) => (p && p > 0 && p < 3600 ? `${Math.floor(p / 60)}:${String(Math.round(p % 60)).padStart(2, "0")}` : "--:--");

export function liveLines(s: LiveState) {
  const km = (s.distanceM / 1000).toFixed(2);
  const title = `${s.phase === "paused" ? "พักอยู่ · " : ""}${km} กม. · ${fmtTime(s.seconds)}`;
  const body = `เพซ ${fmtPace(s.pace)} /กม.${s.hr ? ` · ❤ ${s.hr}` : ""} · ${s.title}`;
  return { title, body, km };
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

// The live card, drawn like an iOS Live Activity: big numbers on the left, a mini route map on the right.
export function drawLiveCard(c: HTMLCanvasElement, s: LiveState) {
  const W = 1024, H = 512;
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const lime = "#c6f432", ink = "#0b0d0c", paper = "#f4f6f2", muted = "#8a938e";
  const font = (w: number, px: number, italic = false) => `${italic ? "italic " : ""}${w} ${px}px Kanit, 'IBM Plex Sans Thai', sans-serif`;
  g.fillStyle = ink; g.fillRect(0, 0, W, H);

  // header: sport + status dot
  g.fillStyle = s.phase === "running" ? lime : "#ff9f43";
  g.beginPath(); g.arc(56, 62, 10, 0, Math.PI * 2); g.fill();
  g.fillStyle = paper; g.font = font(600, 34); g.textAlign = "left";
  g.fillText(`${s.sport}${s.phase === "paused" ? " · พักอยู่" : ""}`, 80, 74);

  // big distance
  g.fillStyle = s.phase === "running" ? lime : muted;
  g.font = font(800, 150, true);
  const km = (s.distanceM / 1000).toFixed(2);
  g.fillText(km, 44, 250);
  const kmW = g.measureText(km).width;
  g.fillStyle = muted; g.font = font(500, 36);
  g.fillText("กม.", 56 + kmW, 250);

  // time / pace / hr
  const col = (x: number, label: string, value: string) => {
    g.fillStyle = muted; g.font = font(500, 30); g.fillText(label, x, 340);
    g.fillStyle = paper; g.font = font(600, 64); g.fillText(value, x, 410);
  };
  col(48, "เวลา", fmtTime(s.seconds));
  col(300, "เพซ /กม.", fmtPace(s.pace));
  if (s.hr) col(520, "❤ bpm", String(s.hr));

  // mini map
  const mx = 660, my = 40, mw = 324, mh = 432;
  rr(g, mx, my, mw, mh, 36); g.fillStyle = "#1a1f1d"; g.fill();
  g.save(); rr(g, mx, my, mw, mh, 36); g.clip();
  g.strokeStyle = "#252b28"; g.lineWidth = 2;
  for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(mx, my + (mh / 6) * i); g.lineTo(mx + mw, my + (mh / 6) * i); g.stroke(); }
  for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(mx + (mw / 5) * i, my); g.lineTo(mx + (mw / 5) * i, my + mh); g.stroke(); }
  const t = s.track;
  if (t.length > 1) {
    const lats = t.map((p) => p.lat), lngs = t.map((p) => p.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
    const rw = Math.max((maxLng - minLng) * k, 1e-5), rh = Math.max(maxLat - minLat, 1e-5);
    const pad = 46, sc = Math.min((mw - pad * 2) / rw, (mh - pad * 2) / rh);
    const ox = mx + mw / 2 - (rw * sc) / 2, oy = my + mh / 2 + (rh * sc) / 2;
    const P = (p: { lat: number; lng: number }) => [ox + (p.lng - minLng) * k * sc, oy - (p.lat - minLat) * sc] as const;
    g.beginPath();
    t.forEach((p, i) => { const [x, y] = P(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.strokeStyle = lime; g.lineWidth = 12; g.lineJoin = "round"; g.lineCap = "round"; g.stroke();
    const [sx, sy] = P(t[0]);
    g.fillStyle = paper; g.beginPath(); g.arc(sx, sy, 10, 0, Math.PI * 2); g.fill();
    const [ex, ey] = P(t[t.length - 1]);
    g.fillStyle = "#2f80ff"; g.strokeStyle = paper; g.lineWidth = 5;
    g.beginPath(); g.arc(ex, ey, 15, 0, Math.PI * 2); g.fill(); g.stroke();
  } else {
    g.fillStyle = muted; g.font = font(500, 28); g.textAlign = "center";
    g.fillText("กำลังเก็บเส้นทาง…", mx + mw / 2, my + mh / 2);
  }
  g.restore();
}

// Keep the image small: notifications are re-sent every few seconds.
function cardImage(s: LiveState) {
  const c = document.createElement("canvas");
  drawLiveCard(c, { ...s, track: thin(s.track, 300) });
  return c.toDataURL("image/jpeg", 0.8);
}
function thin<T>(a: T[], max: number) {
  if (a.length <= max) return a;
  const step = a.length / max;
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(a[Math.floor(i * step)]);
  out.push(a[a.length - 1]);
  return out;
}

export async function showLiveNotification(s: LiveState) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted" || !("serviceWorker" in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return false;
  const { title, body } = liveLines(s);
  await reg.showNotification(title, {
    body, tag: TAG, silent: true, requireInteraction: true, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png",
    data: { url: "/app/run", live: true },
    ...({
      image: cardImage(s), renotify: false,
      actions: [{ action: s.phase === "running" ? "live-pause" : "live-resume", title: s.phase === "running" ? "⏸ พัก" : "▶ วิ่งต่อ" }],
    } as object),
  });
  return true;
}

export async function clearLiveNotification() {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  for (const n of (await reg?.getNotifications({ tag: TAG })) ?? []) n.close();
}
