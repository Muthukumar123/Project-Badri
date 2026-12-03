import { strict as assert } from "node:assert";
import { test } from "node:test";
import { classifyLocal } from "../src/routes/assistant.js";
import { login, provisionTestTenant, setup } from "./helpers.js";

test("local assistant supports bounded English and Tamil questions without an AI service", () => {
  assert.equal(classifyLocal("How much money is overdue?"), "dues");
  assert.equal(classifyLocal("இன்றைய விற்பனை"), "sales");
  assert.equal(classifyLocal("stock expiry"), "expiry");
  assert.equal(classifyLocal("pending handovers"), "handover");
});

test("review queues are tenant-scoped and inaccessible to field staff", async () => {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000001", ownerName: "Owner", password: "482915" });
  const other = provisionTestTenant(db, { name: "Other Traders", ownerPhone: "9000000031", ownerName: "Other", password: "482915" });
  const otherUser = db.prepare("SELECT id FROM app_user WHERE tenant_id=? LIMIT 1").get(other.tenantId) as {id:string};
  db.prepare("INSERT INTO cash_handover (id, tenant_id, handover_no, salesman_id, business_date) VALUES (?,?,?,?,?)").run("other-handover", other.tenantId, "OTHER-1", otherUser.id, "2026-01-01");
  const owner = await login(app, "9000000001", "482915");
  const before = db.prepare("SELECT (SELECT COUNT(*) FROM message_out) messages, (SELECT COUNT(*) FROM ar_entry) entries").get();
  const queues = await owner.get("/api/assistant/workflows");
  assert.deepEqual(queues.collections, []); assert.deepEqual(queues.stock, []);
  assert.deepEqual(queues.purchase, []); assert.deepEqual(queues.closing, []);
  assert.deepEqual(db.prepare("SELECT (SELECT COUNT(*) FROM message_out) messages, (SELECT COUNT(*) FROM ar_entry) entries").get(), before);
  const person = await owner.post("/api/users", { phone: "9000000002", display_name: "Field", roles: ["Salesman"] });
  assert.equal(person.status, 201);
  const field = await login(app, "9000000002", person.body.temporary_password);
  assert.equal((await field.getRaw("/api/assistant/workflows")).status, 403);
  await app.close(); db.close();
});

test("local assistant declines ambiguous, historical, and action requests", () => {
  assert.equal(classifyLocal("sales and collections"), undefined);
  assert.equal(classifyLocal("last week's sales"), undefined);
  assert.equal(classifyLocal("send overdue reminders"), undefined);
  assert.equal(classifyLocal("hello"), undefined);
});
