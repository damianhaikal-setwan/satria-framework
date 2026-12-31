
(function(){
  'use strict';
  const CONFIG_KEY='satria-supabase-bridge-config-v1';
  let client=null, member=null, orgId='', version=0, localUsersBackup=null, recoveryListenerClient=null, cloudStateReady=false;
  let clientConfigUrl='', clientConfigKey='', sessionRestorePromise=null, explicitSignOut=false;
  let lastSyncedPayload=null, autoSaveTimer=null, autoSaveInFlight=false, autosyncRequested=false, realtimeChannel=null, remoteNoticePending=false, remoteNoticeVersion=0, conflictActive=false, realtimeRefreshTimer=null, autoRetryTimer=null, autoRetryAttempt=0;
  let lastCloudConfirmedAt=null, lastCloudErrorAt=null;
  let rawServerPayload=null,refreshBusy=false,refreshPromise=null,versionCheckPromise=null,lastVersionCheck=0;
  let realtimeHealthy=false,realtimeClosed=false,realtimePollTimer=null,realtimeGeneration=0,firstQueuedAt=0,rebaseAttempts=0;
  let remoteRetryAttempt=0,remoteRetryNotBefore=0,lastScopeCheck=0;
  let incrementalAvailable=true, recoveryWrite=Promise.resolve(), recoveryFailed=false, recoveryBlocked=false;
  const recoveryStamps=new Map();
  const DEBOUNCE_MS=1600, MAX_QUEUE_WAIT_MS=5000;
  // Each tab has a separate IndexedDB outbox; only recover after same account, project and scope authenticate.
  const recoveryTab=(()=>{try{let id=sessionStorage.getItem('satria-sync-tab-v1');if(!id){id=crypto.randomUUID();sessionStorage.setItem('satria-sync-tab-v1',id)}return id}catch(_){return null}})();
  // Every asynchronous response belongs to exactly one authenticated session.
  // A later login, logout, or client replacement invalidates old responses.
  let sessionEpoch=0, pullEpoch=0, pendingScopedSave=null;
  function captureSession(){return {epoch:sessionEpoch,client,member,orgId}}
  function sameSession(token){return Boolean(token&&token.epoch===sessionEpoch&&token.client===client&&token.member===member&&token.orgId===orgId)}
  function invalidateSession(){
    sessionEpoch++;pullEpoch++;
    autoSaveInFlight=false;autosyncRequested=false;trashBusy=false;
    rawServerPayload=null;refreshBusy=false;refreshPromise=null;versionCheckPromise=null;lastVersionCheck=0;
    firstQueuedAt=0;rebaseAttempts=0;remoteRetryAttempt=0;remoteRetryNotBefore=0;lastScopeCheck=0;incrementalAvailable=true;recoveryFailed=false;recoveryBlocked=false;
    if(autoRetryTimer){clearTimeout(autoRetryTimer);autoRetryTimer=null}autoRetryAttempt=0;
    return sessionEpoch;
  }
  const $id=id=>document.getElementById(id);
  const modal=$id('satriaCloudModal');
  const status=(msg,kind='')=>{const e=$id('scStatus');if(e){e.textContent=msg;e.dataset.kind=kind}};
  function syncIndicator(message, kind=''){
    let e=$id('satriaCloudSyncIndicator');
    if(!e){e=document.createElement('span');e.id='satriaCloudSyncIndicator';e.className='satria-sync-indicator';e.setAttribute('role','status');e.setAttribute('aria-live','polite');
      const b=$id('satriaCloudOpen');if(b)b.insertAdjacentElement('afterend',e);else document.body.appendChild(e);
    }
    e.textContent=message;e.title=message;e.dataset.kind=kind;
    // Waktu ini hanya mencatat peristiwa dari klien ini, bukan uji kesehatan server.
    if(kind==='error')lastCloudErrorAt=new Date().toISOString();
    if(kind===''&&message.startsWith('Tersinkron'))lastCloudConfirmedAt=new Date().toISOString();
  }
  // API status baca-saja untuk Perawatan; jangan mengekspor URL, UUID, token, email, atau data bisnis.
  window.SATRIA_SYNC_HEALTH=Object.freeze({inspect:()=>Object.freeze({
    configured:Boolean(window.SATRIA_CLOUD_CONFIGURED),
    authenticated:Boolean(member),
    baselineLoaded:Boolean(cloudStateReady),
    online:typeof navigator!=='undefined'?navigator.onLine!==false:null,
    pending:typeof S!=='undefined'&&Boolean(S?.dirty||recoveryBlocked),
    conflict:Boolean(conflictActive),
    inFlight:Boolean(autoSaveInFlight||refreshBusy),
    realtimeConnected:realtimeHealthy,
    recoveryFailed,
    retryScheduled:Boolean(autoRetryTimer),
    lastConfirmedAt:lastCloudConfirmedAt,
    lastErrorAt:lastCloudErrorAt
  })});
  // Stage 5B: use the pure calculation engine; fail closed if an asset is missing.
  const cloudDelta=window.SATRIA_CLOUD_DELTA;
  if(!cloudDelta)throw new Error('Mesin sinkronisasi SATRIA tidak termuat. Muat ulang seluruh aset versi yang sama.');
  const {cloneJson,payloadEqual,makeDelta,applyDeltaToPayload,makePending,rebasePending,applyRemoteRecords}=cloudDelta;
  const cloudScope=window.SATRIA_CLOUD_SCOPE;
  if(!cloudScope)throw new Error('Pengaman cakupan cloud SATRIA belum termuat. Muat ulang seluruh aset versi yang sama.');
  function cancelAutosaveTimer(){if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=null}}
  function recoveryKey(){return member&&orgId&&recoveryTab?'cloud-outbox:'+clientConfigUrl+':'+orgId+':'+member.id+':'+recoveryTab:null}
  function recoveryScope(){return {role:member?.role,scope:member?.scope||null}}
  function queueRecoveryWrite(record,key=recoveryKey()){
    if(!key||typeof DB==='undefined'||!DB?.kv){if(record)recoveryFailed=true;return Promise.resolve(false)}
    const context=captureSession(),store=DB.kv,db=DB;
    const work=recoveryWrite.catch(()=>{}).then(async()=>{
      // Logout cleanup uses the captured key even after invalidation; ordinary writes do not.
      if(record&&!sameSession(context))return false;
      // A duplicated tab can inherit sessionStorage. CAS prevents it from erasing
      // the original tab's pending work even if both tabs share a recovery key.
      let committedStamp=null;
      await db.transaction('rw',store,async()=>{
        const old=await store.get(key),actual=old?.stamp??(old?'legacy:'+old.at:null);
        const expected=recoveryStamps.get(key)??null;
        if(actual!==expected)throw Error('SATRIA_OUTBOX_CONFLICT');
        const stamp=record?crypto.randomUUID():null;
        if(record)await store.put({k:key,v:record,at:Date.now(),stamp});else await store.delete(key);
        committedStamp=stamp;
      });
      recoveryStamps.set(key,committedStamp);
      if(sameSession(context))recoveryFailed=false;
      return true;
    }).catch(()=>{if(sameSession(context)){recoveryFailed=true;syncIndicator('Antrean lokal gagal disimpan · jangan tutup halaman','error')}return false});
    recoveryWrite=work;return work;
  }
  function persistPending(){
    if(!member||member.role==='viewer'||!lastSyncedPayload||recoveryBlocked)return Promise.resolve(false);
    try{
      const pending=makePending(lastSyncedPayload,currentPayload());
      return queueRecoveryWrite(pending.length?{format:1,scope:recoveryScope(),version,pending}:null);
    }catch(e){recoveryFailed=true;syncIndicator('Antrean lokal tidak valid · cadangkan pekerjaan','error');return Promise.resolve(false)}
  }
  function clearRecovery(){recoveryBlocked=false;return queueRecoveryWrite(null)}
  window.SATRIA_SAVE_PENDING_LOCAL=()=>persistPending();
  function requestAutosave(reason=''){
    if(!member||member.role==='viewer'||!client||!cloudStateReady||!lastSyncedPayload)return;
    void persistPending();
    if(conflictActive||recoveryBlocked){syncIndicator('Konflik pada record · perubahan lokal ditahan','error');return}
    if(typeof navigator!=='undefined'&&navigator.onLine===false){cancelAutosaveTimer();syncIndicator('Offline · perubahan menunggu koneksi','wait');return}
    if(autoRetryTimer)return; // respect backoff even when the user continues typing
    if(autoSaveInFlight||refreshBusy||trashBusy){autosyncRequested=true;return}
    if(!firstQueuedAt)firstQueuedAt=Date.now();
    const wait=Math.max(0,Math.min(DEBOUNCE_MS,MAX_QUEUE_WAIT_MS-(Date.now()-firstQueuedAt)));
    cancelAutosaveTimer();syncIndicator('Perubahan lokal · menunggu sinkronisasi','wait');
    autoSaveTimer=setTimeout(()=>{autoSaveTimer=null;firstQueuedAt=0;saveDeltaChanges(false).catch(showError)},wait);
  }
  window.SATRIA_AUTO_SYNC_REQUEST=requestAutosave;

  // Stage 2: cloud Recycle Bin is server-owned and never mixed into S.sampah.
  // Sampah tidak dibatasi pada 250 arsip: masing-masing tabel dipaginasi dengan
  // offset tersendiri. Arsip lama tidak perlu dihapus atau diekspor untuk dipulihkan.
  const TRASH_PAGE_SIZE=50;
  let trashRows=[], trashLoaded=false, trashLoading=null, trashBusy=false, trashError='', trashEpoch=0;
  let trashBaseRows=[], trashNestedRows=[], trashBaseOffset=0, trashNestedOffset=0;
  let trashBaseDone=false, trashNestedDone=false;
  function clearCloudTrash(){
    trashEpoch++;trashRows=[];trashLoaded=false;trashError='';trashLoading=null;
    trashBaseRows=[];trashNestedRows=[];trashBaseOffset=0;trashNestedOffset=0;
    trashBaseDone=false;trashNestedDone=false;
  }
  function trashAuthorized(){
    if(!window.SATRIA_CLOUD_CONFIGURED||!client||!member||!cloudStateReady)
      throw Error('Masuk Supabase dan tarik snapshot cloud sebelum memakai Sampah.');
  }
  function trashCanMutate(){
    trashAuthorized();
    if(member.role==='viewer')throw Error('Viewer hanya boleh melihat Sampah.');
    if(trashBusy||autoSaveInFlight||refreshBusy||autoSaveTimer||conflictActive||recoveryBlocked||S.dirty||
       !lastSyncedPayload||makeDelta(lastSyncedPayload,currentPayload()).length)
      throw Error('Masih ada perubahan lokal, sinkronisasi, atau konflik. Selesaikan sinkronisasi sebelum menggunakan Sampah cloud.');
  }
  function trashPageQuery(table,offset){
    return client.from(table)
      .select('id,collection,record_id,record_summary,deleted_at,deleted_by,opd_id,fiscal_year,retain_until')
      .eq('organization_id',orgId).is('restored_at',null)
      .order('deleted_at',{ascending:false}).order('id',{ascending:false})
      .range(offset,offset+TRASH_PAGE_SIZE-1);
  }
  function normalizeTrashRows(rows,nestedFlag){
    return rows.map(x=>({
      id:x.id,collection:x.collection,originalId:x.record_id,record:{nama:x.record_summary},
      deletedAt:x.deleted_at,deletedBy:x.deleted_by,retainUntil:x.retain_until,nested:nestedFlag
    }));
  }
  function mergeTrashRows(){
    // Offset pagination may overlap when another device adds an archive. Never
    // display duplicate IDs; users can refresh to restart from the latest data.
    const seen=new Set();
    trashRows=trashBaseRows.concat(trashNestedRows)
      .sort((a,b)=>String(b.deletedAt||'').localeCompare(String(a.deletedAt||''))||
         String(b.id).localeCompare(String(a.id)))
      .filter(x=>{const key=(x.nested?'nested:':'base:')+x.id;
        if(seen.has(key))return false;seen.add(key);return true});
  }
  async function loadCloudTrash(force=false,more=false){
    trashAuthorized();
    if(force)clearCloudTrash();
    if(trashLoading)return trashLoading;
    if(trashLoaded&&!more)return trashRows;
    if(trashLoaded&&trashBaseDone&&trashNestedDone)return trashRows;
    const epoch=trashEpoch,context=captureSession();
    const hasBase=!trashBaseDone,hasNested=!trashNestedDone;
    trashLoading=(async()=>{
      const [base,nested]=await Promise.all([
        hasBase?trashPageQuery('satria_trash_entries',trashBaseOffset):Promise.resolve({data:[],error:null}),
        hasNested?trashPageQuery('satria_nested_trash_entries',trashNestedOffset):Promise.resolve({data:[],error:null})
      ]);
      if(epoch!==trashEpoch||!sameSession(context))return false;
      if(base?.error)throw Error('Sampah cloud tidak dapat dibaca: '+base.error.message);
      if(!Array.isArray(base?.data))throw Error('Respons daftar Sampah cloud tidak valid.');
      // Never replace a previously loaded page when a later request fails.
      if(hasBase){
        trashBaseRows.push(...normalizeTrashRows(base.data,false));
        trashBaseOffset+=base.data.length;
        trashBaseDone=base.data.length<TRASH_PAGE_SIZE;
      }
      if(hasNested){
        if(nested?.error||!Array.isArray(nested?.data)){
          trashNestedDone=true;
          trashError='Arsip penawaran/media belum bisa dibaca. Periksa migrasi atau akses Supabase staging.';
        }else{
          trashNestedRows.push(...normalizeTrashRows(nested.data,true));
          trashNestedOffset+=nested.data.length;
          trashNestedDone=nested.data.length<TRASH_PAGE_SIZE;
          trashError='';
        }
      }
      mergeTrashRows();trashLoaded=true;
      return trashRows;
    })().catch(err=>{
      if(epoch===trashEpoch&&sameSession(context)){
        trashError=String(err?.message||err);
        if(!trashLoaded)trashLoaded=true; // The error is visible, but no data is invented.
      }
      return false;
    }).finally(()=>{
      if(epoch===trashEpoch&&sameSession(context)){
        trashLoading=null;
        if(S?.ui?.page==='sampah'&&typeof route==='function')route();
      }
    });
    return trashLoading;
  }
  async function performCloudTrash(operation,collectionOrId,recordId){
    trashCanMutate();
    const context=captureSession();
    if(operation==='archive'&& !['paket','rupBank','opd','unit','pejabat','penyedia','akun','kode'].includes(collectionOrId))
      throw Error('Jenis data tidak mendukung Sampah cloud. Tidak ada penghapusan.');
    if(operation==='archive'&&member.role==='operator'&&!['paket','rupBank'].includes(collectionOrId))
      throw Error('Master organisasi hanya boleh dipindahkan ke Sampah oleh Admin.');
    const selected=operation==='restore'?trashRows.find(x=>x.id===collectionOrId):null;
    if(operation==='restore'&&!selected)
      throw Error('Item Sampah tidak tersedia untuk akun ini. Segarkan daftar Sampah.');
    trashBusy=true;cancelAutosaveTimer();
    try{
      const rpc=operation==='archive'?'satria_archive_record':selected.nested?'satria_restore_nested':'satria_restore_record';
      const args={p_organization_id:orgId,p_expected_version:version};
      if(operation==='archive'){
        args.p_collection=collectionOrId;args.p_record_id=String(recordId);
      }else args.p_trash_id=collectionOrId;
      syncIndicator(operation==='archive'?'Mengarsipkan cloud…':'Memulihkan cloud…','wait');
      const {data,error}=await client.rpc(rpc,args);
      if(!sameSession(context))return false;
      if(error)throw Error('Transaksi Sampah cloud gagal atau belum terkonfirmasi. Segarkan cloud sebelum mengulangi: '+error.message);
      if(!data||data.status!==(operation==='archive'?'archived':'restored')||!Number.isFinite(Number(data.version)))
        throw Error('Respons server tidak lengkap. Periksa Sampah sebelum mengulangi operasi.');
      clearCloudTrash();
      await pull({discardConfirmed:true,source:'trash'});
      if(!sameSession(context))return false;
      if(!cloudStateReady||version<Number(data.version))throw Error('Transaksi selesai di server, tetapi pemuatan ulang data cloud belum terkonfirmasi. Tarik cloud secara manual.');
      if(operation==='archive'&&collectionOrId==='rupBank'&&(S.rupBank||[]).some(r=>String(r.id)===String(recordId)))
        throw Error('Arsip tercatat di server, tetapi ID RUP masih aktif. Periksa konsistensi Bank RUP dan Sampah di Supabase; jangan ulangi penghapusan.');
      await loadCloudTrash(true);
      if(!sameSession(context))return false;
      if(operation==='archive'&&collectionOrId==='paket'){
        S.ui.pid=null;location.hash='#paket';
      }
      if(typeof route==='function')route();
      toast(operation==='archive'?'Data tersimpan di Sampah cloud.':'Data berhasil dipulihkan dari Sampah cloud.');
      return data;
    }catch(err){
      if(!sameSession(context))return false;
      syncIndicator('Periksa Sampah cloud / sinkronisasi','error');
      throw err;
    }finally{if(sameSession(context)){trashBusy=false;if(remoteNoticePending)scheduleRemoteRefresh();if(S.dirty)requestAutosave('trash-finished')}}
  }
  // Nested transactions are separate from the older top-level archive RPC.
  // Never mutate local arrays optimistically; refresh only after server commit.
  async function archiveNested(collection,parentId,recordId){
    trashCanMutate();
    const context=captureSession();
    if(!['penawaran','item','media'].includes(collection))throw Error('Jenis arsip bersarang belum didukung.');
    if(member.role==='operator'&&collection==='media')throw Error('Media hanya dapat diarsipkan Admin.');
    trashBusy=true;cancelAutosaveTimer();
    try{
      syncIndicator('Mengarsipkan data terkait…','wait');
      const {data,error}=await client.rpc('satria_archive_nested',{
        p_organization_id:orgId,p_expected_version:version,p_collection:collection,
        p_parent_id:String(parentId),p_record_id:String(recordId)
      });
      if(!sameSession(context))return false;
      if(error)throw Error('Arsip bersarang ditolak / migrasi cloud belum dipasang: '+error.message);
      if(data?.status!=='archived'||!Number.isFinite(Number(data.version)))
        throw Error('Respons server belum dapat dipastikan. Periksa Sampah sebelum mengulang.');
      clearCloudTrash();
      await pull({discardConfirmed:true,source:'trash'});
      if(!sameSession(context))return false;
      if(!cloudStateReady)throw Error('Transaksi selesai, tetapi tarikan cloud belum berhasil. Muat ulang Sampah.');
      await loadCloudTrash(true);
      if(!sameSession(context))return false;
      if(typeof route==='function')route();
      toast('Data tersimpan di Sampah cloud dan dapat dipulihkan.');
      return data;
    }catch(err){if(!sameSession(context))return false;syncIndicator('Periksa Sampah / status cloud','error');throw err}
    finally{if(sameSession(context)){trashBusy=false;if(remoteNoticePending)scheduleRemoteRefresh();if(S.dirty)requestAutosave('trash-finished')}}
  }
  window.SATRIA_CLOUD_TRASH=Object.freeze({
    get items(){return trashRows.slice()}, get loaded(){return trashLoaded},
    get loading(){return Boolean(trashLoading)},get error(){return trashError},
    get hasMore(){return trashLoaded&&(!trashBaseDone||!trashNestedDone)},
    get ready(){return Boolean(client&&member&&cloudStateReady)},
    ensureLoaded:()=>loadCloudTrash(false),refresh:()=>loadCloudTrash(true),
    loadMore:()=>loadCloudTrash(false,true),
    archive:(collection,id)=>performCloudTrash('archive',collection,id),
    archiveNested,restore:id=>performCloudTrash('restore',id)
  });

  const roleName=r=>({admin:'Admin',operator:'Operator',viewer:'Viewer'}[r]||'Viewer');
  const accountName=()=>member?.membership_role==='admin'&&!member?.is_super_admin?'Admin OPD':member?.role==='admin'?'Super Admin':member?.role==='operator'&&member?.account_type==='ppkom'?'PPKom':roleName(member?.role);
  const config=()=>{let local={};try{local=JSON.parse(localStorage.getItem(CONFIG_KEY)||'{}')}catch(_){}const embedded=window.SATRIA_EMBEDDED_SUPABASE_CONFIG||{};return {url:local.url||embedded.url||'',key:local.key||embedded.key||'',org:local.org||embedded.org||''}};
  window.SATRIA_CLOUD_CONFIGURED=!!(config().url&&config().key&&config().org);
  // Link Control Center only suggests a workspace. Never replace an active session or its queue.
  function requestedWorkspace(){try{const id=new URL(window.location.href).searchParams.get('workspace');return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id||'')?id:null}catch(_){return null}}
  function fillConfig(){const c=config(); const a=$id('scUrl'), b=$id('scKey'), cc=$id('scOrg'); if(a) a.value=c.url||''; if(b) b.value=c.key||''; if(cc) cc.value=(!member&&requestedWorkspace())||c.org||''; }
  function setButtons(){const ok=!!(client&&member); const p=$id('scPull'), pu=$id('scPush'), so=$id('scSignOut'); if(p) p.disabled=!ok; if(pu) pu.disabled=!ok||member?.role==='viewer'||(!cloudStateReady&&!(member?.role==='admin'&&window.SATRIA_CLOUD_ADMIN_IMPORT_READY===true)); if(so) so.disabled=!ok; const quick=$id("scLogoutQuick");if(quick)quick.hidden=!ok;if(!ok&&$id("scPlatformQuick"))$id("scPlatformQuick").hidden=true; }
  function open(){fillConfig(); modal?.classList?.toggle("simple-login",!member&&!!(config().url&&config().key&&config().org)); if(!modal){ console.warn('Modal not found'); return; } modal.hidden=false;modal.setAttribute('aria-hidden','false'); const c=$id('scClose'); if(c) c.focus(); setButtons(); if(member)status('Terhubung sebagai '+member.email+' · role '+member.role+' · versi lokal '+version,'ok')}
  function close(){ if(modal){ modal.hidden=true; modal.setAttribute('aria-hidden','true'); } }
  function readConfigFields(){
    const url=$id('scUrl').value.trim(),key=$id('scKey').value.trim(),org=$id('scOrg').value.trim();
    let parsed;try{parsed=new URL(url)}catch(_){throw new Error('Project URL Supabase tidak valid.')}
    if(!['https:','http:'].includes(parsed.protocol)||(parsed.protocol==='http:'&&!['localhost','127.0.0.1'].includes(parsed.hostname)))throw new Error('Gunakan URL HTTPS Supabase; HTTP hanya diizinkan untuk localhost.');
    if(!key||/^(service[_-]?role|sb_secret_)/i.test(key))throw new Error('Masukkan publishable/anon key saja; service_role/secret key dilarang di browser.');
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(org))throw new Error('Organization UUID belum valid.');
    return {url,key,org};
  }
  function saveConfig(){
    const cfg=readConfigFields();
    if(member&&(cfg.org!==orgId||cfg.url!==clientConfigUrl||cfg.key!==clientConfigKey))throw new Error('Selesaikan sinkronisasi dan keluar sebelum mengganti konfigurasi workspace.');
    try{localStorage.setItem(CONFIG_KEY,JSON.stringify(cfg));}
    catch(e){throw new Error('Browser tidak mengizinkan penyimpanan konfigurasi. Buka file pada browser/profil yang sama atau gunakan Unduh HTML dengan konfigurasi. Detail: '+(e?.message||e));}
    orgId=cfg.org;status('Konfigurasi tersimpan di HP/browser ini. Sesi Supabase akan dipulihkan otomatis selama masih berlaku.','ok');
    return cfg;
  }
  /* SATRIA NEXT 3.0.59.20 — satu klien dan SATU storageKey untuk login serta pemulihan.
     Kunci ini sengaja dipertahankan dari versi terdahulu agar sesi yang sudah tersimpan
     tidak terhapus ketika pengguna memperbarui index.html. Jangan menyimpan password. */
  const sessionStorageKey=url=>'sb-'+btoa(url).slice(0,16)+'-auth-token';
  function ensureCloudClient(url,key){
    if(!window.supabase?.createClient) throw new Error('Library Supabase JS tidak termuat. Periksa koneksi internet/CDN.');
    if(!url||!key)throw new Error('Konfigurasi Supabase belum lengkap.');
    if(client&&clientConfigUrl===url&&clientConfigKey===key)return client;
    if(client){try{client.auth?.dispose?.()}catch(_){} }
    invalidateSession();
    client=window.supabase.createClient(url,key,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:sessionStorageKey(url)}
    });
    clientConfigUrl=url;clientConfigKey=key;
    bindRecoveryListener(client);
    return client;
  }
  async function initClient(){
    const {url,key,org}=saveConfig();orgId=org;
    if(!url||!key||!org)throw new Error('Konfigurasi Supabase belum lengkap. URL, Key, dan Organization UUID wajib diisi.');
    if(!url.startsWith('https://'))throw new Error('Supabase URL harus https://...supabase.co');
    try{return ensureCloudClient(url,key)}
    catch(e){throw new Error('Gagal menghubungkan Supabase: '+(e.message||e))}
  }

  async function loadMembership(){
    const loginClient=client,loginOrg=orgId,loginEpoch=sessionEpoch;
    const loginIsCurrent=()=>client===loginClient&&orgId===loginOrg&&sessionEpoch===loginEpoch;
    const {data:{user},error:userErr}=await client.auth.getUser();
    if(!loginIsCurrent())return false;
    if(userErr||!user) throw new Error('Sesi belum masuk. Periksa email/kata sandi atau status akun Auth. Detail: '+(userErr?.message||'no user'));
    
    // Only the server's registered platform identity may enter any workspace as Super Admin.
    // Ordinary organization admins are treated as scoped editors, never as global admins.
    const platformCheck=await client.rpc('satria_platform_is_admin');
    if(!loginIsCurrent())return false;
    if(platformCheck.error)throw new Error('Status Super Admin tidak dapat diverifikasi: '+platformCheck.error.message);
    const isSuperAdmin=platformCheck.data===true;
    if(isSuperAdmin){
      const joined=await client.rpc('satria_platform_open_workspace',{p_org:orgId});
      if(!loginIsCurrent())return false;
      if(joined.error||joined.data!==true)throw new Error('Akses workspace Super Admin belum siap: '+(joined.error?.message||'Migrasi isolasi OPD belum terpasang'));
    }
    const {data,error}=await client.from('satria_memberships').select('role,active').eq('organization_id',orgId).eq('user_id',user.id).maybeSingle();
    if(!loginIsCurrent())return false;
    if(error){
      if(/does not exist|relation.*not.*exist/i.test(error.message)){
        throw new Error('Tabel satria_memberships belum ada. Jalankan SQL setup di Supabase SQL Editor dulu. Lihat panduan di tab Panduan -> Cloud.');
      }
      throw new Error('Tidak dapat memeriksa membership. Pastikan SQL/RLS telah dijalankan: '+error.message);
    }
    
    let membership=data;
    // Tahap 5A: fail closed. A browser session never grants itself Admin membership.
    if(!membership){
      throw new Error('Akun belum mendapat akses organisasi. Admin organisasi dapat menambah akun dan cakupan kerja melalui pengelolaan pengguna. Untuk organisasi baru, siapkan admin awal melalui prosedur server yang tepercaya.');
    }
    if(!membership||!membership.active) throw new Error('Membership tidak aktif. Hubungi admin untuk aktivasi.');
    
    if(member&&cloudStateReady&&S.dirty){const saved=await persistPending();if(!saved)throw Error('Perubahan lokal belum tercadangkan. Simpan atau unduh backup sebelum masuk ulang.');}
    if(!loginIsCurrent())return false;
    cancelAutosaveTimer();stopRealtime();invalidateSession();
    clearCloudTrash();
    window.dispatchEvent(new Event('satria:cloud-session-reset'));
    member={id:user.id,email:user.email||'Pengguna Supabase',role:membership.role==='admin'&&!isSuperAdmin?'operator':membership.role,membership_role:membership.role,is_super_admin:isSuperAdmin,account_type:membership.role==='operator'&&user.app_metadata?.satria_account_type==='ppkom'?'ppkom':'standard',scope:null};
    cloudStateReady=false;
    window.SATRIA_CLOUD_ROLE=member.role;
    window.SATRIA_CLOUD_MEMBER=member;
    if(!['admin','operator','viewer'].includes(member.role)) throw new Error('Role membership tidak dikenal: '+member.role);
    if(!localUsersBackup) localUsersBackup=JSON.parse(JSON.stringify(S.users||[]));
    resetCloudScopedView();lastSyncedPayload=null;
    S.users=[{id:'auth-'+member.id,nama:member.account_type==='ppkom'?'PPKom · '+member.email:member.email,username:member.email,role:roleName(member.role),opd:'all',aktif:true}];
    S.ui.user=S.users[0].id;
    version=0;
    setButtons();
    applyUserLock();
    await pull();
    if(cloudStateReady){
      const context=captureSession();await recoverPending();
      if(!sameSession(context))return false;
      startRealtime();
      const wanted=requestedWorkspace();
      if(wanted&&wanted!==orgId){open();status('Workspace lain diminta dari Control Center. Sesi ini masih pada organisasi lama. Selesaikan sinkronisasi, lalu Keluar sebelum masuk ke organisasi tujuan.','error');}
      else {if(wanted){try{const link=new URL(window.location.href);link.searchParams.delete('workspace');window.history.replaceState(null,'',link.href)}catch(_){}}close();} // Never silently switch organization.
    }
    return member;
  }
  function resetCloudScopedView(){
    const currentYear=new Date().getFullYear();
    const ui={...(S.ui||{}),page:'dash',tahun:currentYear,opd:'all',pid:null,user:'cloud-login-required'};
    Object.assign(S,{
      pemda:{nama:'',kota:'',provinsi:'',sumber:''},meta:{},penomoran:{},tahun:[currentYear],
      users:[{id:'cloud-login-required',nama:'Login Supabase diperlukan',username:'',role:'Viewer',opd:'all',aktif:false}],
      akun:[],kode:[],opd:[],unit:[],pejabat:[],penyedia:[],rupBank:[],paket:[],sampah:[],
      ui,log:[],events:[],dirty:false,chat:[],chatCtx:null,persistError:''
    });
    S.ui.user=S.users[0].id;
  }

  // Audit is read-only, server-authorized, and isolated from the save queue.
  let auditCursor=null,auditBusy=false,auditEpoch=0;
  function clearPackageAudit(){
    auditEpoch++;auditBusy=false;auditCursor=null;
    $id('scAuditRows')?.replaceChildren();
    const msg=$id('scAuditStatus');if(msg)msg.textContent='Muat riwayat untuk melihat perubahan paket.';
    const more=$id('scAuditMore');if(more)more.disabled=true;
    const panel=$id('scPackageAudit');if(panel)panel.hidden=true;
  }
  async function loadPackageAudit(more=false){
    if(member?.role!=='admin'||!client||!orgId||auditBusy||(more&&auditCursor===null))return;
    const context=captureSession(),epoch=++auditEpoch;
    const rows=$id('scAuditRows'),msg=$id('scAuditStatus'),next=$id('scAuditMore');
    if(!rows||!msg||!next)return;
    auditBusy=true;next.disabled=true;msg.textContent='Memuat riwayat dari database…';
    if(!more){rows.replaceChildren();auditCursor=null;}
    try{
      const {data,error}=await client.rpc('satria_package_audit_list',{p_organization_id:orgId,p_before:more?auditCursor:null,p_limit:50});
      if(!sameSession(context)||epoch!==auditEpoch)return;
      if(error)throw error;
      if(!Array.isArray(data))throw Error('Respons audit tidak valid.');
      for(const event of data){
        const item=document.createElement('li');
        const when=new Date(event.recorded_at).toLocaleString('id-ID');
        item.textContent=[when,'Paket '+event.package_id,event.operation,'Akun '+(event.actor_id||'server'),'Sesi '+(event.auth_session_id||'tidak tercatat'),(event.changed_fields||[]).join(', '),event.previous_status!==event.next_status?`${event.previous_status||'—'} → ${event.next_status||'—'}`:''].filter(Boolean).join(' · ');
        rows.appendChild(item);
      }
      auditCursor=data.length===50?data[data.length-1].event_id:null;
      msg.textContent=data.length?'Riwayat tersimpan di server.':'Tidak ada riwayat tambahan.';
    }catch(e){if(sameSession(context)&&epoch===auditEpoch)msg.textContent='Riwayat tidak dapat dimuat. Periksa migrasi SQL dan akses Admin.';}
    finally{if(sameSession(context)&&epoch===auditEpoch){auditBusy=false;next.disabled=auditCursor===null;}}
  }
  window.addEventListener('satria:cloud-session-reset',clearPackageAudit);
  $id('scAuditLoad')?.addEventListener('click',()=>void loadPackageAudit());
  $id('scAuditMore')?.addEventListener('click',()=>void loadPackageAudit(true));
  // Organization-scoped entitlement administration; no change to Smart Sync or work approvals.
  let workspaceAccessBusy=false;
  function clearWorkspaceAccess(){workspaceAccessBusy=false;const target=$id('scPlatformTarget'),msg=$id('scPlatformStatus'),panel=$id('scPlatformWorkspace');if(target)target.value='';if(msg)msg.textContent='';if(panel){panel.hidden=true;panel.open=false;}for(const id of ['scPlatformGrant','scPlatformRevoke']){const b=$id(id);if(b)b.disabled=false;}}
  async function setPlatformWorkspaceAccess(enable){
    const context=captureSession(),msg=$id('scPlatformStatus'),target=$id('scPlatformTarget')?.value.trim();
    if(!msg||workspaceAccessBusy||!context.client||context.member?.role!=='admin'||!context.orgId||!cloudStateReady)return;
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(target||'')){msg.textContent='Masukkan UUID akun Super Admin yang valid.';return;}
    if(!window.confirm((enable?'Berikan hak Admin':'Cabut hak Admin')+' organisasi ini untuk akun '+target+'?'))return;
    workspaceAccessBusy=true;for(const id of ['scPlatformGrant','scPlatformRevoke']){const b=$id(id);if(b)b.disabled=true;}
    msg.textContent='Mengirim perubahan hak akses ke server…';
    try{const {data,error}=await context.client.rpc('satria_platform_set_workspace_access',{p_org:context.orgId,p_target:target,p_enable:enable});if(!sameSession(context))return;if(error)throw error;if(data!==enable)throw Error('Server belum mengonfirmasi hak akses yang diminta.');msg.textContent=enable?'Hak Admin organisasi aktif.':'Hak Admin organisasi dicabut. Sesi workspace harus ditutup.';}
    catch(e){if(sameSession(context))msg.textContent='Gagal: '+String(e?.message||e);}
    finally{if(sameSession(context)){workspaceAccessBusy=false;for(const id of ['scPlatformGrant','scPlatformRevoke']){const b=$id(id);if(b)b.disabled=false;}}}
  }
  window.addEventListener('satria:cloud-session-reset',clearWorkspaceAccess);
  $id('scPlatformGrant')?.addEventListener('click',()=>void setPlatformWorkspaceAccess(true));
  $id('scPlatformRevoke')?.addEventListener('click',()=>void setPlatformWorkspaceAccess(false));
  function applyUserLock(){
    window.SATRIA_CLOUD_ROLE=member?.role||null;
    const workspacePanel=$id('scPlatformWorkspace');if(workspacePanel)workspacePanel.hidden=true; // Hak Super Admin langsung; tanpa workflow pemberian persetujuan.
    const auditPanel=$id('scPackageAudit');if(auditPanel)auditPanel.hidden=member?.role!=='admin';
    const u=$id('selUser');if(u){u.disabled=!!member;u.title=member?'Identitas ditentukan oleh Supabase Auth; pemilih lokal dinonaktifkan.':''}
    ['scUrl','scKey','scOrg'].forEach(id=>{const e=$id(id);if(e)e.disabled=!!member});
    const cloudCard=$id('satriaCloudUserCreateCard');if(cloudCard)cloudCard.style.display=member?.is_super_admin?'':'none';
    ['satriaLocalUserStats','satriaLocalUserCreateCard','satriaLocalUserTable'].forEach(id=>{const e=$id(id);if(e)e.style.display=member?'none':''});
    const addBtn=$id('satriaOpenCreateUser');if(addBtn){addBtn.disabled=member?.is_super_admin!==true;addBtn.title=member?.is_super_admin===true?'':'Hanya Super Admin yang dapat membuat akun.'}
    const importInput=$id('imp');if(importInput){importInput.disabled=!!(window.SATRIA_CLOUD_CONFIGURED&&member?.role!=='admin');importInput.title=importInput.disabled?'Impor snapshot/backup penuh hanya tersedia untuk Super Admin.':'Impor backup JSON.'}
    setButtons();
  }
  function friendlyError(e){
    const raw=String(e?.message||e||'Terjadi kesalahan.');
    const rawLower=raw.toLowerCase();
    // 400 invalid credentials - user not found or wrong password
    if(/invalid login credentials|invalid_grant|invalid.*password|invalid.*email/i.test(raw)){
      return 'Email atau kata sandi ditolak. Periksa akun pada proyek Supabase yang sedang dipakai, atau gunakan pemulihan kata sandi. Jangan mengirim kata sandi kepada petugas lain.';
    }
    if(/email not confirmed/i.test(rawLower)) return 'Email belum dikonfirmasi. Hubungi pengelola akun Supabase untuk memeriksa status akun pada proyek yang terhubung.';
    if(/user not found|user.*not.*exist/i.test(rawLower)) return 'Akun tidak ditemukan pada proyek Supabase yang terhubung. Hubungi administrator organisasi.';
    if(/password should be at least|weak password/i.test(rawLower)) return '🔒 Kata sandi terlalu lemah. Minimal 8 karakter, kombinasi huruf besar, kecil, angka.';
    if(/redirect.*not allowed|not allowed.*redirect/i.test(rawLower)) return '🔗 Redirect URL belum diizinkan. Tambahkan '+window.location.origin+' ke Supabase → Authentication → URL Configuration → Redirect URLs';
    if(/failed to fetch|network.*error|fetch.*failed/i.test(rawLower)) return '🌐 Gagal terhubung ke Supabase. Periksa internet, atau Project Supabase mungkin paused. Buka dashboard Supabase untuk restore.';
    if(/organization.*not.*found|org.*not.*found/i.test(rawLower)) return '🏢 Organization UUID tidak ditemukan. Pastikan SQL setup sudah dijalankan di Supabase SQL Editor.';
    if(/belum memiliki membership|membership.*tidak aktif|belum.*diinvite|Gagal auto-create admin pertama/i.test(raw)){
      return raw;
    }
    return raw;
  }
  function showError(e){
    const msg=String(e?.message||e||'');
    // Jangan spam console untuk error login yang expected (400)
    if(/invalid login credentials|email not confirmed|user not found/i.test(msg)){
      console.warn('SATRIA Auth:',msg);
    } else {
      console.error('SATRIA Supabase bridge:',e);
    }
    status(friendlyError(e),'error');
    // Tampilkan tombol Mode Lokal jika error auth dan ada embedded config
    try{
      const hasEmbedded = !!window.SATRIA_EMBEDDED_SUPABASE_CONFIG?.url;
      if(hasEmbedded && /invalid login credentials|user not found|email not confirmed/i.test(msg)){
        const actionsEl=document.querySelector('#satriaCloudModal .sc-actions');
        if(actionsEl && !document.getElementById('btnLocalMode')){
          const localBtn=document.createElement('button');
          localBtn.id='btnLocalMode';
          localBtn.textContent='🏠 Mode Lokal Tanpa Cloud';
          localBtn.title='Hapus config cloud dan lanjutkan dengan data demo lokal';
          localBtn.style.background='#f59e0b'; localBtn.style.color='white'; localBtn.style.borderColor='#f59e0b';
          localBtn.onclick=()=>{ if(confirm('Hapus config Supabase tertanam dan reload ke mode demo lokal? Data cloud tidak akan terhapus, hanya config di browser ini yang dibersihkan.')){ localStorage.removeItem('satria-supabase-bridge-config-v1'); window.SATRIA_EMBEDDED_SUPABASE_CONFIG={}; location.reload(); } };
          actionsEl.appendChild(localBtn);
        }
      }
    }catch(_){}
    setButtons();
  }
  function bindRecoveryListener(c){
    if(!c||recoveryListenerClient===c)return;
    recoveryListenerClient=c;
    c.auth.onAuthStateChange((event)=>{
      if(event==='PASSWORD_RECOVERY'){
        $id('scRecoveryPanel').hidden=false;
        modal.hidden=false;modal.setAttribute('aria-hidden','false');
        status('Tautan pemulihan diterima. Masukkan kata sandi baru di bawah.','ok');
        try{$id('scNewPassword').focus()}catch(_){}
      }
      // Keluar dari perangkat lain / sesi dicabut: data cloud harus kembali terkunci.
      if(event==='SIGNED_OUT'&&!explicitSignOut){
        setTimeout(async()=>{
          if(c!==client||!member)return;
          const clearing=Promise.resolve(); // retain account-scoped outbox on external logout
          const logoutEpoch=invalidateSession();
          await clearing;
          if(logoutEpoch!==sessionEpoch)return;
          cancelAutosaveTimer();stopRealtime();
          clearCloudTrash();member=null;version=0;cloudStateReady=false;lastSyncedPayload=null;conflictActive=false;
          window.dispatchEvent(new Event('satria:cloud-session-reset'));
          window.SATRIA_CLOUD_ROLE=null;window.SATRIA_CLOUD_MEMBER=null;
          window.SATRIA_MEDIA?.clear?.();resetCloudScopedView();
          localUsersBackup=null;
          // An earlier scoped IndexedDB write must finish before cache deletion.
          const pending=pendingScopedSave;
          if(pending)try{await pending}catch(_){}
          if(logoutEpoch!==sessionEpoch)return; // New login must retain its own cache.
          try{if(typeof DB!=='undefined'&&DB?.kv)await DB.kv.delete('main')}catch(_){}
          if(typeof render==='function')render();applyUserLock();
          open();status('Sesi telah berakhir atau akses dicabut. Silakan masuk lagi.','error');
        },0);
      }
    });
  }
  async function requestPasswordReset(){
    try{
      const email=$id('scEmail').value.trim();
      if(!email||!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Masukkan email akun Supabase yang valid terlebih dahulu.');
      status('Meminta tautan pemulihan…');
      await initClient();bindRecoveryListener(client);
      const redirectTo=window.location.origin==='null'?'':(window.location.origin+window.location.pathname+window.location.search);
      const options=redirectTo?{redirectTo}:undefined;
      const {error}=await client.auth.resetPasswordForEmail(email,options);if(error)throw error;
      status('Permintaan pemulihan diproses. Jika email terdaftar pada project ini dan email delivery Supabase aktif, tautan akan dikirim. Periksa Inbox/Spam. Jika akun belum dibuat, buat akun lewat Authentication → Users terlebih dahulu.','ok');
    }catch(e){showError(e)}
  }
  async function saveRecoveredPassword(){
    const password=$id('scNewPassword').value,confirmPassword=$id('scConfirmNewPassword').value;
    try{
      if(!password||password.length<8)throw new Error('Kata sandi baru minimal 8 karakter.');
      if(password!==confirmPassword)throw new Error('Konfirmasi kata sandi tidak sama.');
      if(!client)await initClient();
      status('Menyimpan kata sandi baru…');
      const {error}=await client.auth.updateUser({password});if(error)throw error;
      $id('scNewPassword').value='';$id('scConfirmNewPassword').value='';$id('scRecoveryPanel').hidden=true;
      status('Kata sandi berhasil diperbarui. Memeriksa akses organisasi…','ok');
      try{if(member||await chooseLoginWorkspace())await loadMembership()}catch(e){status('Kata sandi berhasil diperbarui, tetapi akses organisasi belum aktif: '+friendlyError(e),'error')}
    }catch(e){showError(e)}
  }
  async function chooseLoginWorkspace(){
    const {data,error}=await client.rpc('satria_login_context');if(error)throw error;
    if(!data||!Array.isArray(data.workspaces))throw Error('Respons akses akun tidak valid.');
    const wanted=requestedWorkspace();
    if(data.platform===true&&!wanted&&!data.workspaces.length){window.location.assign('./commercial.html');return false;}
    const rows=data.workspaces;
    const platformButton=$id("scPlatformQuick");if(platformButton)platformButton.hidden=data.platform!==true;
    const select=$id('scWorkspaceChoice');
    if(!rows.length)throw Error('Akun belum memiliki workspace aktif.');
    let selected=wanted?rows.find(r=>r.id===wanted):rows.length===1?rows[0]:rows.find(r=>r.id===select?.value)||rows.find(r=>r.id===config().org);
    if(!selected){if(wanted)throw Error('Workspace tidak diotorisasi.');if(!select)throw Error('Pilih workspace.');select.replaceChildren(new Option('Pilih organisasi',''),...rows.map(r=>new Option(r.name,r.id)));select.parentElement.hidden=false;status('Pilih organisasi lalu tekan Masuk ke SATRIA.');return false;}
    $id('scOrg').value=selected.id;saveConfig();return true;
  }
  let loginBusy=false;
  async function connect(){
    if(loginBusy)return;loginBusy=true;
    try{
      status('Memeriksa konfigurasi dan menghubungkan…');
      if(!member&&config().url&&config().key&&config().org){const cfg=config();orgId=cfg.org;ensureCloudClient(cfg.url,cfg.key);}else await initClient();
      bindRecoveryListener(client);
      const rawEmail=$id('scEmail').value.trim();
      const email=rawEmail.toLowerCase().replace(/\s+/g,'');
      const password=$id('scPassword').value;
      // Update field jika ada normalisasi
      if(rawEmail!==email){ $id('scEmail').value=email; }
      if(email&&password){
        if(member)throw Error("Keluar dari akun aktif setelah sinkronisasi sebelum masuk dengan akun lain.");
        if(!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Format email tidak valid. Contoh: admin@satria.go.id');
        if(password.length<6) throw new Error('Kata sandi minimal 6 karakter.');
        status('Menghubungkan ke '+ (client.supabaseUrl||'Supabase') +'...', '');
        const existing=await client.auth.getSession();if(existing.error)throw existing.error;if(existing.data?.session&&existing.data.session.user?.email?.toLowerCase()!==email)throw Error('Sesi akun lain masih aktif. Selesaikan sinkronisasi dan keluar dari akun lama atau gunakan profil browser terpisah.');
        const choice=$id('scWorkspaceChoice');if(choice){choice.replaceChildren();choice.parentElement.hidden=true;}
        const {error}=await client.auth.signInWithPassword({email,password});
        if(error) throw error;
        $id('scPassword').value='';
        status('Login berhasil! Memuat membership...','ok');
        if(member||await chooseLoginWorkspace())await loadMembership();
      } else {
        const {data,error}=await client.auth.getSession();
        if(error) throw error;
        if(data.session){if(member||await chooseLoginWorkspace())await loadMembership();}
        else status('Konfigurasi tersimpan. Masukkan email dan kata sandi akun Auth untuk masuk. Email akan dinormalisasi ke huruf kecil otomatis.')
      }
    }catch(e){ showError(e); }finally{loginBusy=false;}
  }
  function currentPayload(){
    const o=JSON.parse(JSON.stringify(S));
    // Local recycle entries are device-only. Cloud trash uses its own RLS table, never the snapshot payload.
    ['ui','log','dirty','chat','chatCtx','persistError','sampah'].forEach(k=>delete o[k]);
    // Browser-side user list is not an identity store; persist only the authenticated principal's display role.
    o.users=member?[{id:'auth-'+member.id,nama:member.account_type==='ppkom'?'PPKom · '+member.email:member.email,username:member.email,role:roleName(member.role),opd:'all',aktif:true}]:[];
    return o;
  }

  function isVersionConflict(e){return e?.code==='40001'||/version conflict|40001|newer data|pull latest/i.test(String(e?.message||e))}
  function isTemporary(e){return /failed to fetch|network|timeout|temporar|\b(408|429|500|502|503|504)\b|connection/i.test(String(e?.message||e))||[408,429,500,502,503,504].includes(Number(e?.status))}
  function editingField(){const el=document.activeElement;return Boolean((el&&el.matches?.('input:not([type=button]):not([type=submit]),textarea,select,[contenteditable=true]'))||(typeof satriaHpsDraftPending==='function'&&satriaHpsDraftPending()))}
  function setConflict(conflicts){
    conflictActive=true;cancelAutosaveTimer();
    syncIndicator('Konflik pada record · perubahan lokal ditahan','error');
    const names=(conflicts||[]).slice(0,5).map(c=>c.collection+' / '+c.id).join(', ');
    status('Perubahan pada record yang sama tidak ditimpa. '+(names?'Record: '+names+'. ':'')+'Cadangkan isian lokal lalu tarik data terbaru dan terapkan perubahan yang diperlukan.','error');
  }
  // Normalize with the same production defaults as an initial pull, without exposing
  // a partial remote snapshot to UI/event handlers. S is restored synchronously.
  function normalizeRemote(payload){
    const old=S;
    try{S={...cloneJson(payload),ui:old.ui,users:old.users,sampah:[],dirty:false};if(typeof normalizeData==='function')normalizeData();return currentPayload()}
    finally{S=old}
  }
  function installRemote(payload,scope,nextVersion,pending){
    if((member.role==='admin'&&scope)||(member.role!=='admin'&&scope?.role!==member.role))throw Object.assign(Error('Hak akses berubah. Masuk ulang.'),{code:'42501'});
    const projected=member.role==='admin'?null:cloudScope.project(payload,scope,member.role);
    const raw=projected?projected.payload:{...payload,rupBank:payload.rupBank??[]};
    if(!Array.isArray(raw.paket)||!Array.isArray(raw.opd)||!Array.isArray(raw.rupBank))throw Error('Snapshot cloud tidak valid');
    const normalized=normalizeRemote(raw), nextScope=projected?.scope||null;
    const scopeChanged=!payloadEqual(member.scope||null,nextScope);
    const merged=scopeChanged&&pending.length?{conflicts:[{collection:'scope',id:'berubah'}],payload:null}:rebasePending(normalized,pending);
    if(merged.conflicts.length&&!scopeChanged){setConflict(merged.conflicts);return false}
    // A scope change must immediately remove previously authorized records, even when
    // work is pending. Do not reapply or export the old scope's private queue.
    if(scopeChanged&&pending.length){recoveryBlocked=true;setConflict(merged.conflicts)}
    const previousVersion=version;
    const ui=S.ui;
    Object.assign(S,merged.payload||normalized,{ui,log:scopeChanged?[]:S.log||[],dirty:!scopeChanged&&merged.changes.length>0});
    if(scopeChanged){S.events=[];S.sampah=[];S.chat=[];S.chatCtx=null;}
    member.scope=nextScope;
    S.users=[{id:'auth-'+member.id,nama:member.account_type==='ppkom'?'PPKom · '+member.email:member.email,username:member.email,role:roleName(member.role),opd:projected?.assignedOpds||'all',years:projected?.assignedYears||null,aktif:true}];
    S.ui.user=S.users[0].id;
    if(projected){if(!projected.assignedOpds.includes(String(ui.opd)))ui.opd=projected.assignedOpds.length===1?projected.assignedOpds[0]:'all';if(!S.tahun.includes(Number(ui.tahun)))ui.tahun=S.tahun[0]}
    if(ui.pid&&!S.paket.some(p=>String(p.id)===String(ui.pid)))ui.pid=null;
    rawServerPayload=cloneJson(raw);lastSyncedPayload=normalized;version=nextVersion;cloudStateReady=true;
    window.SATRIA_CLOUD_ADMIN_IMPORT_READY=false;
    if(previousVersion!==version||scopeChanged)clearCloudTrash();
    if(typeof route==='function')route();applyUserLock();
    if(!recoveryBlocked){conflictActive=false;void persistPending();syncIndicator(S.dirty?'Perubahan aman digabung · menunggu simpan':'Tersinkron · versi '+version,S.dirty?'wait':'')}
    return !recoveryBlocked;
  }
  async function getRemote(context){
    if(rawServerPayload&&incrementalAvailable){
      const {data,error}=await client.rpc('satria_get_incremental_records',{p_organization_id:orgId,p_since:version,p_scope:member.scope||null});
      if(!sameSession(context))return null;
      if(error){
        if(error.code==='PGRST202'||error.code==='42883'){incrementalAvailable=false;status('Migrasi record belum tersedia · memakai snapshot aman','wait')}
        else throw error;
      }else if(data?.mode==='full')return data;
      else if(data?.mode==='unchanged'){if(!payloadEqual(data.scope||null,member.scope||null)||Number(data.version)!==version)throw Error('Respons versi cloud tidak valid');return {...data,payload:rawServerPayload};}
      else if(data?.mode==='records'){
        if(!payloadEqual(data.scope||null,member.scope||null))throw Error('Scope delta cloud tidak cocok');
        try{return {...data,payload:applyRemoteRecords(rawServerPayload,data)}}catch(_){/* fallback full on incomplete inventory */}
      }else throw Error('Respons incremental cloud tidak valid');
    }
    const response=member.role==='admin'?await client.from('satria_state').select('payload,version,updated_at,updated_by').eq('organization_id',orgId).maybeSingle():await client.rpc('satria_get_scoped_state',{p_organization_id:orgId});
    if(!sameSession(context))return null;
    if(response.error)throw response.error;
    if(!response.data)throw Object.assign(Error('Snapshot tidak tersedia untuk akun ini.'),{code:'42501'});
    return response.data;
  }
  async function recoverPending(){
    const key=recoveryKey();if(!key||typeof DB==='undefined'||!DB?.kv||member.role==='viewer')return;
    const context=captureSession();
    try{
      await recoveryWrite;const row=await DB.kv.get(key);
      if(!sameSession(context))return;
      recoveryStamps.set(key,row?.stamp??(row?'legacy:'+row.at:null));
      if(!row?.v)return;
      const record=row.v;
      if(record.format!==1||!payloadEqual(record.scope,recoveryScope())){recoveryBlocked=true;setConflict([{collection:'scope',id:'antrean lama'}]);return}
      const merged=rebasePending(lastSyncedPayload,record.pending);
      if(merged.conflicts.length){recoveryBlocked=true;setConflict(merged.conflicts);status('Antrean offline masih tersimpan. Gunakan Unduh antrean pada panel Cloud sebelum menarik data ulang.','error');return}
      if(merged.changes.length){Object.assign(S,merged.payload,{users:S.users,dirty:true});if(typeof route==='function')route();requestAutosave('offline-recovery')}
      else await clearRecovery();
    }catch(e){if(sameSession(context)){recoveryBlocked=true;recoveryFailed=true;setConflict([]);status('Antrean offline tidak dapat dipulihkan. Jangan hapus data browser.','error')}}
  }
  async function downloadRecovery(){
    const key=recoveryKey(),context=captureSession();
    if(!key||typeof DB==='undefined'||!DB?.kv)return;
    await recoveryWrite;const row=await DB.kv.get(key);
    if(!sameSession(context)||!row?.v||!payloadEqual(row.v.scope,recoveryScope())){status('Tidak ada antrean yang dapat diunduh untuk cakupan akun aktif.','wait');return}
    // Revalidate authorization before exporting any stored record. The scope must
    // still be identical; never export a prior user's/OPD's data.
    const response=await getRemote(context);
    if(!sameSession(context)||!response||!payloadEqual(response.scope||null,member.scope||null)){status('Cakupan akses berubah; antrean tidak dapat diunduh.','error');return}
    const url=URL.createObjectURL(new Blob([JSON.stringify(row.v,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='SATRIA-antrean-perubahan.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function scheduleRemoteRefresh(delay=450){
    if(realtimeRefreshTimer||!member||!cloudStateReady||conflictActive||navigator.onLine===false||(document.hidden&&!S.dirty))return;
    delay=Math.max(delay,remoteRetryNotBefore-Date.now());
    const context=captureSession();
    realtimeRefreshTimer=setTimeout(()=>{
      realtimeRefreshTimer=null;if(!sameSession(context))return;
      if(autoSaveInFlight||trashBusy||refreshBusy||editingField()){scheduleRemoteRefresh(1000);return}
      void reconcileRemote();
    },delay);
  }
  async function reconcileRemote(){
    if(refreshPromise)return refreshPromise;
    if(!client||!member||!cloudStateReady||autoSaveInFlight||trashBusy||conflictActive||navigator.onLine===false)return false;
    const context=captureSession();refreshBusy=true;cancelAutosaveTimer();
    const task=(async()=>{
      try{
        const data=await getRemote(context);
        if(!sameSession(context)||!data)return false;
        if(!Number.isSafeInteger(Number(data.version))||Number(data.version)<version)throw Error('Versi cloud tidak valid');
        if(editingField()){scheduleRemoteRefresh(1000);return false}
        remoteRetryAttempt=0;remoteRetryNotBefore=0;lastScopeCheck=Date.now();
        if(data.mode==='unchanged'){remoteNoticePending=false;remoteNoticeVersion=0;return true}
        const pending=makePending(lastSyncedPayload,currentPayload());
        if(!installRemote(data.payload,data.scope,Number(data.version),pending))return false;
        remoteNoticePending=remoteNoticeVersion>version;
        if(!remoteNoticePending)remoteNoticeVersion=0;
        return true;
      }catch(e){
        if(!sameSession(context))return false;
        if(e?.code==='42501'||e?.status===401||e?.status===403){await clearRecovery();if(!sameSession(context))return false;resetCloudScopedView();cloudStateReady=false;lastSyncedPayload=null;rawServerPayload=null;if(typeof route==='function')route();applyUserLock()}
        remoteRetryNotBefore=Date.now()+Math.min(60000,2000*(2**Math.min(remoteRetryAttempt++,5)))+Math.floor(Math.random()*500);
        syncIndicator('Pemuatan cloud belum terkonfirmasi','error');status(friendlyError(e),'error');return false;
      }finally{
        if(sameSession(context)){refreshBusy=false;refreshPromise=null;if(!conflictActive&&cloudStateReady){if(remoteNoticePending&&remoteNoticeVersion>version){if(remoteRetryAttempt<6||S.dirty)scheduleRemoteRefresh()}else if(S.dirty)requestAutosave('remote-reconciled');}}
      }
    })();refreshPromise=task;return task;
  }
  function startRealtime(){
    if(!client||!member||!orgId)return;
    stopRealtime();
    const context=captureSession(),generation=realtimeGeneration;
    const current=()=>sameSession(context)&&generation===realtimeGeneration;
    const channelName='satria-sync-'+orgId;
    realtimeChannel=client.channel(channelName).on('postgres_changes',{
      event:'*',schema:'public',table:'satria_sync_events',filter:'organization_id=eq.'+orgId
    },payload=>{if(current())handleRealtimeNotice(payload?.new||payload?.old||{})}).subscribe(state=>{
      if(!current())return;
      realtimeHealthy=state==='SUBSCRIBED';realtimeClosed=state==='CLOSED';
      if(realtimeHealthy){syncIndicator('Cloud terhubung · realtime aktif','');void checkRemoteVersion()}
      else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(state))syncIndicator('Realtime terputus · sinkron cadangan aktif','wait');
    });
    // Supabase JS reconnects its own socket. Poll metadata only while visible and online;
    // a healthy channel needs fewer probes. A closed channel is rebuilt at bounded cadence.
    realtimePollTimer=setInterval(()=>{
      if(!current()||document.hidden||navigator.onLine===false)return;
      if(realtimeClosed){lastVersionCheck=0;startRealtime();return}
      if(!realtimeHealthy){void checkRemoteVersion();return}
      if(Date.now()-lastVersionCheck>=180000)void checkRemoteVersion();
    },45000);
  }
  function stopRealtime(){
    realtimeGeneration++;realtimeHealthy=false;realtimeClosed=false;
    if(realtimePollTimer){clearInterval(realtimePollTimer);realtimePollTimer=null}
    if(realtimeRefreshTimer){clearTimeout(realtimeRefreshTimer);realtimeRefreshTimer=null}
    if(realtimeChannel&&client){try{client.removeChannel(realtimeChannel)}catch(_){} }
    realtimeChannel=null;remoteNoticePending=false;remoteNoticeVersion=0;
  }
  async function checkRemoteVersion(){
    if(!client||!member||!cloudStateReady||navigator.onLine===false||document.hidden)return;
    if(versionCheckPromise)return versionCheckPromise;
    if(Date.now()-lastVersionCheck<15000)return;
    const context=captureSession();lastVersionCheck=Date.now();
    const task=(async()=>{try{
      const {data,error}=await client.from('satria_sync_events').select('version,actor_user_id,updated_at').eq('organization_id',orgId).maybeSingle();
      if(!sameSession(context))return;
      if(error)throw error;
      if(data&&Number(data.version)>version)handleRealtimeNotice(data);
      // A scoped user's assignments may change without a state-version increment.
      else if((!data||member.role!=='admin'&&Date.now()-lastScopeCheck>=180000)&&!conflictActive)scheduleRemoteRefresh();
    }catch(e){if(sameSession(context)){if(e?.code==='42501')scheduleRemoteRefresh();else console.warn('SATRIA Realtime version check:',e?.message||e)}}
    finally{if(sameSession(context))versionCheckPromise=null}})();
    versionCheckPromise=task;return task;
  }
  function handleRealtimeNotice(eventRow){
    if(!member||!eventRow)return;
    const remoteVersion=Number(eventRow.version)||0;
    if(!remoteVersion||remoteVersion<=version)return;
    remoteNoticePending=true;remoteNoticeVersion=Math.max(remoteNoticeVersion,remoteVersion);
    if(!autoSaveInFlight&&!trashBusy)scheduleRemoteRefresh();
  }
  async function pull(options={}){
    const opts=(options&&typeof options==='object'&&('source' in options||'silent' in options||'discardConfirmed' in options))?options:{};
    if(autoSaveInFlight||refreshBusy){
      if(opts.source==='realtime')return false;
      throw new Error('Sinkronisasi kirim masih berlangsung. Selesaikan dahulu sebelum menarik data cloud.');
    }
    const context=captureSession();
    const requestEpoch=++pullEpoch;
    const current=()=>sameSession(context)&&requestEpoch===pullEpoch;
    if(member&&(S.dirty||recoveryBlocked)&&!opts.discardConfirmed&&(cloudStateReady||member.role==='admin')){
      if(opts.source==='realtime'){handleRealtimeNotice({version:version+1,updated_by:null});return false}
      if(!confirm('Ada perubahan lokal yang belum tersinkron. Menarik data cloud akan mengganti perubahan lokal ini. Unduh Backup JSON terlebih dahulu jika ingin menyimpannya. Lanjutkan tarik data?'))return false;
    }
    const discardRecovery=Boolean(member&&(S.dirty||recoveryBlocked)&&!opts.discardConfirmed);
    cloudStateReady=false;setButtons();
    try{
      if(!client||!member)throw new Error('Hubungkan dan masuk terlebih dahulu.');
      status('Membaca snapshot sesuai scope akses…');
      let data=null,error=null,receivedScope=null;
      if(member.role==='admin'){
        const response=await client.from('satria_state').select('payload,version,updated_at,updated_by').eq('organization_id',orgId).maybeSingle();
        data=response.data;error=response.error;
      }else{
        // Non-admins never query satria_state directly. The security-definer RPC returns a whitelist-only projection.
        const response=await client.rpc('satria_get_scoped_state',{p_organization_id:orgId});
        error=response.error;
        const scoped=response.data;
        if(!error&&scoped&&typeof scoped==='object'){
          receivedScope=scoped.scope||null;
          data={payload:scoped.payload,version:scoped.version,updated_at:scoped.updated_at,updated_by:scoped.updated_by};
        }
      }
      if(!current())return false; // Ignore late replies from another user or older pull.
      if(error)throw error;
      if(!data)throw new Error('Snapshot/scoped state belum tersedia. Admin harus menginisialisasi snapshot dan menetapkan minimal satu OPD serta satu tahun untuk akun non-admin.');
      if(!data.payload||typeof data.payload!=='object'||!Array.isArray(data.payload.paket)||!Array.isArray(data.payload.opd))throw new Error('Respons snapshot tidak memiliki struktur SATRIA yang valid.');
      // Validate and project before ANY server-owned fields enter S or member.
      // A malformed RPC reply cannot transiently expose another OPD/year.
      const projected=member.role==='admin'?null:cloudScope.project(data.payload,receivedScope,member.role);
      const assignedOpds=projected?projected.assignedOpds:'all';
      const assignedYears=projected?projected.assignedYears:null;
      // A legacy admin snapshot can omit rupBank. Never retain the preceding
      // browser's Bank RUP via Object.assign when the server omits that key.
      const safePayload=projected?projected.payload:{...data.payload,rupBank:data.payload.rupBank??[]};
      if(!Array.isArray(safePayload.rupBank))throw Error('Respons Bank RUP cloud tidak valid.');
      const ui={...(S.ui||{})};
      if(opts.source==='trash'&&lastSyncedPayload&&makeDelta(lastSyncedPayload,currentPayload()).length){
        cloudStateReady=true;
        if(!installRemote(safePayload,receivedScope,Number(data.version),makePending(lastSyncedPayload,currentPayload())))throw Error('Arsip sudah diproses, tetapi perubahan lokal terkait perlu dicadangkan.');
        return true;
      }
      rawServerPayload=cloneJson(safePayload);
      Object.assign(S,safePayload,{ui,log:[],dirty:false,chat:[],chatCtx:null});
      if(projected)member.scope=projected.scope;
      S.users=[{id:'auth-'+member.id,nama:member.account_type==='ppkom'?'PPKom · '+member.email:member.email,username:member.email,role:roleName(member.role),opd:assignedOpds,years:assignedYears,aktif:true}];S.ui.user=S.users[0].id;
      if(typeof normalizeData==='function')normalizeData();
      const previousCloudVersion=version;
      version=Number(data.version)||0;S.dirty=false;cloudStateReady=true;window.SATRIA_CLOUD_ADMIN_IMPORT_READY=false;
      if(version!==previousCloudVersion)clearCloudTrash();
      if(projected){
        const allowedOpdSet=new Set(assignedOpds);
        if(assignedOpds.length===1)S.ui.opd=assignedOpds[0];
        else if(S.ui.opd!=='all'&&!allowedOpdSet.has(String(S.ui.opd)))S.ui.opd='all';
        if(!S.tahun.includes(Number(S.ui.tahun)))S.ui.tahun=S.tahun[0];
      }
      // Cloud changes now use an account/tab outbox, not a shared main snapshot.
      if(typeof DB!=='undefined'&&DB?.kv){try{await DB.kv.delete('main')}catch(_) {}}
      if(!current())return false;
      if(typeof route==='function')route();applyUserLock();
      lastSyncedPayload=currentPayload();conflictActive=false;S.dirty=false;lastScopeCheck=Date.now();
      if(remoteNoticeVersion<=version){remoteNoticePending=false;remoteNoticeVersion=0}
      if(discardRecovery)await clearRecovery();
      if(!current())return false;
      const scopeText=member.role==='admin'?'seluruh organisasi':`${member.scope.opd_ids.length} OPD · TA ${member.scope.years.join(', ')}`;
      status(accountName()+' · Data cloud dimuat sesuai scope '+scopeText+'. Versi '+version+' · diperbarui '+(data.updated_at||'waktu tidak tersedia')+'.','ok');
      syncIndicator('Tersinkron · versi '+version,'');
    }catch(e){
      if(!current())return false; // Do not clear data belonging to a newer session.
      if(opts.source==='trash'&&conflictActive){showError(e);return false}
      // Fail closed for every role: a failed cloud pull must never leave seed/stale data pushable.
      resetCloudScopedView();
      cloudStateReady=false;version=0;lastSyncedPayload=null;rawServerPayload=null;conflictActive=false;
      syncIndicator('Cloud belum tersinkron','error');
      if(member&&member.role!=='admin'){try{if(DB&&DB.kv)await DB.kv.delete('main')}catch(_){}}
      if(typeof route==='function')route();
      applyUserLock();
      showError(e);
    }
  }
  async function saveDeltaChanges(manual=false){
    if(!client||!member)throw new Error('Hubungkan dan masuk terlebih dahulu.');
    if(member.role==='viewer')throw new Error('Viewer hanya dapat membaca data sesuai scope OPD dan tahun.');
    if(!cloudStateReady||!lastSyncedPayload)throw new Error('Baseline cloud belum tersedia. Tarik data Supabase terlebih dahulu.');
    if(conflictActive||recoveryBlocked)throw new Error('Terdapat konflik versi. Buat backup lokal, tarik versi terbaru, lalu terapkan kembali perubahan yang diperlukan.');
    if(autoSaveInFlight||refreshBusy||trashBusy){autosyncRequested=true;return}
    if(navigator.onLine===false){void persistPending();syncIndicator('Offline · menunggu koneksi','wait');return}
    if(remoteNoticePending&&remoteNoticeVersion>version){scheduleRemoteRefresh();return}
    cancelAutosaveTimer();firstQueuedAt=0;
    const context=captureSession();
    autoSaveInFlight=true;autosyncRequested=false;
    try{
      void persistPending();
      const targetPayload=currentPayload();
      const changes=makeDelta(lastSyncedPayload,targetPayload);
      if(!changes.length){
        void clearRecovery();
        if(!makeDelta(lastSyncedPayload,currentPayload()).length){S.dirty=false;syncIndicator('Tersinkron · versi '+version,'');if(manual)status('Tidak ada perubahan yang perlu disinkronkan. Versi '+version+'.','ok')}
        return;
      }
      syncIndicator('Menyinkronkan '+changes.length+' perubahan…','wait');
      status('Mengirim perubahan per record dengan pemeriksaan versi…');
      // Batches are bounded; every transaction validates the expected version and applies only changed rows/fields.
      for(let i=0;i<changes.length;i+=50){
        const batch=changes.slice(i,i+50);
        const {data,error}=await client.rpc('satria_apply_state_delta',{
          p_organization_id:orgId,p_expected_version:version,p_changes:batch
        });
        if(!sameSession(context))return false; // Old session may have committed on server; never apply locally.
        if(error)throw error;
        const returnedVersion=Number(data?.version??data);
        if(!Number.isFinite(returnedVersion)||returnedVersion<=version)throw new Error('Respons delta sync tidak menyertakan versi baru yang valid. Periksa migrasi 20261028010000_satria_rup_bank_cloud_compat.sql dan migrasi sebelumnya.');
        version=returnedVersion;
        lastSyncedPayload=applyDeltaToPayload(lastSyncedPayload,batch);
        if(rawServerPayload)rawServerPayload=applyDeltaToPayload(rawServerPayload,batch);
        void persistPending();
      }
      window.SATRIA_CLOUD_ADMIN_IMPORT_READY=false;autoRetryAttempt=0;if(autoRetryTimer){clearTimeout(autoRetryTimer);autoRetryTimer=null}
      const latestLocal=currentPayload();
      const clean=!makeDelta(lastSyncedPayload,latestLocal).length;
      rebaseAttempts=0;void persistPending();
      S.dirty=!clean;
      if(clean){
        conflictActive=false;
        status('Perubahan tersimpan otomatis ke cloud. '+changes.length+' delta · versi '+version+'.','ok');
        syncIndicator('Tersinkron · versi '+version,'');
      }else{
        status('Perubahan yang tertangkap sudah tersimpan; ada perubahan baru selama proses berlangsung. Melanjutkan sinkronisasi…','ok');
        syncIndicator('Perubahan baru · antrean','wait');
        autosyncRequested=true;
      }
      applyUserLock();
    }catch(e){
      if(!sameSession(context))return false;
      const msg=String(e?.message||e||'Sinkronisasi gagal.');
      if(isVersionConflict(e)){
        // Organization-version contention is not a record conflict. Keep retrying
        // with capped jitter; only rebasePending may declare a real record conflict.
        rebaseAttempts++;
        remoteRetryNotBefore=Date.now()+Math.min(30000,450*2**Math.min(rebaseAttempts-1,6))+Math.floor(Math.random()*450);
        remoteNoticePending=true;remoteNoticeVersion=Math.max(remoteNoticeVersion,version+1);
        syncIndicator('Versi cloud berubah · menunggu penggabungan aman','wait');
      }else{
        syncIndicator('Gagal sinkron · data lokal tertahan','error');
        status('Perubahan belum terkonfirmasi di cloud. Detail: '+msg,'error');
        // Retry a temporary failure only, with bounded backoff. If a commit reply
        // was lost, the next version conflict/rebase recognizes the desired record.
        if(isTemporary(e)&&S.dirty){
          if(autoRetryTimer)clearTimeout(autoRetryTimer);
          const delay=Math.min(60000,2000*(2**Math.min(autoRetryAttempt++,5)))+Math.floor(Math.random()*500);
          autoRetryTimer=setTimeout(()=>{autoRetryTimer=null;if(sameSession(context)&&!conflictActive&&S.dirty)requestAutosave('network-retry')},delay);
          syncIndicator('Koneksi bermasalah · coba ulang otomatis','wait');
        }
      }
      if(manual&&!isVersionConflict(e))throw e;
    }finally{
      if(sameSession(context)){
      autoSaveInFlight=false;
      if(remoteNoticePending&&remoteNoticeVersion>version&&!conflictActive)scheduleRemoteRefresh();
      else{remoteNoticePending=false;remoteNoticeVersion=0;if(autosyncRequested&&!conflictActive&&S.dirty)requestAutosave('queued')}

      }
    }
  }
  async function push(){
    try{
      if(!client||!member)throw new Error('Hubungkan dan masuk terlebih dahulu.');
      if(member.role==='viewer')throw new Error('Viewer hanya dapat membaca data sesuai scope OPD dan tahun.');
      // Full snapshot replacement remains available only for an explicit administrator bootstrap/restore after importing a verified backup.
      if(member.role==='admin'&&!cloudStateReady&&window.SATRIA_CLOUD_ADMIN_IMPORT_READY===true){
        const payload=currentPayload();
        if(!confirm('Pemulihan Admin: kirim seluruh snapshot dari backup yang baru diimpor untuk menginisialisasi/memulihkan organisasi? Tindakan ini mengganti snapshot cloud. Lanjutkan hanya setelah memeriksa backup.'))return;
        status('Mengirim snapshot Admin secara eksplisit untuk bootstrap/pemulihan…');
        const context=captureSession();
        const {data,error}=await client.rpc('satria_save_state',{p_organization_id:orgId,p_expected_version:version,p_payload:payload});
        if(!sameSession(context))return; // Ignore old administrator bootstrap reply.
        if(error)throw error;
        version=Number(data)||version+1;rawServerPayload=cloneJson(payload);lastSyncedPayload=cloneJson(payload);S.dirty=false;cloudStateReady=true;conflictActive=false;window.SATRIA_CLOUD_ADMIN_IMPORT_READY=false;
        status('Snapshot pemulihan tersimpan. Versi '+version+'.','ok');syncIndicator('Tersinkron · versi '+version,'');applyUserLock();return;
      }
      await saveDeltaChanges(true);
    }catch(e){showError(e)}
  }
  let exitBusy=false;
  async function safeToLeave(){
    if(S.dirty&&!recoveryBlocked&&!recoveryFailed&&!conflictActive&&!autoSaveInFlight&&!refreshBusy&&!trashBusy&&navigator.onLine!==false)await saveDeltaChanges(true);
    if(S.dirty||recoveryBlocked||recoveryFailed||conflictActive||autoSaveInFlight||refreshBusy||trashBusy){if(S.dirty)await persistPending();open();status("Perubahan belum aman. Selesaikan sinkronisasi sebelum keluar atau berpindah halaman.","error");return false;}return true;
  }
  async function signOut(){
    if(exitBusy)return;exitBusy=true;
    try{
      if(!await safeToLeave())return;
      if(S.dirty||recoveryBlocked||recoveryFailed||autoSaveInFlight||refreshBusy){
        if(S.dirty&&!recoveryBlocked)await persistPending();
        status('Keluar ditahan: perubahan belum aman atau sinkronisasi masih berjalan. Simpan ke cloud. Jika konflik, unduh antrean lalu gunakan Tarik data untuk menyelesaikannya.','error');
        return;
      }
      explicitSignOut=true;
      const clearing=clearRecovery();
      const logoutEpoch=invalidateSession();
      await clearing;
      if(logoutEpoch!==sessionEpoch)return;
      cancelAutosaveTimer();if(autoRetryTimer){clearTimeout(autoRetryTimer);autoRetryTimer=null}stopRealtime();if(client){const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;}
      if(logoutEpoch!==sessionEpoch)return; // A different login took over during sign-out.
      window.SATRIA_MEDIA?.clear();
      clearCloudTrash();member=null;version=0;cloudStateReady=false;lastSyncedPayload=null;conflictActive=false;lastCloudConfirmedAt=null;
      window.dispatchEvent(new Event('satria:cloud-session-reset'));
      // `lastCloudErrorAt` and related state remain reset in the assignment below.
      lastCloudErrorAt=null;window.SATRIA_CLOUD_ADMIN_IMPORT_READY=false;orgId=$id('scOrg').value.trim();window.SATRIA_CLOUD_ROLE=null;window.SATRIA_CLOUD_MEMBER=null;
      resetCloudScopedView();
      // Never allow an old asynchronous scoped cache write to resurrect data after logout.
      const pending=pendingScopedSave;
      if(pending)try{await pending}catch(_){}
      if(logoutEpoch!==sessionEpoch)return;
      try{if(DB&&DB.kv)await DB.kv.delete('main')}catch(e){console.warn('Cache SATRIA tidak dapat dihapus setelah logout',e)}
      localUsersBackup=null;
      if(typeof render==='function')render();
      setButtons();applyUserLock();open();status('Berhasil keluar. Sesi tersimpan sudah dihapus; silakan login kembali jika ingin masuk.','ok');syncIndicator('Belum login ke cloud','muted');
    }catch(e){showError(e)}finally{explicitSignOut=false;exitBusy=false}
  }
  function downloadConfiguredHtml(){
    try{
      const cfg=readConfigFields();
      const clone=document.documentElement.cloneNode(true);
      const configScript=clone.querySelector('#satriaEmbeddedSupabaseConfig');
      if(!configScript)throw new Error('Blok konfigurasi tertanam tidak ditemukan di HTML.');
      const safeJson=JSON.stringify(cfg).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
      configScript.textContent='// Konfigurasi koneksi klien; jangan pernah menaruh service_role/secret key di sini.\nwindow.SATRIA_EMBEDDED_SUPABASE_CONFIG = '+safeJson+';';
      const blob=new Blob(['<!DOCTYPE html>\n'+clone.outerHTML],{type:'text/html;charset=utf-8'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='SATRIA-Framework-3-0-configured.html';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),2000);
      status('Salinan HTML dengan URL, anon key, dan Organization UUID tertanam berhasil diunduh. Kata sandi tidak disimpan.','ok');
    }catch(e){showError(e)}
  }
  document.addEventListener('DOMContentLoaded',()=>{});
  const openBtn=document.getElementById('satriaCloudOpen')||document.createElement('button');openBtn.type='button';openBtn.className='satria-cloud-btn';openBtn.id='satriaCloudOpen';openBtn.textContent='☁ Supabase';openBtn.title='Konfigurasi autentikasi dan sinkronisasi Supabase';
  const headerRight=document.getElementById('s401-tools')||document.querySelector('header .header-right');if(headerRight&&openBtn.parentElement!==headerRight)headerRight.insertBefore(openBtn,headerRight.firstChild);
  openBtn.addEventListener('click',open);syncIndicator('Belum login ke cloud','muted');
  window.addEventListener('online',()=>{if(member){autoRetryAttempt=0;remoteRetryAttempt=0;remoteRetryNotBefore=0;lastVersionCheck=0;if(autoRetryTimer){clearTimeout(autoRetryTimer);autoRetryTimer=null}if(S.dirty&&!conflictActive)requestAutosave('browser-online');void checkRemoteVersion();if(!cloudStateReady)void pull().then(async()=>{if(cloudStateReady){await recoverPending();startRealtime()}})}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&member){void checkRemoteVersion();if(remoteNoticePending)scheduleRemoteRefresh();if(S.dirty&&!conflictActive)requestAutosave('tab-visible')}});
  window.addEventListener('offline',()=>{if(member&&S.dirty){cancelAutosaveTimer();void persistPending();syncIndicator('Offline · antrean lokal','wait')}});
  const recoveryButton=document.createElement('button');recoveryButton.type='button';recoveryButton.textContent='Unduh antrean lokal';recoveryButton.title='Cadangkan perubahan offline untuk cakupan akun saat ini';recoveryButton.addEventListener('click',()=>downloadRecovery().catch(showError));
  $id('scPush')?.parentElement?.appendChild(recoveryButton);
  { const e=$id('scClose'); if(e) e.addEventListener('click',close); }
  if(modal) modal.addEventListener('click',e=>{if(e.target===modal)close()});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden)close()});
  { const _el=$id('scEmbedConfig'); if(_el) _el.addEventListener('click',downloadConfiguredHtml);$id('scSaveConfig').addEventListener('click',()=>{try{saveConfig();}catch(e){showError(e)}});$id('scConnect').addEventListener('click',connect);$id('scResetPassword').addEventListener('click',requestPasswordReset);$id('scSaveNewPassword').addEventListener('click',saveRecoveredPassword);$id('scCancelRecovery').addEventListener('click',()=>{$id('scRecoveryPanel').hidden=true;$id('scNewPassword').value='';$id('scConfirmNewPassword').value='';});$id('scPull').addEventListener('click',async()=>{const hadBaseline=cloudStateReady;try{await pull();if(!hadBaseline&&cloudStateReady){await recoverPending();startRealtime()}}catch(e){showError(e)}});$id('scPush').addEventListener('click',push);$id('scSignOut').addEventListener('click',signOut); }
  const saved=config();
  { const a=$id('scUrl'), b=$id('scKey'), c=$id('scOrg'); if(saved.url && a) a.value=saved.url; if(saved.key && b) b.value=saved.key; if(saved.org && c) c.value=saved.org; }
  if(window.render){const originalRender=window.render;window.render=function(){originalRender();applyUserLock()}}
  // SATRIA 3.0.55: grant the media module a live authenticated client; never expose service_role.
  window.SATRIA_MEDIA_GET_ACCESS=()=>({client,member,orgId,cloudStateReady});
  $id('scShowPassword')?.addEventListener('click',()=>{const p=$id('scPassword'),b=$id('scShowPassword');const show=p.type==='password';p.type=show?'text':'password';b.textContent=show?'Sembunyikan kata sandi':'Tampilkan kata sandi';b.setAttribute('aria-pressed',String(show));});
  for(const id of ['scEmail','scPassword','scWorkspaceChoice'])$id(id)?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void connect();}});
  // Pemulihan sesi iPhone/Android/PWA. HARUS menggunakan storageKey yang sama
  // dengan signInWithPassword(), tidak menggunakan default dari Supabase.
  function restorePersistedSession(showLoginIfMissing=true){
    if(loginBusy)return Promise.resolve(false);
    if(sessionRestorePromise)return sessionRestorePromise;
    sessionRestorePromise=(async()=>{
      const cfg=config();
      if(!cfg.url||!cfg.key||!cfg.org){
        if(showLoginIfMissing){open();status('Isi konfigurasi Supabase untuk mulai login.','');}
        return false;
      }
      try{
        orgId=cfg.org;
        const c=ensureCloudClient(cfg.url,cfg.key);
        if(showLoginIfMissing)status('Memulihkan sesi Supabase dari perangkat ini…');
        const {data,error}=await c.auth.getSession();
        if(error)throw error;
        if(!data?.session){
          if(showLoginIfMissing){open();status('Belum ada sesi aktif pada HP/browser ini. Silakan login sekali; setelah itu sesi akan diingat.','');}
          return false;
        }
        if(member&&cloudStateReady){close();return true;}
        if(requestedWorkspace()&&requestedWorkspace()!==cfg.org){open();status("Workspace lain diminta. Gunakan profil browser terpisah atau keluar dari workspace lama setelah sinkronisasi.","error");return false;}
        if(!await chooseLoginWorkspace())return false;
        await loadMembership(); // getUser + membership/RLS + pull; bukan sekadar percaya data localStorage.
        if(cloudStateReady){close();return true;}
        if(showLoginIfMissing){open();status('Sesi ditemukan, tetapi data organisasi belum dapat dimuat. Periksa koneksi lalu tekan Masuk ke SATRIA tanpa mengetik password.','error');}
        return false;
      }catch(e){
        showError(e);
        if(showLoginIfMissing)open();
        return false;
      }
    })().finally(()=>{sessionRestorePromise=null});
    return sessionRestorePromise;
  }
  $id("scLogoutQuick")?.addEventListener("click",signOut);
  $id("scPlatformQuick")?.addEventListener("click",async()=>{if(exitBusy)return;exitBusy=true;try{if(await safeToLeave())window.location.assign("./commercial.html");}catch(e){open();showError(e)}finally{exitBusy=false}});
  // Jangan tampilkan popup login selama sesi masih sedang diperiksa.
  restorePersistedSession(true).catch(showError);
  window.addEventListener('online',()=>{if(!member)restorePersistedSession(false).catch(showError)});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!member)restorePersistedSession(false).catch(showError)});

  // Read-only roster for package responsibility; never expose credentials or modify membership.
  window.SATRIA_PACKAGE_OPERATORS=async function(opd,year){
    const context=captureSession();
    const valid=()=>sameSession(context)&&context.member?.role==='admin'&&!!context.orgId&&cloudStateReady;
    if(!valid())throw new Error('Login Admin dan tarik data cloud terlebih dahulu.');
    const candidates=new Map();
    for(let page=1;page<=2000;page++){
      const {data,error}=await context.client.functions.invoke('admin-list-users',{body:{organization_id:context.orgId,page,page_size:50}});
      if(!valid())throw new Error('Sesi Admin berubah.');
      if(error||data?.ok!==true||data.organization_id!==context.orgId||!Array.isArray(data.users)||Number(data.page)!==page||!Number.isSafeInteger(Number(data.total))||Number(data.total)<0)throw new Error('Daftar operator cloud tidak dapat dimuat. Periksa fungsi admin-list-users.');
      for(const u of data.users){if(u.role==='operator'&&u.active===true&&u.id&&Array.isArray(u.opd_ids)&&u.opd_ids.map(String).includes(String(opd))&&Array.isArray(u.year_ids)&&u.year_ids.map(Number).includes(Number(year)))candidates.set(String(u.id),{id:'auth-'+u.id,nama:String(u.display_name||u.email||u.id)});}
      if(page*50>=Number(data.total))return [...candidates.values()].sort((a,b)=>a.nama.localeCompare(b.nama,'id-ID'));
      if(data.users.length!==50)throw new Error('Daftar operator tidak lengkap. Muat ulang.');
    }
    throw new Error('Daftar operator melebihi batas.');
  };

  // Stage 5B: instantiate administration UI with LIVE session, no duplicate listeners.
  for(const install of ['SATRIA_INSTALL_CLOUD_ADMIN_CREATE','SATRIA_INSTALL_CLOUD_ADMIN_ROSTER']){
    if(typeof window[install]!=='function')
      throw new Error('Modul administrasi cloud SATRIA tidak lengkap; periksa cache PWA.');
    window[install](()=>({client,member,orgId}));
    // An installer exposes no service credentials and is removed after initialization.
    delete window[install];
  }

})();
