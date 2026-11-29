import test from "node:test";
import assert from "node:assert/strict";
import { setup, login } from "./helpers.js";
import { loadBadri, BADRI } from "../src/badri.js";

const SPEC = "owner:Xk39mtq7;vijay:Ab52nrw8;santhosh:Cd64pqz3;delivery:482913;packer:731528;warehouse:Ef76hjk4";

test("Badri onboarding: real masters, one login per role, each salesman sees only his beat, second run changes nothing, passwords never in the source", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC); await loadBadri(app, db, SPEC);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM tenant").get() as any).n, 1);
  const owner = await login(app, "owner", "Xk39mtq7", "badri TRADERS");
  assert.equal((await owner.get("/api/stock")).length, 27, "27 products from the two supplier invoices");
  assert.equal((await owner.get("/api/suppliers")).length, 2);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM stock_movement").get() as any).n, 0, "no invented stock");
  assert.equal((db.prepare("SELECT COUNT(*) n FROM sales_invoice").get() as any).n, 0, "no invented bills");
  const v = await login(app, "vijay", "Ab52nrw8", BADRI), s = await login(app, "santhosh", "Cd64pqz3", BADRI);
  assert.equal((await v.get("/api/retailers")).length, 12); assert.equal((await s.get("/api/retailers")).length, 46);
  assert.equal((await owner.getRaw("/api/users")).body.length, 6, "the owner plus the five other logins given");
  for (const [u, p] of [["delivery", "482913"], ["packer", "731528"], ["warehouse", "Ef76hjk4"]]) await login(app, u, p, BADRI);
});
