"use client";
import { useEffect, useRef, useState } from "react";
import { GRADIENTS, INKS, SOLIDS, cssFill, type Fill } from "@/lib/share-bg";
import { MAP_BOX, H, TEAM_TEMPLATES, W, availableTemplates, drawTeam, drawTemplate, type DrawOpts, type Lang, type ShareGroup, type ShareRun, type TeamId, type TemplateId } from "@/lib/share-templates";
import { drawTile, fitMap, tileUrl, type LngLat, type MapTone } from "@/lib/map-tiles";

// Draws the map tiles behind a run once, so redraws (toggles) don't refetch.
async function loadMap(route: LngLat[], tone: MapTone): Promise<HTMLCanvasElement | null> {
  const fit = fitMap(route, { width: W, height: H }, MAP_BOX);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = tone === "dark" ? "#1b1d1c" : "#eceae4";
  ctx.fillRect(0, 0, W, H);
  const got = await Promise.all(fit.tiles.map((t) => new Promise<boolean>((res) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => { drawTile(ctx, im, t.dx, t.dy, tone); res(true); };
    im.onerror = () => res(false);
    im.src = tileUrl(tone, fit.z, t.x, t.y);
  })));
  return got.some(Boolean) ? c : null;
}

type AnyId = TemplateId | TeamId;
const isTeam = (id: AnyId): id is TeamId => id.startsWith("team");
function paint(c: HTMLCanvasElement | null, run: ShareRun, group: ShareGroup | null, id: AnyId, opts: DrawOpts, logoImg: CanvasImageSource | null) {
  if (!c) return;
  const ctx = c.getContext("2d")!;
  ctx.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
  if (group && isTeam(id)) drawTeam(ctx, id, run, group, { ...opts, logoImg });
  else if (!isTeam(id)) drawTemplate(ctx, id, run, opts);
}

const TW = 216, TH = 384; // thumbnail size (1/5)

function Thumb({ id, label, run, group, logoImg, opts, on, onPick, ready, checker }: { id: AnyId; label: string; run: ShareRun; group: ShareGroup | null; logoImg: CanvasImageSource | null; opts: DrawOpts; on: boolean; onPick: () => void; ready: boolean; checker: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ready) paint(ref.current, run, group, id, opts, logoImg);
  });
  return (
    <button type="button" onClick={onPick} aria-pressed={on} aria-label={label} className="flex shrink-0 flex-col items-center gap-1.5">
      <span className={`relative block overflow-hidden rounded-xl border-2 ${on ? "border-lime" : "border-transparent"} ${checker ? "checker" : "bg-ink-2"}`}>
        <canvas ref={ref} width={TW} height={TH} className="block h-[160px] w-[90px]" />
        {on && <span className="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-lime text-[11px] font-bold text-ink" aria-hidden="true">✓</span>}
      </span>
      <span className={`w-[92px] text-center text-[11px] leading-tight ${on ? "font-semibold text-lime" : "text-muted"}`}>{label}</span>
    </button>
  );
}

type CrewOpt = { id: string; name: string; logo: string | null };
export function ShareMaker({ run, group, profileUrl, crews = [], crewId = null }: { run: ShareRun; group: ShareGroup | null; profileUrl: string | null; crews?: CrewOpt[]; crewId?: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const templates = availableTemplates(run);
  const [tpl, setTpl] = useState<TemplateId>(templates[0].id);
  const [fill, setFill] = useState<Fill>({ kind: "clear" });
  const clear = fill.kind === "clear";
  const [routeColor, setRouteColor] = useState<string | null>(null);
  const [numColor, setNumColor] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  const [src, setSrc] = useState<"me" | "group">("me");
  const team = src === "group" && group ? group : null;
  const [show, setShow] = useState({ route: true, pace: true, caption: false });
  const [msg, setMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const hasRoute = run.route.length > 1;
  const [tone, setTone] = useState<MapTone>("dark");
  const [maps, setMaps] = useState<Partial<Record<MapTone, HTMLCanvasElement | "failed">>>({});
  const meta = templates.find((x) => x.id === tpl) ?? templates[0];
  const teamTemplates = TEAM_TEMPLATES.filter((x) => !x.needsRoute || hasRoute);
  const [teamTpl, setTeamTpl] = useState<TeamId>(teamTemplates[0].id);
  // Which crew's logo goes on my picture (any crew I'm in); the crew of this run's day by default.
  const [badgeCrew, setBadgeCrew] = useState<string | null>(crewId);
  const chosen = crews.find((c) => c.id === badgeCrew) ?? null;
  const [logos, setLogos] = useState<Record<string, HTMLImageElement>>({});
  const logoUrl = team ? group?.logo ?? null : chosen?.logo ?? null;
  const logoImg = logoUrl ? logos[logoUrl] ?? null : null;

  const curId: AnyId = team ? teamTpl : meta.id;
  const onMap = team ? teamTpl === "teamMap" : tpl === "map";
  const mapImg = maps[tone];

  useEffect(() => {
    if (!hasRoute || maps[tone]) return;
    let live = true;
    loadMap(run.route, tone).then((m) => { if (live) setMaps((x) => ({ ...x, [tone]: m ?? "failed" })); });
    return () => { live = false; };
  }, [hasRoute, tone, maps, run.route]);

  useEffect(() => {
    if (!logoUrl || logos[logoUrl]) return;
    const im = new Image();
    im.onload = () => setLogos((x) => ({ ...x, [logoUrl]: im }));
    im.src = logoUrl;
  }, [logoUrl, logos]);

  useEffect(() => {
    Promise.all([document.fonts.load("italic 800 80px Kanit"), document.fonts.load("700 60px Kanit"), document.fonts.load("600 60px Kanit"), document.fonts.load("500 40px 'IBM Plex Sans Thai'"), document.fonts.load("600 40px 'IBM Plex Sans Thai'")])
      .catch(() => {}).finally(() => setReady(true));
  }, []);

  const opts: DrawOpts = { fill, routeColor, numColor, lang, pace: show.pace, caption: show.caption, mapImg: mapImg && mapImg !== "failed" ? mapImg : null,
    badge: !team && chosen ? { name: chosen.name, img: logoImg } : null };
  const draw = () => paint(canvas.current, run, team, curId, opts, logoImg);
  useEffect(() => {
    if (ready) paint(canvas.current, run, team, curId, opts, logoImg);
  });

  const fileName = `${src === "group" ? "group-run" : "run"}-${new Date(run.startedAt).toISOString().slice(0, 10)}.png`;

  async function blob(): Promise<Blob> {
    draw();
    return await new Promise((res, rej) => canvas.current!.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  }

  async function save() {
    const b = await blob();
    const url = URL.createObjectURL(b);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setMsg(`บันทึก ${fileName} แล้ว · 1080×1920 ${onMap ? "แผนที่ + ข้อมูล" : clear ? "พื้นหลังโปร่งใส" : fill.kind === "solid" ? "พื้นสีล้วน" : "พื้นไล่สี"}`);
  }

  async function share() {
    const b = await blob();
    const file = new File([b], fileName, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: run.title });
        setMsg("แชร์แล้ว");
      } catch {}
      return;
    }
    if (profileUrl) {
      await navigator.clipboard?.writeText(location.origin + profileUrl).catch(() => {});
      setMsg("เครื่องนี้แชร์ไฟล์ตรงไม่ได้ คัดลอกลิงก์โปรไฟล์ของคุณแล้ว และบันทึกภาพไว้ให้แชร์เอง");
    } else {
      setMsg("เครื่องนี้แชร์ไฟล์ตรงไม่ได้ ระบบบันทึกภาพไว้ให้แชร์เอง");
    }
    save();
  }

  const chip = (on: boolean) => `min-h-11 rounded-xl border-[1.5px] px-3 text-[13px] font-semibold ${on ? "border-lime bg-lime-soft text-lime" : "border-line-2"}`;
  const isGroup = Boolean(team);
  const usesRoute = isGroup ? teamTpl !== "teamBoard" : Boolean(meta.route);
  const usesNumbers = isGroup ? true : Boolean(meta.numbers);
  const toggles = (isGroup
    ? [["pace", "เพซ"]]
    : [...(meta.numbers && meta.id !== "splits" && meta.id !== "start" && meta.id !== "place" ? [["pace", "เพซ"]] : []), ...(meta.caption ? [["caption", "ชื่อกิจกรรม"]] : [])]) as ["route" | "pace" | "caption", string][];

  return (
    <div className="flex flex-col gap-3 px-5">
      {group && (
        <div role="group" aria-label="ข้อมูลที่แชร์" className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1">
          {(["me", "group"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={src === k} onClick={() => setSrc(k)} className={`h-10 rounded-lg text-[13px] ${src === k ? "bg-lime font-semibold text-ink" : "text-muted"}`}>{k === "me" ? "ผลของฉัน" : group.crew ? "ภาพรวมแก๊ง" : "สรุปกลุ่ม"}</button>
          ))}
        </div>
      )}
      <div className={`relative mx-auto w-[234px] overflow-hidden rounded-2xl border border-line ${clear && !onMap ? "checker" : ""}`}>
        <canvas ref={canvas} width={W} height={H} className="block h-[416px] w-[234px]" role="img" aria-label="ตัวอย่างภาพที่จะบันทึก" />
        {onMap && !mapImg && <span className="absolute inset-0 flex items-center justify-center bg-ink/60 text-sm">กำลังโหลดแผนที่…</span>}
      </div>
      <p className="text-center text-xs text-muted">
        {onMap ? (mapImg === "failed" ? "โหลดแผนที่ไม่ได้ตอนนี้ ภาพจะมีแค่เส้นทางบนพื้นเข้ม" : "แผนที่จริงจาก OpenStreetMap พร้อมเส้นทางและข้อมูล") : clear ? "ลายตารางคือส่วนโปร่งใส วางทับรูปใน Story ได้" : "สีตัวอักษรอัตโนมัติจะปรับให้อ่านง่ายบนพื้นหลัง"}
      </p>

      {isGroup && group && (
        <section aria-label="เลือกแบบ">
          <h2 className="mb-2 text-[13px] font-semibold">เลือกแบบ{group.crew ? "ภาพรวมแก๊ง" : "สรุปกลุ่ม"}</h2>
          <div className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
            {teamTemplates.map((x) => <Thumb key={x.id} id={x.id} label={x.label} run={run} group={group} logoImg={logoImg} opts={opts} on={teamTpl === x.id} onPick={() => setTeamTpl(x.id)} ready={ready} checker={clear && x.id !== "teamMap"} />)}
          </div>
        </section>
      )}
      {!isGroup && crews.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">โลโก้แก๊งบนภาพ</legend>
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
            <button type="button" aria-pressed={!badgeCrew} onClick={() => setBadgeCrew(null)} className={`min-h-10 shrink-0 rounded-full border px-4 text-[13px] ${!badgeCrew ? "border-lime bg-lime-soft font-semibold text-lime" : "border-line-2 text-muted"}`}>ไม่ใส่</button>
            {crews.map((c) => (
              <button key={c.id} type="button" aria-pressed={badgeCrew === c.id} onClick={() => setBadgeCrew(c.id)} className={`min-h-10 shrink-0 rounded-full border px-4 text-[13px] ${badgeCrew === c.id ? "border-lime bg-lime-soft font-semibold text-lime" : "border-line-2"}`}>{c.name}</button>
            ))}
          </div>
        </fieldset>
      )}
      {!isGroup && (
        <section aria-label="เลือกแบบ">
          <h2 className="mb-2 text-[13px] font-semibold">เลือกแบบ <span className="font-normal text-muted">({templates.length} แบบ)</span></h2>
          <div className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1">
            {templates.map((x) => <Thumb key={x.id} id={x.id} label={x.label} run={run} group={null} logoImg={logoImg} opts={opts} on={meta.id === x.id} onPick={() => setTpl(x.id)} ready={ready} checker={clear && x.id !== "map"} />)}
          </div>
          {!hasRoute && <p className="mt-1.5 text-xs text-muted">กิจกรรมนี้ไม่มีเส้นทาง GPS แบบที่มีเส้นทางจึงไม่แสดง</p>}
        </section>
      )}

      {!isGroup && meta.lang && (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">ภาษาบนภาพ</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["en", "English"], ["th", "ไทย"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={lang === k} onClick={() => setLang(k)} className={chip(lang === k)}>{l}</button>)}
          </div>
        </fieldset>
      )}
      {onMap ? (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">สีแผนที่</legend>
          <div className="grid grid-cols-2 gap-2">
            {([["dark", "มืด"], ["light", "สว่าง"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tone === k} onClick={() => setTone(k)} className={chip(tone === k)}>{l}</button>)}
          </div>
        </fieldset>
      ) : (
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">พื้นหลัง</legend>
          <div className="grid grid-cols-3 gap-2">
            {([["clear", "โปร่งใส"], ["solid", "สีล้วน"], ["gradient", "ไล่สี"]] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={fill.kind === k} onClick={() => setFill(k === "clear" ? { kind: "clear" } : k === "solid" ? { kind: "solid", a: fill.kind === "gradient" ? fill.a : SOLIDS[0] } : { kind: "gradient", a: GRADIENTS[0][0], b: GRADIENTS[0][1] })} className={chip(fill.kind === k)}>{l}</button>
            ))}
          </div>
          {fill.kind === "solid" && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              {SOLIDS.map((c) => (
                <button key={c} type="button" aria-label={`สี ${c}`} aria-pressed={fill.a === c} onClick={() => setFill({ kind: "solid", a: c })} style={{ background: c }} className={`size-10 rounded-full border border-line-2 ${fill.a === c ? "ring-2 ring-lime ring-offset-2 ring-offset-ink" : ""}`} />
              ))}
              <label className="relative flex size-10 cursor-pointer items-center justify-center rounded-full border border-dashed border-line-2 text-lg text-muted">
                <span aria-hidden="true">+</span><span className="sr-only">เลือกสีเอง</span>
                <input type="color" value={fill.a} onChange={(e) => setFill({ kind: "solid", a: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
              </label>
            </div>
          )}
          {fill.kind === "gradient" && (
            <>
              <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                {GRADIENTS.map(([a, b]) => (
                  <button key={a + b} type="button" aria-label={`ไล่สี ${a} ถึง ${b}`} aria-pressed={fill.a === a && fill.b === b} onClick={() => setFill({ kind: "gradient", a, b })} style={{ background: cssFill({ kind: "gradient", a, b }) }} className={`size-10 rounded-full border border-line-2 ${fill.a === a && fill.b === b ? "ring-2 ring-lime ring-offset-2 ring-offset-ink" : ""}`} />
                ))}
              </div>
              <div className="mt-2.5 flex items-center gap-2 text-[13px] text-muted">
                <span>เลือกเอง</span>
                {(["a", "b"] as const).map((k) => (
                  <label key={k} className="relative size-9 cursor-pointer overflow-hidden rounded-lg border border-line-2" style={{ background: fill[k] }}>
                    <span className="sr-only">{k === "a" ? "สีบน" : "สีล่าง"}</span>
                    <input type="color" value={fill[k]} onChange={(e) => setFill({ ...fill, [k]: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
                  </label>
                ))}
                <span>บน → ล่าง</span>
              </div>
            </>
          )}
        </fieldset>
      )}
      {[
        { label: meta.id === "splits" && !isGroup ? "สีแถบเพซ" : "สีเส้นทาง", value: routeColor, set: setRouteColor, on: usesRoute },
        { label: "สีตัวเลข", value: numColor, set: setNumColor, on: usesNumbers },
      ].filter((x) => x.on).map((x) => (
        <fieldset key={x.label}>
          <legend className="mb-2 text-[13px] font-semibold">{x.label}</legend>
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" aria-pressed={x.value === null} onClick={() => x.set(null)} className={`h-10 rounded-full border px-3 text-[13px] ${x.value === null ? "border-lime bg-lime-soft font-semibold text-lime" : "border-line-2 text-muted"}`}>อัตโนมัติ</button>
            {INKS.map((c) => (
              <button key={c} type="button" aria-label={`${x.label} ${c}`} aria-pressed={x.value === c} onClick={() => x.set(c)} style={{ background: c }} className={`size-10 rounded-full border border-line-2 ${x.value === c ? "ring-2 ring-lime ring-offset-2 ring-offset-ink" : ""}`} />
            ))}
            <label className="relative flex size-10 cursor-pointer items-center justify-center rounded-full border border-dashed border-line-2 text-lg text-muted" style={x.value && !INKS.includes(x.value) ? { background: x.value } : undefined}>
              <span aria-hidden="true">{x.value && !INKS.includes(x.value) ? "" : "+"}</span><span className="sr-only">{x.label}เลือกเอง</span>
              <input type="color" value={x.value ?? "#c6f432"} onChange={(e) => x.set(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
            </label>
          </div>
        </fieldset>
      ))}
      {toggles.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {toggles.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={show[k]} onClick={() => setShow((s) => ({ ...s, [k]: !s[k] }))} className={`min-h-9 rounded-full border px-3 text-[13px] ${show[k] ? "border-lime bg-lime-soft text-lime" : "border-line-2 text-muted"}`}>{show[k] ? "✓ " : ""}{l}</button>
          ))}
        </div>
      )}
      {msg && <p role="status" className="rounded-xl bg-paper px-3.5 py-3 text-sm font-medium text-ink">{msg}</p>}
      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" onClick={save} disabled={!ready} className="min-h-14 rounded-full border border-lime font-display text-[17px] font-semibold text-lime">บันทึกภาพ PNG</button>
        <button type="button" onClick={share} disabled={!ready} className="min-h-14 rounded-full bg-lime font-display text-[17px] font-semibold text-ink">แชร์</button>
      </div>
    </div>
  );
}
