import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, can, conflict, ctxOf, forbidden, need, nextNumber, notFound, policy, type Ctx } from "../core.js";
import { fiscalYear, nowIso, todayIST, uid } from "../db.js";
import { clearReceipt } from "../ledger.js";
import { inr, notify, userName } from "../notify.js";

const date = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const DENOMS = [2000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;
const countsIn = z.array(z.object({ denomination: z.number().int().refine((x) => (DENOMS as readonly number[]).includes(x), "Not an Indian note or coin value"), note_count: z.number().int().min(0).max(100000) })).max(10);
const adjIn = z.array(z.object({ kind: z.enum(["Expense", "ExtraCash", "NotMoney", "Unknown"]), amount_paise: z.number().int().min(1), retailer_id: z.string().optional(), note: z.string().max(200).optional() })).max(30);

function summary(c: Ctx, id: string) {
  return c.db.prepare("SELECT * FROM v_handover_summary WHERE tenant_id=? AND handover_id=?").get(c.tenantId, id) as any;
}

export function handoverRoutes(app: FastifyInstance) {
  // What this person still has to hand over, by day
  app.get("/api/handovers/to-hand-over", async (req) => {
    const c = ctxOf(req); need(c, "handover.submit");
    return c.db.prepare("SELECT business_date, receipt_count, expected_paise FROM v_cash_to_hand_over WHERE tenant_id=? AND salesman_id=? ORDER BY business_date").all(c.tenantId, c.userId);
  });

  app.post("/api/handovers", async (req, reply) => {
    const c = ctxOf(req); need(c, "handover.submit");
    const b = z.object({ business_date: date, receipt_ids: z.array(z.string()).optional(), counts: countsIn, coins_paise: z.number().int().min(0).default(0), adjustments: adjIn.default([]), reason: z.string().max(300).optional() }).parse(req.body);
    const rows = (b.receipt_ids?.length
      ? b.receipt_ids.map((id) => c.db.prepare("SELECT id, amount_paise, status, mode, collected_by, business_date FROM receipt WHERE id=? AND tenant_id=?").get(id, c.tenantId))
      : c.db.prepare("SELECT id, amount_paise, status, mode, collected_by, business_date FROM receipt WHERE tenant_id=? AND collected_by=? AND business_date=? AND mode='Cash' AND status='Captured'").all(c.tenantId, c.userId, b.business_date)) as any[];
    if (!rows.length || rows.some((r) => !r)) throw bad("no_cash", "There is no cash to hand over for this day");
    for (const r of rows) {
      if (r.collected_by !== c.userId) throw forbidden("These collections belong to someone else");
      if (r.mode !== "Cash" || r.status !== "Captured" || r.business_date !== b.business_date) throw conflict("bad_receipt", "A selected collection is not cash waiting to be handed over for this day");
    }
    const expected = rows.reduce((s, r) => s + r.amount_paise, 0);
    const notes = b.counts.reduce((s, x) => s + x.denomination * x.note_count * 100, 0);
    const adj = b.adjustments;
    const unexplained = notes + b.coins_paise + sum(adj, "Expense") - sum(adj, "ExtraCash") - expected;
    if (unexplained !== 0 && !b.reason) throw bad("reason_needed", `The bag is ${unexplained < 0 ? "short" : "extra"} by ${Math.abs(unexplained) / 100} rupees. Say why.`);
    const id = uid();
    c.db.transaction(() => {
      const no = nextNumber(c, "HANDOVER", fiscalYear(b.business_date), "HOV");
      c.db.prepare("INSERT INTO cash_handover (id, tenant_id, handover_no, salesman_id, business_date, status, expected_paise, notes_paise, coins_paise, submitted_at, reason) VALUES (?,?,?,?,?, 'Submitted', ?,?,?,?,?)")
        .run(id, c.tenantId, no, c.userId, b.business_date, expected, notes, b.coins_paise, nowIso(), b.reason ?? null);
      for (const x of b.counts) if (x.note_count > 0) c.db.prepare("INSERT INTO cash_denomination (id, tenant_id, handover_id, denomination, note_count) VALUES (?,?,?,?,?)").run(uid(), c.tenantId, id, x.denomination, x.note_count);
      for (const a of adj) c.db.prepare("INSERT INTO cash_adjustment (id, tenant_id, handover_id, kind, retailer_id, amount_paise, note) VALUES (?,?,?,?,?,?,?)").run(uid(), c.tenantId, id, a.kind, a.retailer_id ?? null, a.amount_paise, a.note ?? null);
      for (const r of rows) {
        c.db.prepare("INSERT INTO cash_handover_receipt (tenant_id, handover_id, receipt_id) VALUES (?,?,?)").run(c.tenantId, id, r.id);
        c.db.prepare("UPDATE receipt SET status='InHandover' WHERE id=?").run(r.id);
      }
      audit(c, "handover.submitted", "cash_handover", id, null, { no, expected_paise: expected, counted_paise: notes + b.coins_paise, unexplained_paise: unexplained });
    })();
    const sm = summary(c, id), off0 = sm.unexplained_paise as number;
    notify(c.db, c.tenantId, off0 === 0 ? "handover_waiting" : "handover_waiting_off", id, { staff: userName(c.db, c.tenantId, c.userId), amount: inr(sm.counted_paise as number), date: b.business_date, diff: inr(Math.abs(off0)) }, { owners: true });
    reply.status(201); return { id, ...sm };
  });

  app.get("/api/handovers", async (req) => {
    const c = ctxOf(req);
    const q = z.object({ status: z.string().optional(), date: date.optional(), salesman_id: z.string().optional() }).parse(req.query);
    const approver = can(c, "handover.approve");
    if (!approver) need(c, "handover.submit");
    const where = ["h.tenant_id=?"]; const args: any[] = [c.tenantId];
    if (!approver) { where.push("h.salesman_id=?"); args.push(c.userId); } else if (q.salesman_id) { where.push("h.salesman_id=?"); args.push(q.salesman_id); }
    if (q.status) { where.push("h.status=?"); args.push(q.status); } if (q.date) { where.push("h.business_date=?"); args.push(q.date); }
    return c.db.prepare(`SELECT s.*, u.display_name salesman_name FROM v_handover_summary s JOIN cash_handover h ON h.id=s.handover_id JOIN app_user u ON u.id=h.salesman_id WHERE ${where.join(" AND ")} ORDER BY h.submitted_at DESC LIMIT 200`).all(...args);
  });

  app.get("/api/handovers/:id", async (req) => {
    const c = ctxOf(req);
    const { id } = req.params as { id: string };
    const h = c.db.prepare("SELECT * FROM cash_handover WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!h) throw notFound("Handover not found");
    if (!can(c, "handover.approve") && h.salesman_id !== c.userId) throw forbidden();
    return {
      ...h, summary: summary(c, id),
      receipts: c.db.prepare(`SELECT p.id, p.receipt_no, p.amount_paise, p.status, r.name retailer_name, r.name_ta retailer_name_ta FROM cash_handover_receipt x JOIN receipt p ON p.id=x.receipt_id JOIN retailer r ON r.id=p.retailer_id WHERE x.handover_id=? AND x.tenant_id=? AND x.is_active=1 ORDER BY p.captured_at`).all(id, c.tenantId),
      counts: c.db.prepare("SELECT denomination, note_count FROM cash_denomination WHERE handover_id=? AND tenant_id=? ORDER BY denomination DESC").all(id, c.tenantId),
      adjustments: c.db.prepare("SELECT kind, amount_paise, note, retailer_id FROM cash_adjustment WHERE handover_id=? AND tenant_id=?").all(id, c.tenantId),
      shortage: c.db.prepare("SELECT amount_paise, status, decision_note FROM cash_shortage WHERE handover_id=? AND tenant_id=?").get(id, c.tenantId) ?? null,
    };
  });

  // The bag was recounted: the salesman corrects the counts and submits again
  app.post("/api/handovers/:id/resubmit", async (req) => {
    const c = ctxOf(req); need(c, "handover.submit");
    const { id } = req.params as { id: string };
    const b = z.object({ counts: countsIn, coins_paise: z.number().int().min(0).default(0), adjustments: adjIn.default([]), reason: z.string().max(300).optional() }).parse(req.body);
    const h = c.db.prepare("SELECT * FROM cash_handover WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!h || h.salesman_id !== c.userId) throw notFound("Handover not found");
    if (h.status !== "RecountRequested") throw conflict("bad_state", `Handover is ${h.status}`);
    const notes = b.counts.reduce((s, x) => s + x.denomination * x.note_count * 100, 0);
    const unexplained = notes + b.coins_paise + sum(b.adjustments, "Expense") - sum(b.adjustments, "ExtraCash") - h.expected_paise;
    if (unexplained !== 0 && !b.reason) throw bad("reason_needed", "The bag does not match. Say why.");
    c.db.transaction(() => {
      c.db.prepare("DELETE FROM cash_denomination WHERE handover_id=? AND tenant_id=?").run(id, c.tenantId);
      c.db.prepare("DELETE FROM cash_adjustment WHERE handover_id=? AND tenant_id=?").run(id, c.tenantId);
      for (const x of b.counts) if (x.note_count > 0) c.db.prepare("INSERT INTO cash_denomination (id, tenant_id, handover_id, denomination, note_count) VALUES (?,?,?,?,?)").run(uid(), c.tenantId, id, x.denomination, x.note_count);
      for (const a of b.adjustments) c.db.prepare("INSERT INTO cash_adjustment (id, tenant_id, handover_id, kind, retailer_id, amount_paise, note) VALUES (?,?,?,?,?,?,?)").run(uid(), c.tenantId, id, a.kind, a.retailer_id ?? null, a.amount_paise, a.note ?? null);
      c.db.prepare("UPDATE cash_handover SET status='Submitted', notes_paise=?, coins_paise=?, submitted_at=?, reason=?, review_note=NULL WHERE id=?").run(notes, b.coins_paise, nowIso(), b.reason ?? h.reason, id);
      audit(c, "handover.resubmitted", "cash_handover", id, { counted_paise: h.counted_paise }, { counted_paise: notes + b.coins_paise });
    })();
    return summary(c, id);
  });

  app.post("/api/handovers/:id/decide", async (req) => {
    const c = ctxOf(req); need(c, "handover.approve");
    const { id } = req.params as { id: string };
    const b = z.object({ decision: z.enum(["Approve", "Reject", "Recount"]), review_note: z.string().max(300).optional(), shortage_decision: z.enum(["Open", "WrittenOff", "Waived"]).optional() }).parse(req.body);
    const h = c.db.prepare("SELECT * FROM cash_handover WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!h) throw notFound("Handover not found");
    if (h.status !== "Submitted") throw conflict("bad_state", `Handover is ${h.status}`);
    if (h.salesman_id === c.userId && !c.roles.includes("Owner")) throw forbidden("You cannot approve your own handover");
    if (b.decision !== "Approve" && !b.review_note) throw bad("note_needed", "Write a short reason");
    const s = summary(c, id);
    const tolerance = Number(policy(c, "cash_tolerance_paise", "0"));
    const off = s.unexplained_paise as number;
    if (b.decision === "Approve" && Math.abs(off) > tolerance && !b.shortage_decision) throw bad("shortage_decision_needed", `The bag is ${off < 0 ? "short" : "extra"} by ${Math.abs(off) / 100} rupees. Decide what to do with the difference.`);
    if (b.decision === "Approve" && b.shortage_decision && b.shortage_decision !== "Open" && !c.roles.includes("Owner")) throw forbidden("Only the owner can write off or waive a difference");
    c.db.transaction(() => {
      const now = nowIso();
      const rcpts = c.db.prepare("SELECT receipt_id id FROM cash_handover_receipt WHERE handover_id=? AND tenant_id=? AND is_active=1").all(id, c.tenantId) as { id: string }[];
      if (b.decision === "Approve") {
        c.db.prepare("UPDATE cash_handover SET status='Approved', reviewed_by=?, reviewed_at=?, review_note=? WHERE id=?").run(c.userId, now, b.review_note ?? null, id);
        for (const r of rcpts) clearReceipt(c, r.id, todayIST());
        if (Math.abs(off) > tolerance && b.shortage_decision) {
          const closed = b.shortage_decision !== "Open";
          c.db.prepare("INSERT INTO cash_shortage (id, tenant_id, handover_id, salesman_id, amount_paise, status, decided_by, decided_at, decision_note) VALUES (?,?,?,?,?,?,?,?,?)")
            .run(uid(), c.tenantId, id, h.salesman_id, -off, b.shortage_decision, closed ? c.userId : null, closed ? now : null, b.review_note ?? null);
        }
      } else {
        c.db.prepare("UPDATE cash_handover SET status=?, reviewed_by=?, reviewed_at=?, review_note=? WHERE id=?").run(b.decision === "Reject" ? "Rejected" : "RecountRequested", c.userId, now, b.review_note ?? null, id);
        if (b.decision === "Reject") for (const r of rcpts) { c.db.prepare("UPDATE receipt SET status='Captured' WHERE id=?").run(r.id); c.db.prepare("UPDATE cash_handover_receipt SET is_active=0 WHERE handover_id=? AND receipt_id=?").run(id, r.id); }
      }
      audit(c, `handover.${b.decision.toLowerCase()}`, "cash_handover", id, { status: "Submitted" }, { unexplained_paise: off, shortage: b.shortage_decision }, b.review_note);
    })();
    notify(c.db, c.tenantId, b.decision === "Approve" ? "handover_approved" : b.decision === "Reject" ? "handover_rejected" : "handover_recount", id, { date: h.business_date, amount: inr(s.counted_paise as number), note: b.review_note ?? "-" }, { userIds: [h.salesman_id] });
    return summary(c, id);
  });

  app.get("/api/shortages", async (req) => {
    const c = ctxOf(req); need(c, "shortage.decide");
    return c.db.prepare(`SELECT s.id, s.handover_id, s.amount_paise, s.status, s.decision_note, u.display_name salesman_name, h.business_date FROM cash_shortage s JOIN app_user u ON u.id=s.salesman_id JOIN cash_handover h ON h.id=s.handover_id WHERE s.tenant_id=? ORDER BY s.created_at DESC LIMIT 200`).all(c.tenantId);
  });
  app.post("/api/shortages/:id/decide", async (req) => {
    const c = ctxOf(req); need(c, "shortage.decide");
    const { id } = req.params as { id: string };
    const b = z.object({ status: z.enum(["Recovered", "WrittenOff", "Waived"]), note: z.string().min(3).max(300) }).parse(req.body);
    const r = c.db.prepare("UPDATE cash_shortage SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=? AND tenant_id=? AND status='Open'").run(b.status, c.userId, nowIso(), b.note, id, c.tenantId);
    if (!r.changes) throw notFound("No open difference with this id");
    audit(c, "shortage.decided", "cash_shortage", id, { status: "Open" }, b, b.note); return { ok: true };
  });
}

function sum(adj: { kind: string; amount_paise: number }[], kind: string) { return adj.filter((a) => a.kind === kind).reduce((s, a) => s + a.amount_paise, 0); }
