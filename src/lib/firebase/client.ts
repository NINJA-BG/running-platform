"use client";
import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { getAuth } from "firebase/auth";
import { config } from "@/lib/config";

let pending: Promise<FirebaseApp> | null = null;

// Uses the build-time config when the API key is set; otherwise asks our server, which reads it from Firebase.
export function firebaseApp(): Promise<FirebaseApp> {
  if (getApps().length) return Promise.resolve(getApp());
  if (!pending) {
    pending = (async () => {
      let options: FirebaseOptions = config.firebase;
      if (!config.firebase.apiKey) {
        const res = await fetch("/api/firebase-config");
        if (!res.ok) throw Object.assign(new Error("config"), { code: "not-configured" });
        options = (await res.json()) as FirebaseOptions;
      }
      return getApps().length ? getApp() : initializeApp(options);
    })().catch((e) => {
      pending = null;
      throw e;
    });
  }
  return pending;
}

export async function clientAuth() {
  return getAuth(await firebaseApp());
}
