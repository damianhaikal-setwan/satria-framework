#!/usr/bin/env python3
"""Contract filter regression; real winner calculation, no live cloud."""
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
    page.evaluate("""()=>{[15000000,85000000,12500000,15000000,7500000].forEach((v,i)=>{const p=S.paket[i];p.pagu=v+1000000;p.items=[{id:'i',nama:'Barang uji',vol:1,hs:v+1000}];p.penawaran=[{id:'w',harga:{i:v+500},nego:{i:v},ongkir:0,sumberHarga:'https://example.com/store',tanggalHarga:'2026-12-01'}];p.pemenangId='w';p.tglNego='2026-12-02';if(kontrak(p)!==v)throw Error('real contract '+kontrak(p)+' expected '+v);});S.paket[0].tindakLanjut={status:'paid'};render();window.qaBefore=JSON.stringify(S.paket);window.qaRev=persistRevision;}""")
    rows=page.locator('#paketTableResult tbody tr')
    def search(q,n):
        page.locator('#qPaket').fill(q)
        page.wait_for_timeout(180)
        assert rows.count()==n,(q,rows.count())
    for q in ['15000000','15.000.000','Rp15.000.000','Rp 15.000.000','Rp 15.000.000,00','Rp. 15.000.000','15 000 000']:
        search(q,2)
    search('150000',2)
    assert '30.000.000' in page.locator('.satria-paket-filter-summary').inner_text()
    search('69000001',1)
    search('Paket uji 4',3)
    search('',24)
    page.locator('.satria-paket-advanced summary').click()
    page.locator('#pContractMin').fill('12.500.000')
    page.locator('#pContractMax').fill('15000000')
    page.wait_for_timeout(180)
    assert rows.count()==3
    page.locator('#pListSort').select_option('kontrak-desc')
    assert 'Paket uji 0' in rows.first.inner_text()
    page.locator('#pListSort').select_option('kontrak-asc')
    assert 'Paket uji 2' in rows.first.inner_text()
    page.locator('#pFollowFilter').select_option('paid')
    assert rows.count()==1
    page.locator('#pFollowFilter').select_option('all')
    page.locator('#pContractMax').fill('1')
    page.wait_for_timeout(180)
    assert rows.count()==0 and 'minimum' in page.locator('#pContractError').inner_text()
    page.locator('#pContractMax').fill('abc')
    page.wait_for_timeout(180)
    assert 'valid' in page.locator('#pContractError').inner_text()
    page.locator('#pContractReset').click()
    assert rows.count()==24 and page.locator('#pContractMin').input_value()==''
    page.evaluate("S.ui.user='qa-viewer';render()")
    page.set_viewport_size({'width':390,'height':900})
    page.locator('.satria-paket-advanced summary').click()
    page.locator('#pContractMin').fill('15000000')
    page.wait_for_timeout(180)
    assert page.locator('.satria-mobile-paket-card').count()==3
    assert page.evaluate('JSON.stringify(S.paket)===window.qaBefore && persistRevision===window.qaRev')
    assert not errors,errors
    print('PASS contract search, RUP/name, range, invalid input, sort, combined follow-up, mobile Viewer, unchanged package records')
    browser.close()
