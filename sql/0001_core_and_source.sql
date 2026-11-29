/*
Badri TradeFlow R3 — SQL Server / Azure SQL, FIRST-TIME INSTALL ONLY
No customer data, users or business transactions are seeded.
Run with sqlcmd or a reviewed migrations runner against a NEW database only.
Every financial entity is scoped by TenantId. Never point this at the XML pilot.
Owner review is mandatory before source-derived rows may enter a business ledger.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF SCHEMA_ID(N'core') IS NULL EXEC(N'CREATE SCHEMA core');
IF SCHEMA_ID(N'src') IS NULL EXEC(N'CREATE SCHEMA src');
IF SCHEMA_ID(N'sales') IS NULL EXEC(N'CREATE SCHEMA sales');
IF SCHEMA_ID(N'purchase') IS NULL EXEC(N'CREATE SCHEMA purchase');
IF SCHEMA_ID(N'inventory') IS NULL EXEC(N'CREATE SCHEMA inventory');
IF SCHEMA_ID(N'finance') IS NULL EXEC(N'CREATE SCHEMA finance');
IF SCHEMA_ID(N'ops') IS NULL EXEC(N'CREATE SCHEMA ops');
IF SCHEMA_ID(N'audit') IS NULL EXEC(N'CREATE SCHEMA audit');

CREATE TABLE core.Tenant
(
    TenantId uniqueidentifier NOT NULL CONSTRAINT PK_Tenant PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
    TradeName nvarchar(160) NOT NULL,
    District nvarchar(80) NOT NULL DEFAULT N'Dharmapuri',
    Gstin varchar(15) NULL,
    StateCode char(2) NOT NULL DEFAULT '33',
    TimeZone varchar(64) NOT NULL DEFAULT 'Asia/Kolkata',
    Status varchar(20) NOT NULL DEFAULT 'Pilot',
    CreatedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    Version rowversion NOT NULL,
    CONSTRAINT CK_Tenant_Status CHECK (Status IN ('Pilot','Active','Suspended','Closed'))
);

CREATE TABLE core.Beat
(
    TenantId uniqueidentifier NOT NULL,
    BeatId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    BeatName nvarchar(100) NOT NULL,
    IsActive bit NOT NULL DEFAULT 1,
    CONSTRAINT PK_Beat PRIMARY KEY (TenantId,BeatId),
    CONSTRAINT FK_Beat_Tenant FOREIGN KEY(TenantId) REFERENCES core.Tenant(TenantId),
    CONSTRAINT UQ_Beat_Name UNIQUE(TenantId,BeatName)
);

CREATE TABLE core.Retailer
(
    TenantId uniqueidentifier NOT NULL,
    RetailerId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    ShopName nvarchar(180) NOT NULL,
    Alias nvarchar(180) NULL,
    BeatId uniqueidentifier NULL,
    PhoneE164 varchar(18) NULL,
    Gstin varchar(15) NULL,
    CreditLimit decimal(18,2) NULL,
    CreditDays smallint NOT NULL DEFAULT 0,
    IsActive bit NOT NULL DEFAULT 1,
    CreatedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    Version rowversion NOT NULL,
    CONSTRAINT PK_Retailer PRIMARY KEY(TenantId,RetailerId),
    CONSTRAINT FK_Retailer_Tenant FOREIGN KEY(TenantId) REFERENCES core.Tenant(TenantId),
    CONSTRAINT FK_Retailer_Beat FOREIGN KEY(TenantId,BeatId) REFERENCES core.Beat(TenantId,BeatId),
    CONSTRAINT CK_Retailer_Credit CHECK(CreditLimit IS NULL OR CreditLimit>=0),
    CONSTRAINT CK_Retailer_Terms CHECK(CreditDays BETWEEN 0 AND 365)
);
CREATE INDEX IX_Retailer_Beat ON core.Retailer(TenantId,BeatId,ShopName);

CREATE TABLE core.Supplier
(
    TenantId uniqueidentifier NOT NULL,
    SupplierId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    SupplierName nvarchar(180) NOT NULL,
    Gstin varchar(15) NULL,
    IsActive bit NOT NULL DEFAULT 1,
    CreatedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_Supplier PRIMARY KEY(TenantId,SupplierId),
    CONSTRAINT FK_Supplier_Tenant FOREIGN KEY(TenantId) REFERENCES core.Tenant(TenantId),
    CONSTRAINT UQ_Supplier_Name UNIQUE(TenantId,SupplierName)
);

CREATE TABLE core.UserAccount
(
    TenantId uniqueidentifier NOT NULL,
    UserId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    LoginName varchar(80) NOT NULL,
    DisplayName nvarchar(150) NOT NULL,
    AuthSource varchar(20) NOT NULL DEFAULT 'Local',
    PasswordHash varbinary(64) NULL,
    PasswordSalt varbinary(32) NULL,
    PasswordIterations int NULL,
    PasswordKdf varchar(24) NULL,
    RoleName varchar(20) NOT NULL,
    RetailerId uniqueidentifier NULL,
    BeatId uniqueidentifier NULL,
    Status varchar(20) NOT NULL DEFAULT 'Invited',
    CreatedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    Version rowversion NOT NULL,
    CONSTRAINT PK_UserAccount PRIMARY KEY(TenantId,UserId),
    CONSTRAINT FK_User_Tenant FOREIGN KEY(TenantId) REFERENCES core.Tenant(TenantId),
    CONSTRAINT FK_User_Retailer FOREIGN KEY(TenantId,RetailerId) REFERENCES core.Retailer(TenantId,RetailerId),
    CONSTRAINT FK_User_Beat FOREIGN KEY(TenantId,BeatId) REFERENCES core.Beat(TenantId,BeatId),
    CONSTRAINT UQ_User_Login UNIQUE(TenantId,LoginName),
    CONSTRAINT CK_User_AuthSource CHECK(AuthSource IN ('Environment','Local')),
    CONSTRAINT CK_User_Credentials CHECK(
      (AuthSource='Environment' AND PasswordHash IS NULL AND PasswordSalt IS NULL AND PasswordIterations IS NULL) OR
      (AuthSource='Local' AND PasswordHash IS NOT NULL AND PasswordSalt IS NOT NULL AND
       PasswordIterations>=210000 AND PasswordKdf='PBKDF2-SHA256')),
    CONSTRAINT CK_User_Role CHECK(RoleName IN ('Owner','Salesperson','Retailer')),
    CONSTRAINT CK_User_Status CHECK(Status IN ('Invited','Active','Disabled')),
    CONSTRAINT CK_User_RetailerScope CHECK(
      (RoleName='Retailer' AND RetailerId IS NOT NULL AND BeatId IS NULL) OR
      (RoleName='Salesperson' AND RetailerId IS NULL) OR
      (RoleName='Owner' AND RetailerId IS NULL AND BeatId IS NULL))
);
-- No Entra / external directory required at this stage.
-- For built-in roles AuthSource='Environment': passwords live ONLY in protected
-- App Service environment variables, never in the database or source code.
-- Individually provisioned retailer/salesperson accounts use unique salted PBKDF2
-- hashes in SQL. Never store their plaintext passwords or reversible secrets.

CREATE TABLE core.Product
(
    TenantId uniqueidentifier NOT NULL,
    ProductId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    Sku nvarchar(80) NOT NULL,
    ProductName nvarchar(240) NOT NULL,
    HsnCode varchar(12) NULL,
    Unit varchar(16) NOT NULL DEFAULT 'EACH',
    UnitsPerCarton decimal(18,3) NOT NULL DEFAULT 1,
    ReorderPoint decimal(18,3) NOT NULL DEFAULT 0,
    IsActive bit NOT NULL DEFAULT 1,
    Version rowversion NOT NULL,
    CONSTRAINT PK_Product PRIMARY KEY(TenantId,ProductId),
    CONSTRAINT FK_Product_Tenant FOREIGN KEY(TenantId) REFERENCES core.Tenant(TenantId),
    CONSTRAINT UQ_Product_Sku UNIQUE(TenantId,Sku),
    CONSTRAINT CK_Product_Packs CHECK(UnitsPerCarton>0 AND ReorderPoint>=0)
);

CREATE TABLE core.ProductTax
(
    TenantId uniqueidentifier NOT NULL,
    ProductId uniqueidentifier NOT NULL,
    EffectiveFrom date NOT NULL,
    CgstRate decimal(5,2) NOT NULL,
    SgstRate decimal(5,2) NOT NULL,
    IgstRate decimal(5,2) NOT NULL,
    SourceNote nvarchar(300) NOT NULL,
    ApprovedBy uniqueidentifier NOT NULL,
    ApprovedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_ProductTax PRIMARY KEY(TenantId,ProductId,EffectiveFrom),
    CONSTRAINT FK_ProductTax_Product FOREIGN KEY(TenantId,ProductId) REFERENCES core.Product(TenantId,ProductId),
    CONSTRAINT FK_ProductTax_Approver FOREIGN KEY(TenantId,ApprovedBy) REFERENCES core.UserAccount(TenantId,UserId),
    CONSTRAINT CK_ProductTax_Rates CHECK(CgstRate BETWEEN 0 AND 50 AND SgstRate BETWEEN 0 AND 50 AND IgstRate BETWEEN 0 AND 100)
);
-- Rates are effective-dated and approved; never hardcode a GST rate in UI.

CREATE TABLE src.Document
(
    TenantId uniqueidentifier NOT NULL,
    DocumentId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    Kind varchar(24) NOT NULL,
    CaptureMethod varchar(16) NOT NULL,
    OriginalFilename nvarchar(260) NOT NULL,
    MimeType varchar(80) NOT NULL,
    BlobPath nvarchar(800) NOT NULL,
    Sha256 binary(32) NOT NULL,
    PageCount smallint NULL,
    ClaimedPageCount smallint NULL,
    CaptureUserId uniqueidentifier NOT NULL,
    CaptureUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    DocumentDate date NULL,
    SalespersonId uniqueidentifier NULL,
    BeatId uniqueidentifier NULL,
    ClaimedTotal decimal(18,2) NULL,
    ComputedTotal decimal(18,2) NULL,
    CountedCash decimal(18,2) NULL,
    Status varchar(24) NOT NULL DEFAULT 'Uploaded',
    ReviewedBy uniqueidentifier NULL,
    ReviewedUtc datetime2(3) NULL,
    Version rowversion NOT NULL,
    CONSTRAINT PK_Document PRIMARY KEY(TenantId,DocumentId),
    CONSTRAINT FK_Document_Tenant FOREIGN KEY(TenantId) REFERENCES core.Tenant(TenantId),
    CONSTRAINT FK_Document_Capture FOREIGN KEY(TenantId,CaptureUserId) REFERENCES core.UserAccount(TenantId,UserId),
    CONSTRAINT FK_Document_Salesperson FOREIGN KEY(TenantId,SalespersonId) REFERENCES core.UserAccount(TenantId,UserId),
    CONSTRAINT FK_Document_Beat FOREIGN KEY(TenantId,BeatId) REFERENCES core.Beat(TenantId,BeatId),
    CONSTRAINT FK_Document_Reviewer FOREIGN KEY(TenantId,ReviewedBy) REFERENCES core.UserAccount(TenantId,UserId),
    CONSTRAINT UQ_Document_Bytes UNIQUE(TenantId,Sha256),
    CONSTRAINT CK_Document_Kind CHECK(Kind IN ('Collection','Delivery','SupplierInvoice','Other')),
    CONSTRAINT CK_Document_Method CHECK(CaptureMethod IN ('Camera','Upload','Email','StructuredImport')),
    CONSTRAINT CK_Document_Status CHECK(Status IN ('Uploaded','NeedsReview','Reviewed','Verified','Rejected','Superseded')),
    CONSTRAINT CK_Document_Pages CHECK(PageCount IS NULL OR PageCount BETWEEN 1 AND 100)
);
CREATE INDEX IX_Document_ReviewQueue ON src.Document(TenantId,Status,CaptureUtc DESC);

CREATE TABLE src.DocumentPage
(
    TenantId uniqueidentifier NOT NULL,
    DocumentId uniqueidentifier NOT NULL,
    PageNumber smallint NOT NULL,
    BlobPath nvarchar(800) NOT NULL,
    RotationDegrees smallint NOT NULL DEFAULT 0,
    Readable bit NULL,
    CONSTRAINT PK_DocumentPage PRIMARY KEY(TenantId,DocumentId,PageNumber),
    CONSTRAINT FK_DocumentPage_Document FOREIGN KEY(TenantId,DocumentId) REFERENCES src.Document(TenantId,DocumentId),
    CONSTRAINT CK_DocumentPage_Positive CHECK(PageNumber BETWEEN 1 AND 100),
    CONSTRAINT CK_DocumentPage_Rotation CHECK(RotationDegrees IN (0,90,180,270))
);

CREATE TABLE src.DocumentLine
(
    TenantId uniqueidentifier NOT NULL,
    LineId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    DocumentId uniqueidentifier NOT NULL,
    PageNumber smallint NOT NULL,
    PaperRowNo varchar(20) NULL,
    SectionName varchar(24) NOT NULL,
    RetailerAsWritten nvarchar(240) NULL,
    BillNoAsWritten nvarchar(80) NULL,
    RawText nvarchar(2000) NULL,
    RawAmountText nvarchar(80) NULL,
    ProposedAmount decimal(18,2) NULL,
    VerifiedAmount decimal(18,2) NULL,
    MarkAsWritten nvarchar(120) NULL,
    ProposedMeaning varchar(24) NOT NULL DEFAULT 'Unclassified',
    VerifiedMeaning varchar(24) NULL,
    MatchRetailerId uniqueidentifier NULL,
    MatchConfidence decimal(5,4) NULL,
    Status varchar(24) NOT NULL DEFAULT 'NeedsReview',
    ReviewedBy uniqueidentifier NULL,
    ReviewedUtc datetime2(3) NULL,
    Version rowversion NOT NULL,
    CONSTRAINT PK_DocumentLine PRIMARY KEY(TenantId,LineId),
    CONSTRAINT FK_DocumentLine_Page FOREIGN KEY(TenantId,DocumentId,PageNumber)
        REFERENCES src.DocumentPage(TenantId,DocumentId,PageNumber),
    CONSTRAINT FK_DocumentLine_Retailer FOREIGN KEY(TenantId,MatchRetailerId) REFERENCES core.Retailer(TenantId,RetailerId),
    CONSTRAINT FK_DocumentLine_Reviewer FOREIGN KEY(TenantId,ReviewedBy) REFERENCES core.UserAccount(TenantId,UserId),
    CONSTRAINT CK_DocumentLine_Section CHECK(SectionName IN
      ('Credit','Debit','Other','Denomination','Delivery','PurchaseLine','Header','Unknown')),
    CONSTRAINT CK_DocumentLine_Meaning CHECK(ProposedMeaning IN
      ('Unclassified','Cash','UPI','Cheque','Credit','Due','Return','Paid','NotDelivered','Historical','Other')),
    CONSTRAINT CK_DocumentLine_VerifiedMeaning CHECK(VerifiedMeaning IS NULL OR VerifiedMeaning IN
      ('Unclassified','Cash','UPI','Cheque','Credit','Due','Return','Paid','NotDelivered','Historical','Other')),
    CONSTRAINT CK_DocumentLine_State CHECK(Status IN('NeedsReview','Corrected','Verified','Rejected')),
    CONSTRAINT CK_DocumentLine_Confidence CHECK(MatchConfidence IS NULL OR MatchConfidence BETWEEN 0 AND 1)
);
CREATE INDEX IX_DocumentLine_DocPage ON src.DocumentLine(TenantId,DocumentId,PageNumber,PaperRowNo);

CREATE TABLE src.DocumentCorrection
(
    TenantId uniqueidentifier NOT NULL,
    CorrectionId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    DocumentLineId uniqueidentifier NOT NULL,
    FieldName varchar(80) NOT NULL,
    PreviousValue nvarchar(2000) NULL,
    NewValue nvarchar(2000) NULL,
    Reason nvarchar(400) NOT NULL,
    ChangedBy uniqueidentifier NOT NULL,
    ChangedUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_DocumentCorrection PRIMARY KEY(TenantId,CorrectionId),
    CONSTRAINT FK_DocumentCorrection_Line FOREIGN KEY(TenantId,DocumentLineId)
        REFERENCES src.DocumentLine(TenantId,LineId),
    CONSTRAINT FK_DocumentCorrection_User FOREIGN KEY(TenantId,ChangedBy)
        REFERENCES core.UserAccount(TenantId,UserId)
);

CREATE TABLE src.ReconciliationException
(
    TenantId uniqueidentifier NOT NULL,
    ExceptionId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    DocumentId uniqueidentifier NOT NULL,
    LineId uniqueidentifier NULL,
    Category varchar(40) NOT NULL,
    ExpectedAmount decimal(18,2) NULL,
    ObservedAmount decimal(18,2) NULL,
    Status varchar(24) NOT NULL DEFAULT 'Open',
    ResolutionNote nvarchar(800) NULL,
    ResolvedBy uniqueidentifier NULL,
    ResolvedUtc datetime2(3) NULL,
    CONSTRAINT PK_ReconciliationException PRIMARY KEY(TenantId,ExceptionId),
    CONSTRAINT FK_Exception_Doc FOREIGN KEY(TenantId,DocumentId) REFERENCES src.Document(TenantId,DocumentId),
    CONSTRAINT FK_Exception_Line FOREIGN KEY(TenantId,LineId) REFERENCES src.DocumentLine(TenantId,LineId),
    CONSTRAINT FK_Exception_Resolver FOREIGN KEY(TenantId,ResolvedBy) REFERENCES core.UserAccount(TenantId,UserId),
    CONSTRAINT CK_Exception_State CHECK(Status IN('Open','Resolved','Waived')),
    CONSTRAINT CK_Exception_Category CHECK(Category IN
        ('UnclearDate','Handwriting','SumMismatch','CashMismatch','PaymentMode','MissingPage',
         'Duplicate','UnknownRetailer','MissingBill','UnknownMark','WrongTax','Other'))
);
CREATE INDEX IX_Exception_Queue ON src.ReconciliationException(TenantId,Status,Category);

CREATE TABLE ops.Outbox
(
    TenantId uniqueidentifier NOT NULL,
    EventId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    Topic varchar(120) NOT NULL,
    EntityId uniqueidentifier NOT NULL,
    EventJson nvarchar(max) NOT NULL,
    OccurredUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    DeliveredUtc datetime2(3) NULL,
    Attempts int NOT NULL DEFAULT 0,
    CONSTRAINT PK_Outbox PRIMARY KEY(TenantId,EventId),
    CONSTRAINT FK_Outbox_Tenant FOREIGN KEY(TenantId) REFERENCES core.Tenant(TenantId),
    CONSTRAINT CK_Outbox_Json CHECK(ISJSON(EventJson)=1),
    CONSTRAINT CK_Outbox_Attempts CHECK(Attempts>=0)
);
CREATE INDEX IX_Outbox_Undelivered ON ops.Outbox(DeliveredUtc,OccurredUtc) WHERE DeliveredUtc IS NULL;

CREATE TABLE audit.Event
(
    TenantId uniqueidentifier NOT NULL,
    EventId uniqueidentifier NOT NULL DEFAULT NEWSEQUENTIALID(),
    ActorId uniqueidentifier NULL,
    ActionName varchar(150) NOT NULL,
    EntityType varchar(90) NOT NULL,
    EntityId uniqueidentifier NOT NULL,
    DocumentId uniqueidentifier NULL,
    DocumentLineId uniqueidentifier NULL,
    EventJson nvarchar(max) NOT NULL,
    OccurredUtc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_AuditEvent PRIMARY KEY(TenantId,EventId),
    CONSTRAINT FK_Audit_Tenant FOREIGN KEY(TenantId) REFERENCES core.Tenant(TenantId),
    CONSTRAINT FK_Audit_Actor FOREIGN KEY(TenantId,ActorId) REFERENCES core.UserAccount(TenantId,UserId),
    CONSTRAINT FK_Audit_Doc FOREIGN KEY(TenantId,DocumentId) REFERENCES src.Document(TenantId,DocumentId),
    CONSTRAINT FK_Audit_Line FOREIGN KEY(TenantId,DocumentLineId) REFERENCES src.DocumentLine(TenantId,LineId),
    CONSTRAINT CK_Audit_Json CHECK(ISJSON(EventJson)=1)
);
CREATE INDEX IX_Audit_TenantTime ON audit.Event(TenantId,OccurredUtc DESC);

COMMIT TRANSACTION;
