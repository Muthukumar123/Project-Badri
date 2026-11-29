import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPin(pin: string): string {
  const salt = randomBytes(16);
  const h = scryptSync(pin, salt, 32, { N: 16384, r: 8, p: 1 });
  return `s1$${salt.toString("hex")}$${h.toString("hex")}`;
}

export function verifyPin(pin: string, stored: string | null): boolean {
  // Always do the work, so timing does not reveal whether the user has a PIN.
  const parts = (stored ?? "s1$00$00").split("$");
  const salt = Buffer.from(parts[1] || "00", "hex");
  const want = Buffer.from(parts[2] || "00", "hex");
  const got = scryptSync(pin, salt, Math.max(want.length, 32), { N: 16384, r: 8, p: 1 });
  return !!stored && want.length === got.length && timingSafeEqual(want, got);
}

export function randomPin(len: number): string {
  let s = "";
  do { s = Array.from({ length: len }, () => randomInt(0, 10)).join(""); } while (weakPin(s, ""));
  return s;
}

/** Returns a reason (English) if the PIN is too weak, otherwise null. */
export function weakPin(pin: string, phone: string): string | null {
  if (!/^\d{4,8}$/.test(pin)) return "PIN must be 4 to 8 digits";
  if (/^(\d)\1+$/.test(pin)) return "PIN cannot repeat one digit";
  const seq = "0123456789"; const rev = "9876543210";
  if (seq.includes(pin) || rev.includes(pin)) return "PIN cannot be a simple sequence";
  if (phone && phone.endsWith(pin)) return "PIN cannot be the end of the phone number";
  return null;
}

export interface Session { u: string; t: string; d: string; exp: number }

export function signSession(s: Session, secret: string): string {
  const body = Buffer.from(JSON.stringify(s)).toString("base64url");
  const mac = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function readSession(token: string | undefined, secret: string): Session | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = createHmac("sha256", secret).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    return s.exp > Date.now() ? s : null;
  } catch { return null; }
}
