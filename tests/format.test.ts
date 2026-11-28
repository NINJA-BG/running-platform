import { describe, expect, it } from "vitest";
import { bangkokLocalToIso, duration, isoToBangkokLocal, km, pace, parsePointHex } from "@/lib/format";
import { friendlyError } from "@/lib/errors";

describe("format", () => {
  it("formats durations", () => {
    expect(duration(3072)).toBe("51:12");
    expect(duration(5174)).toBe("1:26:14");
    expect(duration(null)).toBe("--:--");
  });
  it("formats pace", () => {
    expect(pace(306)).toBe("5:06");
    expect(pace(0)).toBe("--:--");
    expect(pace(null)).toBe("--:--");
  });
  it("formats km", () => expect(km(10040)).toBe("10.04"));
  it("round-trips Bangkok local time", () => {
    const iso = bangkokLocalToIso("2026-11-29T06:00");
    expect(iso).toBe("2026-11-28T23:00:00.000Z");
    expect(isoToBangkokLocal(iso)).toBe("2026-11-29T06:00");
  });
  it("parses PostGIS EWKB points", () => {
    // SRID=4326;POINT(100.541 13.73)
    const p = parsePointHex("0101000020E6100000B4C876BE9F225940F6285C8FC2752B40")!;
    expect(p.lng).toBeCloseTo(100.541, 3);
    expect(p.lat).toBeCloseTo(13.73, 3);
  });
});

describe("friendlyError", () => {
  it("maps database error codes to Thai", () => expect(friendlyError({ message: "EVENT_FULL" })).toBe("กิจกรรมนี้เต็มแล้ว"));
  it("prefers the most specific code", () => expect(friendlyError({ message: "USER_NOT_FOUND" })).toBe("ไม่พบผู้ใช้อีเมลนี้ ให้เขาสมัครสมาชิกก่อน"));
  it("maps network failures", () => expect(friendlyError("Failed to fetch")).toBe("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"));
  it("never leaks raw messages", () => expect(friendlyError({ message: "syntax error at or near select" })).toBe("เกิดข้อผิดพลาด ลองใหม่อีกครั้ง"));
});
