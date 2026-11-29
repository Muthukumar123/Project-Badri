/*
Azure SQL R3 transactional schema, depends on sql/0001_core_and_source.sql.
Run on a NEW database only, after secure connection and a reviewed deployment plan.
No mock accounts, demo invoices, invented balances or data migration in this migration.
*/
SET XACT_ABORT ON;
BEGIN TRAN;

CREATE TABLE sales.OrderHeader(
  TenantId uniqueidentifier NOT NULL,
  OrderId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  RetailerId uniqueidentifier NOT NULL,
  EnteredBy uniqueidentifier NOT NULL,
  SubmittedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  Status varchar(24) NOT NULL DEFAULT 'Submitted',
  ReviewedBy uniqueidentifier NULL,
  ReviewedUtc datetime2(3) NULL,
  Note nvarchar(500) NULL,
  Version rowversion NOT NULL,
  CONSTRAINT PK_Order PRIMARY KEY(TenantId,OrderId),
  CONSTRAINT FK_Order_Retailer FOREIGN KEY(TenantId,RetailerId) REFERENCES core.Retailer(TenantId,RetailerId),
  CONSTRAINT FK_Order_User FOREIGN KEY(TenantId,EnteredBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT FK_Order_Reviewer FOREIGN KEY(TenantId,ReviewedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT CK_Order_State CHECK(Status IN('Submitted','Accepted','Rejected','PartInvoiced','Invoiced','Cancelled'))
);
CREATE INDEX IX_Order_Inbox ON sales.OrderHeader(TenantId,Status,SubmittedUtc DESC);

CREATE TABLE sales.OrderLine(
  TenantId uniqueidentifier NOT NULL,OrderId uniqueidentifier NOT NULL,LineNo int NOT NULL,
  ProductId uniqueidentifier NOT NULL,Qty decimal(18,3) NOT NULL,
  CONSTRAINT PK_OrderLine PRIMARY KEY(TenantId,OrderId,LineNo),
  CONSTRAINT FK_OrderLine_Order FOREIGN KEY(TenantId,OrderId) REFERENCES sales.OrderHeader(TenantId,OrderId),
  CONSTRAINT FK_OrderLine_Product FOREIGN KEY(TenantId,ProductId) REFERENCES core.Product(TenantId,ProductId),
  CONSTRAINT CK_OrderLine_Qty CHECK(Qty>0)
);

CREATE TABLE sales.Invoice(
  TenantId uniqueidentifier NOT NULL,
  InvoiceId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  RetailerId uniqueidentifier NOT NULL,OrderId uniqueidentifier NULL,
  InvoiceNo nvarchar(100) NOT NULL,InvoiceDate date NOT NULL,DueDate date NOT NULL,
  Status varchar(24) NOT NULL DEFAULT 'Draft',
  Subtotal decimal(18,2) NOT NULL DEFAULT 0,
  Discount decimal(18,2) NOT NULL DEFAULT 0,
  Cgst decimal(18,2) NOT NULL DEFAULT 0,
  Sgst decimal(18,2) NOT NULL DEFAULT 0,
  Igst decimal(18,2) NOT NULL DEFAULT 0,
  RoundOff decimal(18,2) NOT NULL DEFAULT 0,
  GrandTotal decimal(18,2) NOT NULL DEFAULT 0,
  ApprovedBy uniqueidentifier NULL,
  CreatedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  Version rowversion NOT NULL,
  CONSTRAINT PK_SalesInvoice PRIMARY KEY(TenantId,InvoiceId),
  CONSTRAINT FK_Invoice_Retailer FOREIGN KEY(TenantId,RetailerId) REFERENCES core.Retailer(TenantId,RetailerId),
  CONSTRAINT FK_Invoice_Order FOREIGN KEY(TenantId,OrderId) REFERENCES sales.OrderHeader(TenantId,OrderId),
  CONSTRAINT FK_Invoice_Approver FOREIGN KEY(TenantId,ApprovedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT UQ_Invoice_No UNIQUE(TenantId,InvoiceNo),
  CONSTRAINT CK_Invoice_Dates CHECK(DueDate>=InvoiceDate),
  CONSTRAINT CK_Invoice_Money CHECK(Subtotal>=0 AND Discount>=0 AND Cgst>=0 AND Sgst>=0 AND Igst>=0 AND GrandTotal>=0),
  CONSTRAINT CK_Invoice_State CHECK(Status IN('Draft','Verified','Issued','PartPaid','Paid','Voided','Credited'))
);
CREATE INDEX IX_Invoice_Due ON sales.Invoice(TenantId,RetailerId,Status,DueDate);

CREATE TABLE sales.InvoiceLine(
  TenantId uniqueidentifier NOT NULL,InvoiceId uniqueidentifier NOT NULL,
  LineNo int NOT NULL,ProductId uniqueidentifier NOT NULL,
  PaidQty decimal(18,3) NOT NULL,FreeQty decimal(18,3) NOT NULL DEFAULT 0,
  UnitPrice decimal(18,4) NOT NULL,
  Discount decimal(18,2) NOT NULL DEFAULT 0,
  CgstRate decimal(5,2) NOT NULL DEFAULT 0,
  SgstRate decimal(5,2) NOT NULL DEFAULT 0,
  IgstRate decimal(5,2) NOT NULL DEFAULT 0,
  TaxableAmount decimal(18,2) NOT NULL,
  LineTotal decimal(18,2) NOT NULL,
  SourceLineId uniqueidentifier NULL,
  CONSTRAINT PK_InvoiceLine PRIMARY KEY(TenantId,InvoiceId,LineNo),
  CONSTRAINT FK_InvoiceLine_Invoice FOREIGN KEY(TenantId,InvoiceId) REFERENCES sales.Invoice(TenantId,InvoiceId),
  CONSTRAINT FK_InvoiceLine_Product FOREIGN KEY(TenantId,ProductId) REFERENCES core.Product(TenantId,ProductId),
  CONSTRAINT FK_InvoiceLine_Source FOREIGN KEY(TenantId,SourceLineId) REFERENCES src.DocumentLine(TenantId,LineId),
  CONSTRAINT CK_InvoiceLine_Qty CHECK(PaidQty>=0 AND FreeQty>=0 AND PaidQty+FreeQty>0),
  CONSTRAINT CK_InvoiceLine_Money CHECK(UnitPrice>=0 AND Discount>=0 AND TaxableAmount>=0 AND LineTotal>=0)
);

CREATE TABLE inventory.Lot(
  TenantId uniqueidentifier NOT NULL,LotId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  ProductId uniqueidentifier NOT NULL,BatchNo nvarchar(100) NULL,ExpiryDate date NULL,
  CostPerUnit decimal(18,4) NULL,IsQuarantined bit NOT NULL DEFAULT 0,
  ReceivedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_StockLot PRIMARY KEY(TenantId,LotId),
  CONSTRAINT FK_Lot_Product FOREIGN KEY(TenantId,ProductId) REFERENCES core.Product(TenantId,ProductId),
  CONSTRAINT CK_Lot_Cost CHECK(CostPerUnit IS NULL OR CostPerUnit>=0)
);
CREATE INDEX IX_Lot_FEFO ON inventory.Lot(TenantId,ProductId,IsQuarantined,ExpiryDate);

CREATE TABLE inventory.Movement(
  TenantId uniqueidentifier NOT NULL,MovementId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  LotId uniqueidentifier NOT NULL,QtyDelta decimal(18,3) NOT NULL,
  MovementType varchar(24) NOT NULL,SourceType varchar(30) NOT NULL,SourceId uniqueidentifier NOT NULL,
  ReversesMovementId uniqueidentifier NULL,ByUserId uniqueidentifier NOT NULL,
  EventUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  IdempotencyKey varchar(120) NOT NULL,
  CONSTRAINT PK_StockMovement PRIMARY KEY(TenantId,MovementId),
  CONSTRAINT FK_Movement_Lot FOREIGN KEY(TenantId,LotId) REFERENCES inventory.Lot(TenantId,LotId),
  CONSTRAINT FK_Movement_User FOREIGN KEY(TenantId,ByUserId) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT FK_Movement_Reversal FOREIGN KEY(TenantId,ReversesMovementId) REFERENCES inventory.Movement(TenantId,MovementId),
  CONSTRAINT UQ_Movement_Idempotency UNIQUE(TenantId,IdempotencyKey),
  CONSTRAINT CK_Movement_NonZero CHECK(QtyDelta<>0),
  CONSTRAINT CK_Movement_Type CHECK(MovementType IN('Opening','GRN','FreeGoods','Dispatch','Return','Quarantine','WriteOff','Adjustment','Reversal'))
);
CREATE INDEX IX_Movement_LotTime ON inventory.Movement(TenantId,LotId,EventUtc);

CREATE TABLE purchase.Invoice(
  TenantId uniqueidentifier NOT NULL,PurchaseInvoiceId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  SupplierId uniqueidentifier NOT NULL,VendorInvoiceNo nvarchar(120) NOT NULL,
  VendorDate date NOT NULL,SourceDocumentId uniqueidentifier NULL,
  ClaimedTotal decimal(18,2) NULL,VerifiedTotal decimal(18,2) NULL,
  Status varchar(24) NOT NULL DEFAULT 'NeedsReview',
  ApprovedBy uniqueidentifier NULL,ApprovedUtc datetime2(3) NULL,
  Version rowversion NOT NULL,
  CONSTRAINT PK_PurchaseInvoice PRIMARY KEY(TenantId,PurchaseInvoiceId),
  CONSTRAINT FK_Purchase_Supplier FOREIGN KEY(TenantId,SupplierId) REFERENCES core.Supplier(TenantId,SupplierId),
  CONSTRAINT FK_Purchase_Document FOREIGN KEY(TenantId,SourceDocumentId) REFERENCES src.Document(TenantId,DocumentId),
  CONSTRAINT FK_Purchase_Approver FOREIGN KEY(TenantId,ApprovedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT UQ_Purchase_SupplierBill UNIQUE(TenantId,SupplierId,VendorInvoiceNo),
  CONSTRAINT CK_Purchase_Status CHECK(Status IN('NeedsReview','Verified','PartReceived','Received','Disputed','Rejected')),
  CONSTRAINT CK_Purchase_Amounts CHECK((ClaimedTotal IS NULL OR ClaimedTotal>=0) AND (VerifiedTotal IS NULL OR VerifiedTotal>=0))
);

CREATE TABLE purchase.InvoiceLine(
  TenantId uniqueidentifier NOT NULL,PurchaseInvoiceId uniqueidentifier NOT NULL,
  LineNo int NOT NULL,ProductId uniqueidentifier NOT NULL,
  ExpectedQty decimal(18,3) NOT NULL,FreeQty decimal(18,3) NOT NULL DEFAULT 0,
  UnitCost decimal(18,4) NOT NULL,LineTotal decimal(18,2) NOT NULL,
  SourceLineId uniqueidentifier NULL,
  CONSTRAINT PK_PurchaseLine PRIMARY KEY(TenantId,PurchaseInvoiceId,LineNo),
  CONSTRAINT FK_PurchaseLine_Invoice FOREIGN KEY(TenantId,PurchaseInvoiceId) REFERENCES purchase.Invoice(TenantId,PurchaseInvoiceId),
  CONSTRAINT FK_PurchaseLine_Product FOREIGN KEY(TenantId,ProductId) REFERENCES core.Product(TenantId,ProductId),
  CONSTRAINT FK_PurchaseLine_Source FOREIGN KEY(TenantId,SourceLineId) REFERENCES src.DocumentLine(TenantId,LineId),
  CONSTRAINT CK_PurchaseLine_Qty CHECK(ExpectedQty>0 AND FreeQty>=0),
  CONSTRAINT CK_PurchaseLine_Amount CHECK(UnitCost>=0 AND LineTotal>=0)
);

CREATE TABLE purchase.GoodsReceipt(
  TenantId uniqueidentifier NOT NULL,GrnId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  PurchaseInvoiceId uniqueidentifier NOT NULL,CountedBy uniqueidentifier NOT NULL,
  CountedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  Status varchar(24) NOT NULL DEFAULT 'Counted',Version rowversion NOT NULL,
  CONSTRAINT PK_GoodsReceipt PRIMARY KEY(TenantId,GrnId),
  CONSTRAINT FK_Grn_Purchase FOREIGN KEY(TenantId,PurchaseInvoiceId) REFERENCES purchase.Invoice(TenantId,PurchaseInvoiceId),
  CONSTRAINT FK_Grn_Counter FOREIGN KEY(TenantId,CountedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT CK_Grn_Status CHECK(Status IN('Counted','Accepted','Disputed','Reversed'))
);

CREATE TABLE purchase.GoodsReceiptLine(
  TenantId uniqueidentifier NOT NULL,GrnId uniqueidentifier NOT NULL,LineNo int NOT NULL,
  PurchaseInvoiceId uniqueidentifier NOT NULL,PurchaseLineNo int NOT NULL,LotId uniqueidentifier NOT NULL,
  AcceptedQty decimal(18,3) NOT NULL,DamagedQty decimal(18,3) NOT NULL DEFAULT 0,
  ShortQty decimal(18,3) NOT NULL DEFAULT 0,
  CONSTRAINT PK_GrnLine PRIMARY KEY(TenantId,GrnId,LineNo),
  CONSTRAINT FK_GrnLine_Grn FOREIGN KEY(TenantId,GrnId) REFERENCES purchase.GoodsReceipt(TenantId,GrnId),
  CONSTRAINT FK_GrnLine_Purchase FOREIGN KEY(TenantId,PurchaseInvoiceId,PurchaseLineNo)
    REFERENCES purchase.InvoiceLine(TenantId,PurchaseInvoiceId,LineNo),
  CONSTRAINT FK_GrnLine_Lot FOREIGN KEY(TenantId,LotId) REFERENCES inventory.Lot(TenantId,LotId),
  CONSTRAINT CK_GrnLine_Qty CHECK(AcceptedQty>=0 AND DamagedQty>=0 AND ShortQty>=0)
);

CREATE TABLE sales.Delivery(
  TenantId uniqueidentifier NOT NULL,DeliveryId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  InvoiceId uniqueidentifier NOT NULL,AssignedUserId uniqueidentifier NULL,
  SourceDocumentId uniqueidentifier NULL,Status varchar(24) NOT NULL DEFAULT 'Prepared',
  DispatchedUtc datetime2(3) NULL,ConfirmedUtc datetime2(3) NULL,
  ReceiverName nvarchar(150) NULL,ReceiverNote nvarchar(600) NULL,Version rowversion NOT NULL,
  CONSTRAINT PK_Delivery PRIMARY KEY(TenantId,DeliveryId),
  CONSTRAINT FK_Delivery_Invoice FOREIGN KEY(TenantId,InvoiceId) REFERENCES sales.Invoice(TenantId,InvoiceId),
  CONSTRAINT FK_Delivery_Assignee FOREIGN KEY(TenantId,AssignedUserId) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT FK_Delivery_Source FOREIGN KEY(TenantId,SourceDocumentId) REFERENCES src.Document(TenantId,DocumentId),
  CONSTRAINT CK_Delivery_State CHECK(Status IN('Prepared','Dispatched','Delivered','Partial','Returned','Disputed'))
);

CREATE TABLE sales.DeliveryLine(
  TenantId uniqueidentifier NOT NULL,DeliveryId uniqueidentifier NOT NULL,LineNo int NOT NULL,
  InvoiceId uniqueidentifier NOT NULL,InvoiceLineNo int NOT NULL,
  LotId uniqueidentifier NOT NULL,DispatchedQty decimal(18,3) NOT NULL,
  AcceptedQty decimal(18,3) NULL,ReturnedQty decimal(18,3) NULL,
  SourceLineId uniqueidentifier NULL,
  CONSTRAINT PK_DeliveryLine PRIMARY KEY(TenantId,DeliveryId,LineNo),
  CONSTRAINT FK_DeliveryLine_Delivery FOREIGN KEY(TenantId,DeliveryId) REFERENCES sales.Delivery(TenantId,DeliveryId),
  CONSTRAINT FK_DeliveryLine_Invoice FOREIGN KEY(TenantId,InvoiceId,InvoiceLineNo) REFERENCES sales.InvoiceLine(TenantId,InvoiceId,LineNo),
  CONSTRAINT FK_DeliveryLine_Lot FOREIGN KEY(TenantId,LotId) REFERENCES inventory.Lot(TenantId,LotId),
  CONSTRAINT FK_DeliveryLine_Source FOREIGN KEY(TenantId,SourceLineId) REFERENCES src.DocumentLine(TenantId,LineId),
  CONSTRAINT CK_DeliveryLine_Dispatched CHECK(DispatchedQty>0),
  CONSTRAINT CK_DeliveryLine_Accepted CHECK(AcceptedQty IS NULL OR (AcceptedQty>=0 AND AcceptedQty<=DispatchedQty)),
  CONSTRAINT CK_DeliveryLine_Returned CHECK(ReturnedQty IS NULL OR (ReturnedQty>=0 AND ReturnedQty<=DispatchedQty))
);

CREATE TABLE finance.Collection(
  TenantId uniqueidentifier NOT NULL,CollectionId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  RetailerId uniqueidentifier NOT NULL,CollectedBy uniqueidentifier NOT NULL,
  BusinessDate date NOT NULL,Amount decimal(18,2) NOT NULL,Mode varchar(16) NOT NULL,
  State varchar(30) NOT NULL DEFAULT 'Captured',BankReference nvarchar(160) NULL,
  IdempotencyKey varchar(120) NOT NULL,SourceLineId uniqueidentifier NULL,
  SourceDocumentId uniqueidentifier NULL,CreatedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  ClearedUtc datetime2(3) NULL,ReviewedBy uniqueidentifier NULL,
  Version rowversion NOT NULL,
  CONSTRAINT PK_Collection PRIMARY KEY(TenantId,CollectionId),
  CONSTRAINT FK_Collection_Retailer FOREIGN KEY(TenantId,RetailerId) REFERENCES core.Retailer(TenantId,RetailerId),
  CONSTRAINT FK_Collection_Collector FOREIGN KEY(TenantId,CollectedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT FK_Collection_Reviewer FOREIGN KEY(TenantId,ReviewedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT FK_Collection_Source FOREIGN KEY(TenantId,SourceLineId) REFERENCES src.DocumentLine(TenantId,LineId),
  CONSTRAINT FK_Collection_Document FOREIGN KEY(TenantId,SourceDocumentId) REFERENCES src.Document(TenantId,DocumentId),
  CONSTRAINT UQ_Collection_Idempotency UNIQUE(TenantId,IdempotencyKey),
  CONSTRAINT CK_Collection_Amount CHECK(Amount>0),
  CONSTRAINT CK_Collection_Mode CHECK(Mode IN('Cash','UPI','Bank','Cheque','Other')),
  CONSTRAINT CK_Collection_State CHECK(State IN('Captured','PendingHandover','PendingBank','Cleared','Rejected','Reversed'))
);
CREATE UNIQUE INDEX UX_Collection_BankRef ON finance.Collection(TenantId,BankReference)
  WHERE BankReference IS NOT NULL AND State='Cleared';
CREATE INDEX IX_Collection_Day ON finance.Collection(TenantId,CollectedBy,BusinessDate,State);

CREATE TABLE finance.Allocation(
  TenantId uniqueidentifier NOT NULL,AllocationId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  CollectionId uniqueidentifier NOT NULL,InvoiceId uniqueidentifier NOT NULL,
  Amount decimal(18,2) NOT NULL,AllocatedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  ApprovedBy uniqueidentifier NOT NULL,
  CONSTRAINT PK_Allocation PRIMARY KEY(TenantId,AllocationId),
  CONSTRAINT FK_Allocation_Collection FOREIGN KEY(TenantId,CollectionId) REFERENCES finance.Collection(TenantId,CollectionId),
  CONSTRAINT FK_Allocation_Invoice FOREIGN KEY(TenantId,InvoiceId) REFERENCES sales.Invoice(TenantId,InvoiceId),
  CONSTRAINT FK_Allocation_Approver FOREIGN KEY(TenantId,ApprovedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT UQ_Allocation_Target UNIQUE(TenantId,CollectionId,InvoiceId),
  CONSTRAINT CK_Allocation_Positive CHECK(Amount>0)
);
-- Enforce amount sums and state in a serializable application transaction / stored procedure.

CREATE TABLE finance.CashHandover(
  TenantId uniqueidentifier NOT NULL,HandoverId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  SalespersonId uniqueidentifier NOT NULL,BusinessDate date NOT NULL,
  ExpectedAmount decimal(18,2) NOT NULL,CountedAmount decimal(18,2) NOT NULL,
  Difference AS (CountedAmount-ExpectedAmount) PERSISTED,
  Status varchar(24) NOT NULL DEFAULT 'Submitted',Reason nvarchar(500) NULL,
  ApprovedBy uniqueidentifier NULL,ApprovedUtc datetime2(3) NULL,
  Version rowversion NOT NULL,
  CONSTRAINT PK_CashHandover PRIMARY KEY(TenantId,HandoverId),
  CONSTRAINT FK_Cash_Salesperson FOREIGN KEY(TenantId,SalespersonId) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT FK_Cash_Approver FOREIGN KEY(TenantId,ApprovedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT CK_Cash_Amounts CHECK(ExpectedAmount>=0 AND CountedAmount>=0),
  CONSTRAINT CK_Cash_State CHECK(Status IN('Submitted','Approved','Rejected','Deposited'))
);
CREATE UNIQUE INDEX UX_CashOpen ON finance.CashHandover(TenantId,SalespersonId,BusinessDate)
  WHERE Status IN('Submitted','Approved');

CREATE TABLE finance.HandoverReceipt(
  TenantId uniqueidentifier NOT NULL,HandoverId uniqueidentifier NOT NULL,CollectionId uniqueidentifier NOT NULL,
  CONSTRAINT PK_HandoverReceipt PRIMARY KEY(TenantId,HandoverId,CollectionId),
  CONSTRAINT FK_HandoverReceipt_Close FOREIGN KEY(TenantId,HandoverId) REFERENCES finance.CashHandover(TenantId,HandoverId),
  CONSTRAINT FK_HandoverReceipt_Collection FOREIGN KEY(TenantId,CollectionId) REFERENCES finance.Collection(TenantId,CollectionId),
  CONSTRAINT UQ_HandoverReceipt_Collection UNIQUE(TenantId,CollectionId)
);

CREATE TABLE finance.HandoverDenomination(
  TenantId uniqueidentifier NOT NULL,HandoverId uniqueidentifier NOT NULL,
  Denomination decimal(8,2) NOT NULL,NoteCount int NOT NULL,
  CONSTRAINT PK_HandoverDenomination PRIMARY KEY(TenantId,HandoverId,Denomination),
  CONSTRAINT FK_Denomination_Handover FOREIGN KEY(TenantId,HandoverId) REFERENCES finance.CashHandover(TenantId,HandoverId),
  CONSTRAINT CK_Denomination_Valid CHECK(Denomination IN(1,2,5,10,20,50,100,200,500)),
  CONSTRAINT CK_Denomination_Count CHECK(NoteCount>=0)
);

CREATE TABLE finance.SupplierPayment(
  TenantId uniqueidentifier NOT NULL,SupplierPaymentId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
  PurchaseInvoiceId uniqueidentifier NOT NULL,Amount decimal(18,2) NOT NULL,
  Status varchar(24) NOT NULL DEFAULT 'Prepared',Reference nvarchar(160) NOT NULL,
  PreparedBy uniqueidentifier NOT NULL,ApprovedBy uniqueidentifier NULL,
  PreparedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),ApprovedUtc datetime2(3) NULL,
  CONSTRAINT PK_SupplierPayment PRIMARY KEY(TenantId,SupplierPaymentId),
  CONSTRAINT FK_SP_Purchase FOREIGN KEY(TenantId,PurchaseInvoiceId) REFERENCES purchase.Invoice(TenantId,PurchaseInvoiceId),
  CONSTRAINT FK_SP_Preparer FOREIGN KEY(TenantId,PreparedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT FK_SP_Approver FOREIGN KEY(TenantId,ApprovedBy) REFERENCES core.UserAccount(TenantId,UserId),
  CONSTRAINT CK_SP_Amount CHECK(Amount>0),
  CONSTRAINT CK_SP_Independent CHECK(ApprovedBy IS NULL OR ApprovedBy<>PreparedBy),
  CONSTRAINT CK_SP_State CHECK(Status IN('Prepared','Approved','Rejected','Reversed')),
  CONSTRAINT UQ_SP_Reference UNIQUE(TenantId,Reference)
);

COMMIT;
