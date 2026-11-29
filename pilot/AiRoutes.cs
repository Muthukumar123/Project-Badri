using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using Badri.Pilot;
using Microsoft.AspNetCore.RateLimiting;

namespace Badri.Pilot;

// Real provider integrations; nothing simulated or hard-coded as OCR/AI output.
// Every OCR line stays in an editable review queue and NEVER posts financial records.
public static class AiRoutes
{
    private sealed record Ask(string Message);
    private sealed record OcrConsent(bool ConfirmExternalProcessing);
    private sealed record VerifyLine(string CorrectedText);
    private sealed record OcrLine(int Page, int Position, string Text, string Source);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static void Register(WebApplication app, RouteGroupBuilder api)
    {
        app.MapGet("/portal", () => Results.Redirect("/portal/"));
        app.MapGet("/api/public/capabilities", (IConfiguration cfg) => Results.Ok(new {
            ai = !string.IsNullOrWhiteSpace(cfg["OPENAI_API_KEY"]) && !string.IsNullOrWhiteSpace(cfg["OPENAI_MODEL"]),
            ocr = !string.IsNullOrWhiteSpace(cfg["DOCUMENT_INTELLIGENCE_ENDPOINT"]) && !string.IsNullOrWhiteSpace(cfg["DOCUMENT_INTELLIGENCE_KEY"]),
            accountingDatabase = "XML pilot; Azure SQL migration not yet authorized",
            note = "No AI result is generated locally. Provider service is required. Human checks all OCR before posting."
        }));

        app.MapPost("/api/public/assistant",
            async Task<IResult> (Ask request, IConfiguration configuration, IHttpClientFactory clients, CancellationToken ct) =>
                await AskAssistant(request, "Visitor", configuration, clients, ct))
            .RequireRateLimiting("assistant-public");
        api.MapPost("/assistant",
            async Task<IResult> (Ask request, HttpContext context, IConfiguration configuration, IHttpClientFactory clients, CancellationToken ct) =>
                await AskAssistant(request, context.User.FindFirst(ClaimTypes.Role)?.Value ?? "Employee",
                    configuration, clients, ct))
            .RequireRateLimiting("assistant-portal");

        api.MapGet("/documents/{id}/ocr",
            async Task<IResult> (string id, HttpContext context, PilotStore store) =>
            {
                if (!context.User.IsInRole("Owner")) return Results.Forbid();
                return Results.Ok(await store.Read(d => {
                    var item = PilotStore.ById(d.Root!.Element("documents")!, id);
                    if (item is null) return new { exists = false, status = "Not found", lines = new object[0] };
                    var scan = item.Element("ocr");
                    return new {
                        exists = true,
                        status = PilotStore.Attr(item,"ocrStatus") is string st && st.Length>0 ? st : "Not scanned",
                        model = PilotStore.Attr(item,"ocrModel"),
                        lines = scan?.Elements("line").Select(x => new {
                            id = PilotStore.Attr(x,"id"),
                            page = PilotStore.Attr(x,"page"),
                            row = PilotStore.Attr(x,"row"),
                            source = PilotStore.Attr(x,"source"),
                            original = PilotStore.Attr(x,"original"),
                            corrected = PilotStore.Attr(x,"corrected"),
                            reviewStatus = PilotStore.Attr(x,"reviewStatus")
                        }).Cast<object>().ToArray() ?? Array.Empty<object>()
                    };
                }));
            });

        api.MapPost("/documents/{id}/ocr",
            async Task<IResult> (string id, OcrConsent request, HttpContext context,
                PilotStore store, IConfiguration config, IWebHostEnvironment env,
                IHttpClientFactory clients, CancellationToken ct) =>
            {
                if (!context.User.IsInRole("Owner")) return Results.Forbid();
                if (!request.ConfirmExternalProcessing)
                    return Results.BadRequest(new {error="Confirm that this document may be sent to the configured OCR service."});
                var endpoint = config["DOCUMENT_INTELLIGENCE_ENDPOINT"]?.TrimEnd('/');
                var key = config["DOCUMENT_INTELLIGENCE_KEY"];
                if (string.IsNullOrEmpty(endpoint) || string.IsNullOrEmpty(key))
                    return Results.Json(new {error="Real OCR is not configured. Set DOCUMENT_INTELLIGENCE_ENDPOINT and DOCUMENT_INTELLIGENCE_KEY in Azure App Service."},statusCode:503);
                if (!Uri.TryCreate(endpoint,UriKind.Absolute,out var endpointUri) || endpointUri.Scheme!="https")
                    return Results.Problem(statusCode:503,title="OCR endpoint must use HTTPS");

                var fileInfo = await store.Read(d => {
                    var doc = PilotStore.ById(d.Root!.Element("documents")!,id);
                    return new {found=doc is not null,path=PilotStore.Attr(doc,"path"),
                        previous=PilotStore.Attr(doc,"ocrStatus")};
                });
                if (!fileInfo.found) return Results.NotFound();
                if (string.IsNullOrEmpty(fileInfo.path) || Path.GetFileName(fileInfo.path)!=fileInfo.path)
                    return Results.BadRequest(new {error="Upload a real PDF or photo before OCR; reference samples cannot be scanned."});
                if (fileInfo.previous is "Needs manual review" or "Verified")
                    return Results.Conflict(new {error="This document was already scanned. Review saved lines to avoid duplicate OCR costs."});
                var dataDir=Path.GetDirectoryName(Path.GetFullPath(config["BADRI_XML_PATH"] ??
                    Path.Combine(env.ContentRootPath,"pilot-data.xml")))!;
                var filename=Path.Combine(dataDir,"uploads",fileInfo.path);
                if (!File.Exists(filename)) return Results.NotFound();
                var info = new FileInfo(filename);
                if(info.Length<=0 || info.Length>10*1024*1024)
                    return Results.BadRequest(new {error="File must be 1 byte to 10 MB."});
                var mime=filename.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase)?"application/pdf":
                    filename.EndsWith(".png",StringComparison.OrdinalIgnoreCase)?"image/png":
                    filename.EndsWith(".jpg",StringComparison.OrdinalIgnoreCase)||
                    filename.EndsWith(".jpeg",StringComparison.OrdinalIgnoreCase)?"image/jpeg":"";
                if(mime=="") return Results.BadRequest(new {error="Only PDF, PNG or JPEG files are supported."});

                // prebuilt-layout returns line/page + table structure. Handwritten Tamil
                // is not a guaranteed supported language; ambiguous digits require review.
                using var start = new HttpRequestMessage(HttpMethod.Post,
                    endpoint+"/documentintelligence/documentModels/prebuilt-layout:analyze?api-version=2024-11-30");
                start.Headers.TryAddWithoutValidation("Ocp-Apim-Subscription-Key",key);
                start.Content=new ByteArrayContent(await File.ReadAllBytesAsync(filename,ct));
                start.Content.Headers.ContentType=new MediaTypeHeaderValue(mime);
                var client=clients.CreateClient("badri-ai");
                HttpResponseMessage response;
                try {response=await client.SendAsync(start,ct);}
                catch(HttpRequestException) {
                    return Results.Problem(statusCode:502,title="Document reader unavailable. No financial record changed.");
                }
                using(response)
                {
                    if(response.StatusCode!=HttpStatusCode.Accepted)
                        return Results.Problem(statusCode:502,title="Document reader rejected the file. Check Azure service configuration.");
                    if(!response.Headers.TryGetValues("Operation-Location",out var values))
                        return Results.Problem(statusCode:502,title="OCR provider did not return an operation ID.");
                    var resultUrl=values.FirstOrDefault();
                    if(!Uri.TryCreate(resultUrl,UriKind.Absolute,out var u) || u.Scheme!="https" ||
                       !string.Equals(u.Host,endpointUri.Host,StringComparison.OrdinalIgnoreCase))
                        return Results.Problem(statusCode:502,title="OCR service returned an unexpected result address.");
                    for(var attempt=0;attempt<30;attempt++)
                    {
                        await Task.Delay(TimeSpan.FromSeconds(2),ct);
                        using var poll=new HttpRequestMessage(HttpMethod.Get,u);
                        poll.Headers.TryAddWithoutValidation("Ocp-Apim-Subscription-Key",key);
                        using var result=await client.SendAsync(poll,ct);
                        if (!result.IsSuccessStatusCode)
                            return Results.Problem(statusCode:502,title="OCR result retrieval failed.");
                        using var payload=JsonDocument.Parse(await result.Content.ReadAsStringAsync(ct));
                        var root=payload.RootElement;
                        var status=root.TryGetProperty("status",out var state)?state.GetString():"";
                        if(status is "running" or "notStarted")continue;
                        if(status!="succeeded")
                            return Results.Problem(statusCode:422,title="OCR could not read this source image. Enter or re-upload a clearer photo.");
                        if(!root.TryGetProperty("analyzeResult",out var analysis) ||
                           !analysis.TryGetProperty("pages",out var pages))
                            return Results.Problem(statusCode:422,title="OCR returned no readable pages.");
                        var extracted=new List<OcrLine>();
                        foreach(var page in pages.EnumerateArray())
                        {
                            var number=page.TryGetProperty("pageNumber",out var numberNode)?numberNode.GetInt32():1;
                            if(!page.TryGetProperty("lines",out var lines) ||
                               lines.ValueKind!=JsonValueKind.Array)continue;
                            int row=0;
                            foreach(var line in lines.EnumerateArray())
                            {
                                var text=line.TryGetProperty("content",out var content)?content.GetString()?.Trim():"";
                                if(!string.IsNullOrEmpty(text))
                                    extracted.Add(new OcrLine(number,++row,text.Length>700?text[..700]:text,"page-line"));
                                if(extracted.Count>=1200)break;
                            }
                            if(extracted.Count>=1200)break;
                        }
                        if(extracted.Count==0)
                            return Results.Problem(statusCode:422,title="The OCR provider detected no readable text.");
                        await store.Write(context.User.Identity?.Name??"Owner","document.ocr.real-provider",d=>{
                            var doc=PilotStore.ById(d.Root!.Element("documents")!,id)
                                ??throw new InvalidOperationException("Document changed during OCR.");
                            if(doc.Element("ocr")!=null)
                                throw new InvalidOperationException("OCR already saved; duplicate provider response ignored.");
                            doc.SetAttributeValue("ocrStatus","Needs manual review");
                            doc.SetAttributeValue("ocrModel","Azure Document Intelligence prebuilt-layout 2024-11-30");
                            doc.SetAttributeValue("ocrAt",DateTime.UtcNow.ToString("O"));
                            var lines=new XElement("ocr");
                            foreach(var line in extracted)
                                lines.Add(PilotStore.Obj("line",
                                    ("id",PilotStore.Id()),("page",line.Page),
                                    ("row",line.Position),("original",line.Text),
                                    ("source",line.Source),("reviewStatus","NeedsReview")));
                            doc.Add(lines);
                            return true;
                        });
                        return Results.Ok(new {status="Needs manual review",lines=extracted.Count,
                            note="Provider OCR stored. No bill, payment, stock or balance was created. Check each amount against the original."});
                    }
                    return Results.Problem(statusCode:504,title="OCR provider is still processing. Retry later; no financial data was changed.");
                }
            }).RequireRateLimiting("ocr");

        api.MapPost("/documents/{id}/ocr-lines/{lineId}/verify",
            async Task<IResult> (string id,string lineId, VerifyLine request,HttpContext context,PilotStore store) =>
            {
                if(!context.User.IsInRole("Owner")) return Results.Forbid();
                var corrected=request.CorrectedText?.Trim();
                if(string.IsNullOrEmpty(corrected)||corrected.Length>700)
                    return Results.BadRequest(new{error="Enter the checked text from the original (max 700 characters)."});
                try {
                    var count=await store.Write(context.User.Identity?.Name??"Owner","document.ocr.line-verified",d=>{
                        var doc=PilotStore.ById(d.Root!.Element("documents")!,id)
                            ??throw new InvalidOperationException("Document not found.");
                        var line=doc.Element("ocr")?.Elements("line")
                            .FirstOrDefault(x=>PilotStore.Attr(x,"id")==lineId)
                            ??throw new InvalidOperationException("OCR line not found.");
                        line.SetAttributeValue("corrected",corrected);
                        line.SetAttributeValue("reviewStatus","Verified");
                        line.SetAttributeValue("reviewedBy",context.User.Identity?.Name??"Owner");
                        line.SetAttributeValue("reviewedAt",DateTime.UtcNow.ToString("O"));
                        var all=doc.Element("ocr")!.Elements("line").ToList();
                        if(all.All(x=>PilotStore.Attr(x,"reviewStatus")=="Verified"))
                        {
                            doc.SetAttributeValue("ocrStatus","Verified");
                            doc.SetAttributeValue("status","Verified - staging only");
                        }
                        return all.Count(x=>PilotStore.Attr(x,"reviewStatus")!="Verified");
                    });
                    return Results.Ok(new {verified=true,remainingLines=count,
                        status=count==0?"Source text checked; staging only":"Continue checking source against image",
                        postedToLedger=false});
                }
                catch(InvalidOperationException ex){return Results.BadRequest(new{error=ex.Message});}
            });
    }

    private static async Task<IResult> AskAssistant(Ask request,string role,IConfiguration config,
        IHttpClientFactory clients,CancellationToken ct)
    {
        var question=request.Message?.Trim();
        if(string.IsNullOrEmpty(question)||question.Length>750)
            return Results.BadRequest(new {error="Ask a short question (up to 750 characters)."});
        var key=config["OPENAI_API_KEY"];
        var model=config["OPENAI_MODEL"];
        if(string.IsNullOrWhiteSpace(key)||string.IsNullOrWhiteSpace(model))
            return Results.Json(new {error="The AI helper is not configured yet. Ask the owner to set OPENAI_API_KEY and OPENAI_MODEL in Azure App Settings."},statusCode:503);
        const string guidance =
            "You are Badri TradeFlow's Tamil-first task helper for less technically educated " +
            "FMCG traders in Dharmapuri. Help with navigation and daily work in Tamil or simple English. " +
            "Three roles: Owner (Today, Orders, Stock, Accounts, More); Salesperson (My day, " +
            "Take orders, Deliver, Collections, Cash handover); Retailer (My shop, Place order, Deliveries). " +
            "Do not invent prices, shop balances, bank confirmation, GST compliance or automatic OCR. " +
            "No access to account databases, bills, source documents or live data. Never claim that a " +
            "payment is settled unless the user verifies it in the application. Cash must be approved " +
            "by owner; UPI must be checked against bank records. OCR needs manual source comparison. " +
            "Never ask for passwords, keys, IDs or customer financial records. Answer in at most 5 short " +
            "sentences, including simple tap-by-tap directions. If user uses Tamil, answer in Tamil. ";
        try {
            var client=clients.CreateClient("badri-ai");
            using var message=new HttpRequestMessage(HttpMethod.Post,"https://api.openai.com/v1/responses");
            message.Headers.Authorization=new AuthenticationHeaderValue("Bearer",key);
            message.Content=new StringContent(JsonSerializer.Serialize(new {
                model,
                instructions=guidance+" User role: "+role,
                input=question,
                max_output_tokens=350,
                store=false
            },JsonOptions),Encoding.UTF8,"application/json");
            using var reply=await client.SendAsync(message,ct);
            if(!reply.IsSuccessStatusCode)
                return Results.Problem(statusCode:502,title="AI provider did not respond successfully. No response was invented.");
            using var doc=JsonDocument.Parse(await reply.Content.ReadAsStringAsync(ct));
            var answer=new StringBuilder();
            if(doc.RootElement.TryGetProperty("output",out var outputs) &&
               outputs.ValueKind==JsonValueKind.Array)
            {
                foreach(var output in outputs.EnumerateArray())
                {
                    if(!output.TryGetProperty("content",out var contents) ||
                       contents.ValueKind!=JsonValueKind.Array)continue;
                    foreach(var part in contents.EnumerateArray())
                    {
                        if(part.TryGetProperty("type",out var kind)&&kind.GetString()=="output_text" &&
                           part.TryGetProperty("text",out var body))
                            answer.AppendLine(body.GetString());
                    }
                }
            }
            if(answer.Length==0)
                return Results.Problem(statusCode:502,title="AI provider returned no readable answer.");
            return Results.Ok(new {answer=answer.ToString().Trim(),source="OpenAI",canPerformTransactions=false});
        }
        catch(HttpRequestException) {
            return Results.Problem(statusCode:502,title="AI service is unreachable. No response was invented.");
        }
    }
}