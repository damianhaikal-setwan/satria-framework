/* SATRIA NEXT 4.1 — deterministic local document extraction and comparison.
   Suggestions are NOT legal findings, HPS calculations or approvals. No I/O here. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.SATRIA_IDP_CORE=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
  'use strict';
  const VERSION='4.1.0-rules-1';
  const LIMITS=Object.freeze({files:5,bytes:10*1024*1024,text:180000,pages:80,lines:10000,entry:6*1024*1024,entries:2048});
  const TYPES=Object.freeze({kak:'KAK / spesifikasi',idkb:'Identifikasi kebutuhan',dpp:'DPP',hps:'HPS / RAB',rup:'RUP / perencanaan',other:'Dokumen lain'});
  const FIELDS=Object.freeze([
    {key:'rup',label:'Kode RUP',aliases:['kode rup','id rup','nomor rup'],type:'rup'},
    {key:'nama',label:'Nama paket',aliases:['nama paket pengadaan','nama paket pekerjaan','nama paket','paket pekerjaan','nama pekerjaan','judul pekerjaan'],type:'text'},
    {key:'tahun',label:'Tahun anggaran',aliases:['tahun anggaran (ta)','tahun anggaran','tahun pelaksanaan','ta'],type:'year'},
    {key:'pagu',label:'Pagu paket',aliases:['pagu paket','pagu anggaran','nilai pagu','pagu'],type:'money'},
    {key:'hpsPPK',label:'HPS PPK (eksplisit)',aliases:['hps ppk','nilai hps ppk','hps yang ditetapkan ppk','total hps ppk'],type:'money'},
    {key:'hps',label:'HPS tercantum (jenis belum dipastikan)',aliases:['total harga perkiraan sendiri (hps)','harga perkiraan sendiri (hps)','total harga perkiraan sendiri','harga perkiraan sendiri','total hps','nilai hps','hps'],type:'money'},
    {key:'jenis',label:'Jenis pengadaan',aliases:['jenis pengadaan','jenis barang/jasa'],type:'text'},
    {key:'metode',label:'Metode pemilihan',aliases:['metode pemilihan','metode pengadaan'],type:'text'},
    {key:'program',label:'Program',aliases:['nama program','program'],type:'text'},
    {key:'kegiatan',label:'Kegiatan',aliases:['nama kegiatan','kegiatan'],type:'text'},
    {key:'subKeg',label:'Subkegiatan',aliases:['nama sub kegiatan','nama subkegiatan','sub kegiatan','subkegiatan'],type:'text'},
    {key:'lokasiPengiriman',label:'Lokasi penyerahan / pekerjaan',aliases:['lokasi/alamat penyerahan','lokasi penyerahan','alamat penyerahan','lokasi pekerjaan','lokasi pengiriman','lokasi pelaksanaan'],type:'text',fillable:true},
    {key:'masaHk',label:'Masa pelaksanaan (hari kerja)',aliases:['masa pelaksanaan (hari kerja)','jangka waktu pelaksanaan (hari kerja)','masa pelaksanaan','jangka waktu pelaksanaan','waktu pelaksanaan','lama pelaksanaan','durasi pelaksanaan'],type:'workdays',fillable:true},
    {key:'output',label:'Output / keluaran',aliases:['output','keluaran pekerjaan','keluaran','hasil yang diharapkan'],type:'text'}
  ].map(Object.freeze));
  const byKey=Object.fromEntries(FIELDS.map(x=>[x.key,x]));
  const clean=v=>String(v??'').normalize('NFKC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[\t\u00a0]+/g,' ').replace(/ +/g,' ').trim();
  const norm=v=>clean(v).toLocaleLowerCase('id-ID');
  const escRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const aliases=FIELDS.flatMap(f=>f.aliases.map(a=>({field:f,a}))).sort((a,b)=>b.a.length-a.a.length);
  const patterns=aliases.map(({field,a})=>({field,unitExplicit:a.includes('(hari kerja)'),re:new RegExp('^\\s*(?:\\d{1,2}[.)]\\s+)?'+escRe(a)+'(?:\\s*\\(Rp\\))?\\s*(?:(?:[:=]|\\t|\\s+-\\s+)\\s*(.*)|$)','i')}));
  function parseMoney(v){
    let s=clean(v).replace(/^rp\.?\s*/i,'').replace(/\s*rupiah$/i,'').trim();
    // Rupiah integer, optionally formatted thousands with comma-zero decimals.
    // Nonzero fractions, English/ambiguous grouping, signs and extra numerals are rejected.
    if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,00)?$/.test(s))return null;
    const n=Number(s.replace(/\./g,'').replace(/,00$/,''));
    return Number.isSafeInteger(n)&&n>0?n:null;
  }
  function normalize(key,value){
    const v=clean(value),f=byKey[key];
    if(!f||!v||v.length>500)return null;
    if(f.type==='money')return parseMoney(v);
    if(f.type==='rup')return /^\d{5,15}$/.test(v)?v:null;
    if(f.type==='year')return /^20\d{2}$/.test(v)?Number(v):null;
    if(f.type==='workdays'){
      const m=v.match(/^(\d{1,3})\s*(?:\([\p{L} ]+\)\s*)?hari kerja$/iu);
      return m&&+m[1]>0&&+m[1]<=366?+m[1]:null;
    }
    return v.length<=300&&/\p{L}/u.test(v)&&!patterns.some(x=>x.re.test(v))?v:null;
  }
  function boundedText(value){
    const s=String(value??'').replace(/\r\n?/g,'\n');
    if(s.length>LIMITS.text||s.split('\n').length>LIMITS.lines)throw Error('Dokumen terlalu panjang. Pisahkan dokumen menjadi bagian yang lebih kecil.');
    return s;
  }
  function extract(value){
    const src=boundedText(value),lines=src.split('\n'),found=[],unparsed=[];
    for(let i=0;i<lines.length;i++){
      const line=lines[i].replace(/\u00a0/g,' ').trim();
      if(!line||line.length>1000)continue;
      const p=patterns.find(x=>x.re.test(line));
      if(!p)continue;
      const m=line.match(p.re);
      let raw=clean(m[1]),end=i;
      if(!raw&&i+1<lines.length&&!patterns.some(x=>x.re.test(lines[i+1].trim()))){
        raw=clean(lines[i+1]);end=i+1;
      }
      const v=normalize(p.field.key,p.unitExplicit&&/^\d{1,3}$/.test(raw)?raw+' hari kerja':raw);
      if(v===null){if(raw&&unparsed.length<80)unparsed.push({key:p.field.key,line:i+1,raw:raw.slice(0,300)});continue;}
      if(found.length>=250)throw Error('Terlalu banyak isian berulang. Pecah dokumen dan periksa kembali.');
      found.push({key:p.field.key,value:v,line:i+1,end:end+1,excerpt:lines.slice(i,end+1).join(' ').slice(0,400),raw});
    }
    return {found,unparsed};
  }
  function equal(key,a,b){
    if(a===null||a===undefined||a==='')return false;
    if(b===null||b===undefined||b==='')return false;
    const f=byKey[key];
    if(['money','year','workdays'].includes(f?.type))return Number(a)===Number(b);
    return norm(a)===norm(b);
  }
  const empty=(key,v)=>v===null||v===undefined||clean(v)===''||(['money','workdays'].includes(byKey[key]?.type)&&Number(v)===0);
  function compare(docs,baseline){
    return FIELDS.map(f=>{
      const matches=docs.flatMap(d=>(d.found||[]).filter(x=>x.key===f.key).map(x=>({...x,docId:d.id,doc:d.name,type:d.type})));
      const unique=[];
      for(const x of matches)if(!unique.some(y=>equal(f.key,y.value,x.value)))unique.push(x);
      const value=unique.length===1?unique[0].value:null,current=baseline[f.key]??null;
      const status=!matches.length?'not-found':unique.length>1?'conflict':empty(f.key,current)?'empty':equal(f.key,value,current)?'match':'different';
      return {key:f.key,label:f.label,matches,value,current,status};
    });
  }
  function exactIdentity(doc,baseline){
    if(!doc||!baseline?.rup||!baseline?.nama)return false;
    if(!/^(kak|idkb|dpp)$/.test(doc.type))return false;
    const has=(key)=>doc.found.filter(x=>x.key===key);
    // A shared RUP can have several packages: require exact RUP AND exact name.
    return ['rup','nama'].every(key=>has(key).length&&has(key).every(x=>equal(key,x.value,baseline[key])))&&has('tahun').every(x=>equal('tahun',x.value,baseline.tahun));
  }
  function canFill(row,docs,baseline,enabled){
    if(row?.key==='lokasiPengiriman'&&/[<>]/.test(String(row.value||'')))return false;
    if(!enabled||!byKey[row?.key]?.fillable||row.status!=='empty'||!empty(row.key,baseline[row.key])||row.value===null||!row.matches.length)return false;
    // Across all documents, any contradictory identity blocks proposals.
    const identity=compare(docs,baseline).filter(x=>['rup','nama','tahun'].includes(x.key));
    if(identity.some(x=>['conflict','different'].includes(x.status)))return false;
    return row.matches.every(m=>exactIdentity(docs.find(d=>d.id===m.docId),baseline));
  }
  function report(docs,baseline,verified,info={}){
    const verifiedSet=new Set(verified||[]);
    return {tool:'SATRIA NEXT',version:VERSION,createdAt:new Date().toISOString(),status:'catatan pemeriksaan pengguna — bukan bukti pengesahan',package:{id:String(info.id||''),rup:baseline.rup,nama:baseline.nama,tahun:baseline.tahun,opd:info.opd},sources:docs.map(d=>({id:d.id,name:d.name,type:d.type,sha256:d.sha256||null,format:d.format,unparsed:d.unparsed||[]})),rows:compare(docs,baseline).filter(r=>r.matches.length).map(r=>({...r,verified:verifiedSet.has(r.key)}))};
  }
  function reportCSV(payload){
    const cell=v=>{
      let s=String(v??'');
      // Neutralize spreadsheet formula execution, including leading whitespace and control chars.
      if(/^\s*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
      return '"'+s.replace(/"/g,'""')+'"';
    };
    const lines=[['Kode RUP','Nama paket','Tahun','OPD','Kolom','Nilai dokumen','Data SATRIA','Status','Diperiksa pengguna','Dokumen','Jenis sumber','Baris','Cuplikan','SHA-256 sumber']];
    const label={'match':'Cocok','different':'Berbeda dari SATRIA','empty':'Belum tercatat','conflict':'Berbeda antardokumen'};
    for(const row of payload.rows)for(const m of row.matches){
      lines.push(["'"+String(payload.package.rup||''),payload.package.nama,payload.package.tahun,payload.package.opd,row.label,byKey[row.key]?.type==='rup'?"'"+m.value:m.value,byKey[row.key]?.type==='rup'&&row.current?"'"+row.current:row.current,label[row.status]||row.status,row.verified?'Ya':'Belum',m.doc,TYPES[m.type]||m.type,m.line,m.excerpt,payload.sources.find(d=>d.id===m.docId)?.sha256||'']);
    }
    return '\uFEFF'+lines.map(row=>row.map(cell).join(';')).join('\r\n');
  }
  return Object.freeze({VERSION,LIMITS,TYPES,FIELDS,clean,normalize,parseMoney,extract,compare,exactIdentity,canFill,report,reportCSV,equal,empty,boundedText});
});
