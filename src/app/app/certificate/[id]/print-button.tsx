"use client";
export function PrintButton() {
  return <button type="button" onClick={() => window.print()} className="no-print min-h-12 rounded-full bg-ink px-6 font-semibold text-lime">พิมพ์ / บันทึกเป็น PDF</button>;
}
