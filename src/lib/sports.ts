// Activity types, Strava-style. Shared by the browser and the server.
export const SPORTS = [
  { id: "run", label: "วิ่ง", en: "Run" },
  { id: "walk", label: "เดิน", en: "Walk" },
  { id: "trail_run", label: "วิ่งเทรล", en: "Trail Run" },
  { id: "hike", label: "เดินป่า", en: "Hike" },
] as const;
export type SportId = (typeof SPORTS)[number]["id"];

export const RUN_TYPES = [
  { id: "easy", label: "วิ่งสบาย", hint: "เพซคุยได้ ใช้บ่อยที่สุด" },
  { id: "long", label: "วิ่งยาว", hint: "ระยะไกลกว่าปกติ เพิ่มความอึด" },
  { id: "tempo", label: "เทมโป", hint: "เร็วแต่คุมได้ต่อเนื่อง" },
  { id: "interval", label: "อินเทอร์วัล", hint: "สลับเร็ว-ช้าเป็นช่วง" },
  { id: "recovery", label: "ฟื้นฟู", hint: "เบามาก หลังวันหนัก" },
  { id: "race", label: "แข่ง / ทำเวลา", hint: "สุดกำลัง จับเวลาจริงจัง" },
] as const;

export const WALK_TYPES = [
  { id: "easy", label: "เดินสบาย", hint: "เดินเล่น ผ่อนคลาย" },
  { id: "brisk", label: "เดินเร็ว", hint: "เดินเร่ง หายใจแรงขึ้น" },
  { id: "long", label: "เดินระยะไกล", hint: "ระยะไกล เน้นความอึด" },
] as const;

export type WorkoutType = { id: string; label: string; hint: string };

export function typesFor(sport: SportId): readonly WorkoutType[] {
  return sport === "run" || sport === "trail_run" ? RUN_TYPES : WALK_TYPES;
}

export const isSport = (v: unknown): v is SportId => SPORTS.some((s) => s.id === v);
export const sportLabel = (id: string | null | undefined) => SPORTS.find((s) => s.id === id)?.label ?? "วิ่ง";
export function workoutLabel(sport: string | null | undefined, type: string | null | undefined) {
  if (!type) return null;
  return typesFor(isSport(sport) ? sport : "run").find((t) => t.id === type)?.label ?? null;
}
export function validWorkout(sport: SportId, type: unknown): string | null {
  return typeof type === "string" && typesFor(sport).some((t) => t.id === type) ? type : null;
}
