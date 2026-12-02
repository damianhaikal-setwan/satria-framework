#!/usr/bin/env python3
"""Actual frontend, synthetic data, no external requests or database writes."""
from pathlib import Path
from urllib.parse import urlparse
import shutil
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
with sync_playwright() as api:
    browser=api.chromium.launch(headless=True,executable_path=shutil.which('chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1440,'height':900},service_workers='block')
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    def serve(route):
        url=urlparse(route.request.url)
        if url.hostname!='satria.local':
            route.fulfill(status=200,body='',content_type='text/css' if 'fonts.' in (url.hostname or '') else 'text/javascript');return
        f=(ROOT/(url.path.lstrip('/') or 'index.html')).resolve()
        if f.is_file() and ROOT in f.parents:
            route.fulfill(status=200,body=f.read_bytes(),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html')
        else: route.fulfill(status=404,body='missing')
    page.route('**/*',serve)
    page.set_content((ROOT/'index.html').read_text().replace('<head>','<head><base href="https://satria.local/">',1),wait_until='domcontentloaded')
    page.wait_for_timeout(300)
    page.evaluate("document.querySelector('base').remove()")
    fixture='''()=>{
      const base=JSON.parse(JSON.stringify(SEED.paket[0]));
      const a={...base,id:'qa-a',nama:'Dokumen Paket ALFA',rup:'69012345',subKeg:'Sub Kegiatan ALFA',arsip:false,seq:1};
      const b={...JSON.parse(JSON.stringify(a)),id:'qa-b',nama:'Dokumen Paket BETA',subKeg:'Sub Kegiatan BETA',seq:2};
      const c={...JSON.parse(JSON.stringify(a)),id:'qa-spse',nama:'Dokumen Paket SPSE',seq:3,jalurPengadaan:'SPSE_MONITOR',jenisPengadaan:'Barang',metodePemilihan:'Pengadaan Langsung',spseMonitoring:{method:'Pengadaan Langsung',stages:[],payments:[],addenda:[],issues:[]},pagu:100000000};
      const d={...JSON.parse(JSON.stringify(a)),id:'qa-other',opd:'other-opd',nama:'Paket di luar hak akses',seq:4};
      S.paket=[a,b,c,d];S.users=[{id:'qa',nama:'QA',role:'Admin',aktif:true},{id:'viewer',nama:'QA Viewer',role:'Viewer',aktif:true,opd:[a.opd],years:[a.tahun]}];
      S.ui.user='qa';S.ui.tahun=a.tahun;S.ui.opd='all';S.ui.plife='all';S.ui.dok='nodis';
      document.querySelectorAll('#satriaCloudModal,.sc-modal-backdrop,.satria-cloud-modal,.satria-cloud-overlay').forEach(e=>{e.hidden=true;e.style.display='none'});
      route();
    }'''
    page.evaluate(fixture)
    def go(hash):
        page.evaluate('(h)=>{location.hash=h;route()}',hash)
        page.wait_for_timeout(120)
    def selected(pid):
        expect(page.locator('#selPaket')).to_have_value(pid)
        assert page.evaluate('satriaDocPackage()?.id')==pid
    # Sidebar entry has no selection and no preview or print button.
    go('#dok'); expect(page.locator('#selPaket')).to_have_value('')
    assert page.locator('#dokLazyContainer').count()==0 and page.locator('[data-act="print"]').count()==0
    page.locator('#selPaket').select_option('qa-a');selected('qa-a')
    assert page.locator('.dok-package-control').inner_text().find('Sub Kegiatan ALFA')>=0
    assert page.locator('.pbj-panel').get_attribute('data-pbj-panel')=='qa-a'
    assert 'ALFA' in page.locator('#dokLazyContainer').text_content(),page.locator('#dokLazyContainer').text_content()[:2000]
    # Actual detail navigation for another package with the same RUP.
    go('#paket/qa-b'); page.locator('.sop-action-list a[href="#dok/qa-b"]').click(force=True)
    selected('qa-b'); assert 'BETA' in page.locator('#dokLazyContainer').text_content()
    assert 'ALFA' not in page.locator('#dokLazyContainer').text_content()
    assert page.locator('.pbj-panel').get_attribute('data-pbj-panel')=='qa-b'
    assert page.locator('.dok-package-control a[href="#paket/qa-b"]').count()==1
    assert page.evaluate('SATRIA_DOK_PRINT.prepare()')
    assert 'BETA' in page.locator('#satria-print-root').text_content()
    page.evaluate('SATRIA_DOK_PRINT.clear()')
    # URL survives route re-initialization (same path, fresh UI selection).
    page.evaluate("S.ui.dpid=null;S.ui.tahun=1900;route()")
    selected('qa-b')
    # Reopen sidebar: explicit manual choice, never stale first package.
    page.locator('#nav a[href="#dok"]').click(force=True)
    expect(page.locator('#selPaket')).to_have_value('')
    assert page.locator('#dokLazyContainer').count()==0
    page.locator('#selPaket').select_option('qa-spse');selected('qa-spse')
    assert page.locator('.dok-spse-workspace').count()==1
    assert page.locator('#dokLazyContainer').count()==0
    page.locator('#selPaket').select_option('qa-b');selected('qa-b')
    assert page.locator('#dokLazyContainer').count()==1
    # Existing direct navigation flows.
    assert page.evaluate("satriaOpenDoc('qa-a','dpp')")
    selected('qa-a');assert page.locator('.doc[data-document-type="dpp"]').count()==1
    assert page.evaluate("SATRIA_PRICE_ANALYSIS.showDoc(P('qa-b'))")
    selected('qa-b');assert page.locator('.doc[data-document-type="analisa"]').count()==1
    # Invalid or removed ID never falls back.
    go('#dok/missing');expect(page.locator('#selPaket')).to_have_value('')
    assert page.locator('#dokLazyContainer').count()==0 and not page.evaluate('satriaDocPackage()')
    go('#dok/qa-a');selected('qa-a');page.evaluate("S.paket=S.paket.filter(p=>p.id!=='qa-a');render()")
    expect(page.locator('#selPaket')).to_have_value('');assert page.locator('#dokLazyContainer').count()==0
    # Viewer scoped selection and denied URL.
    page.evaluate("S.ui.user='viewer';Object.defineProperty(window,'SATRIA_CLOUD_CONFIGURED',{configurable:true,get:()=>true,set:()=>{}});Object.defineProperty(window,'SATRIA_CLOUD_ROLE',{configurable:true,get:()=>'viewer',set:()=>{}});S.ui.opd='all';")
    go('#dok/qa-other');expect(page.locator('#selPaket')).to_have_value('')
    assert page.locator('#selPaket option[value="qa-other"]').count()==0
    assert page.locator('#dokLazyContainer').count()==0
    page.locator('#selPaket').select_option('qa-b');selected('qa-b')
    page.set_viewport_size({'width':390,'height':900});page.wait_for_timeout(100)
    assert page.locator('.dok-package-control').is_visible()
    assert 'Sub Kegiatan BETA' in page.locator('.dok-package-control').inner_text()
    assert not errors,errors
    print('PASS: manual selection, direct same-RUP package, print identity, route restoration, sidebar reset, SPSE switching, DPP/analysis, missing/deleted IDs, Viewer scope, mobile')
    browser.close()
