import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Fetches a public web page or image for the user, refusing private networks (SSRF) and big bodies.
function privateIp(ip: string) {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return privateIp(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new Error("BAD_URL"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("BAD_URL");
  if (u.username || u.password) throw new Error("BAD_URL");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("BAD_URL");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((x) => x.address);
  if (!ips.length || ips.some(privateIp)) throw new Error("BAD_URL");
  return u;
}

export async function safeFetch(raw: string, { maxBytes, accept }: { maxBytes: number; accept: string }) {
  let url = await assertPublicUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { redirect: "manual", headers: { accept, "user-agent": "WingEventImport/1.0 (+https://running-platform-self.vercel.app)" }, signal: AbortSignal.timeout(8000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = await assertPublicUrl(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    if (!res.ok) throw new Error("FETCH_" + res.status);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > maxBytes) throw new Error("TOO_LARGE");
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) { await reader.cancel(); throw new Error("TOO_LARGE"); }
      chunks.push(value);
    }
    return { url: url.toString(), type: res.headers.get("content-type") ?? "", body: Buffer.concat(chunks) };
  }
  throw new Error("TOO_MANY_REDIRECTS");
}
