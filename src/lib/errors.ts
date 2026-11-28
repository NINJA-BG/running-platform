const MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: "กรุณาเข้าสู่ระบบก่อน",
  FORBIDDEN: "คุณไม่มีสิทธิ์ทำรายการนี้",
  NOT_FOUND: "ไม่พบข้อมูล",
  CONSENT_REQUIRED: "ต้องยอมรับกติกาและการใช้ตำแหน่ง GPS ก่อนสมัคร",
  REGISTRATION_CLOSED: "กิจกรรมนี้ไม่ได้เปิดรับสมัครในตอนนี้",
  DISTANCE_NOT_FOUND: "ไม่พบระยะที่เลือก",
  ALREADY_REGISTERED: "คุณสมัครกิจกรรมนี้ไว้แล้ว",
  EVENT_FULL: "กิจกรรมนี้เต็มแล้ว",
  DISTANCE_FULL: "ระยะนี้เต็มแล้ว ลองเลือกระยะอื่น",
  ACCOUNT_SUSPENDED: "บัญชีนี้ถูกระงับ ติดต่อผู้ดูแลระบบ",
  ALREADY_CANCELLED: "การสมัครนี้ยกเลิกไปแล้ว",
  CANCEL_CLOSED: "เลยกำหนดยกเลิกแล้ว",
  ALREADY_RAN: "มีผลการวิ่งแล้ว ยกเลิกไม่ได้",
  REGISTRATION_NOT_FOUND: "ไม่พบการสมัครนี้",
  EVENT_NOT_RUNNING: "ยังไม่ถึงช่วงเวลาวิ่งของกิจกรรมนี้ หรือกิจกรรมจบแล้ว",
  NOT_GROUP_MEMBER: "คุณยังไม่ได้อยู่ในกลุ่มนี้",
  SESSION_NOT_FOUND: "ไม่พบรอบวิ่งนี้",
  SESSION_CLOSED: "รอบวิ่งนี้จบไปแล้ว",
  BAD_BATCH: "ข้อมูล GPS ไม่ถูกต้อง",
  INVALID_TRANSITION: "เปลี่ยนสถานะแบบนี้ไม่ได้",
  ORGANIZER_NOT_APPROVED: "บัญชีผู้จัดงานยังไม่ได้รับการอนุมัติ",
  NO_DISTANCES: "เพิ่มระยะการแข่งขันอย่างน้อย 1 ระยะก่อน",
  ROUTE_MISSING: "งาน On-site ต้องวาดเส้นทางให้ครบทุกระยะก่อน",
  REASON_REQUIRED: "กรุณาใส่เหตุผล",
  USE_SET_EVENT_STATUS: "เปลี่ยนสถานะผ่านปุ่มสถานะเท่านั้น",
  ROUTE_TOO_SHORT: "เส้นทางต้องมีอย่างน้อย 2 จุด",
  USER_NOT_FOUND: "ไม่พบผู้ใช้อีเมลนี้ ให้เขาสมัครสมาชิกก่อน",
  GROUP_NOT_FOUND: "ไม่พบกลุ่มรหัสนี้ ลองเช็กกับเพื่อนอีกครั้ง",
  START_IN_PAST: "เวลาเริ่มต้องเป็นเวลาในอนาคต",
  NOT_FRIENDS: "ชวนได้เฉพาะคนที่ติดตามกันทั้งสองฝ่าย",
  FOLLOW_NOT_ALLOWED: "ผู้ใช้นี้ปิดการติดตามไว้",
  CANNOT_CHANGE_OWN_ROLE: "เปลี่ยนสิทธิ์ของตัวเองไม่ได้",
};

export function friendlyError(err: unknown): string {
  const raw = typeof err === "string" ? err : (err as { message?: string })?.message ?? "";
  const code = Object.keys(MESSAGES).find((k) => raw.includes(k));
  if (code) return MESSAGES[code];
  if (/duplicate key.*slug/i.test(raw)) return "ชื่อย่อนี้มีคนใช้แล้ว";
  if (/duplicate key.*code/i.test(raw)) return "รหัสกิจกรรมนี้มีคนใช้แล้ว";
  if (/duplicate key.*username/i.test(raw)) return "ชื่อผู้ใช้นี้มีคนใช้แล้ว";
  if (/row-level security|permission denied/i.test(raw)) return "คุณไม่มีสิทธิ์ทำรายการนี้";
  if (/Failed to fetch|NetworkError|fetch failed/i.test(raw)) return "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่";
  if (/Invalid login credentials/i.test(raw)) return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
  if (/Email not confirmed/i.test(raw)) return "กรุณายืนยันอีเมลจากลิงก์ที่ส่งไปก่อน";
  if (/User already registered/i.test(raw)) return "อีเมลนี้สมัครไว้แล้ว ลองเข้าสู่ระบบ";
  if (/Password should be/i.test(raw)) return "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร";
  return "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง";
}
