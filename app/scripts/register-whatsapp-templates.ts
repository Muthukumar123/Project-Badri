#!/usr/bin/env npx tsx
/**
 * Register all Naanayam WhatsApp message templates with Meta Business API.
 *
 * Usage:
 *   WHATSAPP_TOKEN=<token> WABA_ID=<waba_id> npx tsx scripts/register-whatsapp-templates.ts
 *
 * - WHATSAPP_TOKEN: System User permanent access token with whatsapp_business_management permission
 * - WABA_ID: WhatsApp Business Account ID (from Meta Business Suite → WhatsApp accounts)
 *
 * The script reads the bilingual templates from notify.ts and registers each one
 * via POST https://graph.facebook.com/v21.0/{WABA_ID}/message_templates
 *
 * Already-registered templates (HTTP 400 with code 2388093) are skipped.
 */

import { templatesForMeta } from "../src/notify.js";

const TOKEN = process.env.WHATSAPP_TOKEN;
const WABA_ID = process.env.WABA_ID;
const API_VERSION = process.env.WHATSAPP_API_VERSION ?? "v21.0";

if (!TOKEN || !WABA_ID) {
  console.error("Usage: WHATSAPP_TOKEN=<token> WABA_ID=<waba_id> npx tsx scripts/register-whatsapp-templates.ts");
  process.exit(1);
}

const url = `https://graph.facebook.com/${API_VERSION}/${WABA_ID}/message_templates`;

const templates = templatesForMeta();
console.log(`Registering ${templates.length} templates with WABA ${WABA_ID}…\n`);

let ok = 0, skipped = 0, failed = 0;

for (const tpl of templates) {
  const body = JSON.stringify({
    name: tpl.name,
    language: tpl.language,
    category: tpl.category,
    components: [
      {
        type: "BODY",
        text: tpl.body,
        example: tpl.example.length ? { body_text: [tpl.example] } : undefined,
      },
    ],
  });

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
      body,
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();

    if (res.ok) {
      console.log(`  ✅ ${tpl.name} (${tpl.language}) → id ${data.id}`);
      ok++;
    } else if (data.error?.code === 2388093 || data.error?.message?.includes("already exists")) {
      console.log(`  ⏭  ${tpl.name} (${tpl.language}) — already registered`);
      skipped++;
    } else {
      console.error(`  ❌ ${tpl.name} (${tpl.language}) — ${data.error?.message ?? JSON.stringify(data)}`);
      failed++;
    }
  } catch (err: any) {
    console.error(`  ❌ ${tpl.name} (${tpl.language}) — ${err.message}`);
    failed++;
  }
}

console.log(`\nDone. ${ok} registered, ${skipped} already existed, ${failed} failed.`);
if (failed) process.exit(1);
