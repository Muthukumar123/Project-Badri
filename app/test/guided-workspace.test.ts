import test from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { setup, login, provisionTenant } from "./helpers.js";

test("retailer detail and write operations enforce tenant and assigned route", async t => {
  const {db,app,dataDir}=await setup();
  t.after(async()=>{await app.close();db.close();rmSync(dataDir,{recursive:true,force:true});});
  const password="RouteTest9Zq";
  const a=provisionTenant(db,{name:"Route A",ownerPhone:"9000000111",ownerName:"Owner A",ownerLoginId:"owner",password});
  provisionTenant(db,{name:"Route B",ownerPhone:"9000000112",ownerName:"Owner B",ownerLoginId:"owner",password});
  const owner=await login(app,"owner",password,"Route A");
  const other=await login(app,"owner",password,"Route B");
  const beat=async(code:string)=>{const r=await owner.post("/api/beats",{code,name:code});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.id as string;};
  const first=await beat("R1"),second=await beat("R2");
  const create=async(code:string,beat_id:string)=>{const r=await owner.post("/api/retailers",{code,name:code,beat_id});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.id as string;};
  const ownShop=await create("S1",first),offRoute=await create("S2",second);
  const staff=await owner.post("/api/users",{user_id:"fielduser",phone:"9000000113",display_name:"Delivery user",roles:["Delivery"],beat_ids:[first]});
  assert.equal(staff.status,201,JSON.stringify(staff.body));
  const field=await login(app,"fielduser",staff.body.temporary_password,"Route A");
  assert.equal((await field.getRaw("/api/retailers/"+ownShop)).status,200);
  assert.equal((await field.getRaw("/api/retailers/"+offRoute)).status,403);
  assert.equal((await other.getRaw("/api/retailers/"+ownShop)).status,404);
  assert.equal((await other.patch("/api/retailers/"+ownShop,{name:"Invalid"})).status,404);
  // Even if an administrator grants retailer.write to a route-scoped role, it must stay route-scoped.
  db.prepare("INSERT INTO role_permission(tenant_id,role,permission_code,allowed) VALUES (?,'Delivery','retailer.write',1)").run(a.tenantId);
  assert.equal((await field.patch("/api/retailers/"+ownShop,{name:"Updated"})).status,200);
  assert.equal((await field.patch("/api/retailers/"+offRoute,{name:"Invalid"})).status,403);
  assert.equal((await field.patch("/api/retailers/"+ownShop,{beat_id:second})).status,403);
  assert.equal((await field.post("/api/retailers",{code:"S3",name:"Invalid",beat_id:second})).status,403);
  assert.equal((await field.post("/api/retailers",{code:"S4",name:"Allowed",beat_id:first})).status,201);
  assert.equal((await field.put("/api/business",{legal_name:"Invalid"})).status,403);
  assert.equal((await field.put("/api/users/"+staff.body.id+"/profile",{display_name:"Invalid"})).status,403);
  assert.equal((await field.post("/api/me/tour")).status,200);
  assert.equal((await field.get("/api/me")).user.tour_seen,1);
  assert.equal((await owner.get("/api/me")).user.tour_seen,0);
});
