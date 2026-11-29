// Central place to read configuration. Nothing here pretends a service is connected when it is not.
export const config = {
  firebase: {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  },
  vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ?? "",
  mapboxToken: process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "",
};

// Enough to identify the web app. The API key is optional: the server reads it from Firebase.
export function isFirebaseClientConfigured() {
  const f = config.firebase;
  return Boolean(f.projectId && f.appId);
}

// Server side has a service account too. Only meaningful on the server.
export function isFirebaseConfigured() {
  return isFirebaseClientConfigured() && hasServiceAccount();
}

export function hasServiceAccount() {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT ||
      (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY),
  );
}

export const stravaConfigured = () => Boolean(process.env.STRAVA_CLIENT_ID?.trim() && process.env.STRAVA_CLIENT_SECRET?.trim());

export type ConfigItem = { key: string; label: string; required: boolean; present: boolean; where: string; purpose: string };

// Server-only: lists every setting and whether it is present (never the value).
export function configChecklist(): ConfigItem[] {
  const has = (k: string) => Boolean(process.env[k]);
  const sa = hasServiceAccount();
  return [
    { key: "NEXT_PUBLIC_FIREBASE_API_KEY", label: "Firebase API key", required: false, present: has("NEXT_PUBLIC_FIREBASE_API_KEY"), where: "ไม่ต้องใส่: เซิร์ฟเวอร์อ่านจาก Firebase ให้อัตโนมัติ", purpose: "ให้หน้าเว็บเชื่อมกับ Firebase Auth" },
    { key: "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", label: "Auth domain", required: false, present: has("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"), where: "ที่เดียวกัน (authDomain)", purpose: "ระบบเข้าสู่ระบบ" },
    { key: "NEXT_PUBLIC_FIREBASE_PROJECT_ID", label: "Project ID", required: true, present: has("NEXT_PUBLIC_FIREBASE_PROJECT_ID"), where: "ที่เดียวกัน (projectId)", purpose: "ระบุโปรเจกต์" },
    { key: "NEXT_PUBLIC_FIREBASE_APP_ID", label: "App ID", required: true, present: has("NEXT_PUBLIC_FIREBASE_APP_ID"), where: "ที่เดียวกัน (appId)", purpose: "ระบุเว็บแอป" },
    { key: "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET", label: "Storage bucket", required: false, present: has("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"), where: "ที่เดียวกัน (storageBucket) · ต้องเปิด Storage ซึ่งใช้แพ็กเกจ Blaze", purpose: "รูปโปรไฟล์ รูปแบนเนอร์ รูปประกอบการวิ่ง" },
    { key: "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID", label: "Messaging sender ID", required: false, present: has("NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"), where: "ที่เดียวกัน (messagingSenderId)", purpose: "แจ้งเตือนเด้ง (FCM)" },
    { key: "FIREBASE_SERVICE_ACCOUNT", label: "Service account (JSON หรือ base64)", required: true, present: sa, where: "Project settings › Service accounts › Generate new private key (เก็บเป็นความลับ) · หรือใช้ FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY", purpose: "ให้เซิร์ฟเวอร์อ่าน/เขียน Firestore ตรวจ GPS และส่งแจ้งเตือน" },
    { key: "NEXT_PUBLIC_FIREBASE_VAPID_KEY", label: "Web Push certificate (VAPID key)", required: false, present: has("NEXT_PUBLIC_FIREBASE_VAPID_KEY"), where: "ไม่บังคับ: ถ้าไม่ใส่จะใช้กุญแจมาตรฐานของ Firebase", purpose: "สมัครรับแจ้งเตือนเด้งบนมือถือ" },
    { key: "CRON_SECRET", label: "Cron secret", required: false, present: has("CRON_SECRET"), where: "ไม่บังคับ: GitHub Actions ยืนยันตัวด้วย OIDC token ของ GitHub อยู่แล้ว", purpose: "ใช้เมื่อเรียก /api/cron จากบริการอื่นที่ไม่ใช่ GitHub" },
    { key: "NEXT_PUBLIC_MAPBOX_TOKEN", label: "Mapbox public token", required: false, present: has("NEXT_PUBLIC_MAPBOX_TOKEN"), where: "account.mapbox.com › Tokens", purpose: "แผนที่และการวาดเส้นทาง (ไม่มีจะแสดงเส้นทางแบบเส้นอย่างเดียว)" },
    { key: "STRAVA_CLIENT_ID", label: "Strava Client ID", required: false, present: has("STRAVA_CLIENT_ID"), where: "strava.com/settings/api › Client ID", purpose: "เชื่อม Strava เพื่อดึงการวิ่งจากนาฬิกาอัตโนมัติ" },
    { key: "STRAVA_CLIENT_SECRET", label: "Strava Client Secret", required: false, present: has("STRAVA_CLIENT_SECRET"), where: "strava.com/settings/api › Client Secret (เก็บเป็นความลับ)", purpose: "ใช้คู่กับ Client ID" },
    { key: "NEXT_PUBLIC_SITE_URL", label: "Site URL", required: false, present: has("NEXT_PUBLIC_SITE_URL"), where: "URL ที่ deploy เช่น https://run.example.com", purpose: "ลิงก์แชร์และลิงก์ในการแจ้งเตือน" },
  ];
}
