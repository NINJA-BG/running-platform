import { pace } from "@/lib/format";

export type SplitRow = { km: number; s: number; pace: number; elev: number | null; hr: number | null };

// Per-km splits like Strava: Km · Pace · bar (longer = faster) · Elev · HR.
// Elev and HR columns only appear when the run has that data.
export function SplitTable({ rows }: { rows: SplitRow[] }) {
  if (!rows.length) return null;
  const full = rows.filter((r) => r.km >= 0.999);
  const ref = full.length ? full : rows;
  const slow = Math.max(...ref.map((r) => r.pace)), fast = Math.min(...ref.map((r) => r.pace));
  const width = (p: number) => {
    const u = slow === fast ? 1 : (slow - Math.min(Math.max(p, fast), slow)) / (slow - fast);
    return 62 + Math.round(u * 38);
  };
  const hasElev = rows.some((r) => r.elev !== null), hasHr = rows.some((r) => r.hr !== null);
  const cols = `2.4rem 3.2rem minmax(0,1fr)${hasElev ? " 2.6rem" : ""}${hasHr ? " 2.6rem" : ""}`;
  const kmLabel = (k: number) => (k >= 0.999 ? "" : k.toFixed(k < 0.095 ? 2 : 1).replace(/^0/, "0"));
  return (
    <section aria-labelledby="splits-h" className="rounded-[18px] border border-line bg-ink-2 px-4 py-3">
      <h2 id="splits-h" className="mb-2 text-sm font-semibold">เพซรายกิโลเมตร</h2>
      <table className="w-full table-fixed border-collapse text-[15px] tabular">
        <colgroup>{cols.split(" ").map((w, i) => <col key={i} style={{ width: w.startsWith("minmax") ? undefined : w }} />)}</colgroup>
        <thead>
          <tr className="border-b border-line text-left text-[13px] text-soft">
            <th scope="col" className="pb-2 font-medium">กม.</th>
            <th scope="col" className="pb-2 font-medium">เพซ</th>
            <th scope="col" className="pb-2"><span className="sr-only">ความเร็วเทียบกัน</span></th>
            {hasElev && <th scope="col" className="pb-2 text-right font-medium">สูง</th>}
            {hasHr && <th scope="col" className="pb-2 text-right font-medium">HR</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const isFast = r.km >= 0.999 && r.pace === fast;
            let n = 0;
            for (let j = 0; j <= i; j++) if (rows[j].km >= 0.999) n++;
            return (
              <tr key={i}>
                <td className="py-1.5">{r.km >= 0.999 ? n : kmLabel(r.km)}</td>
                <td className="py-1.5">{pace(r.pace)}</td>
                <td className="py-1.5 pr-3">
                  <div className={`h-7 rounded-[5px] ${isFast ? "bg-lime" : "bg-lime/70"}`} style={{ width: `${width(r.pace)}%` }} />
                </td>
                {hasElev && <td className="py-1.5 text-right">{r.elev === null ? "–" : r.elev}</td>}
                {hasHr && <td className="py-1.5 text-right">{r.hr ?? "–"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-muted">แถบยาว = เร็วกว่า{hasElev ? " · สูง = ความสูงที่เปลี่ยนในกิโลนั้น (ม.) จาก GPS" : ""}{hasHr ? " · HR จากสายคาดอก" : ""}</p>
    </section>
  );
}
