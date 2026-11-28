import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getMessaging } from "firebase-admin/messaging";
import { config, hasServiceAccount } from "@/lib/config";

function credentials() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    const json = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const sa = JSON.parse(json) as { project_id: string; client_email: string; private_key: string };
    return { projectId: sa.project_id, clientEmail: sa.client_email, privateKey: sa.private_key };
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID || config.firebase.projectId,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
    privateKey: process.env.FIREBASE_PRIVATE_KEY!.replace(/\\n/g, "\n"),
  };
}

let app: App | null = null;
function adminApp(): App {
  if (app) return app;
  if (!hasServiceAccount()) throw new Error("FIREBASE_NOT_CONFIGURED");
  const existing = getApps().find((a) => a.name === "server");
  if (existing) return (app = existing);
  const c = credentials();
  app = initializeApp(
    { credential: cert(c), projectId: c.projectId, storageBucket: config.firebase.storageBucket || undefined },
    "server",
  );
  return app;
}

// Tests swap in an in-memory Firestore with the same API subset.
let testDb: Firestore | null = null;
export function setTestDb(db: unknown) {
  testDb = db as Firestore | null;
}

let dbInstance: Firestore | null = null;
export function db(): Firestore {
  if (testDb) return testDb;
  if (!dbInstance) {
    dbInstance = getFirestore(adminApp());
    dbInstance.settings({ ignoreUndefinedProperties: true });
  }
  return dbInstance;
}

export const adminAuth = () => getAuth(adminApp());
export const bucket = () => getStorage(adminApp()).bucket();
export const messaging = () => getMessaging(adminApp());
export const storageConfigured = () => Boolean(config.firebase.storageBucket) && hasServiceAccount();
// Cloud Storage only when explicitly turned on (needs the Blaze plan); otherwise images live in Firestore.
export const hasCloudStorage = () => process.env.IMAGE_STORE === "storage" && storageConfigured();

export type WebConfig = { apiKey: string; authDomain: string; projectId: string; storageBucket: string; messagingSenderId: string; appId: string };

let webConfigCache: { at: number; value: WebConfig } | null = null;

// The browser needs the web app config. If the API key is not in the environment, ask Firebase
// for it with the service account (Firebase Management API), so nobody has to copy it by hand.
export async function webConfig(): Promise<WebConfig> {
  const f = config.firebase;
  if (f.apiKey) return { ...f };
  if (webConfigCache && Date.now() - webConfigCache.at < 3600e3) return webConfigCache.value;
  const token = await adminApp().options.credential!.getAccessToken();
  const res = await fetch(`https://firebase.googleapis.com/v1beta1/projects/-/webApps/${encodeURIComponent(f.appId)}/config`, {
    headers: { Authorization: `Bearer ${token.access_token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`WEB_CONFIG_${res.status}`);
  const j = (await res.json()) as Partial<WebConfig>;
  const value: WebConfig = {
    apiKey: j.apiKey ?? "",
    authDomain: f.authDomain || j.authDomain || `${f.projectId}.firebaseapp.com`,
    projectId: f.projectId || j.projectId || "",
    storageBucket: f.storageBucket || j.storageBucket || "",
    messagingSenderId: f.messagingSenderId || j.messagingSenderId || "",
    appId: f.appId,
  };
  webConfigCache = { at: Date.now(), value };
  return value;
}
