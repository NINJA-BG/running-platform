import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { dueStage } from "@/lib/db/reminders";

const M = 60e3, H = 60 * M, now = Date.UTC(2026, 10, 28, 8, 0);

describe("dueStage", () => {
  it("sends the day-before reminder anywhere 2–24 h ahead", () => {
    expect(dueStage(now + 24 * H, {}, now)).toBe("d1");
    expect(dueStage(now + 5 * H, {}, now)).toBe("d1");
    expect(dueStage(now + 25 * H, {}, now)).toBeNull();
    expect(dueStage(now + 90 * M, {}, now)).toBeNull(); // too close for "tomorrow", wait for 30-min
    expect(dueStage(now + 5 * H, { reminded_24h: true }, now)).toBeNull();
  });
  it("sends the 30-minute reminder, even if the day-before one was missed", () => {
    expect(dueStage(now + 30 * M, {}, now)).toBe("m30");
    expect(dueStage(now + 3 * M, { reminded_24h: true }, now)).toBe("m30");
    expect(dueStage(now + 30 * M, { reminded_30m: true }, now)).toBeNull();
  });
  it("sends the start reminder at the time, up to 20 minutes late", () => {
    expect(dueStage(now, {}, now)).toBe("start");
    expect(dueStage(now - 19 * M, { reminded_30m: true }, now)).toBe("start");
    expect(dueStage(now - 25 * M, {}, now)).toBeNull();
    expect(dueStage(now - 1 * M, { reminded_start: true }, now)).toBeNull();
  });
});
