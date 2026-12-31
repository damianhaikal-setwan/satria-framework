/* SATRIA NEXT 4.2.0: read-only advisory controls. No I/O, legal verdict or data mutation. */
(function(root,factory){'use strict';const api=Object.freeze(factory());if(root)root.SATRIA_COMPLIANCE_CORE=api;if(typeof module==='object'&&module.exports)module.exports=api;})(typeof globalThis!=='undefined'?globalThis:null,function(){
 'use strict';
 const VERSION='4.2.0-controls-1',list=x=>Array.isArray(x)?x:[],s=x=>String(x??'').trim(),has=x=>s(x)!=='',low=x=>s(x).toLowerCase().replace(/\s+/g,' '),pos=x=>has(x)&&Number.isFinite(Number(x))&&Number(x)>0,clamp=(x,n=800)=>s(x).slice(0,n),rp=x=>pos(x)?'Rp '+Number(x).toLocaleString('id-ID'):'Belum tersedia';
 const STATUS=Object.freeze({attention:'Perlu tindak lanjut',missing:'Belum tercatat',manual:'Periksa sumber',recorded:'Tercatat'});
 const GROUP=Object.freeze({identity:'Identitas & dasar',dpp:'Reviu DPP',cost:'HPS & biaya',selection:'Evaluasi & pemilihan',evidence:'Bukti & hasil'});
 const REVIEW=Object.freeze({checked:'Sudah ditinjau',followup:'Perlu tindak lanjut',na:'Tidak relevan (alasan wajib)'});
 const SOURCE=Object.freeze({perpres:'Perpres 16/2018 sebagaimana terakhir diubah dengan Perpres 46/2025, khususnya Pasal 25–26 (verifikasi penerapan)',perlem:'Perlem LKPP 3/2026 dan SE Kepala LKPP 3/2026 — periksa naskah, transisi, jenis dan metode',catalog:'Perlem LKPP 2/2026 — periksa ketentuan katalog yang berlaku',internal:'Kontrol data internal SATRIA; bukan ketentuan hukum',native:'Kriteria dari formulir JKK SATRIA yang sudah tersedia; verifikasi rujukan dan MDP resmi sebelum digunakan'});
 function evaluate(input={}){
   const p=input.p||{},b=input.baseline||{},f=input.financial||{},j=input.jkk||{},m=p.spseMonitoring||{},policy=input.policy||{},idp=input.idp||{},rows=[];
   const method=low(b.metode),type=low(b.jenis),pl=method==='pengadaan langsung',ep=p.jalurPengadaan!=='SPSE_MONITOR'&&(/^e[- ]?purchasing(?:\s|$)/.test(method)||policy.jalur==='katalog'),jkk=f.kind?.jkk===true,construction=pl&&type==='pekerjaan konstruksi',consult=pl&&type.includes('konsultan');
   const cancelled=m.phase==='Dibatalkan'||p.tindakLanjut?.status==='cancelled';
   const profile=jkk?'PL • Jasa konsultansi konstruksi'+(j.bentuk?' • '+j.bentuk:''):construction?'PL • Pekerjaan konstruksi':consult?'PL • Konsultansi (jenis perlu konfirmasi)':pl?'PL • '+(b.jenis||'jenis belum diketahui'):ep?'E-Purchasing': 'Metode lain / belum teridentifikasi';
   function add(id,group,label,status,source,value,action,ref=SOURCE.internal,priority='normal',target='package'){
     rows.push({id,group,label:clamp(label,1600),status,source:clamp(source,180),value:clamp(value,2400),action:clamp(action,1000),ref,priority,target});
   }
   const control=(id,g,label,ok,src,val,action,target='package')=>add(id,g,label,ok?'recorded':'missing',src,val,action,SOURCE.internal,'normal',target);
   function manual(id,g,label,action,ref=SOURCE.perlem,target='package'){add(id,g,label,'manual','Dokumen sumber','Belum dinilai oleh mesin',action,ref,'normal',target);}
   control('I-01','identity','Identitas paket dan Kode RUP',has(b.rup)&&has(b.nama)&&Number.isInteger(b.tahun),'Paket SATRIA',[b.rup,b.nama,b.tahun].filter(has).join(' • '),'Cocokkan dengan SiRUP dan dokumen paket.');
   add('I-02','identity','Tautan Bank RUP dalam cakupan',input.rupLinked?'recorded':'missing','Bank RUP',input.rupLinked?'Relasi OPD, TA dan kode ditemukan':'Relasi yang konsisten belum ditemukan','Verifikasi relasi paket dan sumber resmi; satu kode RUP dapat memiliki lebih dari satu alokasi.',SOURCE.internal,'normal','package');
   control('I-03','identity','Jenis dan metode pemilihan',has(b.jenis)&&has(b.metode),'Paket / monitoring',[b.jenis,b.metode].filter(has).join(' • '),'Konfirmasi jenis, metode dan kewenangan berdasarkan dokumen resmi.');
   add('I-04','identity','Dasar regulasi pada saat proses', 'manual','Konteks regulasi yang dicatat',[policy.label,policy.date,policy.note].filter(has).join(' • ')||'Tanggal dan dasar harus diverifikasi','Cocokkan tanggal proses, naskah resmi, ketentuan transisi dan kewenangan. Jangan menerapkan aturan baru secara otomatis.',ep?SOURCE.catalog:SOURCE.perlem,'normal','package');
   if(cancelled)add('I-05','identity','Paket dibatalkan tercatat','attention','Status SATRIA','Dibatalkan','Verifikasi bukti pembatalan dan jangan meneruskan pemilihan dari matriks ini.',SOURCE.internal,'high','package');
   control('C-01','cost','Alokasi pagu paket',pos(b.pagu),'Paket SATRIA',rp(b.pagu),'Cocokkan dengan alokasi paket, bukan pagu RUP unik.');
   const hps= f.complete&&pos(f.total)?Number(f.total):null;
   add('C-02','cost','HPS rincian terhadap alokasi pagu',hps&&pos(b.pagu)?hps>Number(b.pagu)?'attention':'recorded':'manual',f.sourceLabel||'Rincian paket','HPS rincian '+rp(hps)+' • Alokasi '+rp(b.pagu),'Periksa basis nilai, pajak dan sumber. HPS rincian bukan HPS resmi yang ditetapkan PPK.',SOURCE.internal,hps&&pos(b.pagu)&&hps>Number(b.pagu)?'high':'normal','cost');
   if(!cancelled){
     manual('D-01','dpp','Dokumen persiapan dan bukti kewenangan','Periksa permintaan pengadaan, KAK/spesifikasi, sumber anggaran, dan dokumen persiapan yang relevan; pastikan versi dan penetapan yang sah.',SOURCE.perpres,'docs');
     manual('D-02','dpp','Kecukupan kebutuhan dan keluaran','Periksa ruang lingkup, lokasi, jadwal, volume, keluaran, standar mutu/teknis dan keterkaitan kebutuhan; cek bukti, bukan hanya label teks.',SOURCE.perpres,'docs');
     manual('D-03','dpp','HPS PPK dan bukti sumber harga','Periksa HPS yang ditetapkan atau dasar pengecualian yang berlaku, data harga pembanding, pajak, rincian dan kewajaran harga.',SOURCE.perpres,'cost');
     manual('D-04','dpp','Rancangan kontrak dan ketentuan pelaksanaan','Periksa rancangan kontrak, pembayaran, waktu, serah terima, pengendalian mutu dan syarat yang relevan.',SOURCE.perpres,'docs');
     if(construction){
       manual('K-01','dpp','Kesiapan pekerjaan konstruksi','Periksa kondisi/lokasi pekerjaan, gambar dan spesifikasi, volume, metode, akses, perizinan dan keselamatan yang relevan. Gunakan MDP konstruksi yang sesuai.',SOURCE.perlem,'docs');
       manual('K-02','selection','Kualifikasi dan penawaran konstruksi','Konfirmasi ketentuan segmentasi usaha kecil jika berlaku; periksa persyaratan kualifikasi yang relevan dan tidak diskriminatif, kesesuaian administrasi/teknis/biaya dan bukti; catat dasar evaluasi pada dokumen resmi.',SOURCE.perlem,'evidence');
     }
     if(consult&&!jkk)manual('J-00','dpp','Konfirmasi subjenis konsultansi dan tautan RUP','Gunakan klasifikasi dari KAK dan Bank RUP; jangan memakai formulir konstruksi untuk jenis yang belum dikonfirmasi.',SOURCE.native,'package');
     if(pl){
       manual('P-01','selection','Evaluasi administrasi, kualifikasi, teknis dan harga','Periksa berkas penawaran dan MDP yang berlaku, bukti pembuktian/evaluasi serta alasan setiap keputusan.',SOURCE.perlem,'evidence');
       manual('P-02','selection','Klarifikasi / negosiasi bila relevan','Verifikasi kondisi dan aturan yang berlaku; bedakan penawaran, nilai setelah negosiasi, HPS, dasar pajak dan alasan proses.',SOURCE.perlem,'cost');
       manual('P-03','selection','Jika penyedia tidak menyampaikan penawaran','Cek jadwal resmi dan bukti tidak ada penawaran pada SPSE. Pastikan tindakan, status dan berita acara yang sesuai; kekosongan isian SATRIA bukan bukti tidak ada penawaran.',SOURCE.perlem,'spse');
       manual('P-04','evidence','Berita acara, hasil pemilihan dan laporan ke PPK','Cocokkan keputusan pejabat, dokumen berita acara, bukti komunikasi dan laporan kepada PPK sesuai tahap aktual.',SOURCE.perlem,'evidence');
     }else if(ep){
       manual('E-01','selection','Pemilihan produk dan penyedia katalog','Tinjau kebutuhan, produk, penyedia, bukti pembanding, metode transaksi dan catatan proses katalog yang berlaku.',SOURCE.catalog,'evidence');
       manual('E-02','evidence','Bukti transaksi dan tindak lanjut','Cocokkan transaksi resmi, dokumen dan tahapan pembayaran sesuai kondisi aktual.',SOURCE.catalog,'docs');
     }else manual('M-01','selection','Metode dan model evaluasi belum tercakup khusus','Konfirmasi tahapan, dokumen, MDP yang sesuai; jangan gunakan daftar Pengadaan Langsung sebagai dasar hasil metode lain.',SOURCE.perlem,'package');
     if(jkk){
       const t=f.calculation||{},ppk=pos(f.ppk)?Number(f.ppk):null;
       control('J-01','dpp','Referensi KAK / HPS dan permintaan pengadaan',has(j.refKak)&&has(j.refHps)&&has(j.nomorPermintaan),'KK JKK',[j.refKak,j.refHps,j.nomorPermintaan].filter(has).join(' • '),'Lengkapi referensi di KK JKK; tinjau pengecualian secara manual.','jkk');
       add('J-02','cost','HPS PPK vs HPS rincian JKK',t.invalid?'attention':ppk&&hps?(hps!==ppk?'attention':'recorded'):'manual','KK JKK','HPS PPK '+rp(ppk)+' • HPS rincian '+rp(hps)+(t.invalid?' • Rincian tidak valid tercatat':''),'Periksa penetapan HPS, rincian dan tarif pajak pada KK JKK.',SOURCE.internal,t.invalid||ppk&&hps&&ppk!==hps?'high':'normal','jkk');
       if(ppk&&pos(b.pagu))add('J-03','cost','HPS PPK terhadap alokasi paket',ppk>Number(b.pagu)?'attention':'recorded','KK JKK',rp(ppk)+' / '+rp(b.pagu),'Cocokkan bukti HPS PPK dan anggaran.',SOURCE.internal,ppk>Number(b.pagu)?'high':'normal','jkk');
       if(f.conflict)add('J-04','cost','Sumber biaya lama berbeda dari KK JKK','attention','Rincian lama / KK JKK','Selisih '+Number(f.delta).toLocaleString('id-ID')+' rupiah','Pastikan sumber aktif; jangan jumlahkan kedua sumber.',SOURCE.internal,'high','jkk');
       const comparable=Number.isFinite(t.offerComparable)&&t.offerComparable>0&&ppk&&!t.invalid;
       add('J-05','selection','Perbandingan penawaran terhadap HPS PPK',comparable?(t.offerComparable>ppk?'attention':'recorded'):'manual','KK JKK','Penawaran sebanding '+rp(t.offerComparable)+' • HPS PPK '+rp(ppk),'Cek basis pajak dan bukti; selisih bukan putusan lulus/gugur atau perintah negosiasi.',SOURCE.internal,comparable&&t.offerComparable>ppk?'high':'normal','jkk');
       if(!t.invalid&&Number.isFinite(t.negoComparable)&&Number.isFinite(t.offerComparable))add('J-06','selection','Perbandingan nilai negosiasi dan penawaran',t.negoComparable>t.offerComparable?'attention':'recorded','KK JKK',rp(t.negoComparable)+' / '+rp(t.offerComparable),'Periksa basis nilai dan hasil/berita acara negosiasi bila dilakukan.',SOURCE.internal,'normal','jkk');
       function native(criteria,entries,g,prefix){
         for(const c of list(criteria)){
           if(!has(c.id)||!has(c.text))continue;
           const e=entries?.[c.id]||{},status=s(e.status),valid=['Sesuai','Perlu perbaikan','Tidak berlaku','Ada','Tidak ada','Tidak dipersyaratkan'].includes(status),neg=['Perlu perbaikan','Tidak ada'].includes(status),na=['Tidak berlaku','Tidak dipersyaratkan'].includes(status);
           const lacking=valid&&(na?!has(e.catatan):!has(e.bukti));
           add(prefix+'-'+c.id,g,c.group+' · '+c.text,neg||lacking?'attention':valid?'recorded':'manual','Formulir KK JKK',[valid?'Status pengguna: '+status:'Belum dinilai',has(e.bukti)?'Bukti: '+e.bukti:'',has(e.catatan)?'Catatan: '+e.catatan:'',has(e.tindakan)?'Tindak lanjut: '+e.tindakan:'',has(e.pic)?'PIC: '+e.pic:'',has(e.target)?'Target: '+e.target:''].filter(has).join(' • '),lacking?'Lengkapi bukti atau alasan tidak relevan di KK JKK.':'Tinjau bukti pada modul asli; status pengguna tidak otomatis menjadi keputusan kepatuhan.',SOURCE.native,neg?'high':'normal','jkk');
         }
       }
       native(input.schema?.rev,j.reviu,'dpp','JR');
       const form=j.bentuk==='Perorangan'?input.schema?.perorangan:j.bentuk==='Badan Usaha'?input.schema?.badanUsaha:null;
       if(form){
         native(form.kua,j.kualifikasi,'selection','JK');native(form.pen,j.penawaran,'selection','JP');
       }else manual('J-07','selection','Bentuk penyedia JKK belum dikonfirmasi','Pilih Perorangan atau Badan Usaha pada KK JKK berdasarkan dokumen; kriteria evaluasi belum ditampilkan.',SOURCE.native,'jkk');
     }
   }
   for(const r of list(idp.rows)){
     if(!['conflict','different','empty','match'].includes(r.status))continue;
     const bad=['conflict','different'].includes(r.status);
     add('IDP-'+r.key,'dpp','Perbandingan dokumen: '+r.label,bad?'attention':r.status==='match'?'recorded':'manual','IDP 4.1 · '+(r.verified?'ditinjau pengguna':'belum diverifikasi'),[r.status==='conflict'?'Nilai berbeda antarsumber':'Dokumen: '+s(r.value),'SATRIA: '+s(r.current),...list(r.sources).map(x=>x.name+' · baris '+x.line+' · '+s(x.value)+(x.sha256?' · SHA-256 '+x.sha256:''))].join(' • '),'Buka dokumen asli dan verifikasi identitas, jenis nilai dan perbedaannya. Label cocok bukan bukti sah.',SOURCE.internal,bad&&['rup','nama','tahun','pagu','hps','hpsPPK'].includes(r.key)?'high':'normal','idp');
   }
   const evidence=list(p.ppEkosistem?.evidence);
   add('B-01','evidence','Register bukti pada paket',evidence.length?'recorded':'manual','Ruang Kerja PP',evidence.length?evidence.length+' referensi tercatat: '+evidence.slice(0,15).map(x=>[x.title,x.reference,x.date].filter(has).join(' / ')).join(' • '):'Belum ada referensi register tercatat','Tinjau bukti asli, keterkaitan dengan paket, tanggal, pemilik dan kelengkapannya. Catat pada Ruang Kerja PP.',SOURCE.internal,'normal','evidence');
   if(p.jalurPengadaan==='SPSE_MONITOR')add('B-02','evidence','Referensi monitoring SPSE',has(m.sourceAsOf)&&has(m.tenderCode)?'recorded':'missing','Monitoring SPSE',[m.tenderCode,m.phase,m.sourceAsOf].filter(has).join(' • '),'Periksa status dari SPSE resmi dan tanggal pemeriksaan; SATRIA bukan SPSE.',SOURCE.internal,'normal','spse');
   const counts=Object.fromEntries(Object.keys(STATUS).map(k=>[k,rows.filter(x=>x.status===k).length]));
   return {version:VERSION,profile,cancelled,counts,rows,sourceCount:list(idp.documents).length};
 }
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function annotation(value){
   const v=value||{},status=Object.hasOwn(REVIEW,v.status)?v.status:'',note=clamp(v.note,1000),evidence=clamp(v.evidence,500);
   return {status:status==='na'&&!note?'':status,note,evidence};
 }
 function report(context,annotations={},now=new Date().toISOString()){
   const result=context.result;
   return {version:VERSION,generatedAt:now,notice:'DRAF BAHAN PEMERIKSAAN • bukan pengesahan, evaluasi resmi, keputusan atau bukti audit final. Catatan sesi lokal.',package:{id:context.id,opd:context.opd,rup:context.baseline.rup,nama:context.baseline.nama,tahun:context.baseline.tahun},profile:result.profile,counts:result.counts,rows:result.rows.map(r=>({...r,user:annotation(annotations[r.id])}))};
 }
 const csvCell=v=>'"'+( /^[\s\u0000-\u001f]*[=+\-@]/.test(String(v??''))||/^[\t\r\n]/.test(String(v??''))?"'":'')+String(v??'').replace(/"/g,'""')+'"';
 function csv(r){const head=['TA','OPD ID','Kode RUP','Paket','ID','Kelompok','Kontrol','Sinyal data (bukan putusan)','Sumber','Temuan / bukti','Tindak lanjut','Rujukan','Catatan tinjauan','Bukti pengguna','Catatan pengguna'];return '\ufeff'+[head,...r.rows.map(x=>[r.package.tahun,r.package.opd,r.package.rup,r.package.nama,x.id,GROUP[x.group],x.label,STATUS[x.status],x.source,x.value,x.action,x.ref,REVIEW[x.user.status]||'',x.user.evidence,x.user.note])].map(a=>a.map(csvCell).join(',')).join('\r\n');}
 function printable(r){return '<!doctype html><html lang="id"><meta charset="utf-8"><title>Matriks pemeriksaan SATRIA</title><style>@page{size:A4 landscape;margin:10mm}body{font:11px Arial,sans-serif;color:#172d3b}h1{font-size:19px}p{line-height:1.45}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #c0cbd4;text-align:left;vertical-align:top;padding:5px;overflow-wrap:anywhere}th{background:#dbece9}tr{break-inside:avoid}thead{display:table-header-group}small{display:block;color:#485c6b;margin-top:5px}</style><h1>SATRIA NEXT 4.2.0 — Matriks bahan reviu & evaluasi</h1><p><b>'+esc(r.notice)+'</b></p><p>'+esc(r.package.nama)+' | RUP '+esc(r.package.rup)+' | TA '+esc(r.package.tahun)+' | OPD '+esc(r.package.opd)+'<br>'+esc(r.profile)+' • '+esc(r.generatedAt)+'</p><p>Gunakan fungsi Cetak browser (A4 lanskap). Lengkapi dan sahkan dokumen resmi pada modul/proses yang berwenang.</p><table><colgroup><col style="width:22%"><col style="width:13%"><col style="width:29%"><col style="width:22%"><col style="width:14%"></colgroup><thead><tr><th>Kontrol</th><th>Sinyal data</th><th>Sumber / temuan</th><th>Tindak lanjut / rujukan</th><th>Tinjauan pengguna</th></tr></thead><tbody>'+r.rows.map(x=>'<tr><td>'+esc(x.id)+' • '+esc(GROUP[x.group])+'<br>'+esc(x.label)+'</td><td>'+esc(STATUS[x.status])+'</td><td>'+esc(x.source)+'<br>'+esc(x.value)+'</td><td>'+esc(x.action)+'<small>'+esc(x.ref)+'</small></td><td>'+esc(REVIEW[x.user.status]||'Belum ditinjau')+'<br>'+esc(x.user.evidence)+'<br>'+esc(x.user.note)+'</td></tr>').join('')+'</tbody></table></html>';}
 return {VERSION,STATUS,GROUP,REVIEW,SOURCE,evaluate,annotation,report,csv,printable};
});
