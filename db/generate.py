#!/usr/bin/env python3
"""Generate SQLite (dev/test) and Azure SQL (T-SQL) schemas, views, catalogue and ERD from db/model.txt."""
import re, sys, pathlib

HERE = pathlib.Path(__file__).parent
SRC = (HERE / "model.txt").read_text(encoding="utf-8").splitlines()


class Col:
    def __init__(self, name, kind, arg=None):
        self.name, self.kind, self.arg = name, kind, arg
        self.null = False
        self.default = None
        self.unique = False
        self.cmp = None        # '>0' '>=0' '<>0'
        self.computed = None


class Table:
    def __init__(self, name, flags, comment, module):
        self.name, self.flags, self.comment, self.module = name, flags, comment, module
        self.cols, self.cons = [], []

    @property
    def tenant_scoped(self):
        return "notenant" not in self.flags


def parse():
    tables, cur, module = [], None, ""
    for raw in SRC:
        line = raw.rstrip()
        if not line.strip():
            continue
        m = re.match(r"# =+ (.+?) =+", line)
        if m:
            module = m.group(1)
            continue
        if line.lstrip().startswith("#"):
            continue
        if line.startswith("table "):
            m = re.match(r'table (\w+)((?: \w+)*)(?: "(.*)")?$', line)
            name, flags, comment = m.group(1), m.group(2).split(), m.group(3) or ""
            cur = Table(name, flags, comment, module)
            tables.append(cur)
            continue
        s = line.strip()
        m = re.match(r"(unique|uniqueif|check|index|pk)\((.*)\)$", s)
        if m:
            cur.cons.append((m.group(1), m.group(2)))
            continue
        toks = s.split()
        name, typ = toks[0], toks[1]
        tm = re.match(r"(\w+)(?:\((.*)\))?$", typ)
        c = Col(name, tm.group(1), tm.group(2))
        rest = toks[2:]
        i = 0
        while i < len(rest):
            t = rest[i]
            if t == "null": c.null = True
            elif t == "unique": c.unique = True
            elif t in (">0", ">=0", "<>0"): c.cmp = t
            elif t.startswith("default="): c.default = t[len("default="):]
            elif t.startswith("computed="):
                c.computed = " ".join([t[len("computed="):]] + rest[i + 1:]); i = len(rest)
            else:
                sys.exit(f"{cur.name}.{name}: unknown flag {t}")
            i += 1
        cur.cols.append(c)
    return tables


def toposort(tables):
    by = {t.name: t for t in tables}
    out, seen, stack = [], set(), set()

    def visit(t):
        if t.name in seen: return
        if t.name in stack: sys.exit("FK cycle at " + t.name)
        stack.add(t.name)
        for c in t.cols:
            if c.kind in ("ref", "gref") and c.arg != t.name:
                visit(by[c.arg])
        stack.discard(t.name); seen.add(t.name); out.append(t)
    for t in tables: visit(t)
    return out


# ------------------------------------------------------------------ dialects
class Dialect:
    def __init__(self, name): self.name = name
    sqlite = property(lambda s: s.name == "sqlite")

    def ctype(self, c):
        k = c.kind
        if self.sqlite:
            return {"id": "TEXT", "ref": "TEXT", "gref": "TEXT", "text": "TEXT", "enum": "TEXT", "date": "TEXT", "ts": "TEXT", "json": "TEXT",
                    "money": "INTEGER", "pcs": "INTEGER", "int": "INTEGER", "bp": "INTEGER", "bool": "INTEGER",
                    "bigint": "INTEGER", "real": "REAL"}[k]
        if k in ("id", "ref", "gref"): return "UNIQUEIDENTIFIER"
        if k == "text": return f"NVARCHAR({c.arg})"
        if k == "enum": return f"NVARCHAR({max(len(v) for v in c.arg.split('|')) + 4})"
        if k == "date": return "DATE"
        if k == "ts": return "DATETIME2(3)"
        if k == "json": return "NVARCHAR(MAX)"
        if k in ("money", "pcs", "bigint"): return "BIGINT"
        if k in ("int", "bp"): return "INT"
        if k == "bool": return "BIT"
        if k == "real": return "FLOAT"

    now = property(lambda s: "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))" if s.sqlite else "SYSUTCDATETIME()")
    json_ok = lambda s, col: f"{col} IS NULL OR json_valid({col})" if s.sqlite else f"{col} IS NULL OR ISJSON({col}) = 1"


def build(d, tables):
    out = []
    by = {t.name: t for t in tables}
    for t in toposort(tables):
        lines, cons = [], []
        n = t.name
        if "noid" not in t.flags:
            if d.sqlite: lines.append("  id TEXT NOT NULL PRIMARY KEY")
            else: lines.append(f"  id UNIQUEIDENTIFIER NOT NULL CONSTRAINT df_{n}_id DEFAULT NEWSEQUENTIALID()")
        if t.tenant_scoped:
            lines.append("  tenant_id " + ("TEXT" if d.sqlite else "UNIQUEIDENTIFIER") + " NOT NULL")
        for c in t.cols:
            ty = d.ctype(c)
            if c.computed:
                lines.append(f"  {c.name} {ty} GENERATED ALWAYS AS ({c.computed}) STORED" if d.sqlite
                             else f"  {c.name} AS ({c.computed}) PERSISTED")
                continue
            p = f"  {c.name} {ty} " + ("NULL" if c.null else "NOT NULL")
            if c.default is not None:
                p += f" DEFAULT {c.default}" if d.sqlite else f" CONSTRAINT df_{n}_{c.name} DEFAULT {c.default}"
            lines.append(p)
            if c.kind == "enum":
                vals = ",".join("'" + v + "'" for v in c.arg.split("|"))
                cons.append(f"CONSTRAINT ck_{n}_{c.name} CHECK ({c.name} IN ({vals}))")
            if c.kind == "bool":
                cons.append(f"CONSTRAINT ck_{n}_{c.name} CHECK ({c.name} IN (0,1))")
            if c.kind == "json":
                cons.append(f"CONSTRAINT ck_{n}_{c.name}_json CHECK ({d.json_ok(c.name)})")
            if c.cmp:
                cons.append(f"CONSTRAINT ck_{n}_{c.name}_range CHECK ({c.name} {c.cmp[:-1]} 0)")
            if c.unique:
                cons.append(f"CONSTRAINT uq_{n}_{c.name} UNIQUE ({c.name})")
        if not d.sqlite and "noaudit" not in t.flags:
            pass
        lines.append("  created_at " + ("TEXT" if d.sqlite else "DATETIME2(3)") + f" NOT NULL DEFAULT {d.now}"
                     if d.sqlite else f"  created_at DATETIME2(3) NOT NULL CONSTRAINT df_{n}_created DEFAULT {d.now}")
        pk = next((a for k, a in t.cons if k == "pk"), None)
        if pk:
            cons.insert(0, f"CONSTRAINT pk_{n} PRIMARY KEY ({pk})")
        elif not d.sqlite:
            cons.insert(0, f"CONSTRAINT pk_{n} PRIMARY KEY (id)")
        if t.tenant_scoped:
            cons.append(f"CONSTRAINT fk_{n}_tenant FOREIGN KEY (tenant_id) REFERENCES tenant (id)")
            if "noid" not in t.flags:
                cons.append(f"CONSTRAINT uq_{n}_tid UNIQUE (tenant_id, id)")
        i = 0
        extra = []
        for c in t.cols:
            if c.kind == "ref":
                cons.append(f"CONSTRAINT fk_{n}_{c.name} FOREIGN KEY (tenant_id, {c.name}) REFERENCES {c.arg} (tenant_id, id)")
            elif c.kind == "gref":
                cons.append(f"CONSTRAINT fk_{n}_{c.name} FOREIGN KEY ({c.name}) REFERENCES {c.arg} (id)")
        for k, a in t.cons:
            i += 1
            if k == "unique": cons.append(f"CONSTRAINT uq_{n}_{i} UNIQUE ({a})")
            elif k == "check": cons.append(f"CONSTRAINT ck_{n}_{i} CHECK ({a})")
            elif k == "uniqueif":
                cols, cond = [x.strip() for x in a.split("|")]
                extra.append(f"CREATE UNIQUE INDEX uq_{n}_{i} ON {n} ({cols}) WHERE {cond};")
            elif k == "index": extra.append(f"CREATE INDEX ix_{n}_{i} ON {n} ({a});")
        # an index on every FK column that is not already covered by a declared index
        for c in t.cols:
            if c.kind == "ref":
                extra.append(f"CREATE INDEX ix_{n}_fk_{c.name} ON {n} (tenant_id, {c.name});")
            elif c.kind == "gref":
                extra.append(f"CREATE INDEX ix_{n}_fk_{c.name} ON {n} ({c.name});")
        body = ",\n".join(lines + ["  " + x for x in cons])
        out.append(f"-- {t.comment}\nCREATE TABLE {n} (\n{body}\n);")
        out.extend(extra)
        if "appendonly" in t.flags:
            if d.sqlite:
                for ev in ("UPDATE", "DELETE"):
                    out.append(f"CREATE TRIGGER trg_{n}_no_{ev.lower()} BEFORE {ev} ON {n}\n"
                               f"BEGIN SELECT RAISE(ABORT, '{n} is append-only: add a reversal row instead'); END;")
            else:
                out.append("GO")
                out.append(f"CREATE TRIGGER trg_{n}_append_only ON {n} INSTEAD OF UPDATE, DELETE AS\n"
                           f"BEGIN THROW 51000, '{n} is append-only: add a reversal row instead', 1; END;")
                out.append("GO")
        out.append("")
    return "\n".join(out)


VIEWS = """
-- Balance per bill (ledger entries tagged to the bill)
CREATE VIEW v_invoice_balance AS
SELECT i.tenant_id, i.id AS invoice_id, i.retailer_id, i.fiscal_year, i.bill_no, i.bill_date, i.due_date, i.total_paise,
       COALESCE((SELECT SUM(e.amount_paise) FROM ar_entry e WHERE e.tenant_id = i.tenant_id AND e.invoice_id = i.id), 0) AS balance_paise
FROM sales_invoice i
WHERE i.status <> 'Cancelled';
{go}
-- What a shop owes (cleared money only) and what is received but not yet cleared
CREATE VIEW v_retailer_balance AS
SELECT r.tenant_id, r.id AS retailer_id, r.code, r.name, r.beat_id,
       COALESCE((SELECT SUM(e.amount_paise) FROM ar_entry e WHERE e.tenant_id = r.tenant_id AND e.retailer_id = r.id), 0) AS balance_paise,
       COALESCE((SELECT SUM(p.amount_paise) FROM receipt p WHERE p.tenant_id = r.tenant_id AND p.retailer_id = r.id
                 AND p.status IN ('Captured','InHandover')), 0) AS pending_paise
FROM retailer r;
{go}
-- Cash each salesman still has to hand over (cash receipts not yet in a handover)
CREATE VIEW v_cash_to_hand_over AS
SELECT tenant_id, collected_by AS salesman_id, business_date, COUNT(*) AS receipt_count, SUM(amount_paise) AS expected_paise
FROM receipt
WHERE mode = 'Cash' AND status = 'Captured'
GROUP BY tenant_id, collected_by, business_date;
{go}
-- Handover with the Others box applied: unexplained = counted + expenses paid from bag - extra cash - expected
CREATE VIEW v_handover_summary AS
SELECT h.tenant_id, h.id AS handover_id, h.handover_no, h.salesman_id, h.business_date, h.status,
       h.expected_paise, h.counted_paise, h.difference_paise,
       COALESCE((SELECT SUM(a.amount_paise) FROM cash_adjustment a WHERE a.tenant_id = h.tenant_id AND a.handover_id = h.id AND a.kind = 'Expense'), 0) AS expenses_paise,
       COALESCE((SELECT SUM(a.amount_paise) FROM cash_adjustment a WHERE a.tenant_id = h.tenant_id AND a.handover_id = h.id AND a.kind = 'ExtraCash'), 0) AS extra_cash_paise,
       h.counted_paise
         + COALESCE((SELECT SUM(a.amount_paise) FROM cash_adjustment a WHERE a.tenant_id = h.tenant_id AND a.handover_id = h.id AND a.kind = 'Expense'), 0)
         - COALESCE((SELECT SUM(a.amount_paise) FROM cash_adjustment a WHERE a.tenant_id = h.tenant_id AND a.handover_id = h.id AND a.kind = 'ExtraCash'), 0)
         - h.expected_paise AS unexplained_paise
FROM cash_handover h;
{go}
-- One row per shop per day: what was ordered, billed, collected and what the shop owes now
CREATE VIEW v_visit_summary AS
SELECT v.tenant_id, v.id AS visit_id, v.retailer_id, v.visit_date, v.beat_id, v.status,
       (SELECT COUNT(*) FROM sales_order o WHERE o.tenant_id = v.tenant_id AND o.visit_id = v.id AND o.status <> 'Cancelled') AS order_count,
       COALESCE((SELECT SUM(l.qty_pcs * l.rate_paise) FROM sales_order_line l
                 JOIN sales_order o ON o.tenant_id = l.tenant_id AND o.id = l.order_id
                 WHERE o.tenant_id = v.tenant_id AND o.visit_id = v.id AND o.status <> 'Cancelled'), 0) AS ordered_paise,
       COALESCE((SELECT SUM(i.total_paise) FROM sales_invoice i WHERE i.tenant_id = v.tenant_id AND i.visit_id = v.id AND i.status <> 'Cancelled'), 0) AS billed_paise,
       COALESCE((SELECT SUM(p.amount_paise) FROM receipt p WHERE p.tenant_id = v.tenant_id AND p.visit_id = v.id
                 AND p.status IN ('Captured','InHandover','Cleared')), 0) AS collected_paise,
       COALESCE((SELECT SUM(p.amount_paise) FROM receipt p WHERE p.tenant_id = v.tenant_id AND p.visit_id = v.id
                 AND p.status = 'Cleared'), 0) AS cleared_paise,
       COALESCE((SELECT SUM(e.amount_paise) FROM ar_entry e WHERE e.tenant_id = v.tenant_id AND e.retailer_id = v.retailer_id), 0) AS shop_balance_paise
FROM retailer_visit v;
{go}
-- What the warehouse still has to pick, per shop and product
CREATE VIEW v_pick_list AS
SELECT o.tenant_id, o.delivery_date, o.retailer_id, o.visit_id, l.product_id, SUM(l.qty_pcs - l.picked_pcs) AS to_pick_pcs
FROM sales_order_line l
JOIN sales_order o ON o.tenant_id = l.tenant_id AND o.id = l.order_id
WHERE o.status IN ('Confirmed','Picking')
GROUP BY o.tenant_id, o.delivery_date, o.retailer_id, o.visit_id, l.product_id
HAVING SUM(l.qty_pcs - l.picked_pcs) > 0;
{go}
CREATE VIEW v_stock_on_hand AS
SELECT tenant_id, warehouse_id, product_id, batch_id, bucket, SUM(qty_delta_pcs) AS qty_pcs
FROM stock_movement
GROUP BY tenant_id, warehouse_id, product_id, batch_id, bucket;
{go}
CREATE VIEW v_supplier_balance AS
SELECT s.tenant_id, s.id AS supplier_id, s.name,
       COALESCE((SELECT SUM(e.amount_paise) FROM ap_entry e WHERE e.tenant_id = s.tenant_id AND e.supplier_id = s.id), 0) AS payable_paise
FROM supplier s;
"""


def catalogue(tables):
    md = ["# Data model v3 — table catalogue\n",
          "_Generated from `db/model.txt`. Every table also has `id`, `tenant_id` and `created_at` unless noted. "
          "Money is paise (BIGINT), quantity is pieces, tax is basis points._\n"]
    mod = None
    for t in tables:
        if t.module != mod:
            mod = t.module
            md.append(f"\n## {mod}\n")
        flags = [f for f in t.flags]
        tag = f" _({', '.join(flags)})_" if flags else ""
        md.append(f"### `{t.name}`{tag}\n{t.comment}\n")
        md.append("| Column | Type | Notes |\n|---|---|---|")
        for c in t.cols:
            ty = c.kind + (f"({c.arg})" if c.arg else "")
            if c.kind in ("ref", "gref"): ty = f"→ {c.arg}"
            if c.kind == "enum": ty = c.arg.replace("|", " / ")
            notes = []
            if c.null: notes.append("optional")
            if c.default: notes.append("default " + c.default)
            if c.cmp: notes.append(c.cmp)
            if c.computed: notes.append("= " + c.computed)
            md.append(f"| {c.name} | {ty} | {'; '.join(notes)} |")
        for k, a in t.cons:
            if k in ("unique", "uniqueif", "check", "pk"):
                md.append(f"| _{k}_ | {a} | |")
        md.append("")
    return "\n".join(md)


def erd(tables):
    by_mod = {}
    for t in tables: by_mod.setdefault(t.module, []).append(t)
    md = ["# Data model v3 — entity relationships\n", "_Generated from `db/model.txt`. Each diagram shows one area; tables outside the area appear only as the far end of a link._\n"]
    for mod, ts in by_mod.items():
        md.append(f"## {mod}\n\n```mermaid\nerDiagram")
        for t in ts:
            for c in t.cols:
                if c.kind in ("ref", "gref"):
                    card = "|o" if c.null else "||"
                    md.append(f"  {c.arg} {card}--o{{ {t.name} : \"{c.name}\"")
        md.append("```\n")
    return "\n".join(md)


def main():
    tables = parse()
    head = ("-- GENERATED by db/generate.py from db/model.txt — do not edit by hand.\n"
            "-- {t}\n\n")
    sq = head.format(t="SQLite dev/test schema. Run with PRAGMA foreign_keys = ON.") + build(Dialect("sqlite"), tables) + VIEWS.format(go="")
    az = head.format(t="Azure SQL (T-SQL) schema. Generated, not yet executed against a live server.") + build(Dialect("tsql"), tables)
    az += "GO\n" + VIEWS.format(go="GO")
    (HERE / "schema.sqlite.sql").write_text(sq, encoding="utf-8")
    (HERE / "schema.azuresql.sql").write_text(az, encoding="utf-8")
    (HERE / "CATALOGUE.md").write_text(catalogue(tables), encoding="utf-8")
    (HERE / "ERD.md").write_text(erd(tables), encoding="utf-8")
    print(f"{len(tables)} tables")


if __name__ == "__main__":
    main()
