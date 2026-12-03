import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const h = scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 });
  return `s1$${salt.toString("hex")}$${h.toString("hex")}`;
}

export function verifyPassword(pw: string, stored: string | null): boolean {
  // Always do the work, so timing does not reveal whether the user exists or has a password.
  const parts = (stored ?? "s1$00$00").split("$");
  const salt = Buffer.from(parts[1] || "00", "hex");
  const want = Buffer.from(parts[2] || "00", "hex");
  const got = scryptSync(pw, salt, Math.max(want.length, 32), { N: 16384, r: 8, p: 1 });
  return !!stored && want.length === got.length && timingSafeEqual(want, got);
}

/** A temporary password for a new or reset user. Simple-mode staff get six digits they can type on a number pad; others get eight easy-to-read characters. */
export function randomPassword(simple: boolean): string {
  let s = "";
  if (simple) { do { s = Array.from({ length: 6 }, () => randomInt(0, 10)).join(""); } while (weakPassword(s, "", "")); return s; }
  const letters = "abcdefghjkmnpqrstuvwxyz", digits = "23456789", all = letters + digits;
  do { s = Array.from({ length: 8 }, () => all[randomInt(0, all.length)]).join(""); } while (!/\d/.test(s) || !/[a-z]/.test(s));
  return s;
}

const COMMON = new Set(["password", "password1", "passw0rd", "123456", "1234567", "12345678", "123456789", "qwerty", "qwerty123", "abcdef", "abc123", "admin123", "welcome1", "india123", "tamilnadu"]);

/** Returns a reason (English) if the password is too weak, otherwise null. */
export function weakPassword(pw: string, userId: string, phone: string): string | null {
  if (pw.length < 6) return "Password must be at least 6 characters";
  if (pw.length > 64) return "Password can be at most 64 characters";
  if (/^(.)\1+$/.test(pw)) return "Password cannot repeat one character";
  const seq = "0123456789", rev = "9876543210", abc = "abcdefghijklmnopqrstuvwxyz";
  const low = pw.toLowerCase();
  if (seq.includes(pw) || rev.includes(pw) || abc.includes(low)) return "Password cannot be a simple sequence";
  if (COMMON.has(low)) return "Password is too common";
  if (userId && low === userId.toLowerCase()) return "Password cannot be the same as the user ID";
  if (phone && (pw === phone || phone.endsWith(pw))) return "Password cannot be the phone number";
  return null;
}

/** The sign-in name of a business, compared without regard to case or extra spaces. */
export const normName = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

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
