import QRCode from "qrcode";

/** A UPI VPA looks like name@bank: letters, digits, dot, dash, underscore, then @ and a handle. */
export const VPA_RE = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,31}$/;

/** Rupees with exactly two decimals, from whole paise. No floating point. */
export function rupeesText(paise: number): string {
  const r = Math.trunc(paise / 100), p = paise % 100;
  return `${r}.${String(p).padStart(2, "0")}`;
}

/** The link every UPI app understands. The amount is fixed so the shop cannot pay a different sum by mistake. */
export function upiUri(o: { vpa: string; payee: string; amountPaise: number; ref: string; note?: string }): string {
  const clean = (s: string, n: number) => s.replace(/[^\p{L}\p{N} .,&()\/-]/gu, "").trim().slice(0, n);
  const q = [
    ["pa", o.vpa], ["pn", clean(o.payee, 60) || "Trader"], ["am", rupeesText(o.amountPaise)], ["cu", "INR"],
    ["tn", clean(o.note ?? "Bill payment", 60)], ["tr", o.ref.replace(/[^A-Za-z0-9]/g, "").slice(0, 35)],
  ].map(([k, v]) => `${k}=${encodeURIComponent(v!)}`).join("&");
  return `upi://pay?${q}`;
}

export const qrSvg = (text: string) => QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
