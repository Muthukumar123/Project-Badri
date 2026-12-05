import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { setup, login, provisionTenant } from "./helpers.js";
import { todayIST } from "../src/db.js";

const password = "PilotTest9Zq";
async function fixture(t: TestContext) {
  const { db, app, dataDir } = await setup();
  t.after(async () => { await app.close(); db.close(); rmSync(dataDir, { recursive:true, force:true }); });
  const a = provisionTenant(db, {name:"Assistant A",ownerPhone:"9000000101",ownerName:"Owner A",ownerLoginId:"owner",password});
  const b = provisionTenant(db, {name:"Assistant B",ownerPhone:"9000000102",ownerName:"Owner B",ownerLoginId:"owner",password});
  const owner = await login(app,"owner",password,"Assistant A");
  const other = await login(app,"owner",password,"Assistant B");
  return {db,app,a,b,owner,other};
}

test("assistant fixed tasks remain local, including all original report categories", async t => {
  const {owner} = await fixture(t);
  const external = t.mock.method(globalThis,"fetch",async () => { throw new Error("Unexpected external request"); });
  for (const question of ["orders","dues","expiry","handover","sales","overdue_shops"]) {
    const r = await owner.post("/api/assistant",{question,lang:"ta"});
    assert.equal(r.status,200,JSON.stringify(r.body));
    assert.equal(r.body.supported,true);
    assert.equal(r.body.choice,question);
    assert.equal(r.body.value,0);
    assert.equal(r.body.usedAI,false);
  }
  assert.equal(external.mock.callCount(),0);
});

test("assistant counts only the correct tenant and payment statuses", async t => {
  const {db,a,b,owner,other} = await fixture(t);
  const today=todayIST(), now=new Date().toISOString();
  for(const [suffix,tenant] of [["a",a],["b",b]] as const) {
    db.prepare("INSERT INTO retailer(id,tenant_id,code,name) VALUES (?,?,?,?)").run("shop-"+suffix,tenant.tenantId,"S1","Shop");
    const insert=db.prepare("INSERT INTO receipt(id,tenant_id,retailer_id,collected_by,business_date,captured_at,amount_paise,mode,status,client_op_id,cleared_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
    const factor=suffix==="a"?1:10;
    for(const [id,amount,mode,status] of [["cleared",12345,"Cash","Cleared"],["upi",5000,"Upi","Captured"],["cash",700,"Cash","InHandover"],["failed",999,"Upi","Failed"]] as const) {
      insert.run(suffix+id,tenant.tenantId,"shop-"+suffix,tenant.ownerId,today,now,amount*factor,mode,status,suffix+id,status==="Cleared"?now:null);
    }
  }
  for(const [client,factor] of [[owner,1],[other,10]] as const) {
    for(const [question,value,unit] of [["collections",12345*factor,"paise"],["pending_collections",5700*factor,"paise"],["upi_pending",1,"count"]] as const) {
      const r=await client.post("/api/assistant",{question,lang:"en"});
      assert.equal(r.status,200,JSON.stringify(r.body));
      assert.equal(r.body.value,value,question);
      assert.equal(r.body.unit,unit);
    }
  }
});

test("assistant denies unauthenticated and route-only staff; validates input", async t => {
  const {app,owner} = await fixture(t);
  const guest=await app.inject({method:"POST",url:"/api/assistant",payload:{question:"sales",lang:"en"}});
  assert.equal(guest.statusCode,401);
  const staff=await owner.post("/api/users",{user_id:"fielduser",phone:"9000000199",display_name:"Delivery user",roles:["Delivery"]});
  assert.equal(staff.status,201,JSON.stringify(staff.body));
  const field=await login(app,"fielduser",staff.body.temporary_password,"Assistant A");
  assert.equal((await field.post("/api/assistant",{question:"sales",lang:"en"})).status,403);
  assert.equal((await owner.post("/api/assistant",{question:"",lang:"en"})).status,400);
  assert.equal((await owner.post("/api/assistant",{question:"sales",lang:"xx"})).status,400);
});

test("assistant requires per-question consent and safely handles classifier failures", async t => {
  const {owner} = await fixture(t);
  const keys=["AZURE_OPENAI_ENABLED","AZURE_OPENAI_ENDPOINT","AZURE_OPENAI_API_KEY","AZURE_OPENAI_DEPLOYMENT"] as const;
  const previous=keys.map(k=>process.env[k]);
  t.after(()=>keys.forEach((k,i)=>{const v=previous[i];if(v===undefined)delete process.env[k];else process.env[k]=v;}));
  process.env.AZURE_OPENAI_ENABLED="true";
  process.env.AZURE_OPENAI_ENDPOINT="not-a-url";
  process.env.AZURE_OPENAI_API_KEY="test-only";
  process.env.AZURE_OPENAI_DEPLOYMENT="test-model";
  let reply="unsupported";
  const external=t.mock.method(globalThis,"fetch",async () => new Response(reply==="malformed"?"not json":JSON.stringify({choices:[{message:{content:reply}}]}),{status:200}));
  const ask=(allowExternal:boolean)=>owner.post("/api/assistant",{question:"How much is overdue?",lang:"en",allowExternal});
  const local=await ask(false);
  assert.equal(local.status,200);assert.equal(local.body.supported,false);assert.equal(external.mock.callCount(),0);
  const invalid=await ask(true);
  assert.equal(invalid.status,503);assert.equal(invalid.body.error,"ai_config");assert.equal(external.mock.callCount(),0);
  process.env.AZURE_OPENAI_ENDPOINT="https://test-resource.openai.azure.com";
  reply="malformed";
  const failed=await ask(true);
  assert.equal(failed.status,503);assert.equal(failed.body.error,"ai_unavailable");
  reply="unsupported";
  const unsupported=await ask(true);
  assert.equal(unsupported.status,200);assert.equal(unsupported.body.supported,false);
  reply="dues";
  const success=await ask(true);
  assert.equal(success.status,200);assert.equal(success.body.usedAI,true);assert.equal(success.body.choice,"dues");
});
