"use client";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { RouteSvg, type LngLat } from "@/components/route-map";

// Free vector map (OpenFreeMap, OpenStreetMap data): no API key, no usage limits.
const STYLE = "https://tiles.openfreemap.org/styles/dark";
const BANGKOK: LngLat = [100.5018, 13.7563];

type Pt = { lat: number; lng: number; seg?: number };
export type LiveMapProps = {
  planned?: LngLat[];
  checkpoints?: { lat: number; lng: number; name: string }[];
  track?: Pt[];
  here?: { lat: number; lng: number; acc: number } | null;
  follow?: boolean;
  className?: string;
};

const empty = { type: "FeatureCollection" as const, features: [] as GeoJSON.Feature[] };

function trackGeo(track: Pt[]): GeoJSON.FeatureCollection {
  const segs = new Map<number, LngLat[]>();
  for (const p of track) {
    const k = p.seg ?? 1;
    if (!segs.has(k)) segs.set(k, []);
    segs.get(k)!.push([p.lng, p.lat]);
  }
  return {
    type: "FeatureCollection",
    features: [...segs.values()].filter((c) => c.length > 1).map((coordinates) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } })),
  };
}

export function LiveMap({ planned = [], checkpoints = [], track = [], here = null, follow = true, className }: LiveMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [userMoved, setUserMoved] = useState(false);
  const firstFix = useRef(false);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ml = (await import("maplibre-gl")).default;
        if (cancelled || !el.current) return;
        const start = here ? ([here.lng, here.lat] as LngLat) : planned[0] ?? BANGKOK;
        const m = new ml.Map({
          container: el.current,
          style: STYLE,
          center: start,
          zoom: here || planned.length ? 15 : 11,
          attributionControl: { compact: true },
          pitchWithRotate: false,
        });
        map.current = m;
        m.on("dragstart", () => setUserMoved(true));
        m.on("error", (e) => { if (!m.isStyleLoaded() && /style|Failed to fetch/i.test(String(e.error?.message))) setFailed(true); });
        m.on("load", () => {
          m.addSource("planned", { type: "geojson", data: empty });
          m.addSource("track", { type: "geojson", data: empty });
          m.addSource("cps", { type: "geojson", data: empty });
          m.addSource("here", { type: "geojson", data: empty });
          m.addLayer({ id: "planned", type: "line", source: "planned", paint: { "line-color": "#8a948f", "line-width": 5, "line-opacity": 0.55, "line-dasharray": [1.5, 1.2] }, layout: { "line-cap": "round", "line-join": "round" } });
          m.addLayer({ id: "track-casing", type: "line", source: "track", paint: { "line-color": "#0b0d0c", "line-width": 8 }, layout: { "line-cap": "round", "line-join": "round" } });
          m.addLayer({ id: "track", type: "line", source: "track", paint: { "line-color": "#c6f432", "line-width": 5 }, layout: { "line-cap": "round", "line-join": "round" } });
          m.addLayer({ id: "cps", type: "circle", source: "cps", paint: { "circle-radius": 7, "circle-color": "#0b0d0c", "circle-stroke-color": "#2f80ff", "circle-stroke-width": 3 } });
          m.addLayer({ id: "cps-label", type: "symbol", source: "cps", layout: { "text-field": ["get", "name"], "text-size": 12, "text-offset": [0, 1.3], "text-font": ["Noto Sans Regular"] }, paint: { "text-color": "#e5ebe7", "text-halo-color": "#0b0d0c", "text-halo-width": 1.5 } });
          m.addLayer({ id: "here-acc", type: "circle", source: "here", paint: { "circle-radius": ["get", "r"], "circle-color": "#2f80ff", "circle-opacity": 0.15 } });
          m.addLayer({ id: "here", type: "circle", source: "here", paint: { "circle-radius": 8, "circle-color": "#2f80ff", "circle-stroke-color": "#ffffff", "circle-stroke-width": 3 } });
          // Keep the map credit as a small (i) button instead of a full bar over the map.
          el.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
          setReady(true);
        });
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Planned route + checkpoints; fit to the route once.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    (m.getSource("planned") as GeoJSONSource).setData(planned.length > 1 ? { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: planned } } : empty);
    (m.getSource("cps") as GeoJSONSource).setData({ type: "FeatureCollection", features: checkpoints.map((c) => ({ type: "Feature", properties: { name: c.name }, geometry: { type: "Point", coordinates: [c.lng, c.lat] } })) });
    if (planned.length > 1 && !here) {
      const lngs = planned.map((c) => c[0]), lats = planned.map((c) => c[1]);
      m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 60, duration: 0, maxZoom: 16 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, planned, checkpoints]);

  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    (m.getSource("track") as GeoJSONSource).setData(trackGeo(track));
  }, [ready, track]);

  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !here) return;
    // accuracy halo in pixels at the current zoom
    const mPerPx = (156543.03392 * Math.cos((here.lat * Math.PI) / 180)) / Math.pow(2, m.getZoom());
    (m.getSource("here") as GeoJSONSource).setData({ type: "Feature", properties: { r: Math.min(120, Math.max(10, here.acc / mPerPx)) }, geometry: { type: "Point", coordinates: [here.lng, here.lat] } });
    if (!firstFix.current) {
      firstFix.current = true;
      m.jumpTo({ center: [here.lng, here.lat], zoom: Math.max(m.getZoom(), 16) });
    } else if (follow && !userMoved) {
      m.easeTo({ center: [here.lng, here.lat], duration: 800 });
    }
  }, [ready, here, follow, userMoved]);

  if (failed) {
    const lines = [planned.length > 1 ? { coords: planned, color: "#6b7570" } : null, track.length > 1 ? { coords: track.map((p) => [p.lng, p.lat] as LngLat) } : null].filter(Boolean) as { coords: LngLat[]; color?: string }[];
    return (
      <div className={`flex items-center justify-center bg-ink-2 ${className ?? ""}`}>
        {lines.length ? <div className="w-full px-6"><RouteSvg lines={lines} points={checkpoints.map((c) => ({ lng: c.lng, lat: c.lat, label: c.name }))} height={320} /></div> : <p className="text-sm text-muted">โหลดแผนที่ไม่ได้ ระบบยังบันทึก GPS ตามปกติ</p>}
      </div>
    );
  }

  return (
    <div className={className ?? "relative h-64"}>
      <div ref={el} className="h-full w-full" aria-label="แผนที่การวิ่ง" role="region" />
      {userMoved && here && (
        <button
          type="button"
          onClick={() => { setUserMoved(false); map.current?.easeTo({ center: [here.lng, here.lat], zoom: Math.max(map.current.getZoom(), 16), duration: 600 }); }}
          className="absolute right-3 top-24 z-10 flex size-11 items-center justify-center rounded-full bg-ink/90 text-lime shadow-lg"
          aria-label="กลับมาที่ตำแหน่งของฉัน"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="3.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
        </button>
      )}
    </div>
  );
}
