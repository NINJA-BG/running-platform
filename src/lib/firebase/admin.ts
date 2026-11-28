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
