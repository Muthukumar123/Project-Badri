# Data model v3 — entity relationships

_Generated from `db/model.txt`. Each diagram shows one area; tables outside the area appear only as the far end of a link._

## A. Platform, identity, settings

```mermaid
erDiagram
  plan ||--o{ subscription : "plan_id"
  subscription ||--o{ subscription_invoice : "subscription_id"
  platform_user ||--o{ support_access_grant : "platform_user_id"
  app_user ||--o{ support_access_grant : "granted_by"
  app_user ||--o{ user_role : "user_id"
  app_user ||--o{ device : "user_id"
```

## B. Masters

```mermaid
erDiagram
  beat ||--o{ beat_staff : "beat_id"
  app_user ||--o{ beat_staff : "user_id"
  beat |o--o{ retailer : "beat_id"
  retailer ||--o{ retailer_access : "retailer_id"
  retailer ||--o{ retailer_alias : "retailer_id"
  product ||--o{ product_pack : "product_id"
  product ||--o{ product_alias : "product_id"
  supplier |o--o{ product_alias : "supplier_id"
  product ||--o{ tax_rate_history : "product_id"
  product ||--o{ stock_batch : "product_id"
```

## C. Paper and photo documents

```mermaid
erDiagram
  app_user ||--o{ document : "uploaded_by"
  app_user |o--o{ document : "verified_by"
  document ||--o{ document_page : "document_id"
  document ||--o{ document_extraction : "document_id"
  document ||--o{ document_issue : "document_id"
  app_user |o--o{ document_issue : "resolved_by"
  document ||--o{ claimed_total : "document_id"
  app_user |o--o{ claimed_total : "resolved_by"
```

## D. Sales: orders, bills, delivery

```mermaid
erDiagram
  retailer ||--o{ retailer_visit : "retailer_id"
  beat |o--o{ retailer_visit : "beat_id"
  app_user |o--o{ retailer_visit : "assigned_to"
  retailer |o--o{ order_inbox : "retailer_id"
  app_user |o--o{ order_inbox : "handled_by"
  retailer ||--o{ sales_order : "retailer_id"
  retailer_visit |o--o{ sales_order : "visit_id"
  beat |o--o{ sales_order : "beat_id"
  app_user ||--o{ sales_order : "taken_by"
  sales_order ||--o{ sales_order_line : "order_id"
  product ||--o{ sales_order_line : "product_id"
  retailer ||--o{ sales_invoice : "retailer_id"
  beat |o--o{ sales_invoice : "beat_id"
  app_user |o--o{ sales_invoice : "salesman_id"
  sales_order |o--o{ sales_invoice : "order_id"
  retailer_visit |o--o{ sales_invoice : "visit_id"
  app_user ||--o{ sales_invoice : "created_by"
  sales_invoice ||--o{ sales_invoice_line : "invoice_id"
  product ||--o{ sales_invoice_line : "product_id"
  stock_batch |o--o{ sales_invoice_line : "batch_id"
  beat ||--o{ delivery : "beat_id"
  app_user |o--o{ delivery : "driver_id"
  delivery ||--o{ delivery_stop : "delivery_id"
  retailer_visit ||--o{ delivery_stop : "visit_id"
  retailer ||--o{ delivery_stop : "retailer_id"
  delivery_stop ||--o{ delivery_stop_line : "stop_id"
  sales_invoice_line ||--o{ delivery_stop_line : "invoice_line_id"
  retailer ||--o{ sales_return : "retailer_id"
  sales_invoice |o--o{ sales_return : "invoice_id"
  app_user ||--o{ sales_return : "created_by"
  sales_return ||--o{ sales_return_line : "return_id"
  product ||--o{ sales_return_line : "product_id"
  stock_batch |o--o{ sales_return_line : "batch_id"
  retailer ||--o{ credit_note : "retailer_id"
  sales_invoice |o--o{ credit_note : "invoice_id"
  sales_return |o--o{ credit_note : "return_id"
  app_user ||--o{ credit_note : "created_by"
  app_user |o--o{ credit_note : "approved_by"
```

## E. Money collection (the core workflow)

```mermaid
erDiagram
  retailer ||--o{ receipt : "retailer_id"
  app_user ||--o{ receipt : "collected_by"
  beat |o--o{ receipt : "beat_id"
  retailer_visit |o--o{ receipt : "visit_id"
  device |o--o{ receipt : "device_id"
  document |o--o{ receipt : "proof_doc_id"
  app_user |o--o{ receipt : "cleared_by"
  app_user |o--o{ receipt : "cancelled_by"
  receipt ||--o{ receipt_allocation : "receipt_id"
  sales_invoice |o--o{ receipt_allocation : "invoice_id"
  bank_account ||--o{ bank_transaction : "bank_account_id"
  app_user |o--o{ bank_transaction : "matched_by"
  receipt ||--o{ upi_detail : "receipt_id"
  bank_account |o--o{ upi_detail : "paid_to_account_id"
  bank_transaction |o--o{ upi_detail : "bank_txn_id"
  app_user |o--o{ upi_detail : "verified_by"
  retailer ||--o{ payment_request : "retailer_id"
  sales_invoice |o--o{ payment_request : "invoice_id"
  bank_account ||--o{ payment_request : "bank_account_id"
  receipt |o--o{ payment_request : "receipt_id"
  app_user ||--o{ payment_request : "created_by"
  retailer |o--o{ contact_pref : "retailer_id"
  app_user |o--o{ contact_pref : "user_id"
  retailer ||--o{ shop_confirmation : "retailer_id"
  sales_invoice |o--o{ shop_confirmation : "invoice_id"
  receipt |o--o{ shop_confirmation : "receipt_id"
  app_user ||--o{ password_reset : "user_id"
  app_user |o--o{ inbox_item : "to_user_id"
  retailer |o--o{ inbox_item : "to_retailer_id"
  retailer |o--o{ message_out : "to_retailer_id"
  app_user |o--o{ message_out : "to_user_id"
  receipt ||--o{ cheque_detail : "receipt_id"
  app_user ||--o{ cash_handover : "salesman_id"
  app_user |o--o{ cash_handover : "reviewed_by"
  cash_handover ||--o{ cash_handover_receipt : "handover_id"
  receipt ||--o{ cash_handover_receipt : "receipt_id"
  cash_handover ||--o{ cash_denomination : "handover_id"
  cash_handover ||--o{ cash_adjustment : "handover_id"
  retailer |o--o{ cash_adjustment : "retailer_id"
  app_user |o--o{ cash_adjustment : "classified_by"
  cash_handover ||--o{ cash_shortage : "handover_id"
  app_user ||--o{ cash_shortage : "salesman_id"
  app_user |o--o{ cash_shortage : "decided_by"
  bank_account ||--o{ cash_deposit : "bank_account_id"
  app_user ||--o{ cash_deposit : "prepared_by"
  bank_transaction |o--o{ cash_deposit : "confirmed_txn_id"
  cash_deposit ||--o{ cash_deposit_handover : "deposit_id"
  cash_handover ||--o{ cash_deposit_handover : "handover_id"
  retailer ||--o{ earlier_collection : "retailer_id"
  sales_invoice |o--o{ earlier_collection : "invoice_id"
  app_user ||--o{ earlier_collection : "created_by"
  app_user |o--o{ earlier_collection : "decided_by"
  retailer ||--o{ retailer_dispute : "retailer_id"
  receipt |o--o{ retailer_dispute : "receipt_id"
  sales_invoice |o--o{ retailer_dispute : "invoice_id"
  app_user |o--o{ retailer_dispute : "resolved_by"
  app_user ||--o{ approval_request : "requested_by"
  app_user |o--o{ approval_request : "decided_by"
  app_user |o--o{ day_close : "closed_by"
```

## F. Retailer ledger

```mermaid
erDiagram
  retailer ||--o{ ar_entry : "retailer_id"
  sales_invoice |o--o{ ar_entry : "invoice_id"
  ar_entry |o--o{ ar_entry : "reversal_of_id"
  app_user ||--o{ ar_entry : "posted_by"
```

## G. Purchase and stock

```mermaid
erDiagram
  supplier ||--o{ purchase_order : "supplier_id"
  app_user ||--o{ purchase_order : "created_by"
  app_user |o--o{ purchase_order : "approved_by"
  purchase_order ||--o{ purchase_order_line : "po_id"
  product ||--o{ purchase_order_line : "product_id"
  supplier ||--o{ purchase_invoice : "supplier_id"
  purchase_order |o--o{ purchase_invoice : "po_id"
  document_extraction |o--o{ purchase_invoice : "extraction_id"
  document |o--o{ purchase_invoice : "document_id"
  app_user ||--o{ purchase_invoice : "entered_by"
  purchase_invoice ||--o{ purchase_invoice_line : "invoice_id"
  product |o--o{ purchase_invoice_line : "product_id"
  purchase_invoice ||--o{ purchase_invoice_note : "invoice_id"
  app_user ||--o{ purchase_invoice_note : "entered_by"
  purchase_invoice ||--o{ goods_receipt : "invoice_id"
  warehouse ||--o{ goods_receipt : "warehouse_id"
  app_user ||--o{ goods_receipt : "received_by"
  goods_receipt ||--o{ goods_receipt_line : "grn_id"
  purchase_invoice_line ||--o{ goods_receipt_line : "invoice_line_id"
  product ||--o{ goods_receipt_line : "product_id"
  stock_batch ||--o{ goods_receipt_line : "batch_id"
  warehouse ||--o{ stock_movement : "warehouse_id"
  product ||--o{ stock_movement : "product_id"
  stock_batch ||--o{ stock_movement : "batch_id"
  stock_movement |o--o{ stock_movement : "reversal_of_id"
  app_user ||--o{ stock_movement : "posted_by"
  warehouse ||--o{ stock_count : "warehouse_id"
  app_user ||--o{ stock_count : "counted_by"
  app_user |o--o{ stock_count : "approved_by"
  stock_count ||--o{ stock_count_line : "count_id"
  product ||--o{ stock_count_line : "product_id"
  stock_batch ||--o{ stock_count_line : "batch_id"
  sales_order_line ||--o{ stock_reservation : "order_line_id"
  product ||--o{ stock_reservation : "product_id"
  stock_batch |o--o{ stock_reservation : "batch_id"
  supplier ||--o{ ap_entry : "supplier_id"
  purchase_invoice |o--o{ ap_entry : "invoice_id"
  ap_entry |o--o{ ap_entry : "reversal_of_id"
  app_user ||--o{ ap_entry : "posted_by"
  supplier ||--o{ supplier_payment : "supplier_id"
  bank_account |o--o{ supplier_payment : "bank_account_id"
  app_user ||--o{ supplier_payment : "prepared_by"
  app_user |o--o{ supplier_payment : "approved_by"
  supplier_payment ||--o{ supplier_payment_allocation : "payment_id"
  purchase_invoice ||--o{ supplier_payment_allocation : "invoice_id"
  supplier ||--o{ supplier_claim : "supplier_id"
  goods_receipt |o--o{ supplier_claim : "grn_id"
  purchase_invoice |o--o{ supplier_claim : "invoice_id"
  supplier ||--o{ purchase_return : "supplier_id"
  purchase_invoice |o--o{ purchase_return : "invoice_id"
  app_user ||--o{ purchase_return : "created_by"
  purchase_return ||--o{ purchase_return_line : "return_id"
  product ||--o{ purchase_return_line : "product_id"
  stock_batch |o--o{ purchase_return_line : "batch_id"
```

## H. Cross-cutting

```mermaid
erDiagram
  app_user |o--o{ audit_event : "actor_user_id"
  device |o--o{ audit_event : "device_id"
  app_user ||--o{ saved_report : "owner_user_id"
  saved_report ||--o{ report_schedule : "saved_report_id"
  app_user ||--o{ report_schedule : "to_user_id"
  app_user ||--o{ report_export : "user_id"
  app_user |o--o{ notification : "to_user_id"
  retailer |o--o{ notification : "to_retailer_id"
```
