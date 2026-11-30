import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, type Db } from "../src/db.js";
import { provisionTenant } from "../src/tenant.js";

export interface Client { token: string; get: (u: string) => Promise<any>; post: (u: string, b?: any, h?: Record<string, string>) => Promise<{ status: number; body: any }>; patch: (u: string, b?: any) => Promise<{ status: number; body: any }>; put: (u: string, b?: any) => Promise<{ status: number; body: any }>; getRaw: (u: string) => Promise<{ status: number; body: any }> }

export async function setup() {
  const db: Db = openDb(":memory:");
  const dataDir = mkdtempSync(join(tmpdir(), "tf-test-"));   // uploaded files and backups need somewhere to live
  const app = await buildApp({ db, secret: "x".repeat(40), dataDir });
  return { db, app, dataDir };
}

export async function login(app: FastifyInstance, userId: string, password: string, company = "Pilot Traders", keepTemporary = false): Promise<Client> {
  const r = await app.inject({ method: "POST", url: "/api/auth/login", payload: { company, user_id: userId, password } });
  if (r.statusCode !== 200) throw new Error(`login failed ${r.statusCode} ${r.body}`);
  const token = r.json().token as string;
  // A person with a temporary password must choose their own first. The tests that are not about that step do it here, keeping the same password afterwards is not allowed, so they use it for the first call only.
  if (!keepTemporary && r.json().user?.must_change_password) {
    const keep = await app.inject({ method: "POST", url: "/api/auth/change-password", payload: { old_password: password, new_password: password + "Zq7" }, headers: { authorization: `Bearer ${token}` } });
    if (keep.statusCode !== 200) throw new Error(`password change failed ${keep.statusCode} ${keep.body}`);
  }
  const call = async (method: string, url: string, payload?: any, headers: Record<string, string> = {}) => {
    const res = await app.inject({ method: method as any, url, payload, headers: { authorization: `Bearer ${token}`, ...headers } });
    let body: any = null; try { body = res.json(); } catch { body = res.body; }
    return { status: res.statusCode, body };
  };
  return {
    token,
    get: async (u) => { const x = await call("GET", u); if (x.status >= 400) throw new Error(`GET ${u} -> ${x.status} ${JSON.stringify(x.body)}`); return x.body; },
    getRaw: (u) => call("GET", u),
    post: (u, b, h) => call("POST", u, b ?? {}, h),
    patch: (u, b) => call("PATCH", u, b ?? {}),
    put: (u, b) => call("PUT", u, b ?? {}),
  };
}

export { provisionTenant };
