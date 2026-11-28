"use client";
import { useEffect, useState } from "react";
import { getMessaging, getToken, deleteToken, isSupported } from "firebase/messaging";
import { firebaseApp } from "@/lib/firebase/client";
import { config } from "@/lib/config";

const TOKEN_KEY = "fcm-token";

async function fcmToken(reg: ServiceWorkerRegistration) {
  return getToken(getMessaging(await firebaseApp()), { vapidKey: config.vapidKey || undefined, serviceWorkerRegistration: reg });
}

async function sendToken(method: "POST" | "DELETE", token: string) {
  const res = await fetch("/api/push/token", { method, headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
  if (!res.ok) throw new Error("token");
}

type Status = "checking" | "unsupported" | "ios-install" | "no-config" | "denied" | "off" | "on" | "working";

export function PushToggle() {
  const [status, setStatus] = useState<Status>("checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setStatus(ios && !standalone ? "ios-install" : "unsupported");
        return;
      }
      if (!config.firebase.projectId || !config.firebase.appId) { setStatus("no-config"); return; }
      if (!(await isSupported())) { setStatus(ios && !standalone ? "ios-install" : "unsupported"); return; }
      if (Notification.permission === "denied") { setStatus("denied"); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const saved = localStorage.getItem(TOKEN_KEY);
      if (sub && saved && Notification.permission === "granted") {
        // Tokens can rotate; refresh quietly so the server keeps a working one.
        const t = await fcmToken(reg).catch(() => null);
        if (t && t !== saved) { await sendToken("POST", t).catch(() => {}); localStorage.setItem(TOKEN_KEY, t); }
        setStatus("on");
      } else setStatus("off");
    })().catch(() => setStatus("unsupported"));
  }, []);

  async function enable() {
    setError(null);
    setStatus("working");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setStatus(perm === "denied" ? "denied" : "off"); return; }
      const reg = await navigator.serviceWorker.ready;
      const token = await fcmToken(reg);
      if (!token) throw new Error("no token");
      await sendToken("POST", token);
      localStorage.setItem(TOKEN_KEY, token);
      setStatus("on");
    } catch {
      setError("เปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง");
      setStatus("off");
    }
  }

  async function disable() {
    setStatus("working");
    try {
      const saved = localStorage.getItem(TOKEN_KEY);
      if (saved) await sendToken("DELETE", saved).catch(() => {});
      await deleteToken(getMessaging(await firebaseApp())).catch(() => {});
      localStorage.removeItem(TOKEN_KEY);
    } catch {}
    setStatus("off");
  }

  const box = "flex flex-col gap-2.5 rounded-2xl border p-3.5";
  if (status === "checking") return null;
  if (status === "on") return (
    <div className={`${box} border-line bg-card`}>
      <p className="text-sm"><span className="font-semibold text-lime">แจ้งเตือนเด้งเปิดอยู่</span> บนเครื่องนี้</p>
      <button type="button" onClick={disable} className="self-start text-[13px] text-soft underline">ปิดแจ้งเตือนเด้งบนเครื่องนี้</button>
    </div>
  );
  return (
    <div className={`${box} border-lime bg-lime-soft`}>
      <p className="text-[15px] font-semibold">เปิดแจ้งเตือนเด้งบนมือถือ</p>
      {status === "ios-install" ? (
        <>
          <p className="text-[13px] leading-relaxed text-soft">บน iPhone ต้องเพิ่มแอปลงหน้าจอโฮมก่อน แล้วเปิดจากไอคอนนั้น จึงจะรับแจ้งเตือนได้</p>
          <a href="/app/install" className="flex min-h-11 items-center justify-center rounded-full border border-lime text-sm font-semibold text-lime">ดูวิธีติดตั้งทีละขั้น</a>
        </>
      ) : status === "unsupported" ? (
        <p className="text-[13px] text-soft">เบราว์เซอร์นี้ไม่รองรับแจ้งเตือนเด้ง ลองเปิดด้วย Chrome หรือ Safari เวอร์ชันล่าสุด</p>
      ) : status === "no-config" ? (
        <p className="text-[13px] text-soft">ระบบยังไม่ได้ตั้งค่าแจ้งเตือนเด้ง (Firebase Cloud Messaging) ผู้ดูแลระบบต้องตั้งค่าก่อน ระหว่างนี้แจ้งเตือนยังดูได้ในหน้านี้</p>
      ) : status === "denied" ? (
        <p className="text-[13px] text-soft">คุณเคยปิดสิทธิ์แจ้งเตือนของเว็บนี้ไว้ เปิดใหม่ได้ที่การตั้งค่าเบราว์เซอร์ › การแจ้งเตือน</p>
      ) : (
        <>
          <p className="text-[13px] leading-relaxed text-soft">รับแจ้งเตือนพร้อมสั่นแม้ไม่ได้เปิดแอป เช่น เพื่อนชวนวิ่ง หรือใกล้ถึงเวลานัด (iPhone สั่นตามการตั้งค่าเสียงของเครื่อง)</p>
          <button type="button" onClick={enable} disabled={status === "working"} className="min-h-12 rounded-full bg-lime font-semibold text-ink disabled:opacity-60">{status === "working" ? "กำลังเปิด…" : "เปิดการแจ้งเตือน"}</button>
        </>
      )}
      {error && <p role="alert" className="text-[13px] text-bad-dark">{error}</p>}
    </div>
  );
}
