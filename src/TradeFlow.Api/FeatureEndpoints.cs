
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Badri.TradeFlow;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

public static class FeatureEndpoints
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private sealed record EnvUser(string Username, string? Password, string? PasswordHash, string Role, Guid TenantId);
    private sealed record LoginInput(string Username, string Password);
    private sealed record ReviewInput(bool Accept, string Reason);
    private sealed record ChatInput(string Message, string? Language);
    private sealed record OcrOutput(string Status, string? Text, JsonElement? Fields, string? Error);

    public static void MapPublic(WebApplication app)
    {
        app.MapPost("/auth/login", async (HttpContext http, IConfiguration config, LoginInput input) =>
        {
            if (http.Request.Headers["X-Requested-With"] != "BadriPortal")
                return Results.BadRequest(new { error = "Use the portal login form." });
            var users = ReadUsers(config);
            var user = users.FirstOrDefault(u => string.Equals(u.Username, input.Username?.Trim(), StringComparison.OrdinalIgnoreCase));
            // Always run a password comparison so unknown users do not return immediately.
            var valid = VerifyPassword(input.Password ?? "", user?.Password, user?.PasswordHash);
            if (user is null || !valid || user.TenantId == Guid.Empty ||
                !Enum.TryParse<TraderRole>(user.Role, true, out var role))
                return Results.Json(new { error = "Incorrect username or password." }, statusCode: 401);
            var identity = new ClaimsIdentity(new[]
            {
                new Claim(ClaimTypes.Name, user.Username),
                new Claim(ClaimTypes.Role, role.ToString()),
                new Claim("tenant_id", user.TenantId.ToString())
            }, CookieAuthenticationDefaults.AuthenticationScheme);
            await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme,
                new ClaimsPrincipal(identity), new AuthenticationProperties { IsPersistent = false });
            return Results.Ok(new { username = user.Username, role = role.ToString() });
        }).RequireRateLimiting("login");

        app.MapGet("/auth/me", (HttpContext http) =>
        {
            if (http.User.Identity?.IsAuthenticated != true) return Results.Unauthorized();
            return Results.Ok(new {
                username = http.User.Identity.Name,
                role = http.User.FindFirstValue(ClaimTypes.Role)
            });
        }).RequireAuthorization();

        app.MapPost("/auth/logout", async (HttpContext http) =>
        {
            if (http.Request.Headers["X-Requested-With"] != "BadriPortal")
                return Results.BadRequest(new { error = "Invalid request." });
            await http.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.Ok(new { status = "signed-out" });
        }).RequireAuthorization();
    }

    private static List<EnvUser> ReadUsers(IConfiguration cfg)
    {
        try {
            return JsonSerializer.Deserialize<List<EnvUser>>(cfg["BADRI_USERS_JSON"] ?? "[]", JsonOptions) ?? new();
        } catch (JsonException) {
            throw new InvalidOperationException("BADRI_USERS_JSON has invalid JSON; check deployment configuration.");
        }
    }

    private static bool VerifyPassword(string supplied, string? plain, string? pbkdf2)
    {
        if (pbkdf2 is not null)
        {
            try {
                var parts = pbkdf2.Split(':');
                if (parts.Length != 4 || parts[0] != "pbkdf2") return false;
                var iterations = int.Parse(parts[1]);
                if (iterations < 150_000 || iterations > 1_000_000) return false;
                var salt = Convert.FromBase64String(parts[2]);
                var expected = Convert.FromBase64String(parts[3]);
                if (salt.Length < 16 || expected.Length < 32) return false;
                var actual = Rfc2898DeriveBytes.Pbkdf2(supplied, salt, iterations, HashAlgorithmName.SHA256, expected.Length);
                return CryptographicOperations.FixedTimeEquals(actual, expected);
            } catch (Exception ex) when (ex is FormatException or ArgumentException) { return false; }
        }
        // Plain passwords are accepted exclusively from server environment configuration, never client headers.
        var left = SHA256.HashData(Encoding.UTF8.GetBytes(supplied));
        var right = SHA256.HashData(Encoding.UTF8.GetBytes(plain ?? "badri-nonexistent-account-constant"));
        return plain is not null && CryptographicOperations.FixedTimeEquals(left, right);
    }

    private static Actor ActorFor(HttpContext http) => (Actor)http.Items["actor"]!;
    private static bool CanReview(Actor a) => a.Role is TraderRole.Owner or TraderRole.Accounts;
    private static string DocumentsRoot(IConfiguration c) =>
        c["BADRI_DOCUMENT_ROOT"] ?? Path.Combine(AppContext.BaseDirectory, "private-documents");
    private static string TenantFolder(IConfiguration c, Actor a) =>
        Path.Combine(DocumentsRoot(c), a.TenantId.ToString("N"));
    private static string FileFor(IConfiguration c, Actor a, Guid id, string extension) =>
        Path.Combine(TenantFolder(c, a), id.ToString("N") + extension);
    private static void Audit(TradeDb db, Actor a, string action, Guid id) =>
        db.Audits.Add(new AuditEvent { TenantId = a.TenantId, UserId = a.UserId, Action = action, RecordId = id });

    public static void MapPrivate(RouteGroupBuilder api)
    {
        api.MapPost("/documents/upload", async (HttpContext http, TradeDb db, IConfiguration cfg, IHttpClientFactory factory) =>
        {
            var a = ActorFor(http);
            if (!http.Request.HasFormContentType) return Results.BadRequest(new { error = "Choose a PDF or image." });
            var form = await http.Request.ReadFormAsync();
            var file = form.Files.GetFile("file");
            if (file is null || file.Length < 8 || file.Length > 15_000_000)
                return Results.BadRequest(new { error = "Use a PDF, JPG or PNG smaller than 15 MB." });
            if (!Enum.TryParse<PaperDocumentType>(form["type"].ToString(), true, out var type))
                return Results.BadRequest(new { error = "Choose the document type." });
            if (type == PaperDocumentType.SupplierInvoice && !CanReview(a))
                return Results.Forbid();
            var header = new byte[8];
            await using (var stream = file.OpenReadStream()) await stream.ReadExactlyAsync(header);
            string? extension = header[0] == 0x25 && header[1] == 0x50 && header[2] == 0x44 && header[3] == 0x46 ? ".pdf"
                : header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF ? ".jpg"
                : header.Take(8).SequenceEqual(new byte[] { 137,80,78,71,13,10,26,10 }) ? ".png" : null;
            if (extension is null) return Results.BadRequest(new { error = "The selected file is not a valid PDF, JPG or PNG." });
            var id = Guid.NewGuid();
            Directory.CreateDirectory(TenantFolder(cfg, a));
            var path = FileFor(cfg, a, id, extension);
            await using (var target = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                await file.CopyToAsync(target);
            var record = new DocumentDraft {
                Id = id, TenantId = a.TenantId, Type = type,
                Filename = Path.GetFileName(file.FileName), State = DocumentState.Draft
            };
            db.DocumentDrafts.Add(record);
            Audit(db, a, "document.uploaded", id);
            await db.SaveChangesAsync();
            var result = await ExtractOcr(cfg, factory, path, extension, type);
            await File.WriteAllTextAsync(FileFor(cfg, a, id, ".ocr.json"), JsonSerializer.Serialize(result, JsonOptions));
            if (result.Status == "completed") {
                record.State = DocumentState.ReviewRequired;
                Audit(db, a, "document.extracted-review-required", id);
                await db.SaveChangesAsync();
            }
            return Results.Ok(new { record.Id, record.Filename, record.Type, record.State, ocrStatus = result.Status,
                ocrError = result.Error });
        });

        api.MapGet("/documents", async (HttpContext h, TradeDb db) =>
        {
            var a = ActorFor(h);
            var query = db.DocumentDrafts.Where(x => x.TenantId == a.TenantId);
            if (!CanReview(a)) query = query.Where(x => x.Type != PaperDocumentType.SupplierInvoice);
            return Results.Ok(await query.OrderByDescending(x => x.CreatedAtUtc).Take(100).ToListAsync());
        });

        api.MapGet("/documents/{id:guid}/file", async (HttpContext h, TradeDb db, IConfiguration c, Guid id) =>
        {
            var a = ActorFor(h);
            var doc = await db.DocumentDrafts.FirstOrDefaultAsync(d => d.TenantId == a.TenantId && d.Id == id);
            if (doc is null) return Results.NotFound();
            if (doc.Type == PaperDocumentType.SupplierInvoice && !CanReview(a)) return Results.Forbid();
            foreach (var ext in new[] { ".pdf", ".jpg", ".png" })
            {
                var path = FileFor(c, a, id, ext);
                if (File.Exists(path))
                    return Results.File(path, ext == ".pdf" ? "application/pdf" : ext == ".jpg" ? "image/jpeg" : "image/png",
                        enableRangeProcessing: true);
            }
            return Results.NotFound(new { error = "Original file is missing." });
        });

        api.MapGet("/documents/{id:guid}/ocr", async (HttpContext h, TradeDb db, IConfiguration c, Guid id) =>
        {
            var a = ActorFor(h);
            var doc = await db.DocumentDrafts.FirstOrDefaultAsync(d => d.TenantId == a.TenantId && d.Id == id);
            if (doc is null) return Results.NotFound();
            if (doc.Type == PaperDocumentType.SupplierInvoice && !CanReview(a)) return Results.Forbid();
            var file = FileFor(c, a, id, ".ocr.json");
            if (!File.Exists(file)) return Results.NotFound(new { error = "No extraction record yet." });
            return Results.Text(await File.ReadAllTextAsync(file), "application/json");
        });

        api.MapPost("/documents/{id:guid}/retry-ocr", async (HttpContext h, TradeDb db, IConfiguration c, IHttpClientFactory factory, Guid id) =>
        {
            var a = ActorFor(h);
            var doc = await db.DocumentDrafts.FirstOrDefaultAsync(d => d.TenantId == a.TenantId && d.Id == id);
            if (doc is null) return Results.NotFound();
            if (doc.Type == PaperDocumentType.SupplierInvoice && !CanReview(a)) return Results.Forbid();
            if (doc.State is DocumentState.Verified or DocumentState.Rejected)
                return Results.Conflict(new { error = "Reviewed documents are locked. Upload a corrected version." });
            var extension = new[] { ".pdf", ".jpg", ".png" }
                .FirstOrDefault(ext => File.Exists(FileFor(c, a, id, ext)));
            if (extension is null) return Results.NotFound(new { error = "Original file is missing." });
            var result = await ExtractOcr(c, factory, FileFor(c, a, id, extension), extension, doc.Type);
            await File.WriteAllTextAsync(FileFor(c, a, id, ".ocr.json"), JsonSerializer.Serialize(result, JsonOptions));
            if (result.Status == "completed") {
                doc.State = DocumentState.ReviewRequired;
                Audit(db, a, "document.re-extracted-review-required", id);
                await db.SaveChangesAsync();
            }
            return Results.Ok(new { ocrStatus = result.Status, ocrError = result.Error });
        });

        api.MapPost("/documents/{id:guid}/decision", async (HttpContext h, TradeDb db, IConfiguration c, Guid id, ReviewInput input) =>
        {
            var a = ActorFor(h);
            if (!CanReview(a)) return Results.Forbid();
            if (string.IsNullOrWhiteSpace(input.Reason) || input.Reason.Length > 500)
                return Results.BadRequest(new { error = "Enter a short review note." });
            var doc = await db.DocumentDrafts.FirstOrDefaultAsync(d => d.TenantId == a.TenantId && d.Id == id);
            if (doc is null) return Results.NotFound();
            if (doc.State is DocumentState.Verified or DocumentState.Rejected)
                return Results.Conflict(new { error = "This document has already been reviewed." });
            doc.State = input.Accept ? DocumentState.Verified : DocumentState.Rejected;
            await File.WriteAllTextAsync(FileFor(c, a, id, ".review.json"), JsonSerializer.Serialize(
                new { actor = a.UserId, atUtc = DateTime.UtcNow, accepted = input.Accept, reason = input.Reason }));
            Audit(db, a, input.Accept ? "document.review-accepted" : "document.review-rejected", id);
            await db.SaveChangesAsync();
            // Human review verifies evidence only; no inventory or financial ledger is silently posted.
            return Results.Ok(new { doc.Id, doc.State });
        });

        api.MapGet("/collections/{id:guid}/receipt.pdf", async (HttpContext h, TradeDb db, Guid id) =>
        {
            var a = ActorFor(h);
            var payment = await db.Collections.FirstOrDefaultAsync(c => c.TenantId == a.TenantId && c.Id == id);
            if (payment is null) return Results.NotFound();
            var shop = await db.Retailers.FirstOrDefaultAsync(s => s.TenantId == a.TenantId && s.Id == payment.RetailerId);
            var lines = new[] {
                "BADRI TRADEFLOW - COLLECTION RECEIPT",
                "Receipt ID: " + payment.Id.ToString(),
                "Date: " + payment.BusinessDate.ToString("yyyy-MM-dd"),
                "Retailer: " + (shop?.Name ?? "Unknown retailer"),
                "Bill: " + (payment.LegacyBillNo ?? payment.RetailerBillId?.ToString() ?? "Unallocated"),
                "Amount: INR " + payment.Amount.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture),
                "Payment mode: " + payment.Mode,
                "Status: " + payment.State,
                payment.State == PaymentState.Cleared
                    ? "This receipt is recorded as cleared."
                    : "PENDING: collection is not yet cleared or reconciled."
            };
            return Results.File(SimplePdf(lines), "application/pdf", $"receipt-{payment.Id:N}.pdf");
        });

        api.MapPost("/ai/chat", async (HttpContext h, IConfiguration c, IHttpClientFactory factory, ChatInput input) =>
        {
            var message = input.Message?.Trim();
            if (string.IsNullOrEmpty(message) || message.Length > 600)
                return Results.BadRequest(new { error = "Enter a question of up to 600 characters." });
            var key = c["OPENAI_API_KEY"];
            if (string.IsNullOrWhiteSpace(key))
                return Results.Json(new { error = "AI assistant is not configured. Set OPENAI_API_KEY on the server." }, statusCode: 503);
            var actor = ActorFor(h);
            using var client = factory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(35);
            using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.openai.com/v1/responses");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            request.Content = JsonContent.Create(new {
                model = c["OPENAI_MODEL"] ?? "gpt-4.1-mini",
                instructions = "You are the Badri TradeFlow help assistant for Tamil Nadu small-trader staff. Answer in short, practical steps in the user's language (Tamil or English). The only supported workflows are collecting a retailer payment, checking dues, cash handover, uploading PDF/images, verifying OCR, and owner review. Never invent shop balances or claim a bank payment is verified. Never mark documents or financial records as approved. Do not request passwords, OTPs, PAN, Aadhaar or bank details. State when a feature requires owner/accounts permissions.",
                input = $"Role: {actor.Role}; preferred language: {input.Language ?? "Tamil"}. User question: {message}",
                max_output_tokens = 350,
                store = false
            });
            try {
                using var response = await client.SendAsync(request);
                var json = await response.Content.ReadAsStringAsync();
                if (!response.IsSuccessStatusCode)
                    return Results.Json(new { error = "AI service is unavailable. Try again later." }, statusCode: 502);
                using var root = JsonDocument.Parse(json);
                var texts = new List<string>();
                if (root.RootElement.TryGetProperty("output", out var output))
                    foreach (var item in output.EnumerateArray())
                        if (item.TryGetProperty("content", out var elements))
                            foreach (var part in elements.EnumerateArray())
                                if (part.TryGetProperty("type", out var t) && t.GetString() == "output_text"
                                    && part.TryGetProperty("text", out var txt)) texts.Add(txt.GetString() ?? "");
                return Results.Ok(new { answer = string.Join("\n", texts).Trim() });
            } catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
            { return Results.Json(new { error = "AI service could not be reached." }, statusCode: 502); }
        }).RequireRateLimiting("ai");
    }

    private static async Task<OcrOutput> ExtractOcr(IConfiguration cfg, IHttpClientFactory factory,
        string file, string ext, PaperDocumentType type)
    {
        var endpoint = cfg["AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT"];
        var key = cfg["AZURE_DOCUMENT_INTELLIGENCE_KEY"];
        if (string.IsNullOrWhiteSpace(endpoint) || string.IsNullOrWhiteSpace(key))
            return new("not-configured", null, null, "Set AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT and AZURE_DOCUMENT_INTELLIGENCE_KEY.");
        try
        {
            var model = type == PaperDocumentType.SupplierInvoice ? "prebuilt-invoice" : "prebuilt-read";
            var uri = endpoint.TrimEnd('/') + "/documentintelligence/documentModels/" + model + ":analyze?api-version=2024-11-30";
            var host = new Uri(endpoint).Host;
            using var client = factory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(40);
            using var post = new HttpRequestMessage(HttpMethod.Post, uri);
            post.Headers.Add("Ocp-Apim-Subscription-Key", key);
            post.Content = new ByteArrayContent(await File.ReadAllBytesAsync(file));
            post.Content.Headers.ContentType = new MediaTypeHeaderValue(ext == ".pdf" ? "application/pdf" :
                ext == ".png" ? "image/png" : "image/jpeg");
            using var submitted = await client.SendAsync(post);
            if (!submitted.IsSuccessStatusCode)
                return new("failed", null, null, "Document Intelligence rejected the file (" + (int)submitted.StatusCode + ").");
            if (!submitted.Headers.TryGetValues("Operation-Location", out var locations))
                return new("failed", null, null, "OCR service gave no operation location.");
            var url = locations.FirstOrDefault();
            if (url is null || !Uri.TryCreate(url, UriKind.Absolute, out var pollUri) ||
                pollUri.Host != host || pollUri.Scheme != "https")
                return new("failed", null, null, "OCR service returned an invalid operation URL.");
            for (var attempt = 0; attempt < 18; attempt++)
            {
                await Task.Delay(1500);
                using var get = new HttpRequestMessage(HttpMethod.Get, pollUri);
                get.Headers.Add("Ocp-Apim-Subscription-Key", key);
                using var polled = await client.SendAsync(get);
                if (!polled.IsSuccessStatusCode) break;
                using var parsed = JsonDocument.Parse(await polled.Content.ReadAsStringAsync());
                var status = parsed.RootElement.GetProperty("status").GetString();
                if (status == "succeeded")
                {
                    var r = parsed.RootElement.GetProperty("analyzeResult");
                    var text = r.TryGetProperty("content", out var cont) ? cont.GetString() : "";
                    JsonElement? fields = null;
                    if (r.TryGetProperty("documents", out var docs) && docs.ValueKind == JsonValueKind.Array &&
                        docs.GetArrayLength() > 0 && docs[0].TryGetProperty("fields", out var f))
                        fields = f.Clone();
                    return new("completed", text, fields, null);
                }
                if (status == "failed") return new("failed", null, null, "OCR service could not extract this file.");
            }
            return new("pending-retry", null, null, "Extraction timed out; original PDF is saved for review.");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or UriFormatException)
        { return new("failed", null, null, "OCR service call failed; original PDF remains saved."); }
    }

    private static byte[] SimplePdf(IEnumerable<string> lines)
    {
        static string Escape(string value)
        {
            var ascii = new string(value.Select(c => c >= 32 && c <= 126 ? c : '?').ToArray());
            return ascii.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");
        }
        var content = new StringBuilder("BT /F1 14 Tf 50 780 Td 20 TL\n");
        foreach (var line in lines) content.Append('(').Append(Escape(line)).Append(") Tj T*\n");
        content.Append("ET\n");
        var stream = content.ToString();
        using var buffer = new MemoryStream();
        using var writer = new StreamWriter(buffer, Encoding.ASCII, bufferSize: 1024, leaveOpen: true);
        var offsets = new List<long> { 0 };
        writer.Write("%PDF-1.4\n"); writer.Flush();
        void Obj(int number, string value) {
            offsets.Add(buffer.Position); writer.Write(number + " 0 obj\n" + value + "\nendobj\n"); writer.Flush();
        }
        Obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
        Obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
        Obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>");
        Obj(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
        Obj(5, "<< /Length " + Encoding.ASCII.GetByteCount(stream) + " >>\nstream\n" + stream + "endstream");
        var xref = buffer.Position;
        writer.Write("xref\n0 6\n0000000000 65535 f \n");
        foreach (var offset in offsets.Skip(1)) writer.Write(offset.ToString("0000000000") + " 00000 n \n");
        writer.Write("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF");
        writer.Flush();
        return buffer.ToArray();
    }
}
