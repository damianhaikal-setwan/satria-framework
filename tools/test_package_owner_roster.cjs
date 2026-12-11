'use strict';
// Exercise the actual read-only bridge helper against a simulated authenticated roster.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../frontend/refactor/js/05-cloud-sync.js'),'utf8');
const start=src.indexOf('  window.SATRIA_PACKAGE_OPERATORS=');
const end=src.indexOf('  // Stage 5B:',start);
assert(start>=0&&end>start);
const org='org1';
const row=(id,over={})=>({id,display_name:id,role:'operator',active:true,opd_ids:['o1'],year_ids:[2026],...over});
let epoch=1,member={role:'admin'},calls=0,mode='ok';
const rows=[row('valid'),row('other-opd',{opd_ids:['o2']}),row('other-year',{year_ids:[2025]}),row('inactive',{active:false}),row('viewer',{role:'viewer'}),...Array.from({length:45},(_,i)=>row('skip'+i,{active:false})),row('second-page')];
const client={functions:{invoke:async(name,{body})=>{assert.equal(name,'admin-list-users');assert.equal(body.organization_id,org);calls++;if(mode==='session')epoch++;return {data:{ok:true,organization_id:mode==='wrong-org'?'other':org,page:body.page,total:rows.length,users:rows.slice((body.page-1)*50,body.page*50)}};}}};
const context={window:{},captureSession:()=>({epoch,member,client,orgId:org}),sameSession:t=>t.epoch===epoch&&t.member===member,cloudStateReady:true};
vm.runInNewContext(src.slice(start,end),context);
(async()=>{const get=context.window.SATRIA_PACKAGE_OPERATORS;const result=await get('o1',2026);assert.equal(JSON.stringify(result.map(u=>u.id)),JSON.stringify(['auth-second-page','auth-valid']));assert.equal(calls,2);member={role:'operator'};await assert.rejects(get('o1',2026),/Admin/);assert.equal(calls,2);member={role:'admin'};mode='wrong-org';await assert.rejects(get('o1',2026),/tidak dapat dimuat/);mode='session';await assert.rejects(get('o1',2026),/Sesi Admin berubah/);console.log('PASS roster scope, pagination, authorization, organization and session checks');})().catch(e=>{console.error(e);process.exitCode=1;});
