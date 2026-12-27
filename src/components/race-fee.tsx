/** "ฟรี" in lime, or "มีค่าใช้จ่าย" (with the lowest listed fee when known). */
export function RaceFee({ free, price, small }: { free: boolean; price?: number | null; small?: boolean }) {
  const size = small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs";
  return free
    ? <span className={`rounded-full bg-lime font-bold text-ink ${size}`}>ฟรี</span>
    : <span className={`rounded-full border border-[#f5a524]/60 font-semibold text-[#f5a524] ${size}`}>มีค่าใช้จ่าย{price ? ` · เริ่ม ฿${price.toLocaleString("th-TH")}` : ""}</span>;
}
