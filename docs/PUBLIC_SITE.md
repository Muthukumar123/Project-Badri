# Public marketing site (`site/`)

A static, information-only site for Badri TradeFlow. It is a **separate ASP.NET Core 10 project** from the dev-only API in `src/TradeFlow.Api`, so publishing it exposes no API, database, authentication or customer data.

Target: Azure App Service `Badri-Public` (Linux, `DOTNETCORE|10.0`, Free tier, South India, HTTPS-only).

## Run locally
```bash
cd site
dotnet run --urls http://localhost:5100
```

## Publish to Azure
Requires the .NET 10 SDK and Azure CLI (`az login` first).
```bash
cd site
dotnet publish -c Release -o ./publish
cd publish && zip -r ../site.zip . && cd ..
az webapp deploy --resource-group badritradersPOC --name Badri-Public --src-path site.zip --type zip
```
The site is then served at the app's default `*.azurewebsites.net` hostname. Check `/health` returns `{"status":"ok"}`.

## Notes
- Free tier has `alwaysOn` off, so the first request after idle is slow. Move the plan to Basic (B1) for a faster demo site or a custom domain with a managed certificate.
- To use your own domain, add a CNAME plus the `asuid` TXT record from the App Service **Custom domains** page, then bind a managed certificate.
- No contact form or analytics is included. Add a contact route (for example a `mailto:` link or an external form) once you decide which address to publish.
- Do **not** deploy `src/TradeFlow.Api` to this app. See `docs/DEPLOYMENT.md` for the gate before any public use of the real application.
