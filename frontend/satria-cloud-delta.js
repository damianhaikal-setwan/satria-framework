/* SATRIA Tahap 5B — pure, side-effect-free delta synchronization engine.
 * Contract: makeDelta(base,target), applyDeltaToPayload(base,changes).
 * This file does not touch credentials, DOM, localStorage or cloud state.
 */
(function(root,factory){
  'use strict';
  const api=Object.freeze(factory());
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.SATRIA_CLOUD_DELTA=api;
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  function cloneJson(value){return value==null?value:JSON.parse(JSON.stringify(value))}
  // JSONB does not preserve object key order. Arrays remain ordered.
  function payloadEqual(a,b){
    if(a===b)return true;
    if(a==null||b==null||typeof a!==typeof b||typeof a!=='object')return false;
    if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>payloadEqual(x,b[i]));
    const keys=Object.keys(a), other=Object.keys(b);
    return keys.length===other.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&payloadEqual(a[k],b[k]));
  }
  const ARRAY_DELTAS=['rupBank','paket','opd','unit','pejabat','penyedia','akun','kode'];
  const SETTING_DELTAS=['pemda','meta','penomoran','tahun'];
  function rowKey(collection,row){return String(row?.id??row?.kode??'')}
  function makeDelta(base,target){
    const changes=[];
    for(const collection of ARRAY_DELTAS){
      const before=Array.isArray(base?.[collection])?base[collection]:[];
      const after=Array.isArray(target?.[collection])?target[collection]:[];
      const bm=new Map(),am=new Map();
      for(const row of before){const id=rowKey(collection,row);if(!id)throw new Error('Baseline cloud '+collection+' mempunyai baris tanpa ID. Periksa backup sebelum sinkronisasi.');if(bm.has(id))throw new Error('ID duplikat pada baseline '+collection+': '+id);bm.set(id,row)}
      for(const row of after){const id=rowKey(collection,row);if(!id)throw new Error('Data '+collection+' memiliki baris tanpa ID. Sinkronisasi dihentikan agar integritas data tidak rusak.');if(am.has(id))throw new Error('ID duplikat pada master '+collection+': '+id);am.set(id,row)}
      for(const [id,row] of bm){if(!am.has(id))changes.push({collection,op:'delete',id})}
      for(const [id,row] of am){if(!bm.has(id)||!payloadEqual(bm.get(id),row))changes.push({collection,op:'upsert',id,row:cloneJson(row)})}
    }
    for(const key of SETTING_DELTAS){if(!payloadEqual(base?.[key],target?.[key]))changes.push({collection:key,op:'replace',value:cloneJson(target?.[key])})}
    // Dependency order matters across bounded 50-row RPC batches:
    // unlink packages before deleting a Bank RUP, establish OPD/year before Bank RUP upserts,
    // and upsert referenced Bank RUP rows before packages.
    const deltaRank=c=>c.op==='delete'&&c.collection==='paket'?0
      :c.op==='delete'&&c.collection==='rupBank'?1
      :c.op==='upsert'&&c.collection!=='paket'&&c.collection!=='rupBank'?2
      :c.op==='replace'&&c.collection==='tahun'?3
      :c.op==='upsert'&&c.collection==='rupBank'?4
      :c.op==='replace'?5
      :c.op==='upsert'&&c.collection==='paket'?6
      :c.op==='delete'&&c.collection==='opd'?8
      :7;
    changes.sort((a,b)=>deltaRank(a)-deltaRank(b));
    return changes;
  }
  function applyDeltaToPayload(base,changes){
    if(!Array.isArray(changes))throw new Error('Delta cloud harus berupa daftar perubahan');
    const out=cloneJson(base||{});
    for(const change of changes){
      if(!change||!String(change.collection||''))throw new Error('Delta cloud tidak valid');
      if(change.op==='replace'&&!SETTING_DELTAS.includes(change.collection))throw new Error('Kolom konfigurasi delta tidak diizinkan');
      if(change.op!=='replace'&&(!ARRAY_DELTAS.includes(change.collection)||!['delete','upsert'].includes(change.op)))
        throw new Error('Operasi/koleksi delta tidak dikenal');
      if(change.op==='upsert'&&(rowKey(change.collection,change.row)!==String(change.id)||!String(change.id)))
        throw new Error('Identitas baris delta tidak konsisten');
      if(change.op==='replace'){out[change.collection]=cloneJson(change.value);continue}
      const rows=Array.isArray(out[change.collection])?out[change.collection].slice():[];
      const key=row=>rowKey(change.collection,row);
      const index=rows.findIndex(row=>key(row)===String(change.id));
      if(change.op==='delete'){if(index>=0)rows.splice(index,1)}
      else if(index>=0)rows[index]=cloneJson(change.row);else rows.push(cloneJson(change.row));
      out[change.collection]=rows;
    }
    return out;
  }
  // A record is the conflict unit: related procurement fields and nested arrays are atomic.
  // Never turn an archive/delete into an automatic resurrection.
  function recordAt(payload,c){
    if(c.op==='replace')return payload?.[c.collection];
    return (payload?.[c.collection]||[]).find(r=>rowKey(c.collection,r)===String(c.id));
  }
  function makePending(base,target){
    return makeDelta(base,target).map(change=>{
      const before=recordAt(base,change);
      return {change,beforePresent:before!==undefined,before:cloneJson(before)};
    });
  }
  function rebasePending(remote,pending){
    const changes=[],conflicts=[];
    if(!Array.isArray(pending))throw Error('Antrean sinkronisasi tidak valid');
    for(const p of pending){
      if(!p||!p.change||typeof p.beforePresent!=='boolean')throw Error('Entri antrean tidak valid');
      const c=p.change;
      // Validate collection/operation/identity even if the desired value already exists.
      if(c.op==='replace'?!SETTING_DELTAS.includes(c.collection):!ARRAY_DELTAS.includes(c.collection)||!['delete','upsert'].includes(c.op)||!c.id)throw Error('Operasi antrean tidak valid');
      if(c.op==='upsert'&&rowKey(c.collection,c.row)!==String(c.id))throw Error('Identitas antrean tidak valid');
      const actual=recordAt(remote,c), before=p.beforePresent?p.before:undefined;
      const desired=c.op==='delete'?undefined:c.op==='replace'?c.value:c.row;
      if(payloadEqual(actual,desired))continue; // lost acknowledgement / already committed
      if(!payloadEqual(actual,before)){
        // Only the operational follow-up is independent of the procurement record.
        // Keep all other record fields atomic; never merge lifecycle or scope changes.
        if(c.collection==='paket'&&c.op==='upsert'&&before&&actual&&desired){
          const body=({tindakLanjut,...rest})=>rest;
          const stable=['id','opd','tahun','arsip','rup','metode'].every(k=>payloadEqual(before[k],actual[k])&&payloadEqual(before[k],desired[k]));
          const localFollow=payloadEqual(body(before),body(desired));
          const remoteFollow=payloadEqual(body(before),body(actual));
          const localChanged=!payloadEqual(before.tindakLanjut,desired.tindakLanjut);
          const remoteChanged=!payloadEqual(before.tindakLanjut,actual.tindakLanjut);
          if(stable&&(!localChanged||!remoteChanged||payloadEqual(desired.tindakLanjut,actual.tindakLanjut))&&(localFollow||remoteFollow)){
            const row=cloneJson(localFollow?actual:desired);
            const follow=localChanged?desired.tindakLanjut:actual.tindakLanjut;
            if(follow===undefined)delete row.tindakLanjut;else row.tindakLanjut=cloneJson(follow);
            if(!payloadEqual(row,actual))changes.push({...c,row});
            continue;
          }
        }
        conflicts.push({collection:c.collection,id:c.id||c.collection});continue;
      }
      changes.push(c);
    }
    return {conflicts,changes,payload:conflicts.length?null:applyDeltaToPayload(remote,changes)};
  }
  function applyRemoteRecords(base,response){
    if(!response||response.mode!=='records'||!response.inventory||!Array.isArray(response.changes)||!response.settings)throw Error('Respons record cloud tidak valid');
    const out=applyDeltaToPayload(base,response.changes);
    for(const c of ARRAY_DELTAS){
      const ids=response.inventory[c];
      if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!id))throw Error('Inventaris record cloud tidak valid');
      const rows=new Map((out[c]||[]).map(r=>[rowKey(c,r),r]));
      if(ids.some(id=>!rows.has(id)))throw Error('Record cloud belum lengkap; perlu snapshot penuh');
      out[c]=ids.map(id=>rows.get(id));
    }
    for(const c of SETTING_DELTAS){if(!Object.prototype.hasOwnProperty.call(response.settings,c))throw Error('Konfigurasi record cloud belum lengkap');out[c]=cloneJson(response.settings[c]);}
    return out;
  }
  return {cloneJson,payloadEqual,rowKey,makeDelta,applyDeltaToPayload,makePending,rebasePending,applyRemoteRecords,
    ARRAY_DELTAS:Object.freeze(ARRAY_DELTAS.slice()),SETTING_DELTAS:Object.freeze(SETTING_DELTAS.slice())};
});
