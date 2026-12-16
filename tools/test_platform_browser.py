#!/usr/bin/env python3
"""Local browser test. All Auth, RPC and Edge replies are synthetic, not Supabase."""
from pathlib import Path
from urllib.parse import urlparse
import shutil, os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
MOCK=r'''
window.calls=[];window.verified=false;window.required=false;
const A='11111111-1111-4111-8111-111111111111', B='22222222-2222-4222-8222-222222222222';
window.supabase={createClient:(url,key,config)=>{window.config=config;return {auth:{signInWithPassword:async ({email})=>{window.testEmail=email;window.verified=false;return {error:null}},getUser:async()=>({data:{user:{id:'33333333-3333-4333-8333-333333333333'}}}),signOut:async args=>{window.calls.push(['logout',args]);return {error:null}},mfa:{listFactors:async()=>({data:{totp:[{id:'factor1',friendly_name:'QA authenticator',status:'verified'}]}}),enroll:async()=>({data:{id:'factor1',totp:{secret:'TESTSECRET'}}}),challengeAndVerify:async ({code})=>{if(code!=='123456')return {error:{message:'Kode salah'}};window.verified=true;window.required=true;return {data:{}}},unenroll:async()=>({data:{}})}},functions:{invoke:async(name,{body})=>{window.calls.push([name,body.organization_id||body.name]);if(name==='admin-list-users')return {data:{ok:true,organization_id:body.organization_id,page:body.page,total:1,users:[{display_name:'<img src=x onerror=alert(1)>',role:'operator',active:true}]}};return {data:{ok:true,organization_id:B}}}},rpc:async(name,args)=>{window.calls.push([name,args]);if(name==='satria_platform_is_admin')return {data:window.testEmail==='platform@example.test'};if(name==='satria_platform_mfa_status')return {data:{required:window.required,aal:window.verified?'aal2':'aal1'}};if(name==='satria_platform_can_access')return {data:!window.required||window.verified};if(name==='satria_platform_enable_mfa')return {data:window.verified};if(name==='satria_platform_summary')return {data:{organizations:2,active_memberships:3,valid_licenses:1,due_licenses:1,server_date:'2026-12-14',checked_at:'2026-12-14T01:00:00Z'}};if(name==='satria_platform_workspace_list')return {data:[{organization_id:A,organization_name:'<img src=x onerror=alert(1)>',active_members:2,plan:'trial',expires_on:'2026-12-20',workspace_access:true},{organization_id:B,organization_name:'Tidak diotorisasi',active_members:1,plan:'demo',expires_on:'2026-12-01',workspace_access:false}]};if(name==='satria_platform_event_list')return {data:[{event_id:1,action:'workspace_membership',organization_id:A,actor:'qa',details:{},created_at:'2026-12-14'}]};if(name==='satria_platform_provision')return {data:B};return {data:null}}}}};
'''
with sync_playwright() as api:
    browser=api.chromium.launch(executable_path=shutil.which('chromium') or None,headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},service_workers='block'); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    def serve(route):
        url=urlparse(route.request.url)
        if url.hostname=='cdn.jsdelivr.net':return route.fulfill(body=MOCK,content_type='text/javascript')
        f=(ROOT/url.path.lstrip('/')).resolve()
        if ROOT in f.parents and f.is_file():return route.fulfill(body=f.read_bytes(),headers={'Access-Control-Allow-Origin':'*'},content_type={'.js':'text/javascript','.css':'text/css'}.get(f.suffix,'text/html'))
        route.fulfill(status=404,body='missing')
    page.route('**/*',serve);page.set_content((ROOT/'commercial.html').read_text().replace('<head>','<head><base href="https://satria.local/">',1),wait_until='load')
    page.wait_for_function("document.querySelector('#config-status').textContent.includes('Konfigurasi publik tersedia')")
    assert page.locator('#url').input_value().startswith('https://') and page.locator('#key').input_value().startswith('sb_publishable_')
    assert not page.locator('#config-details').evaluate('(e)=>e.open')
    def login(email):
        page.locator('#email').fill(email);page.locator('#password').fill('synthetic-password');page.locator('#login-form button').click()
    # secret rejection, then ordinary user denied
    key=page.locator('#key').input_value();page.locator('#config-details').evaluate('(e)=>e.open=true');page.locator('#key').fill('sb_secret_test');login('platform@example.test');page.wait_for_function("document.querySelector('#message').textContent.includes('bukan secret')");page.locator('#key').fill(key)
    login('operator@example.test');page.wait_for_function("document.querySelector('#message').textContent.includes('bukan Super Admin')");assert page.locator('#workspace').is_hidden()
    login('platform@example.test');page.locator('#workspace').wait_for(state='visible')
    assert page.locator('#stat-org').inner_text()=='2';assert page.locator('#stat-members').inner_text()=='3'
    assert page.locator('#organizations article').count()==2;assert page.locator('#organizations img').count()==0
    assert page.locator('#organizations [data-state=due]').count()==1 and page.locator('#organizations [data-state=expired]').count()==1
    assert page.locator('#organizations a').count()==1 and 'workspace=11111111' in page.locator('#organizations a').get_attribute('href')
    assert page.locator('#user-org option').count()==2;page.locator('#user-org').select_option(index=1);page.locator('#users-load').click();page.locator('#users tr').wait_for();assert page.locator('#users img').count()==0
    page.locator('#audit-load').click();page.wait_for_function("document.querySelector('#platform-audit').textContent.includes('workspace_membership')")
    page.locator('#organizations article').first.locator('button').first.click();page.locator('#new-plan').select_option('professional');page.locator('#license button').click();page.wait_for_function("document.querySelector('#message').textContent.includes('tersimpan')")
    # MFA enrollment cannot start until the operator confirms all queues are safe.
    page.locator('#mfa-enroll').click();page.wait_for_function("document.querySelector('#message').textContent.includes('Selesaikan')");page.locator('#mfa-ready').check();page.locator('#mfa-enroll').click();page.locator('#mfa').wait_for(state='visible');assert page.locator('#mfa-secret').input_value()=='TESTSECRET'
    page.locator('#mfa-code').fill('000000');page.locator('#mfa-form button').click();page.wait_for_function("document.querySelector('#message').textContent.includes('Kode salah')")
    page.locator('#mfa-code').fill('123456');page.locator('#mfa-form button').click();page.locator('#workspace').wait_for(state='visible');assert 'AAL2' in page.locator('#mfa-status').inner_text();assert page.locator('#mfa-secret').input_value()==''
    page.locator('#name').fill('Organisasi demo');page.locator('#admin-mode').select_option('new');page.locator('#new-email').fill('admin@example.test');page.locator('#new-password').fill('synthetic-password');page.locator('#provision button').click();page.wait_for_function("document.querySelector('#message').textContent.includes('Organisasi dibuat')");assert page.locator('#new-password').input_value()==''
    assert page.evaluate("calls.some(c=>c[0]==='platform-create-organization')")
    page.locator('#logout').click();page.locator('#login').wait_for(state='visible');assert page.locator('#organizations').inner_text()=='' and page.locator('#users').inner_text()==''
    # next login must challenge before rendering organization data
    login('platform@example.test');page.locator('#mfa').wait_for(state='visible');assert page.locator('#workspace').is_hidden();page.locator('#mfa-code').fill('123456');page.locator('#mfa-form button').click();page.locator('#workspace').wait_for(state='visible')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors
    if os.environ.get('SATRIA_RC_PREVIEW'): page.screenshot(path=os.environ['SATRIA_RC_PREVIEW'],full_page=True)
    browser.close()
print('PASS commercial RC browser: config, denied role, metadata, authorized roster, MFA enrollment/relogin, provisioning mock, mobile, logout')
