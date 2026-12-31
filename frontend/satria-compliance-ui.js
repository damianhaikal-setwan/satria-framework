/* SATRIA 4.2.0: local, optional draft review. No storage, network, mutations or approval. */
(function(root){
 'use strict';
 if(!root?.document||!root.SATRIA_COMPLIANCE_CORE)return;
 const C=root.SATRIA_COMPLIANCE_CORE,D=root.document,H=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let state=null,provider=null;
 const host=()=>D.getElementById('satria-compliance-host');
 const current=()=>{try{return host()&&provider?.()||null;}catch(_){return null;}};
 const basis=c=>JSON.stringify([c.baseline,c.result,c.idpBasis,c.canAnnotate]);
 const fresh=c=>({key:c.key,basis:basis(c),open:false,group:'all',status:'all',query:'',page:1,selected:'',notes:Object.create(null),notice:''});
 function erase(){state=null;host()?.replaceChildren();}
 function sync(c){if(!c){erase();return false;}if(!state||state.key!==c.key){state=fresh(c);return true;}const b=basis(c);if(b!==state.basis){state.basis=b;state.notes=Object.create(null);state.selected='';state.page=1;state.notice='Sumber atau cakupan pemeriksaan berubah. Catatan sesi direset; periksa ulang dan unduh matriks terbaru.';}return true;}
 const button=(act,label,attrs='')=>'<button type="button" data-ice-action="'+H(act)+'" '+attrs+'>'+H(label)+'</button>';
 const opt=(k,v,selected)=>'<option value="'+H(k)+'" '+(selected===k?'selected':'')+'>'+H(v)+'</option>';
 const statusPill=r=>'<span class="ice-pill '+H(r.status)+'">'+H(C.STATUS[r.status])+'</span>';
 function paint(c){
   const el=host();if(!el||!state||!c)return;
   const r=c.result,filtered=r.rows.filter(x=>(state.group==='all'||x.group===state.group)&&(state.status==='all'||x.status===state.status)&&(!state.query||[x.id,x.label,x.source,x.value].join(' ').toLocaleLowerCase('id-ID').includes(state.query.toLocaleLowerCase('id-ID')))).sort((a,b)=>(b.priority==='high')-(a.priority==='high')||(['attention','missing','manual','recorded'].indexOf(a.status)-['attention','missing','manual','recorded'].indexOf(b.status)));
   const pageSize=12,pages=Math.max(1,Math.ceil(filtered.length/pageSize));state.page=Math.min(Math.max(1,state.page),pages);
   const cards=filtered.slice((state.page-1)*pageSize,state.page*pageSize).map(x=>{
     const n=state.notes[x.id]||{},open=state.selected===x.id;
     return '<article class="ice-row"><header><div><small>'+H(C.GROUP[x.group])+' · '+H(x.id)+'</small><h4>'+H(x.label)+'</h4></div>'+statusPill(x)+'</header><div class="ice-data"><div><small>Sumber</small><p>'+H(x.source)+'</p></div><div><small>Temuan / data tercatat</small><p>'+H(x.value||'Belum ada isian')+'</p></div></div><div class="ice-action"><strong>Tindak lanjut</strong><p>'+H(x.action)+'</p><small>'+H(x.ref)+'</small></div><div class="ice-row-tools">'+(x.target==='idp'?button('idp','Lihat IDP'):c.actions?.[x.target]||'')+(c.canAnnotate?button('select',open?'Tutup catatan':n.status?'Ubah catatan':'Catatan tinjauan','data-ice-id="'+H(x.id)+'" aria-expanded="'+open+'"'):'')+(n.status?'<span class="ice-note-status">'+H(C.REVIEW[n.status])+'</span>':'')+'</div>'+
       (open&&c.canAnnotate?'<div class="ice-edit"><label>Tinjauan<select data-ice-field="status">'+opt('','Belum ditinjau',n.status)+Object.entries(C.REVIEW).map(([k,v])=>opt(k,v,n.status)).join('')+'</select></label><label>Referensi bukti<input data-ice-field="evidence" maxlength="500" value="'+H(n.evidence||'')+'" placeholder="Nomor / nama dokumen / halaman"></label><label>Catatan / alasan<textarea data-ice-field="note" maxlength="1000" rows="3">'+H(n.note||'')+'</textarea></label><div>'+button('save','Simpan catatan sesi','class="ice-primary" data-ice-id="'+H(x.id)+'"')+' '+button('delete','Hapus catatan','data-ice-id="'+H(x.id)+'"')+'</div></div>':'')+'</article>';
   }).join('');
   el.innerHTML='<section class="v4-panel ice-panel"><div class="ice-heading"><div><span class="ice-kicker">Intelligent Compliance Engine · 4.2</span><h3>Matriks reviu & evaluasi</h3><p>'+H(r.profile)+' • RUP '+H(c.baseline.rup||'—')+'</p></div>'+button(state.open?'close':'open',state.open?'Tutup matriks':'Buka matriks','class="ice-primary" aria-expanded="'+state.open+'"')+'</div>'+
    (!state.open?'<p class="ice-intro">Pemeriksaan data paket, bukti dan sumber dokumen. '+r.counts.attention+' sinyal perlu tindak lanjut · '+r.counts.missing+' isian belum tercatat. Bukan penetapan kepatuhan.</p>':'<div class="ice-body"><div class="ice-callout"><b>Draf bahan pemeriksaan, bukan keputusan resmi.</b> Sinyal otomatis berasal dari data yang tercatat dan perbandingan IDP, bukan verifikasi hukum. Kriteria manual wajib dicocokkan dengan sumber, metode, tahap aktual dan ketentuan yang berlaku. '+(r.cancelled?'Paket tercatat dibatalkan; kontrol evaluasi proses baru tidak ditampilkan.':'')+' '+(c.canAnnotate?'Catatan opsional hanya di memori sesi, hilang saat keluar, pindah paket, perubahan sumber/konteks atau refresh.':'Akun hanya membaca dan mengunduh matriks.')+'</div><div class="ice-metrics">'+Object.entries(C.STATUS).map(([k,v])=>'<button type="button" class="ice-metric '+k+'" data-ice-action="filter" data-ice-status="'+k+'" aria-pressed="'+(state.status===k)+'"><small>'+H(v)+'</small><strong>'+r.counts[k]+'</strong></button>').join('')+'</div><div class="ice-sourcebar"><span>'+r.sourceCount+' dokumen IDP aktif · '+r.rows.length+' kontrol dalam profil ini</span>'+button('idp','Buka sumber IDP')+'</div><div class="ice-toolbar"><label>Kelompok<select data-ice-filter="group">'+opt('all','Semua kelompok',state.group)+Object.entries(C.GROUP).map(([k,v])=>opt(k,v,state.group)).join('')+'</select></label><label>Sinyal data<select data-ice-filter="status">'+opt('all','Semua sinyal',state.status)+Object.entries(C.STATUS).map(([k,v])=>opt(k,v,state.status)).join('')+'</select></label><label>Cari kontrol<input data-ice-filter="query" value="'+H(state.query)+'" placeholder="HPS, RUP, bukti…" maxlength="100"></label>'+button('reset','Reset filter')+'</div><div class="ice-export"><strong>Ekspor seluruh matriks ('+r.rows.length+' kontrol)</strong><div>'+button('html','Unduh HTML cetak A4')+button('csv','CSV')+button('json','JSON')+'</div></div><div class="ice-notice" role="status" aria-live="polite">'+H(state.notice||'Catatan dan hasil mesin tetap terpisah. Perubahan pada modul asli mengikuti hak akses SATRIA.')+'</div><div class="ice-list">'+(cards||'<p class="ice-intro">Tidak ada kontrol dalam filter ini.</p>')+'</div><div class="ice-pagination">'+button('prev','Sebelumnya',state.page===1?'disabled':'')+'<span>Halaman '+state.page+'/'+pages+' • '+filtered.length+' kontrol</span>'+button('next','Berikutnya',state.page===pages?'disabled':'')+'</div></div>')+'</section>';
   el.onclick=click;el.onchange=change;
 }
 function guard(){const c=current();if(!c||!state||c.key!==state.key){erase();return null;}if(basis(c)!==state.basis){sync(c);paint(c);return null;}return c;}
 function change(e){const t=e.target,k=t.dataset?.iceFilter;if(!k)return;e.stopPropagation();const c=guard();if(!c)return;if(k==='group'&&(t.value==='all'||Object.hasOwn(C.GROUP,t.value)))state.group=t.value;if(k==='status'&&(t.value==='all'||Object.hasOwn(C.STATUS,t.value)))state.status=t.value;if(k==='query')state.query=String(t.value).slice(0,100);state.page=1;state.selected='';paint(c);}
 function download(c,format){
   const r=C.report(c,state.notes),value=format==='csv'?C.csv(r):format==='html'?C.printable(r):JSON.stringify(r,null,2);
   const url=URL.createObjectURL(new Blob([value],{type:format==='csv'?'text/csv;charset=utf-8':format==='html'?'text/html;charset=utf-8':'application/json'})),a=D.createElement('a');
   a.href=url;a.download='SATRIA-Matriks-4.2-'+String(c.baseline.rup||'paket').replace(/[^a-z0-9_-]/gi,'_').slice(0,50)+'.'+format;D.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function click(e){
   const t=e.target.closest?.('[data-ice-action]');if(!t)return;e.preventDefault();e.stopPropagation();const c=guard();if(!c||t.disabled)return;
   const a=t.dataset.iceAction,id=t.dataset.iceId;
   if(a==='open')state.open=true;
   else if(a==='close'){if((Object.keys(state.notes).length||state.selected)&&!root.confirm('Tutup matriks dan hapus catatan sesi? Unduh matriks terlebih dahulu jika diperlukan.'))return;state=fresh(c);}
   else if(a==='idp'){D.getElementById('satria-idp-host')?.scrollIntoView({behavior:'smooth',block:'start'});return;}
   else if(['csv','json','html'].includes(a)){download(c,a);return;}
   else if(a==='filter'&&Object.hasOwn(C.STATUS,t.dataset.iceStatus)){state.status=state.status===t.dataset.iceStatus?'all':t.dataset.iceStatus;state.page=1;state.selected='';}
   else if(a==='reset'){state.status=state.group='all';state.query='';state.page=1;state.selected='';}
   else if(a==='prev'||a==='next'){state.page+=a==='prev'?-1:1;state.selected='';}
   else if(['select','save','delete'].includes(a)&&c.canAnnotate&&c.result.rows.some(x=>x.id===id)){
     if(a==='select')state.selected=state.selected===id?'':id;
     if(a==='delete'&&state.selected===id){delete state.notes[id];state.selected='';state.notice='Catatan sesi dihapus.';}
     if(a==='save'&&state.selected===id){
       const read=k=>host()?.querySelector('[data-ice-field="'+k+'"]')?.value||'',raw={status:read('status'),note:read('note'),evidence:read('evidence')};
       if(raw.status==='na'&&!raw.note.trim()){state.notice='Alasan wajib untuk status Tidak relevan.';const el=host()?.querySelector('.ice-notice');if(el)el.textContent=state.notice;return;}
       state.notes[id]=C.annotation(raw);state.selected='';state.notice='Catatan sesi tersimpan. Unduh matriks sebelum pindah halaman.';
     }
   }
   paint(c);
 }
 function mount(get){provider=get;const c=current();if(sync(c))paint(c);}
 function refresh(){const c=current();if(sync(c))paint(c);}
 root.addEventListener('satria:idp-review-change',refresh);
 root.addEventListener('satria:cloud-session-reset',erase);
 root.addEventListener('hashchange',()=>{const c=current();if(!c||root.location?.hash!=='#doccenter/'+encodeURIComponent(c.id))erase();});
 root.SATRIA_COMPLIANCE=Object.freeze({mount});
})(typeof window!=='undefined'?window:null);
