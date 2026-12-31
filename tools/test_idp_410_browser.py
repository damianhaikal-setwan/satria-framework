#!/usr/bin/env python3
"""Real browser smoke using a local static server & synthetic package/files.
Requires Python playwright and Chromium installed. No live Supabase request."""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlparse
from zipfile import ZipFile, ZIP_DEFLATED
from io import BytesIO
import shutil
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.mjs':'text/javascript','.js':'text/javascript','.woff':'font/woff'}

def make_docx():
    xml='''<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Kode RUP: 12345678</w:t></w:r></w:p><w:p><w:r><w:t>Nama paket: Paket Uji IDP</w:t></w:r></w:p><w:p><w:r><w:t>Masa pelaksanaan: 14 hari kerja</w:t></w:r></w:p><w:p><w:r><w:t>Lokasi penyerahan: Lokasi Uji</w:t></w:r></w:p></w:body></w:document>'''
    buf=BytesIO()
    with ZipFile(buf,'w',compression=ZIP_DEFLATED) as z: z.writestr('word/document.xml',xml)
    return buf.getvalue()

def make_pdf():
    stream='BT /F1 12 Tf 40 740 Td (Kode RUP: 12345678) Tj 0 -20 Td (Nama paket: Paket Uji IDP) Tj 0 -20 Td (Pagu: Rp 7.000.000,00) Tj ET'
    objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',f'<< /Length {len(stream)} >>\nstream\n{stream}\nendstream']
    s='%PDF-1.4\n';offsets=[0]
    for i,obj in enumerate(objs,1):
        offsets.append(len(s));s+=f'{i} 0 obj\n{obj}\nendobj\n'
    xref=len(s);s+=f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'+''.join(f'{x:010} 00000 n \n' for x in offsets[1:])+f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'
    return s.encode()

server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(ROOT)))
Thread(target=server.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(server.server_port)
try:
    with sync_playwright() as api:
        browser=api.chromium.launch(headless=True,executable_path=shutil.which('chromium') or shutil.which('google-chrome') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
        ctx=browser.new_context(viewport={'width':1440,'height':960},service_workers='block',accept_downloads=True)
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.fulfill(status=200,body='',content_type='text/javascript'))
        page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+'/index.html#dash',wait_until='domcontentloaded')
        page.wait_for_function("window.SATRIA_IDP && window.SATRIA_V4")
        page.evaluate("""()=>{
          window.SATRIA_CLOUD_CONFIGURED=false;
          const p=JSON.parse(JSON.stringify(SEED.paket[0]));
          S.users=[{id:'qa',nama:'Admin Uji',role:'Admin',aktif:true},{id:'qav',nama:'Viewer Uji',role:'Viewer',aktif:true}];
          S.ui.user='qa'; S.ui.tahun=p.tahun; S.ui.opd=p.opd; S.ui.plife='all';
          Object.assign(p,{id:'qa-idp',seq:1,nama:'Paket Uji IDP',rup:'12345678',arsip:false,jenisPengadaan:'Barang',metodePemilihan:'E-Purchasing',items:[],penawaran:[],pemenangId:'',pagu:7000000,masaHk:0,lokasiPengiriman:'',tindakLanjut:{status:'unknown'}});
          S.paket=[p]; const o=O(p.opd);o.tempat='';o.alamat='';
          S.ui.page='dash';S.ui.pid=null;render();
          const modal=document.getElementById('satriaCloudModal');if(modal){modal.hidden=true;modal.style.display='none'}
        }""")
        assert page.locator('#s401-tools #satriaCloudOpen').count()==1
        assert page.locator('.satria-global-footer #pwaInstallBanner').count()==1
        page.locator('[data-v41-drill="attention"]').first.click()
        page.wait_for_function("S.ui.page==='workspace' && document.querySelector('#v4-status')?.value==='attention'")
        page.evaluate("location.hash='#doccenter/qa-idp'")
        page.wait_for_selector('#satria-idp-host [data-idp-action=open]')
        page.locator('#satria-idp-host [data-idp-action=open]').click()
        page.locator('#idp-file').set_input_files([
            {'name':'fixture.docx','mimeType':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','buffer':make_docx()},
            {'name':'fixture.pdf','mimeType':'application/pdf','buffer':make_pdf()},
        ])
        page.wait_for_function("document.querySelectorAll('.idp-source').length===2 && !document.querySelector('.idp-message.error')",timeout=45000)
        page.locator('[data-idp-type]').first.select_option('kak')
        page.locator('[data-idp-type]').nth(1).select_option('rup')
        p=page.locator('.idp-result').filter(has_text='Masa pelaksanaan (hari kerja)')
        assert p.get_by_text('14 hari kerja').count()==1
        assert page.evaluate("S.paket[0].masaHk") == 0
        p.locator('[data-idp-verify=masaHk]').check()
        page.once('dialog',lambda d:d.accept())
        p.locator('[data-idp-action=apply]').click()
        page.wait_for_function('S.paket[0].masaHk===14')
        assert page.evaluate('S.paket[0].pagu')==7000000
        with page.expect_download() as download:
            page.locator('[data-idp-action=csv]').click()
        assert download.value.suggested_filename.endswith('.csv')
        page.locator('[data-ice-action=open]').click()
        assert 'E-Purchasing' in page.locator('.ice-heading').inner_text()
        page.locator('[data-ice-filter=group]').select_option('dpp')
        row=page.locator('.ice-row').filter(has_text='Perbandingan dokumen: Kode RUP')
        assert row.count()==1
        row.locator('[data-ice-action=select]').click()
        row.locator('[data-ice-field=status]').select_option('checked')
        row.locator('[data-ice-field=note]').fill('Bukti telah dibaca')
        row.locator('[data-ice-action=save]').click()
        assert 'Sudah ditinjau' in page.locator('.ice-row').filter(has_text='Perbandingan dokumen: Kode RUP').inner_text()
        with page.expect_download() as download:
            page.locator('[data-ice-action=html]').click()
        assert download.value.suggested_filename.endswith('.html')
        for width in (1440,1024,768,390,320):
            page.set_viewport_size({'width':width,'height':900});page.wait_for_timeout(120)
            assert page.evaluate("""()=>{const el=document.querySelector('.idp-panel');return el.scrollWidth<=el.clientWidth+2}"""),width
            assert page.evaluate("()=>{const el=document.querySelector('.ice-panel');return el.scrollWidth<=el.clientWidth+2}"),width
        page.emulate_media(media='print');assert not page.locator('#satria-idp-host').is_visible();page.emulate_media(media='screen')
        page.evaluate("S.ui.user='qav';render()")
        page.wait_for_selector('[data-idp-action=open]')
        assert page.locator('.idp-source').count()==0
        page.locator('[data-idp-action=open]').click()
        assert 'hanya dapat membandingkan' in page.locator('.idp-body').inner_text()
        page.locator('[data-ice-action=open]').click()
        assert page.locator('[data-ice-action=select]').count()==0
        assert 'hanya membaca' in page.locator('.ice-callout').inner_text()
        assert not errors,errors
        browser.close()
        print('PASS browser: native PDF/DOCX, source/verification UI, guard, CSV, viewport and print, role reset.')
finally:
    server.shutdown();server.server_close()
