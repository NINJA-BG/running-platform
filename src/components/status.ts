export const EVENT_STATUS_TH: Record<string, string> = {
  draft: "ร่าง",
  pending_approval: "รออนุมัติ",
  published: "เปิดรับสมัคร",
  registration_closed: "ปิดรับสมัคร",
  ongoing: "กำลังจัด",
  completed: "จบแล้ว",
  archived: "เก็บถาวร",
};
export const EVENT_STATUS_TONE: Record<string, "neutral" | "ok" | "warn" | "bad" | "info" | "lime"> = {
  draft: "neutral",
  pending_approval: "warn",
  published: "info",
  registration_closed: "neutral",
  ongoing: "ok",
  completed: "neutral",
  archived: "neutral",
};
export const EVENT_TYPE_TH: Record<string, string> = { onsite: "On-site", virtual: "Virtual Run" };
export const COMP_TYPE_TH: Record<string, string> = { distance: "สะสมระยะ", race: "Race" };
export const RESULT_STATUS_TH: Record<string, string> = { pending: "รอตรวจ", verified: "ผ่านการตรวจ", rejected: "ไม่ผ่าน" };
export const FLAG_TH: Record<string, string> = {
  low_quality: "จุด GPS ถูกตัดเกิน 20%",
  gps_gap: "GPS ขาดหายเกิน 2 นาที",
  too_short: "ระยะสั้นเกินไป",
  missed_checkpoint: "ไม่ผ่าน Checkpoint ครบ",
  incomplete: "ยังไม่ครบระยะ",
  imported: "นำเข้าจากนาฬิกา/ไฟล์ รอผู้จัดตรวจ",
};
