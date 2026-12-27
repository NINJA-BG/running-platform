import { describe, expect, it } from "vitest";
import { findDistances, isBlockedHost, parseEventHtml } from "@/lib/event-import";

describe("event import", () => {
  it("reads schema.org Event JSON-LD first", () => {
    const html = `<html><head><title>x</title><meta property="og:image" content="/og.jpg">
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"SportsEvent","name":"Bangkok Night Run &amp; Fun","startDate":"2027-03-14T04:00:00+07:00","endDate":"2027-03-14T09:00:00+07:00","location":{"@type":"Place","name":"สวนลุมพินี","address":{"addressLocality":"กรุงเทพ"}},"image":["https://cdn.example.com/banner.jpg"],"description":"ระยะ 5K, 10K และ Half Marathon"}]}</script></head><body></body></html>`;
    const e = parseEventHtml(html, "https://org.example.com/events/1");
    expect(e.name).toBe("Bangkok Night Run & Fun");
    expect(e.start_at).toBe("2027-03-13T21:00:00.000Z");
    expect(e.end_at).toBe("2027-03-14T02:00:00.000Z");
    expect(e.location_name).toBe("สวนลุมพินี, กรุงเทพ");
    expect(e.image).toBe("https://cdn.example.com/banner.jpg");
    expect(e.distances).toEqual([5, 10, 21.1]);
  });
  it("falls back to Open Graph and makes image links absolute", () => {
    const html = `<head><meta property="og:title" content="เทรลดอยสุเทพ 2027"><meta property="og:description" content="ระยะ 12 กม. และ 25 กม."><meta property="og:image" content="/img/cover.png"></head>`;
    const e = parseEventHtml(html, "https://trail.example.com/th/race");
    expect(e.name).toBe("เทรลดอยสุเทพ 2027");
    expect(e.start_at).toBeNull();
    expect(e.image).toBe("https://trail.example.com/img/cover.png");
    expect(e.distances).toEqual([12, 25]);
  });
  it("distances and blocked hosts", () => {
    expect(findDistances("Full Marathon 42.195 km, Mini 10.5K")).toEqual([10.5, 42.195]);
    expect(findDistances("ฮาล์ฟมาราธอน")).toEqual([21.1]);
    expect(isBlockedHost("www.runlah.com")).toBe(true);
    expect(isBlockedHost("runlah.co")).toBe(false);
  });
});
