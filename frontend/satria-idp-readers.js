/* Local reader: no upload, no remote document URI, no macros, no HTML rendering.
   PDF.js is shipped locally; DOCX reads only word/document.xml with byte caps. */
(function(root,factory){
  'use strict';
  const core=root?.SATRIA_IDP_CORE||(typeof module==='object'&&module.exports?require('./satria-idp-core.js'):null);
  const api=factory(core,root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.SATRIA_IDP_READERS=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(core,root){
  'use strict';
  const L=core.LIMITS,decoder=()=>new TextDecoder('utf-8',{fatal:true});
  const bytesOf=v=>v instanceof Uint8Array?v:new Uint8Array(v);
  const crcTable=new Uint32Array(256);
  for(let i=0;i<256;i++){let n=i;for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;crcTable[i]=n>>>0;}
  function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
  function zipIndex(data){
    const b=bytesOf(data),d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    const u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true);
    if(b.length<22||b.length>L.bytes||u32(0)!==0x04034b50)throw Error('Arsip DOCX tidak valid.');
    let e=-1;
    for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===b.length){e=i;break;}
    if(e<0||u16(e+4)||u16(e+6)||u16(e+8)!==u16(e+10))throw Error('Format arsip DOCX tidak didukung.');
    const count=u16(e+10),size=u32(e+12),start=u32(e+16);
    if(!count||count>L.entries||size>4*1024*1024||start+size!==e)throw Error('Indeks DOCX terlalu besar atau tidak valid.');
    const entries=new Map();let i=start;
    for(let k=0;k<count;k++){
      if(i+46>e||u32(i)!==0x02014b50)throw Error('Indeks DOCX rusak.');
      const flags=u16(i+8),method=u16(i+10),crc=u32(i+16),packed=u32(i+20),unpacked=u32(i+24),nl=u16(i+28),xl=u16(i+30),cl=u16(i+32),offset=u32(i+42),end=i+46+nl+xl+cl;
      if(end>e||!nl||nl>1024||flags&1||u16(i+34)||offset>=start||packed===0xffffffff||unpacked===0xffffffff)throw Error('Arsip terenkripsi/ZIP64/entri tidak didukung.');
      const name=decoder().decode(b.subarray(i+46,i+46+nl));
      if(entries.has(name)||name.includes('\\')||name.startsWith('/')||name.split('/').includes('..'))throw Error('Nama entri DOCX tidak aman.');
      entries.set(name,{name,flags,method,crc,packed,unpacked,offset});i=end;
    }
    if(i!==e)throw Error('Panjang indeks DOCX tidak konsisten.');
    return {bytes:b,entries,start};
  }
  async function entryBytes(index,name){
    const x=index.entries.get(name);
    if(!x)throw Error('Bagian dokumen Word tidak ditemukan.');
    if(x.unpacked>L.entry||x.packed>L.bytes||![0,8].includes(x.method))throw Error('Bagian dokumen terlalu besar atau kompresi tidak didukung.');
    const b=index.bytes,d=new DataView(b.buffer,b.byteOffset,b.byteLength),p=x.offset;
    if(p+30>index.start||d.getUint32(p,true)!==0x04034b50)throw Error('Header lokal ZIP tidak valid.');
    const flags=d.getUint16(p+6,true),method=d.getUint16(p+8,true),nl=d.getUint16(p+26,true),xl=d.getUint16(p+28,true),at=p+30+nl+xl;
    if(at+x.packed>index.start||flags!==x.flags||method!==x.method||decoder().decode(b.subarray(p+30,p+30+nl))!==name)throw Error('Entri DOCX tidak konsisten.');
    const raw=b.subarray(at,at+x.packed);let data;
    if(x.method===0)data=raw;
    else{
      if(typeof DecompressionStream!=='function')throw Error('Browser belum mendukung dekompresi DOCX. Gunakan PDF teks atau tempel teks.');
      let reader;
      try{reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();}
      catch(_){throw Error('Browser belum mendukung DOCX terkompresi. Gunakan PDF teks atau tempel teks.');}
      const out=new Uint8Array(x.unpacked);let used=0;
      try{
        while(true){const {done,value}=await reader.read();if(done)break;if(used+value.length>out.length){await reader.cancel();throw Error('Ukuran hasil dekompresi melebihi batas.');}out.set(value,used);used+=value.length;}
        if(used!==out.length)throw Error('Panjang hasil dekompresi tidak cocok.');
      }finally{reader.releaseLock();}
      data=out;
    }
    if(data.length!==x.unpacked||crc32(data)!==x.crc)throw Error('Integritas isi DOCX gagal.');
    return data;
  }
  const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  function docxXML(xml,Parser=root.DOMParser){
    if(typeof Parser!=='function')throw Error('Parser XML browser tidak tersedia.');
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Deklarasi XML eksternal tidak diizinkan.');
    const d=new Parser().parseFromString(xml,'application/xml');
    if(d.getElementsByTagName('parsererror').length||d.documentElement?.localName!=='document'||d.documentElement?.namespaceURI!==W)throw Error('XML Word tidak valid atau tidak didukung.');
    const paragraphs=[...d.getElementsByTagNameNS(W,'p')],parts=[];
    if(paragraphs.length>L.lines)throw Error('Dokumen Word mengandung terlalu banyak paragraf.');
    let length=0;
    for(const p of paragraphs){
      const text=[...p.getElementsByTagNameNS(W,'t')].filter(t=>{
        for(let n=t.parentNode;n&&n!==p;n=n.parentNode)if(['del','moveFrom','instrText'].includes(n.localName))return false;
        return true;
      }).map(t=>t.textContent).join('');
      // Table cells become adjacent lines; only body text is read, never embedded objects/relationships.
      length+=text.length+1;if(length>L.text)throw Error('Teks Word melebihi batas.');
      parts.push(text);
    }
    return core.boundedText(parts.join('\n'));
  }
  function pdfItems(items){
    const lines=[];let line='',lastY=null,lastX=null,lastWidth=0;
    for(const item of items||[]){
      if(typeof item.str!=='string')continue;
      const x=item.transform?.[4],y=item.transform?.[5],height=Math.abs(item.height||item.transform?.[3]||10);
      if(line&&Number.isFinite(y)&&Number.isFinite(lastY)&&Math.abs(y-lastY)>Math.max(2,height*0.45)){
        lines.push(line);line='';lastX=null;lastWidth=0;
      }
      const gap=Number.isFinite(x)&&Number.isFinite(lastX)?x-lastX-lastWidth:0;
      if(line&&item.str&&gap>Math.max(0.8,height*0.12)&&!line.endsWith(' ')&&!item.str.startsWith(' '))line+=gap>height*1.6?'\t':' ';
      line+=item.str;lastY=y;lastX=x;lastWidth=item.width||0;
      if(item.hasEOL){lines.push(line);line='';lastY=null;lastX=null;lastWidth=0;}
    }
    if(line)lines.push(line);
    return lines.join('\n');
  }
  async function pdfText(bytes,pdfjs,workerURL){
    if(!pdfjs?.getDocument)throw Error('Pembaca PDF belum tersedia.');
    if(workerURL)pdfjs.GlobalWorkerOptions.workerSrc=workerURL;
    const task=pdfjs.getDocument({data:bytesOf(bytes),isEvalSupported:false,useWasm:false,useWorkerFetch:false,disableFontFace:true,disableRange:true,disableStream:true,disableAutoFetch:true,stopAtErrors:true,enableXfa:false,verbosity:0});
    let doc,timeout;
    try{
      const extract=(async()=>{
        doc=await task.promise;
        if(doc.numPages>L.pages)throw Error('PDF maksimal '+L.pages+' halaman. Pisahkan dokumen.');
        const parts=[];let chars=0,readable=0;
        for(let i=1;i<=doc.numPages;i++){
          const page=await doc.getPage(i);
          try{
            const c=await page.getTextContent({includeMarkedContent:false,disableNormalization:false});
            const text=pdfItems(c.items);readable+=text.trim().length;
            chars+=text.length+25;if(chars>L.text)throw Error('Teks PDF melebihi batas.');
            parts.push('[Halaman '+i+']\n'+text);
          }finally{page.cleanup?.();}
        }
        if(!readable)throw Error('PDF tidak memiliki lapisan teks. Gunakan dokumen PDF teks atau salin hasil OCR yang telah diperiksa.');
        return core.boundedText(parts.join('\n'));
      })();
      const limit=new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Pembacaan PDF melewati batas waktu 30 detik. Pisahkan dokumen.')),30000);});
      return await Promise.race([extract,limit]);
    }finally{clearTimeout(timeout);try{await task.destroy();}catch(_){}}
  }
  function textFile(bytes){
    const s=decoder().decode(bytesOf(bytes)).replace(/^\uFEFF/,'');
    if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s))throw Error('Isi file bukan teks UTF-8 yang didukung.');
    return core.boundedText(s);
  }
  async function sha256(bytes){
    if(!root.crypto?.subtle)return null;
    const hash=await root.crypto.subtle.digest('SHA-256',bytes);
    return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function readFile(file,deps={}){
    if(!file||file.size<=0||file.size>L.bytes)throw Error('File harus berisi data dan maksimal 10 MB.');
    const name=String(file.name||'Dokumen').slice(0,200),ext=name.toLowerCase().split('.').pop();
    if(!['pdf','docx','txt'].includes(ext))throw Error('Format didukung: PDF teks, DOCX, dan TXT UTF-8.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.length!==file.size||bytes.length>L.bytes)throw Error('Ukuran file tidak konsisten.');
    const hash=await sha256(bytes);let text;
    if(ext==='pdf'){
      if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw Error('Tanda pengenal PDF tidak valid.');
      const lib=deps.pdfjs||await import('./vendor/pdfjs/pdf.min.mjs');
      const workerURL=deps.workerURL||(root.document?new URL('./frontend/vendor/pdfjs/pdf.worker.min.mjs',root.document.baseURI).href:undefined);
      text=await pdfText(bytes,lib,workerURL);
    }else if(ext==='docx'){
      text=docxXML(decoder().decode(await entryBytes(zipIndex(bytes),'word/document.xml')),deps.Parser||root.DOMParser);
    }else text=textFile(bytes);
    if(!text.trim())throw Error('Teks dokumen kosong.');
    return {name,format:ext,sha256:hash,text};
  }
  return Object.freeze({crc32,zipIndex,entryBytes,docxXML,pdfItems,pdfText,textFile,readFile,sha256});
});
