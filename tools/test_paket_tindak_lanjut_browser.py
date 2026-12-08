#!/usr/bin/env python3
"""Status tindak lanjut regression; synthetic packages, no live cloud."""
from pathlib import Path
from urllib.parse import urlparse
import shutil
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
with sync_playwright() as api:
    browser=api.chromium.launch(headless=True,executable_path=shutil.which('chromium') or shutil.which('google-chrome') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':900},service_workers='block')
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    def serve(route):
        url=urlparse(route.request.url)
        if url.hostname!='satria.local':
            route.fulfill(status=200,body='',content_type='text/css' if 'fonts.' in (url.hostname or '') else 'text/javascript');return
        f=(ROOT/url.path.lstrip('/')).resolve()
        if f.is_file() and ROOT in f.parents:
            route.fulfill(status=200,body=f.read_bytes(),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html')
        else: route.fulfill(status=404,body='missing')
    page.route('**/*',serve)
    page.set_content((ROOT/'index.html').read_text().replace('<head>','<head><base href="https://satria.local/">',1),wait_until='domcontentloaded',timeout=30000)
    page.wait_for_timeout(300)
    page.evaluate('''()=>{
      const p=JSON.parse(JSON.stringify(SEED.paket[0]));
      const long='Penyediaan layanan administrasi perkantoran dan kegiatan operasional yang memerlukan informasi lengkap '.repeat(7).trim();
      S.users=[{id:'qa',nama:'QA',role:'Admin',aktif:true},{id:'qa-viewer',nama:'QA Viewer',role:'Viewer',aktif:true,opd:[p.opd],years:[p.tahun]}];
      S.ui.user='qa';S.ui.tahun=p.tahun;S.ui.opd='all';S.ui.plife='all';S.ui.paketStageFilter='all';S.ui.q='';
      S.kode=[{kode:'1.02.03',nama:'Pengelolaan administrasi kantor'}];
      const base={...p,arsip:false,sub:'',subKeg:'',subKegKode:'',subKegNama:'',items:[],penawaran:[],pagu:1000000};
      S.paket=Array.from({length:28},(_,i)=>({...base,id:'qa-p-'+i,seq:i+1,rup:String(69000000+i),nama:'Paket uji '+i,...(i===0?{subKeg:long,subKegKode:'9.99.01'}:i===1?{sub:'1.02.03'}:i===2?{sub:'KODE-DEMO-001'}:{subKeg:'Sub Kegiatan bersama'})}));
      // Draf has no items; Survei has items but no offers; Siap DPP has both.
      S.paket[3].items=JSON.parse(JSON.stringify(p.items));
      S.paket[4].items=JSON.parse(JSON.stringify(p.items));
      S.paket[4].penawaran=[{id:'qa-offer',penyedia:'y1',harga:{i1:100000},nego:{},ongkir:0}];
      S.paket.push({...base,id:'other-year',tahun:Number(p.tahun)+1,nama:'Di luar tahun',subKeg:'Tidak boleh tampil'});
      S.paket.push({...base,id:'other-opd',opd:'other-opd',nama:'Di luar OPD',subKeg:'Rahasia OPD lain'});
      S.ui.opd=p.opd;S.ui.page='paket';S.ui.pid=null;render();
      const modal=document.getElementById('satriaCloudModal');if(modal){modal.hidden=true;modal.style.display='none';}
      window.qaData=JSON.stringify(persistable());window.qaRevision=persistRevision;
    }''')
    rows=page.locator('#paketTableResult tbody tr')
    assert rows.count()==24
    assert 'Belum dicatat' in rows.first.inner_text()
    page.evaluate("S.ui.pid='qa-p-0';S.ui.ptab='data';render()")
    assert page.locator('#followStatus').input_value()=='unknown'
    page.locator('#followStatus').select_option('ppk')
    assert page.locator('#followDate').input_value()==page.evaluate('paketFollowToday()')
    page.locator('#followDate').fill('2026-11-30')
    page.locator('#followNote').fill('Berkas disampaikan <PPK>')
    page.locator('[data-act=savePaketFollow]').click()
    assert page.evaluate("P('qa-p-0').tindakLanjut")=={'status':'ppk','tanggal':'2026-11-30','catatan':'Berkas disampaikan <PPK>'}
    assert page.evaluate("stt(P('qa-p-0'))")=='Draf'
    assert page.evaluate('persistRevision===window.qaRevision+1')
    page.evaluate('normalizeData();render()')
    assert page.locator('#followNote').input_value()=='Berkas disampaikan <PPK>'
    assert page.locator('#followDate').input_value()=='2026-11-30'
    page.evaluate("S.ui.pid=null;render()")
    page.locator('#pFollowFilter').select_option('ppk')
    assert rows.count()==1 and 'Sudah diteruskan ke PPK' in rows.first.inner_text()
    page.locator('#pStageFilter').select_option('Survei')
    assert rows.count()==0 and 'Sudah diteruskan ke PPK' in page.locator('#paketTableResult').inner_text()
    page.locator('#pStageFilter').select_option('all')
    page.set_viewport_size({'width':390,'height':900})
    page.wait_for_timeout(150)
    assert 'Sudah diteruskan ke PPK' in page.locator('.satria-mobile-paket-card').inner_text().replace('\n',' '),page.locator('.satria-mobile-paket-card').inner_text()
    page.evaluate("S.ui.pid='qa-p-0';render()")
    for status in ['payment','paid']:
        page.wait_for_timeout(800)
        page.locator('#followStatus').select_option(status)
        page.locator('[data-act=savePaketFollow]').click()
        assert page.evaluate("P('qa-p-0').tindakLanjut.status")==status
    page.evaluate("S.ui.user='qa-viewer';render()")
    assert page.locator('[data-act=savePaketFollow]').is_disabled()
    assert page.locator('#followStatus').is_disabled()
    page.evaluate("S.ui.pid=null;render()")
    page.locator('#pFollowFilter').select_option('paid')
    assert page.locator('.satria-mobile-paket-card').count()==1
    assert page.evaluate("P('qa-p-0').tindakLanjut.status")=='paid'
    assert not errors,errors
    print('PASS follow-up legacy defaults, status/date/note, independent stage, normalization, combined filters, mobile, Viewer')
    browser.close()
