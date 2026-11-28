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
  BAD_FILE: "อ่านไฟล์นี้ไม่ได้ หรือไม่มีข้อมูลตำแหน่ง GPS ใช้ไฟล์ .gpx .tcx หรือ .fit",
  ALREADY_IMPORTED: "ไฟล์นี้นำเข้าไปแล้ว",
  IMPORT_TOO_OLD: "นำเข้าได้เฉพาะการวิ่งภายใน 1 ปี",
  IMPORT_TOO_LONG: "กิจกรรมนี้ยาวเกิน 24 ชั่วโมง",
  IMPORT_OUTSIDE_EVENT: "เวลาที่วิ่งในไฟล์ไม่อยู่ในช่วงของงานนี้ (หรือส่งผลย้อนหลังเกิน 7 วันหลังจบงาน)",
  NO_DISTANCES: "เพิ่มระยะการแข่งขันอย่างน้อย 1 ระยะก่อน",
  REASON_REQUIRED: "กรุณาใส่เหตุผล",
  USE_SET_EVENT_STATUS: "เปลี่ยนสถานะผ่านปุ่มสถานะเท่านั้น",
  ROUTE_TOO_SHORT: "เส้นทางต้องมีอย่างน้อย 2 จุด",
  USER_NOT_FOUND: "ไม่พบผู้ใช้อีเมลนี้ ให้เขาสมัครสมาชิกก่อน",
  GROUP_NOT_FOUND: "ไม่พบกลุ่มรหัสนี้ ลองเช็กกับเพื่อนอีกครั้ง",
  START_IN_PAST: "เวลาเริ่มต้องเป็นเวลาในอนาคต",
  NOT_FRIENDS: "ชวนได้เฉพาะคนที่ติดตามกันทั้งสองฝ่าย",
  FOLLOW_NOT_ALLOWED: "ผู้ใช้นี้ปิดการติดตามไว้",
  CANNOT_CHANGE_OWN_ROLE: "เปลี่ยนสิทธิ์ของตัวเองไม่ได้",
  USERNAME_TAKEN: "ชื่อผู้ใช้นี้มีคนใช้แล้ว",
  SLUG_TAKEN: "ชื่อย่อนี้มีคนใช้แล้ว",
  CODE_TAKEN: "รหัสกิจกรรมนี้มีคนใช้แล้ว",
  DISTANCE_IN_USE: "ระยะนี้มีผู้สมัครแล้ว ลบไม่ได้",
  TOO_MANY_PHOTOS: "แนบรูปได้สูงสุด 4 รูปต่อการวิ่ง",
  STORAGE_NOT_CONFIGURED: "ระบบยังไม่ได้เปิดที่เก็บรูป (Firebase Storage) แจ้งผู้ดูแลระบบ",
  BAD_FILE_TYPE: "รองรับเฉพาะรูป JPG PNG หรือ WebP",
  FILE_TOO_LARGE: "รูปใหญ่เกินไป",
  TRY_AGAIN: "ระบบไม่ว่างชั่วคราว ลองใหม่อีกครั้ง",
  NOT_CONFIGURED: "ระบบยังไม่ได้เชื่อมต่อ Firebase",
  SERVER_ERROR: "เซิร์ฟเวอร์ขัดข้อง ลองใหม่อีกครั้ง",
  BAD_REQUEST: "ข้อมูลที่ส่งไม่ถูกต้อง",
};

export function friendlyError(err: unknown): string {
  const raw = typeof err === "string" ? err : (err as { message?: string })?.message ?? "";
  // Exact code first, then the longest code contained in the text (so USER_NOT_FOUND beats NOT_FOUND).
  const code = MESSAGES[raw] ? raw : Object.keys(MESSAGES).filter((k) => raw.includes(k)).sort((a, b) => b.length - a.length)[0];
  if (code) return MESSAGES[code];
  if (/Failed to fetch|NetworkError|fetch failed/i.test(raw)) return "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่";
  return "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง";
}
