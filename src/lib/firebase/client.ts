"use client";
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { config } from "@/lib/config";

export function firebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(config.firebase);
}

export function clientAuth() {
  return getAuth(firebaseApp());
}
