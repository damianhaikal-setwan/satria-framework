'use strict';
// Pure/local integration tests; no credentials, no production data, no network.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),zlib=require('node:zlib'),{pathToFileURL}=require('node:url');
const C=require('../frontend/satria-idp-core.js'),R=require('../frontend/satria-idp-readers.js'),integration=require('../frontend/satria-pl-integration.js');
const base={rup:'00123456',nama:'Pengadaan Alat Kantor',tahun:2026,pagu:7000000,hps:6000000,hpsPPK:null,masaHk:null,lokasiPengiriman:'',jenis:'Barang',metode:'E-Purchasing',program:'',kegiatan:'',subKeg:'',output:''};
const text='Kode RUP: 00123456\nNama paket: Pengadaan Alat Kantor\nTahun anggaran: 2026\nPagu: Rp 7.000.000,00\nHPS: Rp 6.000.000,00\nHPS PPK: Rp 5.950.000,00\nLokasi penyerahan: Kantor Bapperida\nMasa pelaksanaan: 14 (empat belas) hari kerja';
const source=(id,t=text,type='kak')=>({id,name:id+'.docx',type,format:'docx',text:t,...C.extract(t),sha256:'fixture'});
const d=source('a'),get=(rows,k)=>rows.find(r=>r.key===k);
let rows=C.compare([d],base);
assert.equal(get(rows,'rup').status,'match');assert.equal(get(rows,'rup').value,'00123456');
assert.equal(get(rows,'hps').status,'match');assert.equal(get(rows,'hpsPPK').value,5950000);
assert.equal(get(rows,'hpsPPK').status,'empty');assert.equal(get(rows,'masaHk').value,14);
assert.equal(get(rows,'lokasiPengiriman').status,'empty');
assert(C.canFill(get(rows,'masaHk'),[d],base,true));
assert(C.canFill(get(rows,'lokasiPengiriman'),[d],base,true));
assert(!C.canFill(get(rows,'masaHk'),[d],base,false));
assert(!C.canFill(get(rows,'pagu'),[d],base,true));
assert(!C.canFill(get(rows,'hpsPPK'),[d],base,true));
assert(!C.canFill(get(rows,'masaHk'),[d],{...base,masaHk:4},true));
assert(!C.canFill(get(rows,'masaHk'),[source('b',text,'other')],base,true));
for(const altered of [text.replace('00123456','99999999'),text.replace('Pengadaan Alat Kantor','Paket Lain'),text.replace('2026','2025'),text.replace('Kode RUP: 00123456','Kode RUP: 00123456\nKode RUP: 99999999')]){
 const bad=source('b',altered);const rs=C.compare([bad],base);assert(!C.canFill(get(rs,'masaHk'),[bad],base,true));
}
const bad=source('b',text.replace('14 (empat belas)','15'));
rows=C.compare([d,bad],base);assert.equal(get(rows,'masaHk').status,'conflict');assert(!C.canFill(get(rows,'masaHk'),[d,bad],base,true));
assert.equal(C.extract('Masa pelaksanaan: 30 hari kalender').found.length,0);
assert.equal(C.extract('Masa pelaksanaan: 30').found.length,0);
assert.equal(C.extract('Masa pelaksanaan (hari kerja): 30').found[0].value,30);
const markup=source('m',text.replace('Kantor Bapperida','<img src=x onerror=alert(1)>'));assert(!C.canFill(get(C.compare([markup],base),'lokasiPengiriman'),[markup],base,true));
assert.equal(C.extract('Pagu: Rp 7,000,000').found.length,0);
for(const v of ['Rp 7.000','7000,00','7.000,00'])assert.equal(C.parseMoney(v),7000);
for(const v of ['Rp 7,50','7.00','-4','1.234.5','1.234,99','Rp 7.000 dan 8.000','1e7','0'])assert.equal(C.parseMoney(v),null);
assert.throws(()=>C.extract('x'.repeat(C.LIMITS.text+1)),/panjang/);
assert.equal(C.extract('Kode RUP\n00123456\nNama paket\nPengadaan Alat Kantor').found.length,2);
const report=C.report([d],base,['rup'],{id:'x',opd:'o1'});
assert.equal(report.rows.find(x=>x.key==='rup').verified,true);
assert.equal(report.rows.find(x=>x.key==='hps').verified,false);
const injection=C.report([source('b',text.replace('Kantor Bapperida','=HYPERLINK("https://example.invalid")'))],base,[],{id:'x',opd:'o1'});
assert(C.reportCSV(injection).includes("'=HYPERLINK"));assert(C.reportCSV(report).includes("'00123456"));
assert(!JSON.stringify(report).includes('"text":'),'report has evidence snippets, not full file text');

// Actual ZIP stored/deflated entries + integrity/bounded expansion. No dependencies.
function zip(name,xml,deflate=true,overrideSize=null){
 const n=Buffer.from(name),data=Buffer.from(xml),packed=deflate?zlib.deflateRawSync(data):data,crc=R.crc32(data),method=deflate?8:0,u=overrideSize??data.length;
 const l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50,0);l.writeUInt16LE(20,4);l.writeUInt16LE(method,8);l.writeUInt32LE(crc,14);l.writeUInt32LE(packed.length,18);l.writeUInt32LE(u,22);l.writeUInt16LE(n.length,26);
 const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(u,24);c.writeUInt16LE(n.length,28);
 const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length+n.length,12);e.writeUInt32LE(l.length+n.length+packed.length,16);
 return Buffer.concat([l,n,packed,c,n,e]);
}
const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Nama paket: Pengadaan Alat Kantor</w:t></w:r></w:p></w:body></w:document>';
// Portable minimal PDF fixture with accurate xref; no PDF composition dependencies.
function pdf(lines){
 const stream='BT /F1 12 Tf 40 740 Td '+lines.map((l,i)=>(i?'0 -20 Td ':'')+'('+l.replace(/[()\\]/g,'\\$&')+') Tj').join('\n')+' ET';
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'];
 let s='%PDF-1.4\n',offsets=[0];objs.forEach((o,i)=>{offsets.push(Buffer.byteLength(s));s+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});const xref=Buffer.byteLength(s);s+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return new Uint8Array(Buffer.from(s));
}
async function readers(){
 for(const deflate of [true,false])assert.equal(Buffer.from(await R.entryBytes(R.zipIndex(zip('word/document.xml',xml,deflate)),'word/document.xml')).toString(),xml);
 await assert.rejects(R.entryBytes(R.zipIndex(zip('word/document.xml',xml,true,10)),'word/document.xml'));
 await assert.rejects(R.entryBytes(R.zipIndex(zip('word/document.xml',xml,true,C.LIMITS.entry+1)),'word/document.xml'),/besar/);
 assert.throws(()=>R.zipIndex(zip('../word/document.xml',xml)),/aman/);
 assert.throws(()=>R.zipIndex(Buffer.from('invalid')),/valid/);
 assert.throws(()=>R.docxXML('<!DOCTYPE x>',class{}),/eksternal/);
 // XML DOM is exercised in a real browser by test_idp_410_browser.py.
 const t=await R.readFile(new File([text],'fixture.txt'));assert.equal(t.text,text);assert(t.sha256?.length===64);
 await assert.rejects(R.readFile(new File(['<html>'],'fixture.pdf')),/pengenal/);
 await assert.rejects(R.readFile(new File(['x'],'fixture.xlsx')),/Format/);
 await assert.rejects(R.readFile(new File([new Uint8Array([0,1,2])],'fixture.txt')),/teks/);
 assert.equal(R.pdfItems([{str:'Nama',transform:[1,0,0,1,0,5],width:10,height:5},{str:'paket',transform:[1,0,0,1,14,5],width:12,height:5,hasEOL:true}]),'Nama paket');
 // PDF.js text extraction does not use canvas. Stub graphics globals for Node.
 global.DOMMatrix??=class DOMMatrix{};global.ImageData??=class ImageData{};global.Path2D??=class Path2D{};
 const lib=await import('../frontend/vendor/pdfjs/pdf.min.mjs');
 const workerURL=pathToFileURL(path.resolve(__dirname,'../frontend/vendor/pdfjs/pdf.worker.min.mjs')).href;
 const real=await R.readFile(new File([pdf(['Kode RUP: 00123456','Nama paket: Pengadaan Alat Kantor','Pagu: Rp 7.000.000,00'])],'fixture.pdf'),{pdfjs:lib,workerURL});
 assert(real.text.includes('[Halaman 1]'));assert.equal(C.extract(real.text).found.length,3);
 await assert.rejects(R.pdfText(pdf([]),lib,workerURL),/lapisan teks/);
 console.log('PASS readers: real PDF.js text/empty page, TXT/hash, bounded stored/deflated ZIP, corruption/size/path/DOCTYPE, format limits.');
}
function scopedIntegration(){
 const pkg={id:'p1',opd:'o1',tahun:2026,rup:base.rup,nama:base.nama,pagu:base.pagu,jenisPengadaan:'Barang',metodePemilihan:'E-Purchasing',items:[{vol:1,hs:6000000}],penawaran:[],tindakLanjut:{status:'unknown'},masaHk:0,lokasiPengiriman:''};
 const other={...pkg,id:'p2',opd:'o2',nama:'Paket tidak boleh terlihat'};
 const S={ui:{page:'doccenter',pid:'p1',tahun:2026,opd:'all',user:'u1'},paket:[pkg,other],rupBank:[],pejabat:[]};
 let actor={id:'u1',role:'Operator',aktif:true},ready=true,scope={opdIds:['o1'],years:[2026]},winner=null,syncCount=0,renderCount=0;
 const root={S,console,document:{addEventListener(){},getElementById(){return null},querySelector(){return null}},addEventListener(){},cur:()=>actor,O:()=>({}),allowed:()=>true,activeCloudScope:()=>scope,location:{hash:'#doccenter/p1'},pemenang:()=>winner,satriaHpsCanEdit:()=>true,SATRIA_CLOUD_CONFIGURED:true,SATRIA_CLOUD_ROLE:'operator',SATRIA_CLOUD_MEMBER:{id:'m1'},SATRIA_SYNC_HEALTH:{inspect:()=>({authenticated:ready,baselineLoaded:ready})},SATRIA_PL_INTEGRATION:integration,SATRIA_IDP_CORE:C,sync:()=>syncCount++,render:()=>renderCount++};
 vm.createContext(root);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../frontend/satria-v4-workspace.js'),'utf8'),root);
 const v=root.SATRIA_V4,before=JSON.stringify(S.paket);let ctx=v.idpContext();
 assert(ctx.canApply);assert.equal(ctx.baseline.hps,6000000);
 assert(!v.idpCommit(ctx,'pagu',[d],true));assert(!v.idpCommit(ctx,'masaHk',[d],false));
 assert(!v.idpCommit(ctx,'masaHk',[source('bad',text.replace('00123456','55555555'))],true));
 ready=false;assert.equal(v.idpContext(),null);assert(!v.idpCommit(ctx,'masaHk',[d],true));ready=true;
 S.ui.pid='p2';assert.equal(v.idpContext(),null);assert(!v.idpCommit(ctx,'masaHk',[d],true));S.ui.pid='p1';
 scope=null;assert.equal(v.idpContext(),null);scope={opdIds:['o1'],years:[2026]};
 actor={id:'u1',role:'Viewer',aktif:true};assert.equal(v.idpContext(),null);root.SATRIA_CLOUD_ROLE='viewer';assert(!v.idpContext().canApply);assert(!v.idpCommit(v.idpContext(),'masaHk',[d],true));
 actor={id:'u1',role:'Operator',aktif:true};root.SATRIA_CLOUD_ROLE='operator';
 winner={id:'w'};assert(!v.idpContext().canApply);winner=null;
 pkg.tindakLanjut.status='paid';assert(!v.idpContext().canApply);pkg.tindakLanjut.status='ppk';assert(!v.idpContext().canApply);pkg.tindakLanjut.status='unknown';
 pkg.pemenangId='invalid';assert(!v.idpContext().canApply);delete pkg.pemenangId;
 assert.equal(JSON.stringify(S.paket),before);
 ctx=v.idpContext();assert(v.idpCommit(ctx,'masaHk',[d],true));assert.equal(pkg.masaHk,14);assert.equal(syncCount,1);assert.equal(renderCount,1);
 assert(!v.idpCommit(ctx,'masaHk',[d],true));assert(!v.idpCommit(v.idpContext(),'masaHk',[d],true));
 assert(v.idpCommit(v.idpContext(),'lokasiPengiriman',[d],true));assert.equal(pkg.lokasiPengiriman,'Kantor Bapperida');
 assert.equal(syncCount,2);assert.equal(pkg.pagu,7000000);assert.equal(JSON.stringify(other),JSON.stringify({...JSON.parse(before)[1]}));
 S.ui.page='dash';assert.equal(v.idpContext(),null);
 console.log('PASS scoped native commit: role, session, OPD, exact identity, no overwrite, pending/paid guard, allowlist, stale baseline, native sync, no unrelated mutation.');
}
(async()=>{scopedIntegration();await readers();console.log('PASS IDP core: deterministic 14 fields, HPS vs HPS PPK, locale rupiah, conflicting documents, verification/report, CSV injection guard.');})().catch(e=>{console.error(e);process.exitCode=1});
