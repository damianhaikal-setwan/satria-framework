#!/usr/bin/env python3
"""Offline browser QA using synthetic state and the real index/assets.
Not a live Supabase, RLS, or transaction test."""
from pathlib import Path
from urllib.parse import urlparse
import mimetypes
import shutil
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as api:
    browser = api.chromium.launch(headless=True, executable_path=shutil.which('chromium') or shutil.which('google-chrome') or None, args=['--no-sandbox','--disable-dev-shm-usage'])
    page = browser.new_page(viewport={'width':1440,'height':960}, service_workers='block')
    errors = []
    page.on('pageerror',lambda err:errors.append(str(err)))
    def serve(route):
        url=urlparse(route.request.url)
        if url.hostname!='satria.local':
            route.fulfill(status=200,body='',content_type='text/css' if 'fonts.' in (url.hostname or '') else 'text/javascript')
            return
        f=(ROOT/(url.path.lstrip('/') or 'index.html')).resolve()
        if f.is_file() and ROOT in f.parents:
            route.fulfill(status=200,body=f.read_bytes(),content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
        else:
            route.fulfill(status=404,body='missing')
    page.route('**/*',serve)
    page.goto('https://satria.local/index.html#dash',wait_until='domcontentloaded',timeout=30000)
    page.wait_for_function("document.documentElement.dataset.satriaEnterprise === '401'")
    page.evaluate("""()=>{
      window.SATRIA_CLOUD_CONFIGURED=false;
      const p=JSON.parse(JSON.stringify(SEED.paket[0]));
      S.users=[{id:'qa',nama:'Administrator Uji',role:'Admin',aktif:true},{id:'qav',nama:'Viewer Uji',role:'Viewer',aktif:true}];
      S.ui.user='qa';S.ui.tahun=p.tahun;S.ui.opd=p.opd;S.ui.plife='all';
      S.paket=Array.from({length:15},(_,i)=>({...p,id:'qa-'+i,seq:i+1,nama:'Paket Uji '+i,rup:'9000000'+i,arsip:false,jenisPengadaan:'Barang',metodePemilihan:'E-Purchasing dengan Negosiasi Harga',items:[],penawaran:[],pemenangId:''}));
      S.ui.page='dash';S.ui.pid=null;render();
      const modal=document.getElementById('satriaCloudModal');if(modal){modal.hidden=true;modal.style.display='none';}
      document.documentElement.setAttribute('data-theme','light');
      window.qa401Data=JSON.stringify(S.paket);
    }""")
    page.wait_for_function("document.querySelectorAll('#nav .s401-nav-group').length===6")
    assert page.locator('#nav a').count()==page.evaluate('NAV.length')
    assert page.locator('#nav a[href="#workspace"]').is_visible()
    assert page.locator('.s401-dashboard .v4-kpis .v4-metric').count()==4
    assert page.evaluate("document.fonts.check('400 14px SATRIA Inter')")
    def bounds():
        return page.evaluate("""()=>{
          const main=document.querySelector('#main'),v4=document.querySelector('.v4-shell'),r=main.getBoundingClientRect();
          return {left:r.left,right:r.right,width:innerWidth,body:document.body.scrollWidth,v4:v4?{client:v4.clientWidth,scroll:v4.scrollWidth}:null};
        }""")
    for width in (1440,1280,1024):
        page.set_viewport_size({'width':width,'height':900})
        page.wait_for_timeout(200)
        a=bounds()
        assert a['left']>=240 and a['right']<=width+2,(width,a)
        assert a['v4']['scroll']<=a['v4']['client']+2,(width,a)
    page.set_viewport_size({'width':1440,'height':900})
    toggle=page.locator('#satriaMobileMenuToggle')
    toggle.click()
    assert page.evaluate("document.documentElement.dataset.s401Rail")== 'collapsed'
    assert bounds()['left']<100
    toggle.click()
    assert bounds()['left']>=240
    page.locator('#s401-sidebar [data-s4-action="palette-open"]').click()
    assert page.locator('#s4-palette').is_visible()
    page.locator('#s4-search').fill('Paket Uji 2')
    assert page.locator('#s4-hits').get_by_text('Paket Uji 2',exact=True).count()==1
    page.keyboard.press('Escape')
    assert not page.locator('#s4-palette').is_visible()
    page.locator('#nav a[href="#workspace"]').click()
    page.wait_for_url('**#workspace')
    page.wait_for_function("document.querySelector('#main .v4-shell') && S.ui.page==='workspace'")
    assert page.locator('.v4-shell .v4-row').count()==12
    for width in (768,390,320):
        page.set_viewport_size({'width':width,'height':844})
        page.wait_for_timeout(220)
        a=bounds()
        assert a['left']<5 and a['right']<=width+2,(width,a)
        assert a['v4']['scroll']<=a['v4']['client']+2,(width,a)
        assert page.locator('#s401-sidebar').get_attribute('aria-hidden')=='true'
        toggle.click()
        assert page.locator('#s401-sidebar').get_attribute('aria-modal')=='true'
        assert page.locator('#s401-sidebar #nav a[href="#doccenter"]').is_visible()
        page.keyboard.press('Escape')
        assert page.locator('#s401-sidebar').get_attribute('aria-hidden')=='true'
        page.locator('#s401-controls-toggle').click()
        assert page.locator('#selTahun').is_visible() and page.locator('#selOpd').is_visible()
        assert page.locator('#satriaCloudOpen').is_visible() and page.locator('#themeToggle').is_visible()
        page.locator('#themeToggle').click()
        assert page.evaluate("document.documentElement.getAttribute('data-theme')") in ('dark','light')
        page.locator('#s401-controls-toggle').click()
    page.set_viewport_size({'width':1440,'height':900})
    page.evaluate("S.ui.user='qav';S.ui.page='dash';S.ui.pid=null;render()")
    page.wait_for_function("!document.querySelector('#nav a[href=\"#set\"]') && document.querySelector('#nav .s401-nav-group')")
    assert page.locator('#nav a[href="#user"]').count()==0
    assert page.locator('#nav a[href="#workspace"]').count()==1
    assert page.evaluate('JSON.stringify(S.paket)===window.qa401Data')
    page.emulate_media(media='print')
    assert not page.locator('#s401-sidebar').is_visible()
    assert page.evaluate("getComputedStyle(document.body).paddingLeft")=='0px'
    page.emulate_media(media='screen')
    assert not errors,errors
    print('PASS real browser: nav, role filtering, rail, palette, workspaces, 1440/1280/1024/768/390/320px, mobile context, theme, print exclusion, no mutation.')
    browser.close()
