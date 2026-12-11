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
      window.SATRIA_CLOUD_CONFIGURED=false;const p=JSON.parse(JSON.stringify(SEED.paket[0]));
      const long='Penyediaan layanan administrasi perkantoran dan kegiatan operasional yang memerlukan informasi lengkap '.repeat(7).trim();
      S.users=[{id:'qa',nama:'QA',role:'Admin',aktif:true},{id:'qa-op',nama:'QA Operator',role:'Operator',aktif:true,opd:[p.opd],years:[p.tahun]},{id:'qa-out',nama:'Outside',role:'Operator',aktif:true,opd:['other-opd'],years:[p.tahun]},{id:'qa-viewer',nama:'QA Viewer',role:'Viewer',aktif:true,opd:[p.opd],years:[p.tahun]}];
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
    row=page.locator('#paketTableResult tbody tr').first
    assert page.locator('[data-act=assignPaketSelf]').count()==0
    assert page.locator('#pOwnerFilter').count()==0
    assert not page.locator('#pBulkBar').is_visible()
    row.locator('[data-act=assignPaketAdmin]').click()
    select=row.locator('.satria-owner-select')
    assert select.locator('option[value="qa-out"]').count()==0
    select.select_option('qa-op')
    assert page.evaluate("P('qa-p-0').operatorTugas.id")=='qa-op'
    page.evaluate("S.ui.user='qa-op';render()")
    assert page.locator('[data-act=assignPaketAdmin]').count()==0
    page.locator('[data-act=assignPaketSelf][data-id=qa-p-0]').click()
    assert page.evaluate("!P('qa-p-0').operatorTugas")
    page.wait_for_timeout(750)
    page.locator('[data-act=assignPaketSelf][data-id=qa-p-0]').click()
    assert page.evaluate("P('qa-p-0').operatorTugas.id")=='qa-op' 
    page.locator('#pOwnerFilter').select_option('mine')
    assert page.locator('#paketTableResult tbody tr').count()==1
    page.locator('#pOwnerFilter').select_option('all')
    # Verify actual computed colors against the full theme cascade, not just CSS classes.
    colors={'unknown':'rgb(241, 245, 249)','pending':'rgb(226, 232, 240)','ppk':'rgb(219, 234, 254)','payment':'rgb(254, 243, 199)','paid':'rgb(220, 252, 231)'}
    quick=page.locator('[data-follow-quick="qa-p-0"]')
    for theme in ('light','dark'):
        page.evaluate('(theme)=>document.documentElement.setAttribute("data-theme",theme)',theme)
        for status,color in colors.items():
            quick.select_option(status)
            quick.focus()
            assert quick.evaluate('(el)=>getComputedStyle(el).backgroundColor')==color,(theme,status,quick.evaluate('(el)=>getComputedStyle(el).backgroundColor'))
            quick.blur()
            assert quick.evaluate('(el)=>getComputedStyle(el).backgroundColor')==color,(theme,status)
    page.evaluate('document.documentElement.setAttribute("data-theme","light")')
    page.locator('[data-follow-quick="qa-p-0"]').select_option('ppk')
    assert page.evaluate("P('qa-p-0').tindakLanjut.status")=='ppk'
    page.locator('[data-follow-all]').check()
    assert page.locator('#pBulkCount').inner_text()=='24'
    page.locator('[data-act=clearPaketFollowPick]').click()
    assert not page.locator('#pBulkBar').is_visible()
    page.locator('[data-follow-pick="qa-p-0"]').check()
    page.locator('[data-follow-pick="qa-p-1"]').check()
    page.locator('#pBulkFollow').select_option('payment')
    page.locator('[data-act=savePaketFollowBulk]').click()
    assert page.evaluate("['qa-p-0','qa-p-1'].every(id=>P(id).tindakLanjut.status==='payment')")
    page.evaluate("S.ui.user='qa';render()")
    row.locator('[data-act=assignPaketAdmin]').click()
    row.locator('.satria-owner-select').select_option('__clear__')
    assert page.evaluate("!P('qa-p-0').operatorTugas")
    page.wait_for_timeout(750)
    page.set_viewport_size({'width':390,'height':900})
    page.wait_for_timeout(250)
    page.locator('[data-follow-all]').check()
    assert page.locator('#pBulkCount').inner_text()=='24'
    page.evaluate("S.ui.user='qa-viewer';render()")
    assert page.locator('[data-follow-quick]').count()==0
    assert page.locator('[data-act=assignPaketSelf]').count()==0
    assert page.locator('[data-act=savePaketFollowBulk]').count()==0
    assert not errors,errors
    print('PASS self assignment, mine filter, inline status, bulk status, Viewer')
    browser.close()
