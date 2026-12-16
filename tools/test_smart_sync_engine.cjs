'use strict';
/* Behavioral simulation using the actual production bridge and pure delta module.
 * Supabase, IndexedDB, network and timers are deterministic test doubles. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const delta=require('../frontend/satria-cloud-delta.js'),scope=require('../frontend/satria-cloud-scope.js');
const source=fs.readFileSync(path.join(root,'frontend/refactor/js/05-cloud-sync.js'),'utf8');
const section=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i,a);return source.slice(i,j)};
const clone=delta.cloneJson;
const base=()=>({rupBank:[{id:'r1',opd:'o1',tahun:2026},{id:'r2',opd:'o1',tahun:2026}],paket:[{id:'p1',opd:'o1',tahun:2026,nama:'A'},{id:'p2',opd:'o1',tahun:2026,nama:'B'}],opd:[{id:'o1'},{id:'o2'}],unit:[],pejabat:[],penyedia:[],akun:[],kode:[],pemda:{},meta:{},penomoran:{},tahun:[2026]});
const inventory=p=>Object.fromEntries(delta.ARRAY_DELTAS.map(c=>[c,(p[c]||[]).map(r=>delta.rowKey(c,r))]));
const settings=p=>Object.fromEntries(delta.SETTING_DELTAS.map(c=>[c,p[c]]));
function serverFixture(initial=base(),assigned=null){
  let payload=clone(initial),version=1,history=new Map([[1,clone(payload)]]),lost=false;
  const calls=[];
  function commit(changes){payload=delta.applyDeltaToPayload(payload,changes);version++;history.set(version,clone(payload));}
  const client={rpc:async(name,args)=>{
    calls.push({name,args:clone(args)});
    if(name==='satria_apply_state_delta'){
      if(args.p_expected_version!==version)return {data:null,error:{code:'40001',message:'Version conflict'}};
      commit(args.p_changes);
      if(lost){lost=false;return {data:null,error:{message:'Failed to fetch'}}}
      return {data:{version},error:null};
    }
    if(name==='satria_get_incremental_records'){
      const old=history.get(args.p_since);
      if(!old)return {data:{mode:'full',version,scope:assigned,payload:clone(payload)},error:null};
      if(args.p_since===version)return {data:{mode:'unchanged',version,scope:assigned},error:null};
      return {data:{mode:'records',version,scope:assigned,inventory:inventory(payload),settings:settings(payload),changes:delta.makeDelta(old,payload).filter(c=>c.op==='upsert')},error:null};
    }
    throw Error('Unexpected RPC '+name);
  },from:table=>({select:()=>({eq:()=>({maybeSingle:async()=>{calls.push({name:table});return {data:table==='satria_sync_events'?{version}:{version,payload:clone(payload)},error:null}}})})})};
  return {client,calls,commit,get payload(){return clone(payload)},get version(){return version},loseNext:()=>{lost=true}};
}
function environment(server,{id='alice',tab='tab-one',storage=new Map(),role='admin',assigned=null,initial=null}={}){
  const notices=[],timers=new Map();let timer=0,now=1000000;
  const db={kv:{get:async k=>clone(storage.get(k)),put:async r=>{storage.set(r.k,clone(r))},delete:async k=>{storage.delete(k)}},transaction:async(_,__,fn)=>fn()};
  const env={
    window:{SATRIA_CLOUD_DELTA:delta,SATRIA_CLOUD_SCOPE:scope,SATRIA_CLOUD_CONFIGURED:true},
    S:{...(initial||server.payload),ui:{opd:'all',tahun:2026,pid:null},dirty:false,users:[],log:[],sampah:[]},
    sessionStorage:{getItem:()=>tab,setItem:()=>{}},crypto:{randomUUID},DB:db,
    navigator:{onLine:true},document:{hidden:false,activeElement:null},
    status:(...v)=>notices.push(v),syncIndicator:(...v)=>notices.push(v),showError:e=>notices.push([String(e?.message||e),'error']),friendlyError:e=>String(e?.message||e),
    clearCloudTrash:()=>{},route:()=>{},setButtons:()=>{},applyUserLock:()=>{},roleName:r=>r,accountName:()=>id,
    resetCloudScopedView:()=>{env.S={ui:{},paket:[],opd:[],rupBank:[],dirty:false}},
    setTimeout:(fn,delay)=>{timers.set(++timer,{fn,delay});return timer},clearTimeout:k=>timers.delete(k),
    setInterval:()=>++timer,clearInterval:()=>{},console,Date:class extends Date{static now(){return now}},
    confirm:()=>true,toast:()=>{},
    fixtureClient:server.client,fixtureMember:{id,email:id+'@example.test',role,scope:assigned},fixtureVersion:server.version
  };
  const ctx=vm.createContext(env);
  vm.runInContext(`
${section("  const CONFIG_KEY=","  const $id=id=>")}
let trashBusy=false;
${section('  const cloudDelta=','  // Stage 2: cloud Recycle Bin')}
${section('  function currentPayload(){','  async function push(){')}
client=fixtureClient;member=fixtureMember;orgId='org-test';clientConfigUrl='https://test.invalid';version=fixtureVersion;cloudStateReady=true;
rawServerPayload=cloneJson(currentPayload());lastSyncedPayload=currentPayload();
this.api={save:()=>saveDeltaChanges(false),reconcile:reconcileRemote,notice:handleRealtimeNotice,check:checkRemoteVersion,request:requestAutosave,
  recover:recoverPending,flush:()=>recoveryWrite,key:recoveryKey,logout:invalidateSession,
  inspect:()=>({version,conflictActive,recoveryBlocked,recoveryFailed,refreshBusy,autoSaveInFlight,remoteNoticePending,remoteNoticeVersion,firstQueuedAt}),
  changeClient:c=>{client=c},markReady:()=>{cloudStateReady=true},cancel:cancelAutosaveTimer};`,ctx);
  return {ctx,api:ctx.api,storage,notices,timers,advance:n=>{now+=n},edit:(id,nama)=>{ctx.S.paket.find(p=>p.id===id).nama=nama;ctx.S.dirty=true;ctx.api.request('test')}};
}
const name=(p,id)=>p.paket.find(r=>r.id===id)?.nama;
(async()=>{
  // Canonical equality avoids pointless writes caused solely by JSONB property order.
  assert(delta.payloadEqual({a:1,b:[{x:1,y:2}]},{b:[{y:2,x:1}],a:1}));
  assert(!delta.payloadEqual([1,2],[2,1]));
  const initial=base(),reordered={...initial,rupBank:initial.rupBank.slice().reverse()};
  const rebuilt=delta.applyRemoteRecords(initial,{mode:'records',inventory:inventory(reordered),settings:settings(reordered),changes:[]});
  assert.deepEqual(rebuilt.rupBank,reordered.rupBank);
  assert.throws(()=>delta.applyRemoteRecords(initial,{mode:'records',inventory:{...inventory(initial),rupBank:['not-present']},settings:settings(initial),changes:[]}),/belum lengkap/);
  // A and B save distinct packages from the same starting version. B receives 40001,
  // rebases automatically, then saves against the newer version without data loss.
  const srv=serverFixture(),a=environment(srv,{id:'alice'}),b=environment(srv,{id:'bob'});
  a.edit('p1','A baru');b.edit('p2','B baru');await a.api.save();await b.api.save();
  assert.equal(b.api.inspect().conflictActive,false);assert.equal(b.api.inspect().remoteNoticePending,true);
  await b.api.reconcile();assert.equal(name(b.ctx.S,'p1'),'A baru');assert.equal(name(b.ctx.S,'p2'),'B baru');assert(b.ctx.S.dirty);
  await b.api.save();assert.equal(name(srv.payload,'p1'),'A baru');assert.equal(name(srv.payload,'p2'),'B baru');assert.equal(b.ctx.S.dirty,false);
  assert(!srv.calls.some(c=>c.name==='satria_state'),'incremental path does not download full snapshot');
  // Same record changed by two people: do not overwrite the remote or local value.
  const c=environment(srv,{id:'c'}),d=environment(srv,{id:'d'});c.edit('p1','C');d.edit('p1','D');await c.api.save();await d.api.save();await d.api.reconcile();
  assert.equal(d.api.inspect().conflictActive,true);assert.equal(name(srv.payload,'p1'),'C');assert.equal(name(d.ctx.S,'p1'),'D');await d.api.flush();assert(d.storage.has(d.api.key()));
  // A remotely archived RUP disappears from the client inventory, unrelated pending edit remains.
  const e=environment(srv,{id:'e'});e.edit('p2','unrelated');srv.commit([{collection:'rupBank',op:'delete',id:'r1'}]);e.api.notice({version:srv.version});await e.api.reconcile();
  assert(!e.ctx.S.rupBank.some(r=>r.id==='r1'));assert.equal(name(e.ctx.S,'p2'),'unrelated');assert(e.ctx.S.dirty);await e.api.save();assert.equal(name(srv.payload,'p2'),'unrelated');
  // Server committed but reply was lost: the subsequent rebase recognizes the desired value.
  const f=environment(srv,{id:'f'});f.edit('p2','lost-ack');srv.loseNext();await f.api.save();assert(f.ctx.S.dirty);await f.api.save();await f.api.reconcile();await f.api.flush();
  assert.equal(name(srv.payload,'p2'),'lost-ack');assert.equal(f.ctx.S.dirty,false);assert(!f.storage.has(f.api.key()));
  // Offline writes are stored before a request; reload in same tab/account recovers them.
  const g=environment(srv,{id:'g',tab:'offline-tab'});g.ctx.navigator.onLine=false;const beforeCalls=srv.calls.length;g.edit('p1','offline-edit');await g.api.flush();assert.equal(srv.calls.length,beforeCalls);assert(g.storage.has(g.api.key()));
  const reload=environment(srv,{id:'g',tab:'offline-tab',storage:g.storage});await reload.api.recover();assert.equal(name(reload.ctx.S,'p1'),'offline-edit');assert(reload.ctx.S.dirty);await reload.api.save();await reload.api.flush();assert.equal(name(srv.payload,'p1'),'offline-edit');assert(!g.storage.has(g.api.key()));
  // Same tab, different account cannot read previous account outbox.
  const h=environment(srv,{id:'h',tab:'shared'});h.ctx.navigator.onLine=false;h.edit('p1','private-draft');await h.api.flush();const other=environment(srv,{id:'other',tab:'shared',storage:h.storage});await other.api.recover();assert.notEqual(name(other.ctx.S,'p1'),'private-draft');
  // Duplicated tab cannot silently overwrite an outstanding queue (CAS).
  const dup=environment(srv,{id:'h',tab:'shared',storage:h.storage});dup.ctx.navigator.onLine=false;dup.edit('p2','duplicate-draft');await dup.api.flush();assert(dup.api.inspect().recoveryFailed);assert.equal(h.storage.get(h.api.key()).v.pending[0].change.row.nama,'private-draft');
  // Scope changes with pending work: never reapply rows from the old OPD scope.
  const sc1={role:'operator',opd_ids:['o1'],years:[2026],can_write:true},sc2={role:'operator',opd_ids:['o2'],years:[2026],can_write:true};
  const oldScoped=scope.project(srv.payload,sc1,'operator').payload,newScoped=scope.project(srv.payload,sc2,'operator').payload;
  const scoped=environment(srv,{id:'operator',role:'operator',assigned:sc1,initial:oldScoped});scoped.edit('p1','old-scope');await scoped.api.flush();
  scoped.api.changeClient({rpc:async()=>({data:{mode:'full',version:srv.version,scope:sc2,payload:newScoped},error:null})});await scoped.api.reconcile();assert(scoped.api.inspect().recoveryBlocked);assert.equal(scoped.ctx.S.paket.length,0);assert.equal(scoped.ctx.S.opd[0].id,'o2');
  // Autosave debounce has an upper bound; redundant checks are coalesced.
  const j=environment(srv,{id:'j'});j.edit('p1','x');for(let i=0;i<5;i++){j.advance(1000);j.edit('p1','x'+i)}assert([...j.timers.values()].some(t=>t.delay===0));
  const k=environment(srv,{id:'k'});const calls=srv.calls.length;await Promise.all([k.api.check(),k.api.check(),k.api.check()]);assert.equal(srv.calls.slice(calls).filter(c=>c.name==='satria_sync_events').length,1);
  // Ten independent operator sessions, same OPD; first wave starts on identical version.
  // Run both distinct account identities and a shared login (different tab/device IDs).
  for(const shared of [false,true]){
    const assigned={role:'operator',opd_ids:['o1'],years:[2026],can_write:true};
    const initial=scope.project(base(),assigned,'operator').payload;
    initial.paket=Array.from({length:10},(_,i)=>({id:'p'+i,opd:'o1',tahun:2026,nama:'before'}));
    const busy=serverFixture(initial,assigned);
    const sessions=Array.from({length:10},(_,i)=>environment(busy,{id:shared?'shared':'op-'+i,tab:'device-'+i,role:'operator',assigned}));
    sessions.forEach((x,i)=>x.edit('p'+i,'edit-'+i));
    for(let wave=0;wave<12&&sessions.some(x=>x.ctx.S.dirty);wave++){
      await Promise.all(sessions.filter(x=>x.ctx.S.dirty).map(x=>x.api.save()));
      await Promise.all(sessions.filter(x=>x.ctx.S.dirty).map(x=>x.api.reconcile()));
    }
    for(let i=0;i<10;i++){assert.equal(name(busy.payload,'p'+i),'edit-'+i);assert.equal(sessions[i].ctx.S.dirty,false);assert.equal(sessions[i].api.inspect().conflictActive,false);}
  }
  // Independent follow-up and procurement body can merge; competing follow-ups cannot.
  const original=base(),local=clone(original),remote=clone(original);
  local.paket[0].tindakLanjut={status:'paid'};remote.paket[0].nama='new contract body';
  let merge=delta.rebasePending(remote,delta.makePending(original,local));
  assert.equal(merge.conflicts.length,0);assert.equal(merge.payload.paket[0].nama,'new contract body');assert.equal(merge.payload.paket[0].tindakLanjut.status,'paid');
  remote.paket[0].tindakLanjut={status:'payment'};
  assert.equal(delta.rebasePending(remote,delta.makePending(original,local)).conflicts.length,1);
  delete remote.paket[0].tindakLanjut;remote.paket[0].arsip=true;
  assert.equal(delta.rebasePending(remote,delta.makePending(original,local)).conflicts.length,1);
  // Verify explicit logout uses local scope and refuses to discard pending work.
  const logout=section('  let exitBusy=false;','  function downloadConfiguredHtml(){');
  assert(logout.includes("auth.signOut({scope:'local'})"));
  const signoutTest=environment(serverFixture());signoutTest.edit('p1','unsaved');signoutTest.ctx.navigator.onLine=false;signoutTest.ctx.open=()=>{};
  vm.runInContext(logout+'\nthis.testSignOut=signOut;',signoutTest.ctx);
  await signoutTest.ctx.testSignOut();assert(signoutTest.ctx.S.dirty);await signoutTest.api.flush();assert(signoutTest.storage.has(signoutTest.api.key()));
  console.log('PASS 10 concurrent sessions (shared and personal identities), follow-up merge/conflict, pending logout guard');
  // Migration contract: no direct authenticated table access; existing write/restore RPC not replaced.
  const sql=fs.readFileSync(path.join(root,'supabase/migrations/20261202000200_satria_incremental_records.sql'),'utf8');
  assert(sql.includes('enable row level security'));assert(sql.includes('revoke all on public.satria_sync_records from public, anon, authenticated'));assert(sql.includes('public.satria_get_scoped_state(p_organization_id)'));assert(sql.includes('t.revision>p_since'));assert(!/delete\s+from\s+public\.satria_state\b/i.test(sql));
  console.log('PASS Smart Sync: distinct-record rebase, same-record conflict, archive inventory, lost ACK, offline reload, account/scope isolation, duplicate-tab CAS, bounded debounce, single-flight check, SQL source contract');
})().catch(e=>{console.error(e);process.exitCode=1});
