import "server-only";
import QRCode from "qrcode";
import { headers } from "next/headers";

// Absolute URL for links people share outside the app (QR codes, LINE).
export async function absoluteUrl(path: string) {
  const site = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL;
  if (site) return new URL(path, site).toString();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}${path}`;
}

// Black-on-white SVG QR code (high error correction so it still scans from a phone screen or a printout).
export async function qrSvg(text: string) {
  return QRCode.toString(text, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#0b0d0c", light: "#ffffff" } });
}
