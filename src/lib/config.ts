// Central place to read configuration. Nothing here pretends a service is connected when it is not.
export const config = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  mapboxToken: process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "",
  vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "",
};

export function isSupabaseConfigured() {
  return Boolean(config.supabaseUrl && config.supabaseAnonKey);
}

export type ConfigItem = { key: string; label: string; required: boolean; present: boolean; where: string; purpose: string };

// Server-only: lists every setting and whether it is present (never the value).
export function configChecklist(): ConfigItem[] {
  const has = (k: string) => Boolean(process.env[k]);
  return [
    { key: "NEXT_PUBLIC_SUPABASE_URL", label: "Supabase URL", required: true, present: has("NEXT_PUBLIC_SUPABASE_URL"), where: "Supabase › Project Settings › API", purpose: "ฐานข้อมูลและระบบสมาชิก" },
    { key: "NEXT_PUBLIC_SUPABASE_ANON_KEY", label: "Supabase anon / publishable key", required: true, present: has("NEXT_PUBLIC_SUPABASE_ANON_KEY"), where: "Supabase › Project Settings › API", purpose: "ให้เว็บเรียกฐานข้อมูลผ่าน RLS" },
    { key: "SUPABASE_SERVICE_ROLE_KEY", label: "Supabase service role key", required: false, present: has("SUPABASE_SERVICE_ROLE_KEY"), where: "Supabase › Project Settings › API (เก็บเป็นความลับ)", purpose: "ส่งแจ้งเตือนเด้ง (Push) จากฝั่ง Server" },
    { key: "NEXT_PUBLIC_MAPBOX_TOKEN", label: "Mapbox public token", required: false, present: has("NEXT_PUBLIC_MAPBOX_TOKEN"), where: "account.mapbox.com › Tokens", purpose: "แผนที่และการวาดเส้นทาง (ไม่มีจะแสดงเส้นทางแบบเส้นอย่างเดียว)" },
    { key: "NEXT_PUBLIC_VAPID_PUBLIC_KEY", label: "VAPID public key", required: false, present: has("NEXT_PUBLIC_VAPID_PUBLIC_KEY"), where: "สร้างด้วย npx web-push generate-vapid-keys", purpose: "สมัครรับแจ้งเตือนเด้งบนมือถือ" },
    { key: "VAPID_PRIVATE_KEY", label: "VAPID private key", required: false, present: has("VAPID_PRIVATE_KEY"), where: "สร้างคู่กับ public key (เก็บเป็นความลับ)", purpose: "เซ็นข้อความแจ้งเตือนเด้ง" },
    { key: "PUSH_DISPATCH_SECRET", label: "Push dispatch secret", required: false, present: has("PUSH_DISPATCH_SECRET"), where: "ตั้งเองเป็นข้อความสุ่มยาว ๆ", purpose: "กันคนอื่นเรียก /api/push/dispatch" },
    { key: "NEXT_PUBLIC_SITE_URL", label: "Site URL", required: false, present: has("NEXT_PUBLIC_SITE_URL"), where: "URL ที่ deploy เช่น https://run.example.com", purpose: "ลิงก์ในอีเมลยืนยันและลิงก์แชร์" },
  ];
}
