"use client";
import { useEffect, useRef, useState } from "react";
import { config } from "@/lib/config";
import "mapbox-gl/dist/mapbox-gl.css";

export type LngLat = [number, number];
export type MapLine = { coords: LngLat[]; color?: string };
export type MapPoint = { lng: number; lat: number; label?: string };

// Simple equirectangular projection used when no Mapbox token is configured.
export function RouteSvg({ lines, points = [], height = 200, dark = true }: { lines: MapLine[]; points?: MapPoint[]; height?: number; dark?: boolean }) {
  const all = [...lines.flatMap((l) => l.coords), ...points.map((p) => [p.lng, p.lat] as LngLat)];
  if (all.length < 2) return <div style={{ height }} className={`flex items-center justify-center rounded-xl text-sm ${dark ? "bg-ink-2 text-muted" : "bg-bg-light text-slate-muted"}`}>ยังไม่มีเส้นทาง</div>;
  const lats = all.map((c) => c[1]);
  const lngs = all.map((c) => c[0]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const k = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const w = Math.max((maxLng - minLng) * k, 1e-6), h = Math.max(maxLat - minLat, 1e-6);
  const W = 320, H = (height / 1) * (320 / 360), pad = 14;
  const s = Math.min((W - pad * 2) / w, (H - pad * 2) / h);
  const ox = (W - w * s) / 2, oy = (H - h * s) / 2;
  const xy = (c: LngLat) => [ox + (c[0] - minLng) * k * s, H - (oy + (c[1] - minLat) * s)];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={height} role="img" aria-label="เส้นทาง" className={`rounded-xl ${dark ? "bg-ink-2" : "bg-bg-light"}`}>
      {lines.map((l, i) => (
        <polyline key={i} points={l.coords.map((c) => xy(c).join(",")).join(" ")} fill="none" stroke={l.color ?? "#c6f432"} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {points.map((p, i) => {
        const [x, y] = xy([p.lng, p.lat]);
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={6} fill={dark ? "#0b0d0c" : "#fff"} stroke="#2f80ff" strokeWidth={2.5} />
            {p.label && <text x={x + 9} y={y + 4} fontSize={11} fill={dark ? "#c9d2cc" : "#334155"}>{p.label}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function RouteMap({ lines, points = [], height = 220, dark = true }: { lines: MapLine[]; points?: MapPoint[]; height?: number; dark?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const useMapbox = Boolean(config.mapboxToken) && !failed;

  useEffect(() => {
    if (!useMapbox || !ref.current) return;
    let map: import("mapbox-gl").Map | null = null;
    let cancelled = false;
    (async () => {
      try {
        const mapboxgl = (await import("mapbox-gl")).default;
        if (cancelled || !ref.current) return;
        mapboxgl.accessToken = config.mapboxToken;
        const all = [...lines.flatMap((l) => l.coords), ...points.map((p) => [p.lng, p.lat] as LngLat)];
        map = new mapboxgl.Map({
          container: ref.current,
          style: dark ? "mapbox://styles/mapbox/dark-v11" : "mapbox://styles/mapbox/streets-v12",
          center: all[0] ?? [100.5018, 13.7563],
          zoom: 13,
          attributionControl: true,
        });
        map.on("error", () => setFailed(true));
        map.on("load", () => {
          if (!map) return;
          lines.forEach((l, i) => {
            map!.addSource(`line-${i}`, { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: l.coords } } });
            map!.addLayer({ id: `line-${i}`, type: "line", source: `line-${i}`, paint: { "line-color": l.color ?? "#c6f432", "line-width": 4 } });
          });
          points.forEach((p) => new mapboxgl.Marker({ color: "#2f80ff" }).setLngLat([p.lng, p.lat]).addTo(map!));
          if (all.length >= 2) {
            const b = new mapboxgl.LngLatBounds(all[0], all[0]);
            all.forEach((c) => b.extend(c));
            map.fitBounds(b, { padding: 30, duration: 0 });
          }
        });
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [useMapbox, lines, points, dark]);

  if (!useMapbox) return <RouteSvg lines={lines} points={points} height={height} dark={dark} />;
  return <div ref={ref} style={{ height }} className="overflow-hidden rounded-xl" />;
}
