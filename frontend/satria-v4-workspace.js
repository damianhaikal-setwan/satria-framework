/* SATRIA NEXT 4.0.0: read-only projection over existing package state.
 * Never writes business data, infers legal validity, overrides scopes or issues documents.
 * Every action goes to an existing, context-specific editor or generator.
 */
(function(root,factory){
  'use strict';
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root&&typeof root.document!=='undefined')root.SATRIA_V4=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(root){
  'use strict';
  const H=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const arr=v=>Array.isArray(v)?v:[];
  const text=v=>String(v??'').trim();
  const num=v=>Number.isFinite(Number(v))?Number(v):0;
  const yes=v=>text(v)!=='';
  const norm=v=>text(v).toLowerCase();
  const pct=(a,b)=>b>0?Math.round(a/b*100):0;
  const money=n=>'Rp '+Math.round(num(n)).toLocaleString('id-ID');
  const fmt=n=>Number(n).toLocaleString('id-ID');
  const enc=v=>encodeURIComponent(String(v??''));
  const route=(page,id)=>'#'+page+(id==null?'':'/'+enc(id));
  const spse=p=>p?.jalurPengadaan==='SPSE_MONITOR'&&!!p.spseMonitoring;
  const docDefs=[
    ['nodis','Nota Dinas','Perencanaan'],['idkb','Identifikasi Kebutuhan Pengadaan','Perencanaan'],
    ['spek','Spesifikasi Teknis','Persiapan'],['dpp','Dokumen Persiapan Pengadaan (DPP)','Persiapan'],
    ['rfi','Hasil Permintaan Informasi (RFI)','Persiapan'],['survei','Survei Harga','Persiapan'],['lamp','Lampiran Referensi Harga','Persiapan'],
    ['reviu','Berita Acara Reviu DPP','Persiapan'],['sppbj','Surat Perintah Pengadaan kepada PP','Persiapan'],
    ['bahepe','Berita Acara Evaluasi Penyedia','Pemilihan'],['metode','Formulir Penetapan E-Purchasing','Pemilihan'],
    ['hpsnego','HPS dan Negosiasi','Pemilihan'],['kknego','Kertas Kerja Negosiasi','Pemilihan'],
    ['bahp','Berita Acara Hasil Pemilihan','Pemilihan'],['analisa','Analisis Kewajaran Harga dan Bukti','Pemilihan']
  ];
  // Cloud default is fail-closed until an authenticated, scoped baseline is loaded.
  function selectVisible(rows,context){
    const c=context||{},year=Number(c.year);
    if(!Number.isFinite(year))return [];
    if(c.configured&&(!c.ready||!['admin','operator','viewer'].includes(c.role)|| (c.role==='admin'&&!c.superAdmin) || (c.role!=='admin'&&(!Array.isArray(c.scope?.opdIds)||!Array.isArray(c.scope?.years)))))return [];
    const scope=c.configured&&c.role!=='admin'?c.scope:null;
    if(scope&&!scope.years.map(Number).includes(year))return [];
    return arr(rows).filter(p=>p&&yes(p.id)&&!p.arsip&&Number(p.tahun)===year&&(c.opd==='all'||String(p.opd)===String(c.opd))&&(!scope||scope.opdIds.map(String).includes(String(p.opd))));
  }
  function classify(p,kind){
    if(kind?.jkk)return 'jkk';
    if(spse(p))return 'spse';
    if(/e[- ]?purchasing/i.test(text(p?.metodePemilihan)))return 'ep';
    return 'unknown';
  }
  function nativeTarget(p,kind,tab='data'){
    if(kind==='jkk')return {page:'jkk',step:tab==='rincian'?'biaya':undefined};
    if(kind==='spse')return {page:'spse'};
    return {page:'paket',tab};
  }
  function stage(key,label,checks,target,note=''){
    const xs=arr(checks).filter(c=>c.applicable!==false);
    const done=xs.filter(c=>c.ok).length;
    return {key,label,checks:xs,done,total:xs.length,status:xs.length?(done===xs.length?'recorded':done?'partial':'missing'):'na',target,note};
  }
  const ck=(label,ok)=>({label,ok:!!ok});
  function assess(p,deps={}){
    const kind=classify(p,deps.kind),m=p.spseMonitoring||{},items=arr(p.items),d=deps.jkk||{},financial=deps.financial||{};
    const hps=financial.complete?financial.total:null;
    const hasHps=hps!==null&&Number.isFinite(Number(hps))&&Number(hps)>0;
    const identity=stage('planning','Perencanaan',[
      ck('Nama dan kode RUP',yes(p.nama)&&yes(p.rup)),ck('Pagu paket positif',num(p.pagu)>0),
      ck('Jenis dan metode diketahui',yes(p.jenisPengadaan)&&yes(m.method||p.metodePemilihan)),
      ck('Referensi Bank RUP cocok',deps.rupLinked)
    ],nativeTarget(p,kind),'Data perencanaan pada SATRIA, bukan penetapan RUP.');
    let prep,selection,contract,handover;
    const hpsChecks=[ck('Rincian biaya dan HPS tercatat',hasHps),ck('HPS tidak melampaui pagu',hasHps&&num(p.pagu)>0&&Number(hps)<=num(p.pagu))];
    const recordedStage=(k)=>arr(m.stages).some(s=>s.key===k&&yes(s.actual));
    if(kind==='ep'){
      const valid=items.length>0&&items.every(i=>yes(i.nama)&&num(i.vol)>0&&num(i.hs)>0&&yes(i.satuan));
      prep=stage('preparation','Persiapan',[...hpsChecks,ck('Nama, volume, satuan dan harga rincian',valid),ck('Tanggal DPP dan PPK tercatat',yes(p.tglDpp)&&deps.ppkActive)],{page:'paket',tab:!valid||!hasHps||Number(hps)>num(p.pagu)?'rincian':'data'},'DPP dan HPS tetap diperiksa pejabat berwenang.');
      selection=stage('selection','Pemilihan',[ck('Referensi harga tercatat untuk setiap rincian',items.length&&items.every(i=>arr(p.penawaran).some(w=>num(w.catalogRefs?.[i.id]?.displayPrice)>0&&yes(w.catalogRefs?.[i.id]?.link)))),ck('Penawaran tercatat',arr(p.penawaran).length),ck('Pemenang memenuhi pemeriksaan aplikasi',deps.award)],{page:'paket',tab:'nego'});
      contract=stage('contract','Kontrak',[],null,'Administrasi kontrak lengkap e-Purchasing belum dicakup oleh ruang kerja 4.0.0. Status pembayaran bukan kontrak.');
      handover=stage('handover','Serah terima',[],null,'Belum ada pemeriksaan BAST e-Purchasing yang terstruktur.');
    }else if(kind==='jkk'){
      prep=stage('preparation','Persiapan',[...hpsChecks,ck('HPS PPK direferensikan',yes(d.hpsPPK)),ck('Referensi KAK tersedia',yes(d.refKak))],{page:'jkk',step:'meta'},'Sumber HPS dari kertas kerja JKK.');
      selection=stage('selection','Pemilihan',[ck('Reviu tercatat',deps.jkkProgress?.reviu>0),ck('Kualifikasi tercatat',deps.jkkProgress?.kua>0),ck('Evaluasi penawaran tercatat',deps.jkkProgress?.pen>0)],{page:'jkk',step:'reviu'},'Indikator hanya keberadaan catatan, bukan kelulusan atau kelengkapan semua butir.');
    }else if(kind==='spse'){
      const pl=norm(m.method||p.metodePemilihan)==='pengadaan langsung';
      prep=stage('preparation','Persiapan',pl?[...hpsChecks,ck('Tanggal aktual persiapan tercatat',recordedStage('persiapan'))]:[ck('Kode atau nomor SPSE tercatat',yes(m.tenderCode)),ck('Tanggal aktual persiapan tercatat',recordedStage('persiapan'))],pl?{page:'paket',tab:'rincian'}:{page:'spse'},pl?'Rincian HPS pendukung Pengadaan Langsung.':'Mengikuti informasi resmi SPSE, tidak menilai HPS yang tidak dicatat pada jalur ini.');
      selection=stage('selection','Pemilihan',[ck('Tanggal penawaran aktual',recordedStage('penawaran')),ck('Tanggal evaluasi aktual',recordedStage('evaluasi')),ck('Tanggal hasil pemilihan aktual',recordedStage('penetapan'))],{page:'spse'},'Metode dan kejadian khusus (mis. tidak ada penawaran) perlu ditinjau pada sumber resmi.');
    }else{
      prep=stage('preparation','Persiapan',[],null,'Jenis/metode perlu dikonfirmasi.');
      selection=stage('selection','Pemilihan',[],null,'Generator tidak direkomendasikan sebelum metode dikenali.');
    }
    if(spse(p)){
      contract=stage('contract','Kontrak',[ck('Nomor dan nilai kontrak tercatat',yes(m.contractNo)&&num(deps.contract)>0),ck('Tanggal akhir kontrak tercatat',yes(m.contractEnd))],{page:'spse'},'Catatan kontrak SPSE, bukan pengesahan kontrak.');
      handover=norm(m.method||p.metodePemilihan)==='pengadaan langsung'?stage('handover','Serah terima',[],null,'Profil monitoring Pengadaan Langsung belum mencakup serah terima.'):stage('handover','Serah terima',[ck('Tanggal serah terima tercatat',recordedStage('serahterima'))],{page:'spse'},'Bukti serah terima asli harus diperiksa.');
    }
    contract=contract||stage('contract','Kontrak',[],null,'Belum dipantau pada jalur ini.');
    handover=handover||stage('handover','Serah terima',[],null,'Belum dipantau pada jalur ini.');
    const stages=[identity,prep,selection,contract,handover],total=stages.reduce((a,x)=>a+x.total,0),done=stages.reduce((a,x)=>a+x.done,0);
    const cancelled=spse(p)&&m.phase==='Dibatalkan';
    const next=cancelled?null:stages.find(x=>x.total&&x.done<x.total)||null;
    const status=cancelled?'cancelled':spse(p)&&handover.done===handover.total&&handover.total?'handover':kind==='ep'&&p.tindakLanjut?.status==='paid'?'paid':next?'attention':'recorded';
    return {p,kind,stages,done,total,progress:pct(done,total),next,status,hps:hasHps?Number(hps):null,hpsSource:financial.sourceLabel||'Rincian paket',contract:spse(p)&&yes(m.contractNo)&&num(deps.contract)>0?num(deps.contract):null,award:kind==='ep'&&deps.award?num(deps.awardValue):null,evidence:arr(p.ppEkosistem?.evidence).length};
  }
  const stateLabel={attention:'Perlu tindak lanjut',handover:'Serah terima tercatat',paid:'Pembayaran E-P tercatat selesai',recorded:'Indikator terisi',cancelled:'Dibatalkan tercatat'};
  function aggregate(models){
    const rows=arr(models),counts=Object.fromEntries(Object.keys(stateLabel).map(k=>[k,0]));
    let allocation=0,hps=0,hpsCount=0,contract=0,award=0,awardCount=0,contractCount=0;
    const stages={};
    for(const x of rows){
      counts[x.status]=(counts[x.status]||0)+1;allocation+=num(x.p.pagu);
      if(x.hps!==null){hps+=x.hps;hpsCount++}
      if(x.award!==null){award+=x.award;awardCount++}
      if(x.contract!==null){contract+=x.contract;contractCount++}
      if(x.status==='cancelled')continue;
      for(const s of x.stages){const entry=stages[s.key]||(stages[s.key]={label:s.label,done:0,total:0,packages:0});entry.done+=s.done;entry.total+=s.total;if(s.total)entry.packages++;}
    }
    return {counts,count:rows.length,allocation,hps,hpsCount,contract,contractCount,award,awardCount,stages};
  }
  function context(){
    const c=Boolean(root.SATRIA_CLOUD_CONFIGURED),a=root.SATRIA_SYNC_HEALTH?.inspect?.(),m=root.SATRIA_CLOUD_MEMBER;
    return {configured:c,ready:!c||!!(a?.authenticated&&a?.baselineLoaded&&m),role:root.SATRIA_CLOUD_ROLE,superAdmin:m?.is_super_admin===true,scope:typeof activeCloudScope==='function'?activeCloudScope():null,year:S.ui.tahun,opd:S.ui.opd};
  }
  const visible=()=>selectVisible(S.paket,context());
  function lookup(id){return visible().find(p=>String(p.id)===String(id));}
  function runtimeModel(p,bankIndex){
    const links=typeof satriaRupLinks==='function'?satriaRupLinks(p):arr(p.rupBankIds).concat(p.rupBankId||[]).filter(Boolean);
    const scopeKey=r=>String(r.opd)+'|'+Number(r.tahun)+'|'+norm(r.rup);
    const rupLinked=links.length?links.every(id=>{const r=bankIndex.ids.get(String(id));return r&&String(r.opd)===String(p.opd)&&Number(r.tahun)===Number(p.tahun)})&&(!yes(p.rup)||norm(bankIndex.ids.get(String(links[0]))?.rup)===norm(p.rup)):bankIndex.keys.has(scopeKey(p));
    // Pass only the matching candidate RUPs instead of rescanning the complete bank for each package.
    const rb=links.length?links.map(id=>bankIndex.ids.get(String(id))).filter(Boolean):bankIndex.byKey.get(scopeKey(p))||[];
    const financial=root.SATRIA_PL_INTEGRATION?.financial?.(p,rb)||{};
    const kind=financial.kind||{};
    const jkk=kind.jkk?root.SATRIA_JKK_CORE?.model?.(p.kkJkk):null;
    const jkkProgress=jkk?root.SATRIA_JKK_CORE?.progress?.(jkk,root.SATRIA_JKK_SCHEMA):null;
    const ep=classify(p,kind)==='ep',winner=ep&&typeof pemenang==='function'?pemenang(p):null;
    return assess(p,{kind,financial,jkk,jkkProgress,rupLinked,ppkActive:arr(S.pejabat).some(x=>String(x.id)===String(p.ppk)&&String(x.opd)===String(p.opd)&&x.aktif!==false),award:!!winner,awardValue:winner?.t,contract:spse(p)&&typeof satriaSpseContractValue==='function'?satriaSpseContractValue(p.spseMonitoring):null});
  }
  function models(){
    const bank=selectVisible(S.rupBank,context()),ids=new Map(),keys=new Set(),byKey=new Map();
    for(const r of bank){const k=String(r.opd)+'|'+Number(r.tahun)+'|'+norm(r.rup);ids.set(String(r.id),r);keys.add(k);if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(r);}
    return visible().map(p=>runtimeModel(p,{rows:bank,ids,keys,byKey}));
  }
  const kindLabel={ep:'E-Purchasing',jkk:'PL · JKK',spse:'SPSE',unknown:'Metode belum dikenali'};
  const scopeText=()=> 'TA '+H(S.ui.tahun)+' · '+(S.ui.opd==='all'?'Semua OPD dalam cakupan':H(O(S.ui.opd).singkat||O(S.ui.opd).nama||'OPD'));
  const roleLabel=()=>{if(root.SATRIA_CLOUD_CONFIGURED&&!context().ready)return 'Belum masuk / memuat data';const m=root.SATRIA_CLOUD_MEMBER;return m?.is_super_admin?'Super Admin':m?.membership_role==='admin'?'Admin OPD':m?.account_type==='ppkom'?'PPKom':cur()?.role||'Viewer';};
  const panel=(title,body,other='')=>'<section class="v4-panel"><div class="v4-panel-head"><h3>'+H(title)+'</h3>'+other+'</div>'+body+'</section>';
  const badge=(label,tone='neutral')=>'<span class="v4-badge '+tone+'">'+H(label)+'</span>';
  const metric=(label,value,sub,tone='',drill='')=>{
    const contents='<span>'+H(label)+'</span><strong>'+H(value)+'</strong><small>'+H(sub)+'</small>';
    return drill?'<a class="v4-metric '+tone+' v41-drill" href="#workspace" data-v41-drill="'+H(drill)+'" aria-label="'+H(label+' — lihat paket')+'">'+contents+'<span class="v41-drill-link">Lihat paket →</span></a>':'<div class="v4-metric '+tone+'">'+contents+'</div>';
  };
  const bar=(done,total)=>'<div class="v4-track" role="progressbar" aria-label="Indikator tercatat" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct(done,total)+'"><span style="width:'+pct(done,total)+'%"></span></div>';
  const moneyMaybe=v=>v===null?'—':money(v);
  const go=(page,id,label,opts={})=>'<a class="v4-button '+(opts.primary?'primary':'')+'" href="'+H(route(page,id))+'" '+(opts.tab?'data-v4-tab="'+H(opts.tab)+'" ':'')+(opts.doc?'data-v4-doc="'+H(opts.doc)+'" ':'')+(opts.step?'data-v4-jkk="'+H(opts.step)+'" ':'')+'>'+H(label)+'</a>';
  const target=(x,label)=>x&&x.target?go(x.target.page,x.p?.id||x.id,label,{...x.target}):'';
  const evidenceLink=p=>go('kerja',p.id,'Catatan dan bukti');
  function navActions(p){
    return '<div class="v4-actions">'+go('workspace',p.id,'Ruang kerja 360°')+go('doccenter',p.id,'Pusat dokumen')+'</div>';
  }
  function noData(message){return '<div class="v4-empty">'+H(message)+'</div>';}
  function readyMessage(){const c=context();return c.configured&&!c.ready?'Masuk dan tunggu data Supabase selesai dimuat. Data akun lain tidak akan ditampilkan.':'Belum ada paket aktif dalam TA dan OPD terpilih.';}
  function hero(title,desc,actions=''){
    return '<section class="v4-hero"><div><div class="v4-context">'+scopeText()+' · '+H(roleLabel())+'</div><h2>'+H(title)+'</h2><p>'+H(desc)+'</p></div><div class="v4-actions">'+actions+'</div></section>';
  }
  const statusTone=k=>k==='attention'?'warning':k==='cancelled'?'neutral':k==='recorded'?'info':'success';
  const statusBadge=x=>badge(stateLabel[x.status],statusTone(x.status));
  function modelRow(x){
    const p=x.p;
    return '<article class="v4-row"><div class="v4-row-name"><a href="'+H(route('workspace',p.id))+'">'+H(p.nama||'Paket tanpa nama')+'</a><small>RUP '+H(p.rup||'—')+' · '+H(O(p.opd).singkat||O(p.opd).nama||p.opd)+' · '+H(kindLabel[x.kind])+'</small></div><div>'+statusBadge(x)+'<small class="v4-row-next">'+H(x.next?x.next.label:'Tidak ada saran otomatis')+'</small></div><div class="v4-row-progress"><b>'+x.done+'/'+x.total+'</b>'+bar(x.done,x.total)+'</div><div class="v4-row-amount"><small>Pagu paket</small><b>'+H(money(p.pagu))+'</b></div>'+go('workspace',p.id,'Buka')+'</article>';
  }
  function dashboard(){
    const xs=models(),a=aggregate(xs),attention=xs.filter(x=>x.status==='attention');
    const ids=new Set(xs.filter(x=>x.status!=='cancelled').map(x=>String(x.p.id)));
    const alerts=ids.size&&typeof satriaOpsAlerts==='function'?arr(satriaOpsAlerts()).filter(x=>ids.has(String(x.id))):[];
    const alertHtml=alerts.slice(0,6).map(x=>'<div class="v4-task"><div>'+badge(x.level||'Periksa',x.level==='Tinggi'?'warning':'info')+'<a href="'+H(route('workspace',x.id))+'">'+H(x.name||x.code)+'</a><p>'+H(x.message)+'</p><small>'+H(x.when||'')+' · '+H(x.action||'Periksa catatan resmi')+'</small></div>'+go('spse',x.id,'Periksa')+'</div>').join('');
    const role=roleLabel(),roleActions=role==='Super Admin'||role==='Admin'?go('user',null,'Pengguna dan hak akses'):role==='Viewer'?go('lap',null,'Laporan dan Analisis'):go('kerja',null,'Ruang Kerja PP');
    const entries=Object.entries(stateLabel),tones=['#d59b28','#168b75','#238caa','#5679d0','#8794a8'];let angle=0;
    const stops=entries.map(([k],i)=>{const start=angle;angle+=a.count?a.counts[k]/a.count*360:0;return tones[i]+' '+start+'deg '+angle+'deg';}).join(',');
    const doughnut='<div class="v4-donut-wrap"><div class="v4-donut" style="background:'+(a.count?'conic-gradient('+stops+')':'var(--v4-line)')+'"><div><strong>'+fmt(a.count)+'</strong><small>Paket aktif</small></div></div><div class="v4-legend">'+entries.map(([k,l],i)=>'<a href="#workspace" data-v41-drill="'+H(k)+'"><i style="background:'+tones[i]+'"></i><span>'+H(l)+'</span><b>'+fmt(a.counts[k]||0)+'</b></a>').join('')+'</div></div>';
    const allStages=['planning','preparation','selection','contract','handover'];
    const stageTitles=['Perencanaan','Persiapan','Pemilihan','Kontrak','Serah terima'];
    const stageHtml=allStages.map((k,i)=>{const s=a.stages[k]||{label:stageTitles[i],done:0,total:0,packages:0};return '<div class="v4-stagebar"><div><b>'+H(s.label)+'</b><span>'+ (s.total?s.done+'/'+s.total+' indikator · '+s.packages+' paket':'Belum tercakup')+'</span></div>'+bar(s.done,s.total)+'</div>';}).join('');
    const task=attention.slice(0,6).map(x=>'<div class="v4-task"><div><a href="'+H(route('workspace',x.p.id))+'">'+H(x.p.nama||x.p.rup)+'</a><small>RUP '+H(x.p.rup||'—')+' · '+H(x.next.label)+'</small><p>'+H(x.next.checks.find(c=>!c.ok)?.label||'Periksa data')+'</p></div>'+go(x.next.target?.page||'workspace',x.p.id,'Tindak lanjuti',{...x.next.target})+'</div>').join('');
    return '<div class="v4-shell s401-dashboard no-print">'+hero('Command Center Pengadaan','Pantau data yang tersedia pada paket aktif dan lanjutkan pekerjaan tanpa mengisi ulang.',go('workspace',null,'Buka ruang kerja',{primary:true})+go('doccenter',null,'Pusat dokumen')+'<button type="button" class="v4-button" data-s4-action="palette-open">Cari menu</button>')+
      '<div class="v4-kpis">'+metric('Paket aktif',fmt(a.count),'Semua jalur di filter aktif','blue','all')+metric('Alokasi pagu paket',money(a.allocation),'Jumlah alokasi paket, bukan pagu RUP unik','teal','all')+metric('HPS rincian tercatat',money(a.hps),a.hpsCount+' paket dengan HPS','violet','hps')+metric('Perlu tindak lanjut',fmt(a.counts.attention),'Saran dari data, bukan keputusan resmi','warning','attention')+'</div>'+
      '<div class="v4-grid2">'+panel('Distribusi status paket',doughnut)+panel('Indikator siklus pengadaan',stageHtml+'<p class="v4-muted">Tidak termasuk indikator yang tidak tercakup dan paket dibatalkan.</p>')+'</div>'+
      '<div class="v4-grid2">'+panel('Prioritas kerja',task||noData(xs.length?'Tidak ada saran kelengkapan otomatis pada paket aktif. Tetap periksa bukti.':readyMessage()),go('workspace',null,'Lihat semua'))+panel('Ringkasan nilai tercatat','<div class="v4-finance">'+metric('Penetapan E-P tervalidasi',money(a.award),a.awardCount+' paket; bukan nilai kontrak')+metric('Nilai kontrak SPSE',money(a.contract),a.contractCount+' paket bernomor kontrak')+'</div><div class="v4-actions">'+go('finance',null,'Keuangan & Kontrak')+go('monitor',null,'Pusat Monitoring')+'</div><p class="v4-muted">Sumber nilai dan status dari SATRIA terakhir dimuat, bukan pembaruan langsung sistem resmi.</p>')+'</div>'+
      '<div class="v4-grid2">'+panel('Peringatan jadwal dan kontrak',alertHtml||noData('Tidak ada peringatan SPSE yang terdeteksi dari data aktif.'),go('monitor',null,'Monitoring'))+panel('Akses pekerjaan','<div class="v4-actions">'+roleActions+go('quality',null,'Kualitas Data')+go('panduan',null,'Panduan Penggunaan')+'</div><p class="v4-muted">Menu mengikuti peran akun. Aplikasi tidak mengubah hak akses, jadwal atau keputusan pengadaan.</p>')+'</div>'+
      '<div class="v4-legacy-caption"><h3>Analitik dan ringkasan rinci</h3><p>Dashboard asli, Bank RUP, laporan dan analisis tetap tersedia di bawah.</p></div></div>';
  }
  let filter={query:'',kind:'all',status:'all',hps:'all',page:1},docFilter={query:'',kind:'all',status:'all',hps:'all',page:1},typesFilter='all';
  function rowList(xs,f,mode){
    const query=norm(f.query);
    const filtered=xs.filter(x=>(f.kind==='all'||x.kind===f.kind)&&(f.status==='all'||x.status===f.status)&&(f.hps!=='recorded'||x.hps!==null)&&(!query||[x.p.nama,x.p.rup,x.p.jenisPengadaan,O(x.p.opd).singkat,O(x.p.opd).nama].some(v=>norm(v).includes(query))));
    const size=12,pages=Math.max(1,Math.ceil(filtered.length/size));f.page=Math.max(1,Math.min(f.page,pages));
    const shown=filtered.slice((f.page-1)*size,f.page*size);
    return '<div class="v4-list-meta">'+filtered.length+' dari '+xs.length+' paket · halaman '+f.page+'/'+pages+'</div>'+
      (shown.length?shown.map(x=>mode==='docs'?'<article class="v4-row v4-doc-pick"><div class="v4-row-name"><a href="'+H(route('doccenter',x.p.id))+'">'+H(x.p.nama||'Paket tanpa nama')+'</a><small>RUP '+H(x.p.rup||'—')+' · '+H(kindLabel[x.kind])+' · '+H(O(x.p.opd).singkat||x.p.opd)+'</small></div>'+statusBadge(x)+go('doccenter',x.p.id,'Pilih paket',{primary:true})+'</article>':modelRow(x)).join(''):noData(xs.length?'Tidak ada paket yang cocok dengan filter.':readyMessage()))+
      '<div class="v4-pager"><button type="button" data-v4-page="prev" '+(f.page<=1?'disabled':'')+'>Sebelumnya</button><button type="button" data-v4-page="next" '+(f.page>=pages?'disabled':'')+'>Berikutnya</button></div>';
  }
  function listView(mode){
    const docs=mode==='docs',f=docs?docFilter:filter,xs=models();
    const options=(obj,v)=>Object.entries(obj).map(([k,l])=>'<option value="'+H(k)+'" '+(v===k?'selected':'')+'>'+H(l)+'</option>').join('');
    return '<div class="v4-shell no-print">'+hero(docs?'Pusat Dokumen':'Ruang Kerja Paket 360°',docs?'Pilih paket untuk menemukan generator yang sesuai.':'Pilih paket untuk melihat catatan, indikator, dan tindakan yang tersedia.',go(docs?'workspace':'doccenter',null,docs?'Ruang kerja':'Pusat dokumen')+go('dash',null,'Command Center'))+
      '<section class="v4-panel"><div class="v4-filter"><label>Cari paket / kode RUP<input id="v4-query" value="'+H(f.query)+'" placeholder="Nama, RUP, OPD…" autocomplete="off"></label><label>Jalur<select id="v4-kind">'+options({all:'Semua jalur',...kindLabel},f.kind)+'</select></label><label>Status data<select id="v4-status">'+options({all:'Semua status',...stateLabel},f.status)+'</select></label>'+(!docs?'<label>HPS rincian<select id="v41-hps-filter">'+options({all:'Semua',recorded:'HPS tercatat'},f.hps)+'</select></label>':'')+'<button type="button" data-v4-reset>Reset filter</button></div><div id="v4-rows">'+rowList(xs,f,mode)+'</div></section></div>';
  }
  function detail(x){
    const p=x.p;
    const cards=x.stages.map(s=>'<article class="v4-stage-card"><div class="v4-stage-top"><h4>'+H(s.label)+'</h4>'+badge(s.status==='na'?'Belum tercakup':s.status==='recorded'?'Indikator terisi':s.done+'/'+s.total+' tercatat',s.status==='recorded'?'success':s.status==='na'?'neutral':'warning')+'</div>'+s.checks.map(c=>'<div class="v4-check"><span aria-hidden="true" class="'+(c.ok?'yes':'no')+'">'+(c.ok?'✓':'○')+'</span>'+H(c.label)+'</div>').join('')+'<p>'+H(s.note||'Periksa sumber dan bukti sebelum menyatakan proses selesai.')+'</p>'+(s.target?go(s.target.page,p.id,'Buka modul',s.target):'')+'</article>').join('');
    const next=x.next?'<div class="v4-next"><div><small>Saran pekerjaan berikutnya</small><h3>'+H(x.next.label)+'</h3><p>'+H(x.next.checks.find(c=>!c.ok)?.label||'Periksa data paket')+'</p></div>'+go(x.next.target?.page||'workspace',p.id,'Lanjutkan',{...x.next.target,primary:true})+'</div>':'<div class="v4-next"><div><h3>'+H(x.status==='cancelled'?'Paket dibatalkan tercatat':'Tidak ada saran otomatis')+'</h3><p>Tinjau status dan dokumen sumber. SATRIA tidak menetapkan hasil pengadaan.</p></div></div>';
    return '<div class="v4-shell no-print" data-v4-package="'+H(p.id)+'">'+hero(p.nama||'Paket Pengadaan','RUP '+text(p.rup||'—')+' · '+kindLabel[x.kind]+' · '+text(p.jenisPengadaan||'Jenis belum diisi'),go('workspace',null,'Semua paket')+go('doccenter',p.id,'Pemeriksaan & dokumen',{primary:true}))+
      '<div class="v4-kpis">'+metric('Pagu paket',money(p.pagu),'Alokasi tercatat')+metric('HPS rincian',moneyMaybe(x.hps),x.hpsSource)+metric('Indikator data',x.done+'/'+x.total,'Bukan status pengesahan')+metric('Referensi bukti PP',fmt(x.evidence),'Catatan yang terhubung pada paket')+'</div>'+next+
      panel('Tahapan dan kelengkapan','<div class="v4-stage-grid">'+cards+'</div>')+
      '<div class="v4-grid2">'+panel('Dokumen dan bukti','<p class="v4-muted">Pusat dokumen menggunakan generator yang sudah tersedia sesuai metode. Register catatan dan bukti menggunakan ruang kerja PP yang ada.</p><div class="v4-actions">'+go('doccenter',p.id,'Pemeriksaan & dokumen',{primary:true})+evidenceLink(p)+'</div>')+panel('Tautan data asli','<div class="v4-actions">'+go(nativeTarget(p,x.kind).page,p.id,'Data paket',nativeTarget(p,x.kind))+(spse(p)?go('spse',p.id,'Monitoring SPSE'):go('paket',p.id,'Rincian dan HPS',{tab:'rincian'}))+go('satria360',p.id,'Analitik 360° lama')+'</div><p class="v4-muted">Tidak ada data baru yang ditulis oleh ruang kerja 360°. Perubahan tetap dilakukan di modul asli dengan izin akun yang berlaku.</p>')+'</div></div>';
  }
  function documentCatalog(x){
    const p=x.p;
    if(x.kind==='jkk')return arr(root.SATRIA_JKK_DOCS?.DOCS).map(([code,label])=>({code,label,group:'Kertas kerja JKK',available:true,state:'module',target:{page:'jkk',step:'dokumen'}}));
    if(x.kind==='spse'){
      const plan=root.SATRIA_PBJ_POLICY?.documentPlan?.(p);
      return arr(plan?.docs).map(d=>({...d,group:'Dokumen pendukung SPSE',state:d.available?'module':'unavailable',target:{page:'dok'}}));
    }
    if(x.kind!=='ep')return [];
    return docDefs.map(([code,label,group])=>{
      // Existing QA registry remains authoritative for these local draft-input checks.
      let checks=[];try{checks=arr(root.docReqs?.(p,code));}catch(_){}
      const fails=checks.filter(c=>!c.manual&&!c.ok),manual=checks.filter(c=>c.manual&&!c.ok);
      return {code,label,group,available:true,checks:checks.length,missing:fails,manual,state:!checks.length?'module':fails.length?'missing':manual.length?'manual':'recorded',target:{page:'dok',doc:code}};
    });
  }
  const docStates={module:'Periksa pada generator',unavailable:'Model belum tersedia',missing:'Isian perlu dilengkapi',manual:'Verifikasi manual',recorded:'Isian dasar terisi'};
  function docDetail(x){
    const p=x.p,all=documentCatalog(x),rows=all.filter(d=>typesFilter==='all'||d.group===typesFilter);
    const groups=[...new Set(all.map(d=>d.group))];
    const cards=rows.map(d=>'<article class="v4-doc-card"><small>'+H(d.group)+'</small><h4>'+H(d.label)+'</h4>'+badge(docStates[d.state],d.available?(d.state==='missing'||d.state==='manual'?'warning':d.state==='recorded'?'success':'info'):'neutral')+(d.missing?.length?'<details><summary>'+d.missing.length+' isian perlu diperiksa</summary><ul>'+d.missing.map(c=>'<li>'+H(c.label)+'</li>').join('')+'</ul></details>':'')+(d.manual?.length?'<p>'+d.manual.length+' pemeriksaan manual diperlukan.</p>':'')+(d.available?go(d.target.page,p.id,'Buka generator',{...d.target}):'<p>Gunakan dokumen resmi sesuai metode dan verifikasi pejabat.</p>')+'</article>').join('');
    return '<div class="v4-shell no-print" data-v4-package="'+H(p.id)+'">'+hero('Pusat Dokumen','Paket '+text(p.nama||p.rup)+' · RUP '+text(p.rup||'—')+' · '+kindLabel[x.kind],go('doccenter',null,'Ganti paket')+go('workspace',p.id,'Ruang kerja 360°',{primary:true}))+
      '<div class="v4-kpis">'+metric('Katalog kontekstual',fmt(all.length),'Daftar generator / model')+metric('Model tersedia',fmt(all.filter(d=>d.available).length),'Bukan dokumen final')+metric('Isian perlu dilengkapi',fmt(all.filter(d=>d.state==='missing').length),'Berdasarkan pemeriksaan yang ada')+metric('Pemeriksaan manual',fmt(all.filter(d=>d.state==='manual'||d.state==='module').length),'Tinjau di generator')+'</div>'+
      '<div id="satria-idp-host" class="no-print"></div><div id="satria-compliance-host" class="no-print"></div><section class="v4-panel"><div class="v4-panel-head"><h3>Pilihan dokumen</h3><label>Kelompok<select id="v4-doc-group"><option value="all">Semua</option>'+groups.map(g=>'<option value="'+H(g)+'" '+(g===typesFilter?'selected':'')+'>'+H(g)+'</option>').join('')+'</select></label></div><p class="v4-muted">Template adalah bantuan administrasi. Ketersediaan, isian lengkap dan cetakan bukan bukti penetapan atau kepatuhan. Pilih dokumen yang berlaku pada paket dan periksa sumber resmi.</p><div class="v4-doc-grid">'+(cards||noData(all.length?'Tidak ada dokumen dalam kelompok ini.':'Belum ada generator yang direkomendasikan untuk metode ini. Konfirmasi jenis, metode dan dokumen resmi.'))+'</div><div class="v4-actions">'+go('dok',p.id,'Buka studio dokumen asli')+evidenceLink(p)+'</div></section></div>';
  }
  function page(mode='work'){
    const id=S.ui.pid;
    if(!id)return listView(mode);
    const x=models().find(m=>String(m.p.id)===String(id));
    if(!x)return '<div class="v4-shell no-print">'+hero('Paket tidak tersedia','Paket di luar filter, tidak aktif, belum termuat, atau tidak dalam cakupan akun.',go(mode==='docs'?'doccenter':'workspace',null,'Kembali ke daftar'))+'</div>';
    if(mode==='docs'&&typesFilter!=='all'&&!documentCatalog(x).some(d=>d.group===typesFilter))typesFilter='all';
    return mode==='docs'?docDetail(x):detail(x);
  }
  function bind(){
    let timer;
    function currentList(){return S.ui.page==='doccenter'?'docs':S.ui.page==='workspace'?'work':null;}
    function updateRows(){
      const mode=currentList(),el=root.document.getElementById('v4-rows');if(!mode||!el||S.ui.pid)return;
      el.innerHTML=rowList(models(),mode==='docs'?docFilter:filter,mode);
    }
    root.document.addEventListener('input',e=>{if(e.target.id!=='v4-query')return;const f=currentList()==='docs'?docFilter:filter;f.query=e.target.value;f.page=1;clearTimeout(timer);timer=setTimeout(updateRows,120);});
    root.document.addEventListener('change',e=>{
      const mode=currentList();if(!mode)return;
      const f=mode==='docs'?docFilter:filter;
      if(e.target.id==='v4-kind'){f.kind=e.target.value;f.page=1;updateRows();}
      if(e.target.id==='v41-hps-filter'){f.hps=e.target.value==='recorded'?'recorded':'all';f.page=1;updateRows();}
      if(e.target.id==='v4-status'){f.status=e.target.value;f.page=1;updateRows();}
      if(e.target.id==='v4-doc-group'){typesFilter=e.target.value;render();}
    });
    root.document.addEventListener('click',e=>{
      const drill=e.target.closest?.('[data-v41-drill]');
      // Dashboard drill-down is a client filter only, never bypasses models()/scope.
      if(drill&&S.ui.page==='dash'&&allowed('workspace')){
        const action=drill.dataset.v41Drill;
        if(action==='all'||action==='hps'||Object.hasOwn(stateLabel,action)){
          filter={query:'',kind:'all',status:Object.hasOwn(stateLabel,action)?action:'all',hps:action==='hps'?'recorded':'all',page:1};
          e.preventDefault();if(root.location.hash==='#workspace')render();else root.location.hash='#workspace';
        }
        return;
      }
      const t=e.target.closest?.('a[data-v4-tab],a[data-v4-doc],a[data-v4-jkk],button[data-v4-page],button[data-v4-reset]');if(!t)return;
      if(t.tagName==='A'){
        const [pg,encoded]=t.getAttribute('href').slice(1).split('/');let id;try{id=decodeURIComponent(encoded)}catch(_){return;}
        if(!lookup(id)||!allowed(pg)){e.preventDefault();toast('Paket tidak tersedia dalam cakupan akun.');return;}
        if(t.dataset.v4Tab&&['data','rincian','nego'].includes(t.dataset.v4Tab))S.ui.ptab=t.dataset.v4Tab;
        if(t.dataset.v4Doc&&docDefs.some(d=>d[0]===t.dataset.v4Doc))S.ui.dok=t.dataset.v4Doc;
        if(t.dataset.v4Jkk){root.SATRIA_V4_JKK_PENDING={id,step:t.dataset.v4Jkk};}
        if(root.location.hash===t.getAttribute('href')){e.preventDefault();render();}return;
      }
      const mode=currentList();if(!mode||S.ui.pid)return;const f=mode==='docs'?docFilter:filter;
      if(t.hasAttribute('data-v4-reset')){Object.assign(f,{query:'',kind:'all',status:'all',hps:'all',page:1});render();}
      else {f.page+=t.dataset.v4Page==='next'?1:-1;updateRows();}
    });
    root.addEventListener('satria:cloud-session-reset',()=>{
      filter={query:'',kind:'all',status:'all',hps:'all',page:1};docFilter={query:'',kind:'all',status:'all',hps:'all',page:1};typesFilter='all';root.SATRIA_V4_JKK_PENDING=null;
      // Remove data from these views immediately as session is invalidated.
      const el=root.document.querySelector('#main .v4-shell');if(el)el.replaceChildren();
    });
  }
  // IDP obtains its context from exactly the same fail-closed package projection.
  function idpContext(){
    if(S.ui.page!=='doccenter'||!S.ui.pid||!allowed('doccenter')||typeof cur!=='function')return null;
    const actor=cur();
    if(!actor||actor.aktif===false||!['Admin','Operator','Viewer'].includes(actor.role))return null;
    const c=context(),p=lookup(S.ui.pid);
    if(!p)return null;
    const m=root.SATRIA_CLOUD_MEMBER;
    if(c.configured&&(!m||!c.ready||({admin:'Admin',operator:'Operator',viewer:'Viewer'})[c.role]!==actor.role))return null;
    const bank=selectVisible(S.rupBank,c),financial=root.SATRIA_PL_INTEGRATION?.financial?.(p,bank)||{};
    const kind=classify(p,financial.kind);
    const effectiveLocation=text(p.lokasiPengiriman||O(p.opd).tempat||O(p.opd).alamat);
    const baseline={rup:text(p.rup),nama:text(p.nama),tahun:Number(p.tahun),pagu:num(p.pagu)||null,
      hps:financial.complete&&Number(financial.total)>0?Number(financial.total):null,hpsPPK:financial.ppk!=null&&Number(financial.ppk)>0?Number(financial.ppk):null,
      jenis:text(p.jenisPengadaan),metode:text(p.spseMonitoring?.method||p.metodePemilihan),
      program:text(typeof progOf==='function'?progOf(p):p.program),kegiatan:text(typeof kegOf==='function'?kegOf(p):p.kegiatan),subKeg:text(typeof subOf==='function'?subOf(p):p.subKeg||p.sub),lokasiPengiriman:effectiveLocation,masaHk:Number(p.masaHk)||null,
      output:typeof outOf==='function'?text(outOf(p)):text(p.output)};
    const sessionKey=JSON.stringify([c.configured,c.role,m?.id,m?.user_id,m?.organization_id,m?.org_id,actor.id||S.ui.user,c.year,c.opd,String(p.id),String(p.opd),baseline.rup,baseline.nama]);
    const canApply=kind==='ep'&&!p.pemenangId&&!p.tglPenetapan&&!p.tglBahp&&['unknown','pending',''].includes(text(p.tindakLanjut?.status))&&typeof pemenang==='function'&&!pemenang(p)&&['Admin','Operator'].includes(actor.role)&&
      typeof satriaHpsCanEdit==='function'&&satriaHpsCanEdit(p)&&allowed('paket');
    return {key:sessionKey,id:String(p.id),opd:String(p.opd),baseline,canApply,hpsSource:financial.sourceLabel||'HPS rincian paket'};
  }
  function idpCommit(expected,key,docs,verified){
    // Same mutation/sync path used by native package fields. Do not write identity,
    // RUP, amount, accounting, dates, status, award, HPS, contract or method.
    const now=idpContext();
    if(!now||!now.canApply||now.key!==expected?.key||JSON.stringify(now.baseline)!==JSON.stringify(expected.baseline))return false;
    const p=lookup(now.id),core=root.SATRIA_IDP_CORE;
    if(!p||!core||!verified||!Array.isArray(docs)||docs.length>core.LIMITS.files||!['lokasiPengiriman','masaHk'].includes(key)||!core.empty(key,now.baseline[key]))return false;
    const row=core.compare(docs,now.baseline).find(r=>r.key===key);
    if(!core.canFill(row,docs,now.baseline,now.canApply))return false;
    const value=row.value;
    const valid=key==='masaHk'?Number.isInteger(value)&&value>0&&value<=366:core.normalize(key,value)===value;
    if(!valid||typeof sync!=='function')return false;
    p[key]=value;
    sync('paket','Data paket: '+key+' (verifikasi dokumen 4.1)');
    render();
    return true;
  }
  // Compliance uses the same guarded package context, no extra database or sync path.
  function complianceContext(){
    const base=idpContext(),core=root.SATRIA_COMPLIANCE_CORE;
    if(!base||!core)return null;
    const p=lookup(base.id),c=context();
    if(!p)return null;
    const bank=selectVisible(S.rupBank,c).filter(r=>String(r.opd)===String(p.opd)&&Number(r.tahun)===Number(p.tahun));
    const links=[...new Set((typeof satriaRupLinks==='function'?satriaRupLinks(p):arr(p.rupBankIds).concat(p.rupBankId||[])).filter(Boolean).map(String))];
    const linked=links.length?links.every(id=>bank.some(r=>String(r.id)===id))&&yes(p.rup)&&bank.some(r=>String(r.id)===links[0]&&norm(r.rup)===norm(p.rup)):yes(p.rup)&&bank.filter(r=>norm(r.rup)===norm(p.rup)).length===1;
    const financial=root.SATRIA_PL_INTEGRATION?.financial?.(p,bank)||{};
    const jkk=financial.kind?.jkk?root.SATRIA_JKK_CORE?.model?.(p.kkJkk):null;
    const idp=root.SATRIA_IDP?.reviewSnapshot?.(base.key,base.baseline);
    const result=core.evaluate({p,baseline:base.baseline,financial,rupLinked:linked,jkk,schema:root.SATRIA_JKK_SCHEMA,policy:root.SATRIA_PBJ_POLICY?.regulatoryContext?.(p),idp});
    const kind=classify(p,financial.kind),target=nativeTarget(p,kind);
    const actions={package:allowed(target.page)?go(target.page,p.id,'Data paket',target):'',cost:kind==='jkk'&&allowed('jkk')?go('jkk',p.id,'Biaya / HPS JKK',{step:'biaya'}):kind==='spse'&&allowed('spse')?go('spse',p.id,'Monitoring SPSE'):allowed('paket')?go('paket',p.id,'Rincian / HPS',{tab:'rincian'}):'',docs:allowed('dok')?go('dok',p.id,'Studio dokumen'):'',evidence:allowed('kerja')?evidenceLink(p):'',jkk:kind==='jkk'&&allowed('jkk')?go('jkk',p.id,'Buka KK JKK'):'',spse:kind==='spse'&&allowed('spse')?go('spse',p.id,'Monitoring SPSE'):''};
    return {...base,result,actions,idpBasis:idp?.documents||[],canAnnotate:['Admin','Operator'].includes(cur()?.role)};
  }
  function enhance(){
    // Preserve all legacy pages. Add a scoped shortcut to package and document views.
    const pg=S.ui.page,main=root.document.getElementById('main');
    if(!main)return;
    try{root.SATRIA_IDP?.mount?.(idpContext);}catch(_){const el=root.document.getElementById('satria-idp-host');if(el)el.textContent='Pemeriksaan dokumen tidak dapat ditampilkan. Muat ulang aplikasi untuk mencoba lagi.';}
    try{root.SATRIA_COMPLIANCE?.mount?.(complianceContext);}catch(_){const el=root.document.getElementById('satria-compliance-host');if(el)el.textContent='Matriks pemeriksaan belum dapat ditampilkan. Muat ulang aplikasi.';}
    if(['paket','jkk','spse','dok','kerja','satria360'].includes(pg)){
      const p=lookup(pg==='dok'?S.ui.dpid:S.ui.pid);
      if(p){const el=root.document.createElement('div');el.className='v4-context-links no-print';el.innerHTML=navActions(p);main.prepend(el);}
    }
    const pending=root.SATRIA_V4_JKK_PENDING;
    if(pending&&pg==='jkk'){
      root.SATRIA_V4_JKK_PENDING=null;
      if(String(S.ui.pid)===String(pending.id)&&lookup(pending.id)){
        const btn=[...main.querySelectorAll('[data-jkk-step]')].find(b=>b.dataset.jkkStep===pending.step);
        btn?.click();
      }
    }
  }
  if(root&&typeof root.document!=='undefined')bind();
  return Object.freeze({selectVisible,assess,aggregate,classify,docDefs,dashboard,page,enhance,documentCatalog,idpContext,idpCommit});
});
