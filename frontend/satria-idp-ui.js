/* SATRIA NEXT 4.1.0 — session-only document review in Pusat Dokumen.
   Files/text are held in memory, not uploaded or written to IndexedDB/localStorage.
   Only explicit, verified, allowlisted empty package fields may use the native sync path. */
(function(root){
  'use strict';
  if(!root?.document)return;
  const C=root.SATRIA_IDP_CORE,R=root.SATRIA_IDP_READERS;
  if(!C||!R)return;
  const D=root.document,H=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const statuses={'not-found':['Tidak ditemukan','neutral'],conflict:['Berbeda antardokumen','danger'],empty:['Belum tercatat','warning'],match:['Cocok','success'],different:['Berbeda dari SATRIA','danger']};
  let state=null,getContext=null,serial=0;
  const host=()=>D.getElementById('satria-idp-host');
  const fresh=()=>({key:'',open:false,docs:[],applied:[],verified:new Set(),busy:false,notice:'',error:'',paste:'',pasteType:'other',rev:0,baseline:'',seq:0});
  function signal(){try{root.dispatchEvent?.(new root.Event('satria:idp-review-change'));}catch(_){}}
  function erase(){serial++;state=null;const el=host();if(el)el.replaceChildren();signal();}
  function context(){
    try{return getContext?.()||null;}catch(_){return null;}
  }
  function live(){
    const c=context();return c&&state&&c.key===state.key&&host()?c:null;
  }
  const fmt=(key,v)=>v===null||v===undefined||v===''?'—':['pagu','hps','hpsPPK'].includes(key)?'Rp '+Number(v).toLocaleString('id-ID'):key==='masaHk'?v+' hari kerja':String(v);
  const pill=(label,tone='neutral')=>'<span class="idp-pill '+tone+'">'+H(label)+'</span>';
  const option=(type,selected)=>'<option value="'+H(type)+'"'+(type===selected?' selected':'')+'>'+H(C.TYPES[type])+'</option>';
  const typeSelect=selected=>Object.keys(C.TYPES).map(k=>option(k,selected)).join('');
  const button=(act,label,opts='')=>'<button type="button" data-idp-action="'+H(act)+'" '+opts+'>'+H(label)+'</button>';
  function documentCards(){
    return state.docs.map(d=>'<article class="idp-source"><div class="idp-source-head"><div><strong>'+H(d.name)+'</strong><small>'+H(d.format.toUpperCase())+' · '+d.found.length+' temuan isian · '+d.unparsed.length+' nilai belum terbaca</small></div>'+button('remove','Hapus','data-idp-doc="'+d.id+'" '+(state.busy?'disabled':''))+'</div><label>Jenis dokumen <select data-idp-type="'+d.id+'" '+(state.busy?'disabled':'')+'>'+typeSelect(d.type)+'</select></label><details><summary>Lihat teks sumber (cuplikan)</summary><pre>'+H(d.text.slice(0,12000))+(d.text.length>12000?'\n… cuplikan dibatasi; buka file asli.':'')+'</pre></details>'+(d.unparsed.length?'<details><summary>Isian yang belum dapat dinormalisasi ('+d.unparsed.length+')</summary><ul>'+d.unparsed.slice(0,20).map(u=>'<li>Baris '+u.line+' · '+H(C.FIELDS.find(f=>f.key===u.key)?.label)+': '+H(u.raw)+'</li>').join('')+'</ul></details>':'')+(d.sha256?'<small class="idp-hash" title="'+H(d.sha256)+'">SHA-256: '+H(d.sha256.slice(0,16))+'…</small>':'')+'</article>').join('');
  }
  function results(c){
    const rows=C.compare(state.docs,c.baseline),observed=rows.filter(r=>r.matches.length);
    if(!observed.length)return '<div class="idp-empty">Belum ditemukan label terstruktur. Gunakan teks dengan satu label per baris, misalnya <code>Kode RUP: 12345678</code>. Hasil kosong bukan berarti dokumen tidak lengkap.</div>';
    const n=observed.filter(x=>['conflict','different'].includes(x.status)).length,verified=observed.filter(r=>state.verified.has(r.key)).length;
    const missing=rows.filter(r=>!r.matches.length);
    const rowHtml=observed.map(r=>{
      const [name,tone]=statuses[r.status],can=C.canFill(r,state.docs,c.baseline,c.canApply),checked=state.verified.has(r.key);
      const evidence=r.matches.map(x=>'<li><b>'+H(x.doc)+'</b> · baris '+x.line+'<br><span>'+H(x.excerpt)+'</span></li>').join('');
      return '<article class="idp-result"><div class="idp-result-title"><h5>'+H(r.label)+'</h5>'+pill(name,tone)+'</div><div class="idp-values"><div><small>Dokumen</small><strong>'+H(r.status==='conflict'?'Nilai berbeda':fmt(r.key,r.value))+'</strong></div><div><small>SATRIA · data tercatat</small><strong>'+H(fmt(r.key,r.current))+'</strong></div></div><details><summary>Bukti teks ('+r.matches.length+')</summary><ul>'+evidence+'</ul></details><div class="idp-result-actions"><label class="idp-check"><input type="checkbox" data-idp-verify="'+r.key+'" '+(checked?'checked':'')+' '+(state.busy?'disabled':'')+'> Sudah saya periksa</label>'+(can?button('apply','Isi kolom kosong','data-idp-key="'+r.key+'" '+(!checked||state.busy?'disabled':'')):r.status==='empty'&&['masaHk','lokasiPengiriman'].includes(r.key)?'<small>Isi otomatis tidak memenuhi syarat; tinjau data asli.</small>':'')+'</div></article>';
    }).join('');
    return '<div class="idp-counts"><div><small>Isian terbaca</small><strong>'+observed.length+'/'+rows.length+'</strong></div><div><small>Perbedaan data</small><strong>'+n+'</strong></div><div><small>Sudah diperiksa pengguna</small><strong>'+verified+'/'+observed.length+'</strong></div></div><p class="idp-muted">Perbandingan HPS umum terhadap '+H(c.hpsSource)+' hanya sebagai sinyal pemeriksaan. HPS PPK yang berlabel eksplisit dipisahkan; tidak ada penghitungan atau penetapan HPS baru.</p><div class="idp-results">'+rowHtml+'</div><details><summary>Label tidak ditemukan ('+missing.length+')</summary><p>'+H(missing.map(r=>r.label).join(' · ')||'Semua label memiliki kandidat.')+'</p></details><div class="idp-actions">'+button('report','Unduh catatan (JSON)',state.busy?'disabled':'')+' '+button('csv','Unduh matriks (CSV)',state.busy?'disabled':'')+'<a class="v4-button" href="#workspace/'+encodeURIComponent(c.id)+'">Buka ruang kerja paket</a></div>';
  }
  function paint(){
    const c=live(),el=host();if(!c||!el)return;
    const diff=JSON.stringify(c.baseline);
    if(state.baseline&&state.baseline!==diff){state.verified.clear();state.error='';state.notice='Data paket berubah. Perbandingan diperbarui; periksa kembali hasil sebelum menerapkan.';}
    state.baseline=diff;
    el.innerHTML='<section class="v4-panel idp-panel"><div class="idp-heading"><div><span class="idp-kicker">Intelligent Document Processing</span><h3>Ekstraksi & pemeriksaan dokumen</h3><p>Baca teks sumber, cocokkan dengan paket, dan tinjau perbedaan tanpa mengganti data yang sudah tercatat.</p></div>'+button(state.open?'close':'open',state.open?'Tutup pemeriksaan':'Mulai pemeriksaan','class="idp-primary" aria-expanded="'+state.open+'"')+'</div>'+
      (!state.open?'':'<div class="idp-body"><div class="idp-scope"><b>'+H(c.baseline.nama||'Paket')+'</b><span>RUP '+H(c.baseline.rup||'—')+' · TA '+H(c.baseline.tahun)+' · Draf sesi lokal</span></div><p class="idp-note">File diproses di browser, tidak diunggah ke Supabase atau AI eksternal. Maks. 5 dokumen, 10 MB/file, PDF teks maks. 80 halaman. PDF scan, gambar, XLSX dan DOC lama belum didukung. Draf hilang saat pindah paket, akun, cakupan, atau memuat ulang. Unduh catatan sebelum keluar.</p><div class="idp-upload-grid"><section><h4>1. Pilih file sumber</h4><label for="idp-file">PDF teks, Word DOCX atau TXT UTF-8</label><input id="idp-file" type="file" accept=".pdf,.docx,.txt" multiple '+(state.busy||state.docs.length>=C.LIMITS.files?'disabled':'')+'><small>Gunakan dokumen yang berhak Anda akses, bukan data dari paket lain.</small></section><section><h4>Atau tempel teks</h4><label>Jenis <select id="idp-paste-type" '+(state.busy?'disabled':'')+'>'+typeSelect(state.pasteType)+'</select></label><textarea id="idp-paste" rows="4" maxlength="'+C.LIMITS.text+'" placeholder="Nama paket: …\nKode RUP: …\nPagu: Rp …" '+(state.busy?'disabled':'')+'>'+H(state.paste)+'</textarea>'+button('paste','Analisis teks','class="idp-primary" '+(state.busy||state.docs.length>=C.LIMITS.files?'disabled':''))+'</section></div><div role="status" aria-live="polite" class="idp-message '+(state.error?'error':'')+'">'+H(state.busy?'Sedang membaca dokumen…':state.error||state.notice||'Siap membaca dokumen.')+'</div><div class="idp-step"><h4>2. Tentukan jenis dokumen ('+state.docs.length+'/'+C.LIMITS.files+')</h4>'+button('clear','Hapus semua draf',state.busy?'':'')+'</div>'+(state.docs.length?'<div class="idp-sources">'+documentCards()+'</div>':'<div class="idp-empty">Belum ada dokumen sumber.</div>')+'<div class="idp-step"><h4>3. Bandingkan dan verifikasi</h4></div><p class="idp-muted">Pilih “Sudah saya periksa” setelah membuka file asli. Hanya lokasi dan durasi hari kerja yang benar-benar kosong pada paket E-Purchasing yang belum ditetapkan/dibayar dapat diisi melalui konfirmasi eksplisit jika RUP/nama paket cocok dan tidak berkonflik. Nilai anggaran, HPS, identitas, tanggal dan status tidak diubah. '+(!c.canApply?'Akun atau status paket ini hanya dapat membandingkan.':'')+'</p>'+(state.docs.length?results(c):'<div class="idp-empty">Tambahkan dokumen untuk melihat matriks pemeriksaan.</div>')+'</div>')+'</section>';
    el.oninput=e=>{if(e.target.id==='idp-paste'){state.paste=e.target.value;e.stopPropagation();}};
    el.onchange=change;
    el.onclick=click;
    signal();
  }
  function checkBefore(){const c=live();if(!c){erase();return null;}if(state.baseline!==JSON.stringify(c.baseline)){paint();return null;}return c;}
  function mutate(){state.verified.clear();state.rev++;state.notice='Hasil diperbarui. Verifikasi kembali isian yang tampil.';state.error='';}
  function addDoc(source,type){
    const parsed=C.extract(source.text);
    if(state.docs.some(d=>source.sha256&&d.sha256===source.sha256||!source.sha256&&d.text===source.text))throw Error('Dokumen yang sama sudah dimuat.');
    state.docs.push({...source,...parsed,id:'s'+(++state.seq),type});
  }
  async function readFiles(files){
    const c=checkBefore();if(!c||state.busy||!files.length)return;
    if(files.length+state.docs.length>C.LIMITS.files){state.error='Maksimal '+C.LIMITS.files+' dokumen per sesi pemeriksaan.';paint();return;}
    const ticket=++serial,local=state;local.busy=true;local.error='';paint();
    const errors=[];
    for(const f of files){
      try{
        const source=await R.readFile(f);
        if(ticket!==serial||state!==local||!live())return;
        addDoc(source,'other');mutate();
      }catch(e){
        if(ticket!==serial||state!==local||!live())return;
        errors.push(String(f.name||'File').slice(0,100)+': '+(e?.message||'Tidak dapat membaca file.'));
      }
    }
    if(ticket!==serial||state!==local||!live())return;
    local.busy=false;local.error=errors.join(' · ');local.notice='Pembacaan selesai. Tentukan jenis dokumen dan periksa sumber.';paint();
  }
  function change(e){
    e.stopPropagation();
    const c=checkBefore();if(!c)return;
    const t=e.target;
    if(t.id==='idp-file'){const files=[...t.files];void readFiles(files);return;}
    if(t.id==='idp-paste-type'){state.pasteType=Object.hasOwn(C.TYPES,t.value)?t.value:'other';return;}
    if(t.dataset.idpType){const d=state.docs.find(x=>x.id===t.dataset.idpType);if(d&&Object.hasOwn(C.TYPES,t.value)&&!state.busy){d.type=t.value;mutate();paint();}return;}
    if(t.dataset.idpVerify&&C.FIELDS.some(f=>f.key===t.dataset.idpVerify)&&!state.busy){
      if(t.checked)state.verified.add(t.dataset.idpVerify);else state.verified.delete(t.dataset.idpVerify);
      const key=t.dataset.idpVerify;paint();host()?.querySelector('[data-idp-verify="'+key+'"]')?.focus();return;
    }
  }
  function download(c,csv=false){
    const payload={...C.report(state.docs,c.baseline,[...state.verified],c),appliedLocal:state.applied};
    const url=URL.createObjectURL(new Blob([csv?C.reportCSV(payload):JSON.stringify(payload,null,2)],{type:csv?'text/csv;charset=utf-8':'application/json'}));
    const a=D.createElement('a');a.href=url;a.download='SATRIA-Pemeriksaan-Dokumen-'+String(c.baseline.rup||'paket').replace(/[^a-z0-9_-]/gi,'_').slice(0,50)+(csv?'.csv':'.json');D.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function paste(){
    const c=checkBefore();if(!c||state.busy||state.docs.length>=C.LIMITS.files)return;
    const value=state.paste;
    if(!value.trim()){state.error='Tempel teks terlebih dahulu.';paint();return;}
    const ticket=++serial,local=state;local.busy=true;paint();
    try{
      const text=C.boundedText(value);
      const sha=await R.sha256(new TextEncoder().encode(text));
      if(ticket!==serial||state!==local||!live())return;
      addDoc({name:'Teks sumber '+(state.seq+1),format:'teks',sha256:sha,text},local.pasteType);state.paste='';mutate();
    }catch(e){if(ticket!==serial||state!==local||!live())return;state.error=e.message;}
    local.busy=false;paint();
  }
  function click(e){
    const btn=e.target.closest?.('[data-idp-action]');
    if(!btn)return;
    e.preventDefault();e.stopPropagation();
    const c=checkBefore();if(!c||btn.disabled)return;
    const act=btn.dataset.idpAction;
    if(act==='open'){state.open=true;paint();return;}
    if(act==='close'||act==='clear'){
      if((state.docs.length||state.busy||state.paste.trim())&&!root.confirm('Hapus draf pemeriksaan dari sesi ini? Data paket yang sudah disimpan tidak akan dibatalkan.'))return;
      serial++;state=fresh();state.key=c.key;state.open=act==='clear';paint();return;
    }
    if(state.busy)return;
    if(act==='remove'){state.docs=state.docs.filter(d=>d.id!==btn.dataset.idpDoc);mutate();paint();return;}
    if(act==='paste'){void paste();return;}
    if(act==='report'||act==='csv'){download(c,act==='csv');return;}
    if(act==='apply'){
      const key=btn.dataset.idpKey,row=C.compare(state.docs,c.baseline).find(r=>r.key===key);
      if(!row||!state.verified.has(key)||!C.canFill(row,state.docs,c.baseline,c.canApply)){state.error='Syarat pengisian tidak terpenuhi. Periksa paket dan sumber kembali.';paint();return;}
      const rev=state.rev;
      if(!root.confirm('Isi kolom kosong '+row.label+' pada paket '+c.baseline.nama+' dengan:\n'+fmt(key,row.value)+'\n\nSimpan melalui mekanisme sinkronisasi SATRIA?'))return;
      const now=checkBefore();if(!now||state.rev!==rev||!state.verified.has(key)||JSON.stringify(now.baseline)!==JSON.stringify(c.baseline)){if(state){state.error='Data berubah. Tinjau ulang sebelum menyimpan.';paint();}return;}
      // Recheck every predicate after confirmation; use the only two allowlisted native fields.
      const latest=C.compare(state.docs,now.baseline).find(r=>r.key===key);
      if(!C.canFill(latest,state.docs,now.baseline,now.canApply)||!root.SATRIA_V4?.idpCommit?.(now,key,state.docs,true)){
        if(state){state.error='Paket berubah, akun tidak berwenang, atau isian tidak lagi kosong.';paint();}return;
      }
      if(state){state.applied.push({key,value:latest.value,recordedAt:new Date().toISOString(),status:'diajukan melalui sync lokal, bukan konfirmasi server',sources:latest.matches.map(x=>({name:x.doc,line:x.line,excerpt:x.excerpt,sha256:state.docs.find(d=>d.id===x.docId)?.sha256||null}))});state.verified.clear();state.notice='Isian dikirim ke alur penyimpanan SATRIA. Periksa status sinkronisasi dan editor asli; bukan konfirmasi server.';state.error='';paint();}
    }
  }
  function mount(provider){
    getContext=provider;
    const c=context(),el=host();
    if(!c||!el){erase();return;}
    if(!state||state.key!==c.key){erase();state=fresh();state.key=c.key;}
    paint();
  }
  root.addEventListener('satria:cloud-session-reset',erase);
  root.addEventListener('hashchange',()=>{const c=live();if(!c)erase();});
  // Scope-bound, read-only summary. No full document text or write capability is exposed.
  function reviewSnapshot(key,baseline){
    const c=live();
    if(!c||c.key!==key||!state.open||state.busy||state.baseline!==JSON.stringify(baseline)||JSON.stringify(c.baseline)!==state.baseline)return null;
    return {documents:state.docs.map(d=>({name:d.name,type:d.type,sha256:d.sha256||null})),rows:C.compare(state.docs,c.baseline).filter(r=>r.matches.length).map(r=>({key:r.key,label:r.label,status:r.status,value:r.value,current:r.current,verified:state.verified.has(r.key),sources:r.matches.map(x=>({name:x.doc,line:x.line,value:x.value,sha256:state.docs.find(d=>d.id===x.docId)?.sha256||null}))}))};
  }
  root.SATRIA_IDP=Object.freeze({mount,reviewSnapshot});
})(typeof window!=='undefined'?window:null);
