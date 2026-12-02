#!/usr/bin/env python3
"""Local browser regression with synthetic packages, no live database requests."""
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
    table_rows=page.locator('#paketTableResult .satria-paket-data-table tbody tr')
    assert page.locator('#pListView').input_value()=='auto'
    assert table_rows.count()==24
    for width in [1440,1024]:
        page.set_viewport_size({'width':width,'height':900})
        long=table_rows.first.locator('.satria-paket-sub-text')
        metrics=long.evaluate('''e=>({h:e.clientHeight,sh:e.scrollHeight,w:e.clientWidth,sw:e.scrollWidth,font:getComputedStyle(e).fontSize,visible:e.getBoundingClientRect().width>0})''')
        assert metrics['h']>=metrics['sh'] and metrics['w']>=metrics['sw'] and metrics['visible'] and float(metrics['font'][:-2])>=14,(width,metrics)
        assert '9.99.01' not in table_rows.first.inner_text()
        assert long.evaluate("e=>e.closest('td').getBoundingClientRect().width > e.closest('tr').children[1].getBoundingClientRect().width")
        assert page.locator('.satria-paket-data-table thead th').first.evaluate("e=>getComputedStyle(e).position")=='sticky'
        print('PASS table full subkegiatan text',width,metrics)
    page.set_viewport_size({'width':390,'height':900});page.wait_for_timeout(100)
    cards=page.locator('#paketTableResult .satria-paket-list-item')
    assert cards.count()==24 and table_rows.count()==0
    page.locator('#pListView').select_option('table')
    assert table_rows.count()==24 and cards.count()==0
    assert page.locator('.satria-paket-table-scroll').evaluate('e=>e.scrollWidth>e.clientWidth')
    assert table_rows.first.locator('.satria-paket-sub-text').evaluate('e=>e.scrollHeight===e.clientHeight')
    page.locator('#pStageFilter').select_option('Survei')
    assert table_rows.count()==1 and 'Paket uji 3' in table_rows.first.inner_text()
    assert 'Total pagu' in page.locator('.satria-paket-filter-summary').inner_text()
    assert '1.000.000' in page.locator('.satria-paket-filter-summary').inner_text()
    page.locator('#pListView').select_option('card')
    assert cards.count()==1 and table_rows.count()==0
    assert page.locator('#pStageFilter').input_value()=='Survei'
    page.locator('#pStageFilter').select_option('all')
    page.locator('#pListView').select_option('table')
    page.locator('#pListSort').select_option('name')
    assert table_rows.count()==24
    page.locator('#pSubGroup').select_option('sub')
    assert page.locator('.satria-paket-sub-group .satria-paket-data-table').count()>1
    assert all('9.99.01' not in t for t in page.locator('.satria-paket-sub-group h3').all_inner_texts())
    page.locator('[data-paket-page="2"]').click(force=True)
    assert table_rows.count()==4 and table_rows.first.locator('.paket-cell-no').inner_text()=='25'
    page.locator('#pListView').select_option('card')
    assert cards.count()==4
    page.locator('#pSubGroup').select_option('none')
    page.locator('#pListSort').select_option('seq')
    # about:blank test pages cannot use real origin storage; exercise the storage contract
    # with a temporary localStorage stub, then restore the browser's original descriptor.
    assert page.evaluate('''()=>{
      const original=Object.getOwnPropertyDescriptor(window,'localStorage'), saved=new Map();
      Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)}});
      try{paketSetView('card');paketViewChoice=undefined;return paketViewPreference()==='card'&&saved.get(PAKET_VIEW_KEY)==='card';}
      finally{if(original)Object.defineProperty(window,'localStorage',original);else delete window.localStorage;}
    }''')
    page.evaluate('render()')
    assert page.locator('#pListView').input_value()=='card'
    print('PASS responsive default, manual override, local preference, table filtering, grouping and pagination')
    assert cards.count()==24,cards.count()
    assert '28 paket' in page.locator('.satria-result-count').inner_text()
    assert '9.99.01' not in cards.nth(0).inner_text()
    assert cards.locator('.satria-paket-sub-code').count()==0
    assert 'Kode referensi:' not in cards.nth(0).inner_text()
    assert '9.99.01' not in page.locator('#pSubFilter').inner_text()
    assert '1.02.03 — Pengelolaan administrasi kantor' in cards.nth(1).inner_text()
    assert 'Belum diisi' in cards.nth(2).inner_text()
    assert 'KODE-DEMO-001' not in cards.nth(2).inner_text()
    assert 'Rahasia OPD lain' not in page.locator('#pSubFilter').inner_text()
    assert 'Tidak boleh tampil' not in page.locator('#pSubFilter').inner_text()
    for width in [1440,1024,390]:
        page.set_viewport_size({'width':width,'height':900})
        metrics=cards.nth(0).locator('.satria-paket-sub-text').evaluate('''e=>({h:e.clientHeight,sh:e.scrollHeight,w:e.clientWidth,sw:e.scrollWidth,font:getComputedStyle(e).fontSize,overflow:getComputedStyle(e).overflow,visible:e.getBoundingClientRect().width>0})''')
        assert metrics['h']>=metrics['sh'] and metrics['w']>=metrics['sw'] and metrics['visible'] and float(metrics['font'][:-2])>=14, (width,metrics)
        print('PASS full subkegiatan text',width,metrics)
    def select(id,value):
        page.locator('#'+id).select_option(value)
    def search(text):
        page.locator('#qPaket').fill(text);page.wait_for_timeout(140)
    search('9.99.01')
    assert cards.count()==1 and 'Paket uji 0' in cards.first.inner_text()
    search('pengelolaan administrasi')
    assert cards.count()==1 and 'Paket uji 1' in cards.first.inner_text()
    search('69000002')
    assert cards.count()==1 and 'Belum diisi' in cards.first.inner_text()
    search('')
    select('pSubFilter','missing')
    assert cards.count()==1 and 'Paket uji 2' in cards.first.inner_text()
    select('pSubFilter','all');select('pSubGroup','sub')
    assert page.locator('.satria-paket-sub-group').count()>1
    assert all('9.99.01' not in title for title in page.locator('.satria-paket-sub-group h3').all_inner_texts())
    assert cards.count()==24
    page.locator('[data-paket-page="2"]').click(force=True)
    assert cards.count()==4,cards.count()
    assert '25–28 dari 28' in page.locator('.satria-paket-list-pagination').inner_text()
    select('pSubGroup','none')
    assert cards.count()==24
    assert page.evaluate('JSON.stringify(persistable())===window.qaData && persistRevision===window.qaRevision')
    # Tahapan filter matches the visible status, not lifecycle (all have an RUP).
    select('pStageFilter','Draf')
    assert '26 paket' in page.locator('.satria-result-count').inner_text()
    assert all(x=='Draf' for x in cards.locator('.satria-mobile-paket-footer .pill').all_inner_texts())
    select('pStageFilter','Survei')
    assert cards.count()==1 and 'Paket uji 3' in cards.first.inner_text()
    assert cards.first.locator('.satria-mobile-paket-footer .pill').inner_text()=='Survei'
    select('pSubFilter','missing')
    assert cards.count()==0 and 'Status Survei' in page.locator('#paketTableResult').inner_text()
    select('pSubFilter','all');search('69000003')
    assert cards.count()==1
    search('69000004');assert cards.count()==0
    search('');select('pSubGroup','sub');assert cards.count()==1
    select('pLife','berjalan');assert cards.count()==1
    select('pLife','all');select('pStageFilter','all');select('pSubGroup','none')
    assert cards.count()==24 and '28 paket' in page.locator('.satria-result-count').inner_text()
    assert page.evaluate('JSON.stringify(persistable())===window.qaData && persistRevision===window.qaRevision')
    # Read-only users retain access to filtering, not business writes.
    page.evaluate("S.ui.user='qa-viewer';render()")
    select('pStageFilter','Survei');assert cards.count()==1
    assert page.evaluate("S.ui.paketStageFilter==='Survei'")
    select('pStageFilter','Draf');select('pSubFilter','missing');select('pSubGroup','sub')
    assert cards.count()==1
    assert page.evaluate("!canWrite() && S.ui.paketSubFilter==='missing' && S.ui.paketListGroup==='sub'")
    page.locator('#pListView').select_option('table')
    assert table_rows.count()==1 and page.evaluate("!canWrite()")
    page.locator('#pListSort').select_option('stage')
    assert page.locator('#pListSort').input_value()=='stage'
    assert page.evaluate('JSON.stringify(persistable())===window.qaData && persistRevision===window.qaRevision')
    assert not errors,errors
    print('PASS search, group, pagination, missing/demo values, master fallback, OPD/TA scope, Viewer and no persistence changes')
    browser.close()
