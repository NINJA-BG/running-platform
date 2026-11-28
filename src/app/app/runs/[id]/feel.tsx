"use client";
import { useState } from "react";

const OPTIONS = [
  { k: "good", label: "สบายดี", text: "ร่างกายรับได้ดี สัปดาห์นี้ยังควรมีวันพักอย่างน้อย 1 วัน", cls: "border-lime text-lime" },
  { k: "tired", label: "เหนื่อยมาก", text: "เหนื่อยมากหลังวิ่งเร็วกว่าปกติเป็นเรื่องที่พบได้ ลองวิ่งเบาหรือพักพรุ่งนี้ และนอนให้พอ", cls: "border-warn-dark text-warn-dark" },
  { k: "pain", label: "เจ็บผิดปกติ", text: "หยุดวิ่งจนกว่าอาการจะหาย ถ้าเจ็บหน้าอก เวียนหัว หายใจลำบาก หรือเจ็บข้อจนเดินลำบาก ควรพบแพทย์ทันที", cls: "border-bad-dark text-[#ff8a8a]" },
];

export function FeelCheck() {
  const [pick, setPick] = useState<string | null>(null);
  const cur = OPTIONS.find((o) => o.k === pick);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[13px] font-semibold">หลังวิ่งรู้สึกยังไง</legend>
      <div className="grid grid-cols-3 gap-1.5">
        {OPTIONS.map((o) => (
          <button key={o.k} type="button" aria-pressed={pick === o.k} onClick={() => setPick(o.k)} className={`min-h-11 rounded-xl border-[1.5px] text-[13px] ${pick === o.k ? `${o.cls} bg-card` : "border-line-2"}`}>{o.label}</button>
        ))}
      </div>
      {cur && <p role="status" className={`text-[13px] leading-relaxed ${cur.cls.split(" ")[1]}`}>{cur.text}</p>}
    </fieldset>
  );
}
