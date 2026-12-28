#!/usr/bin/env python3
"""Browser smoke for 4.0.0. Synthetic fixtures and intercepted network; never live Supabase."""
from pathlib import Path
from urllib.parse import urlparse
import mimetypes, shutil
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as api:
    browser = api.chromium.launch(headless=True, executable_path=shutil.which('chromium') or shutil.which('google-chrome') or None, args=['--no-sandbox','--disable-dev-shm-usage'])
    page = browser.new_page(viewport={'width':1440,'height':960}, service_workers='block')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def serve(route):
        url = urlparse(route.request.url)
        if url.hostname != 'satria.local':
            route.fulfill(status=200, body='', content_type='text/css' if 'fonts.' in (url.hostname or '') else 'text/javascript')
            return
        f = (ROOT / (url.path.lstrip('/') or 'index.html')).resolve()
        if f.is_file() and ROOT in f.parents:
            route.fulfill(status=200, body=f.read_bytes(), content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
        else:
            route.fulfill(status=404, body='missing')

    page.route('**/*', serve)
    page.goto('https://satria.local/index.html#dash', wait_until='domcontentloaded', timeout=30000)
    page.evaluate("""()=>{
        window.SATRIA_CLOUD_CONFIGURED=false;
        const p=JSON.parse(JSON.stringify(SEED.paket[0]));
        S.users=[{id:'qa',nama:'Pengguna Uji',role:'Admin',aktif:true}];
        S.ui.user='qa';S.ui.tahun=p.tahun;S.ui.opd=p.opd;S.ui.plife='all';
        S.paket=Array.from({length:15},(_,i)=>({...p,id:'qa-'+i,seq:i+1,
          nama:'Paket simulasi '+i,rup:'9000000'+i,arsip:false,jenisPengadaan:'Barang',
          metodePemilihan:'E-Purchasing dengan Negosiasi Harga',items:[],penawaran:[],pemenangId:''}));
        S.paket.push({...S.paket[0],id:'qa-arsip',nama:'Arsip tidak tampil',arsip:true});
        S.paket.push({...S.paket[0],id:'qa-luar',nama:'Di luar OPD',opd:'opd-luar'});
        S.ui.page='dash';S.ui.pid=null;render();
        const modal=document.getElementById('satriaCloudModal');if(modal){modal.hidden=true;modal.style.display='none';}
        window.qaV4Data=JSON.stringify(S.paket);
    }""")
    shell = page.locator('.v4-shell')
    assert shell.get_by_text('Command Center Pengadaan', exact=True).is_visible()
    assert not shell.get_by_text('Di luar OPD',exact=True).count()
    shell.get_by_role('link',name='Buka ruang kerja',exact=True).click()
    page.wait_for_url('**#workspace')
    assert shell.locator('.v4-row').count()==12
    shell.locator('#v4-query').fill('Paket simulasi 11')
    page.wait_for_timeout(250)
    assert shell.locator('.v4-row').count()==1
    shell.get_by_role('link',name='Buka',exact=True).click()
    page.wait_for_url('**#workspace/qa-11')
    assert shell.locator('.v4-stage-card').count()==5
    shell.get_by_role('link',name='Pusat dokumen',exact=True).first.click()
    page.wait_for_url('**#doccenter/qa-11')
    assert shell.locator('.v4-doc-card').count()==15
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_timeout(250)
    assert shell.evaluate('(el)=>el.scrollWidth<=el.clientWidth+2'), 'Horizontal overflow in V4 workspace'
    assert page.evaluate('JSON.stringify(S.paket)===window.qaV4Data'), 'Business state changed during navigation'
    assert not errors, errors
    print('PASS dashboard, search, workspace and document center; mobile overflow, no business mutation')
    browser.close()
