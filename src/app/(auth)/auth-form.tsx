"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, inMemoryPersistence, sendEmailVerification,
  sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signInWithPopup, updateProfile, type User,
} from "firebase/auth";
import { clientAuth, firebaseApp } from "@/lib/firebase/client";
import { Alert, Field, inputDark } from "@/components/ui";

type Mode = "login" | "register" | "forgot";

const AUTH_ERRORS: Record<string, string> = {
  "auth/invalid-credential": "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
  "auth/wrong-password": "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
  "auth/user-not-found": "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
  "auth/invalid-email": "อีเมลไม่ถูกต้อง",
  "auth/email-already-in-use": "อีเมลนี้สมัครไว้แล้ว ลองเข้าสู่ระบบ",
  "auth/weak-password": "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  "auth/too-many-requests": "ลองหลายครั้งเกินไป รอสักครู่แล้วลองใหม่",
  "auth/network-request-failed": "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่",
  "auth/popup-closed-by-user": "ปิดหน้าต่าง Google ก่อนเข้าสู่ระบบเสร็จ",
  "auth/user-disabled": "บัญชีนี้ถูกระงับ ติดต่อผู้ดูแลระบบ",
  "auth/operation-not-allowed": "ผู้ดูแลยังไม่ได้เปิดวิธีเข้าสู่ระบบนี้ใน Firebase",
  "auth/popup-blocked": "เบราว์เซอร์บล็อกหน้าต่าง Google กดปุ่ม Google อีกครั้ง หรืออนุญาตป๊อปอัปให้เว็บนี้",
  "auth/cancelled-popup-request": "มีหน้าต่าง Google เปิดค้างอยู่ ปิดแล้วกดใหม่อีกครั้ง",
  "auth/unauthorized-domain": "เว็บนี้ยังไม่ได้รับอนุญาตให้เข้าด้วย Google แจ้งผู้ดูแลระบบ",
  "auth/web-storage-unsupported": "เบราว์เซอร์นี้ปิดการเก็บข้อมูลเว็บ (เช่น โหมดส่วนตัว) ลองเปิดใน Safari หรือ Chrome ปกติ",
  "auth/account-exists-with-different-credential": "อีเมลนี้สมัครด้วยรหัสผ่านไว้แล้ว เข้าด้วยอีเมลและรหัสผ่านแทน",
  "auth/internal-error": "Google ตอบกลับไม่สำเร็จ ลองเปิดเว็บนี้ใน Safari หรือ Chrome แล้วลองใหม่",
};
// Unknown errors keep their code on screen, so a friend can tell us what went wrong.
const authError = (e: unknown) => { const c = (e as { code?: string })?.code ?? ""; return AUTH_ERRORS[c] ?? `เกิดข้อผิดพลาด ลองใหม่อีกครั้ง${c && c !== "x" ? ` (รหัส: ${c})` : ""}`; };

/** Apps like LINE, Facebook, Messenger, Instagram and TikTok open links in their own browser, where Google refuses to sign in. */
function inAppBrowser(ua: string): string | null {
  if (/\bLine\//i.test(ua)) return "LINE";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return /Messenger|FBAN\/Messenger/i.test(ua) ? "Messenger" : "Facebook";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return "TikTok";
  if (/Twitter/i.test(ua)) return "X";
  return null;
}

function safeNext(n: string | undefined) {
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/app";
}

async function startSession(user: User, displayName?: string) {
  const idToken = await user.getIdToken(true);
  const res = await fetch("/api/auth/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken, displayName }) });
  if (!res.ok) {
    const why = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? String(res.status);
    throw Object.assign(new Error("session"), { code: res.status === 503 ? "not-configured" : "session", why });
  }
}

export function AuthForm({ mode, next }: { mode: Mode; next?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const [inApp, setInApp] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Load the Firebase config early so the Google pop-up opens straight from the click (Safari blocks it otherwise).
  useEffect(() => {
    firebaseApp().catch(() => {});
    const app = inAppBrowser(navigator.userAgent);
    // LINE opens the page in the phone's own browser when asked to.
    const u = new URL(window.location.href);
    if (app === "LINE" && !u.searchParams.has("openExternalBrowser")) { u.searchParams.set("openExternalBrowser", "1"); window.location.replace(u.toString()); return; }
    if (app) queueMicrotask(() => setInApp(app));
  }, []);
  async function copyLink() {
    const u = new URL(window.location.href); u.searchParams.delete("openExternalBrowser");
    try { await navigator.clipboard.writeText(u.toString()); setCopied(true); } catch { setCopied(false); }
  }

  async function go(fn: () => Promise<void>) {
    setBusy(true); setError(null); setOk(null);
    try {
      await fn();
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === "not-configured" ? "ระบบยังไม่ได้ตั้งค่า Firebase ฝั่งเซิร์ฟเวอร์" : code === "session" ? `เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง (รหัส: ${(e as { why?: string }).why ?? "session"})` : authError(e));
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    await go(async () => {
      const auth = await clientAuth();
      await setPersistence(auth, inMemoryPersistence);
      if (mode === "forgot") {
        await sendPasswordResetEmail(auth, email);
        setOk("ถ้าอีเมลนี้มีบัญชี เราได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว");
        return;
      }
      if (mode === "register") {
        const name = String(f.get("display_name") ?? "").trim();
        if (!name) throw { code: "x" };
        if (password.length < 8) throw { code: "auth/weak-password" };
        if (f.get("accept") !== "on") { setError("ต้องยอมรับเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว"); return; }
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
        sendEmailVerification(cred.user).catch(() => {});
        await startSession(cred.user, name);
      } else {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await startSession(cred.user);
      }
      window.location.assign(safeNext(next));
    });
  }

  async function google() {
    await go(async () => {
      const auth = await clientAuth();
      await setPersistence(auth, inMemoryPersistence);
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      await startSession(cred.user);
      window.location.assign(safeNext(next));
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {mode === "register" && <Field label="ชื่อที่จะแสดง"><input name="display_name" required maxLength={80} autoComplete="nickname" className={inputDark} /></Field>}
        <Field label={mode === "forgot" ? "อีเมลที่ใช้สมัคร" : "อีเมล"}><input name="email" type="email" autoComplete="email" required className={inputDark} /></Field>
        {mode !== "forgot" && (
          <Field label="รหัสผ่าน" hint={mode === "register" ? "อย่างน้อย 8 ตัวอักษร" : undefined}>
            <input name="password" type="password" minLength={mode === "register" ? 8 : undefined} autoComplete={mode === "register" ? "new-password" : "current-password"} required className={inputDark} />
          </Field>
        )}
        {mode === "register" && (
          <label className="flex items-start gap-3 text-sm leading-relaxed text-soft">
            <input type="checkbox" name="accept" required className="mt-1 size-5 accent-lime" />
            <span>ยอมรับ<Link href="/privacy" className="text-lime underline">เงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว</Link> รวมถึงการเก็บข้อมูลตำแหน่งขณะบันทึกการวิ่ง</span>
          </label>
        )}
        {inApp && (
          <div className="flex flex-col gap-2 rounded-2xl border border-[#f5a524]/50 bg-[#2a2110] p-4 text-sm leading-relaxed">
            <p className="font-semibold text-[#f5c46a]">กำลังเปิดในแอป {inApp} — Google ไม่ให้เข้าสู่ระบบจากที่นี่</p>
            <p className="text-soft">กดปุ่ม ⋯ หรือ ⤴ มุมจอ แล้วเลือก “เปิดใน Safari” หรือ “เปิดในเบราว์เซอร์” หรือคัดลอกลิงก์ไปวางใน Safari หรือ Chrome (สมัครด้วยอีเมลและรหัสผ่านในหน้านี้ได้เลย)</p>
            <button type="button" onClick={copyLink} className="min-h-10 rounded-xl border border-line-2 text-sm">{copied ? "คัดลอกลิงก์แล้ว ✓" : "คัดลอกลิงก์"}</button>
          </div>
        )}
        {error && <Alert tone="bad">{error}</Alert>}
        {ok && <Alert tone="ok">{ok}</Alert>}
        <button disabled={busy} className="min-h-13 rounded-xl bg-lime text-base font-semibold text-ink disabled:opacity-60">
          {busy ? "กำลังดำเนินการ…" : mode === "login" ? "เข้าสู่ระบบ" : mode === "register" ? "สมัครสมาชิก" : "ส่งลิงก์ตั้งรหัสผ่านใหม่"}
        </button>
      </form>
      {mode !== "forgot" && (
        <>
          <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />หรือ<span className="h-px flex-1 bg-line" /></div>
          <button type="button" onClick={google} disabled={busy} className="min-h-12 rounded-xl border border-line-2 bg-card text-[15px] font-medium disabled:opacity-60">
            ดำเนินการต่อด้วย Google
          </button>
        </>
      )}
    </div>
  );
}
