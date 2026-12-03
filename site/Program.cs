// Public marketing site for Badri TradeFlow.
// Static content only: no API, no database, no authentication, no customer data.
// The dev-only TradeFlow.Api in ../src is deliberately NOT part of this project.
var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

app.UseHttpsRedirection();

app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h["X-Content-Type-Options"] = "nosniff";
    h["X-Frame-Options"] = "DENY";
    h["Referrer-Policy"] = "no-referrer";
    h["Content-Security-Policy"] =
        "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
    await next();
});

app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/health", () => Results.Ok(new { status = "ok", site = "badri-public" }));

// Unknown paths fall back to the home page (single-page site).
app.MapFallbackToFile("index.html");

app.Run();
