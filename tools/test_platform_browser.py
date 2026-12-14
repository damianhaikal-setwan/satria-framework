#!/usr/bin/env python3
"""Control Center browser tests using synthetic RPC responses; no live Supabase."""
from pathlib import Path
from urllib.parse import urlparse
import shutil
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
MOCK=r'''
window.calls=[];
window.supabase={createClient:(url,key,config)=>{window.config=config;return {auth:{signInWithPassword:async ({email})=>{window.testEmail=email;return {error:null}},getUser:async()=>({data:{user:{id:'33333333-3333-4333-8333-333333333333'}},error:null}),signOut:async args=>{window.calls.push(['logout',args]);return {error:null}}},rpc:async (name,args)=>{window.calls.push([name,args]);if(name==='satria_platform_is_admin')return {data:window.testEmail==='platform@example.test'};if(name==='satria_platform_workspace_list')return {data:[{organization_id:'11111111-1111-4111-8111-111111111111',organization_name:'<img src=x onerror=alert(1)>',active_members:2,plan:'trial',expires_on:'2027-01-01',workspace_access:true},{organization_id:'22222222-2222-4222-8222-222222222222',organization_name:'Tidak diotorisasi',active_members:1,workspace_access:false}]};if(name==='satria_platform_event_list')return {data:[{event_id:1,organization_id:'11111111-1111-4111-8111-111111111111',actor:'33333333-3333-4333-8333-333333333333',action:'workspace_membership',details:{target_user_id:'test',operation:'INSERT'},created_at:'2026-12-11T00:00:00Z'}]};if(name==='satria_platform_provision')return {data:'22222222-2222-4222-8222-222222222222'};return {data:null}}}}};
'''
with sync_playwright() as api:
    browser=api.chromium.launch(executable_path=shutil.which('chromium') or None,headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},service_workers='block')
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    def serve(route):
        url=urlparse(route.request.url)
        if url.hostname=='cdn.jsdelivr.net':return route.fulfill(body=MOCK,content_type='text/javascript')
        f=(ROOT/url.path.lstrip('/')).resolve()
        if ROOT in f.parents and f.is_file():return route.fulfill(body=f.read_bytes(),content_type={'.js':'text/javascript','.css':'text/css'}.get(f.suffix,'text/html'))
        route.fulfill(status=404,body='missing')
    page.route('**/*',serve);page.set_content((ROOT/'commercial.html').read_text().replace('<head>','<head><base href="https://satria.local/">',1),wait_until='load')
    def login(email,key='sb_publishable_synthetic'):
        for field,val in [('url','https://mock.example.test'),('key',key),('email',email),('password','synthetic-password')]:page.locator('#'+field).fill(val)
        page.locator('#login-form button').click()
    login('platform@example.test','sb_secret_synthetic');page.wait_for_function("document.querySelector('#message').textContent.includes('bukan secret')")
    assert page.evaluate('window.calls.length')==0
    login('operator@example.test');page.wait_for_function("document.querySelector('#message').textContent.includes('bukan Super Admin')")
    assert page.locator('#workspace').is_hidden();assert page.evaluate("!calls.some(c=>c[0]==='satria_platform_workspace_list')")
    login('platform@example.test');page.locator('#workspace').wait_for(state='visible')
    assert page.evaluate('config.auth.persistSession===false && config.auth.detectSessionInUrl===false')
    assert page.locator('#organizations img').count()==0
    assert '<img src=x' in page.locator('#organizations').inner_text()
    assert page.locator('#organizations article').count()==2
    assert page.locator('#organizations article').nth(0).locator('a').count()==1
    assert page.locator('#organizations article').nth(1).locator('a').count()==0
    assert page.locator('#organizations a').get_attribute('rel')=='noopener noreferrer'
    assert '33333333-3333' in page.locator('#platform-identity').inner_text()
    page.locator('#audit-load').click();page.wait_for_function("document.querySelector('#platform-audit').textContent.includes('workspace_membership')")
    page.locator('#organizations button').first.click();assert page.locator('#org').input_value()=='11111111-1111-4111-8111-111111111111'
    page.locator('#new-plan').select_option('professional');page.locator('#license button').click();page.wait_for_function("document.querySelector('#message').textContent.includes('tersimpan')")
    page.locator('#name').fill('OPD sintetis');page.locator('#admin').fill('33333333-3333-4333-8333-333333333333');page.locator('#provision button').click();page.wait_for_function("document.querySelector('#message').textContent.includes('Organisasi dibuat')")
    assert page.evaluate("calls.some(c=>c[0]==='satria_platform_provision' && c[1].p_name==='OPD sintetis')")
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.locator('#logout').click();page.locator('#login').wait_for(state='visible');assert page.locator('#organizations').inner_text()=='';assert page.locator('#platform-audit').inner_text()=='';assert page.locator('#platform-identity').inner_text()=='';assert page.evaluate("calls.at(-1)[1].scope==='local'")
    assert not errors,errors
    browser.close()
print('PASS platform browser: unauthorized role, secret rejection, synthetic provisioning, license edit, workspace authorization indicator, audit, safe rendering, mobile, local logout')
