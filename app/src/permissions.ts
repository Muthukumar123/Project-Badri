export const ROLES = ["Owner","Manager","Accounts","Cashier","Purchase","Warehouse","Packer","Salesman","Delivery","Supervisor","Auditor"] as const;
export type Role = typeof ROLES[number];

/** Every permission code in the product, with the roles that get it by default. The owner can change these per business. */
export const DEFAULT_PERMISSIONS: Record<string, Role[]> = {
  "scope.all_beats":        ["Owner","Manager","Accounts","Cashier","Supervisor","Auditor","Purchase","Warehouse"],
  "user.manage":            ["Owner"],
  "settings.manage":        ["Owner"],
  "master.read":            ["Owner","Manager","Accounts","Cashier","Purchase","Warehouse","Packer","Salesman","Delivery","Supervisor","Auditor"],
  "master.write":           ["Owner","Manager"],
  "retailer.write":         ["Owner","Manager","Accounts"],
  "retailer.credit_limit":  ["Owner"],
  "visit.read":             ["Owner","Manager","Accounts","Cashier","Salesman","Delivery","Supervisor","Auditor"],
  "order.create":           ["Owner","Manager","Salesman","Supervisor"],
  "order.confirm":          ["Owner","Manager","Supervisor"],
  "order.confirm_own":      ["Salesman"],   // confirm New orders of shops on his own beats
  "order.pick":             ["Owner","Manager","Warehouse","Packer"],
  "invoice.create":         ["Owner","Manager","Accounts","Salesman"],
  "invoice.cancel":         ["Owner","Accounts"],
  "invoice.read":           ["Owner","Manager","Accounts","Cashier","Salesman","Delivery","Supervisor","Auditor"],
  "delivery.run":           ["Owner","Manager","Delivery","Salesman","Supervisor"],
  "receipt.create":         ["Owner","Manager","Accounts","Cashier","Salesman","Delivery"],
  "receipt.read_all":       ["Owner","Manager","Accounts","Cashier","Supervisor","Auditor"],
  "receipt.cancel":         ["Owner","Accounts"],
  "receipt.verify":         ["Owner","Accounts","Cashier"],
  "handover.submit":        ["Owner","Salesman","Delivery"],
  "handover.approve":       ["Owner","Cashier"],
  "shortage.decide":        ["Owner"],
  "earlier.create":         ["Owner","Manager","Accounts"],
  "earlier.decide":         ["Owner"],
  "dues.read":              ["Owner","Manager","Accounts","Cashier","Salesman","Delivery","Supervisor","Auditor"],
  "dues.read_all_amounts":  ["Owner","Manager","Accounts","Cashier","Supervisor","Auditor"],
  "day.close":              ["Owner","Accounts"],
  "stock.read":             ["Owner","Manager","Purchase","Warehouse","Packer","Supervisor","Auditor"],
  "stock.adjust":           ["Owner","Warehouse"],
  "stock.receive":          ["Owner","Manager","Purchase","Warehouse"],
  "supplier_invoice.upload":["Owner","Manager","Purchase","Accounts","Warehouse"],
  "supplier_invoice.verify":["Owner","Purchase","Accounts"],
  "purchase.read":          ["Owner","Manager","Purchase","Accounts","Auditor"],
  "supplier_payment.create":["Owner","Accounts"],
  "report.view":            ["Owner","Manager","Accounts","Cashier","Purchase","Warehouse","Supervisor","Auditor"],
  "report.export":          ["Owner","Manager","Accounts","Auditor"],
  "report.own_only":        ["Salesman","Delivery","Packer"],
  "audit.read":             ["Owner","Auditor"],
};

export const POLICY_DEFAULTS: Record<string, string> = {
  cash_tolerance_paise: "0",      // a handover short by more than this needs an owner decision
  receipt_sharing: "whatsapp",
  fiscal_year_start_month: "4",
  upi_clears_on: "owner_verify",  // owner_verify | bank_match
};

/** The three staff groups the owner chose. A group is a bundle of roles; the 11 roles stay as the building blocks of permissions.
 *  The owner is the person who signs the business up and is never granted through a group. Collections are done by Field staff (Salesman and Delivery both take money). */
export const STAFF_GROUPS = {
  Office: ["Manager", "Accounts", "Cashier", "Purchase", "Warehouse", "Packer"],
  Field: ["Salesman", "Delivery"],
  Auditor: ["Auditor"],
} as const;
