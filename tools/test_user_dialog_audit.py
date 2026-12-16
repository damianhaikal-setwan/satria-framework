from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844})
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<button id="satriaOpenCreateUser">Tambah Pengguna</button><main id="view"></main>')
    page.evaluate('''() => {window.S={tahun:[2026,2027],ui:{tahun:2026}};window.calls=0;window.fail=true;window.member={id:'admin',is_super_admin:true};window.catalog=[{id:'a',name:'OPD A'},{id:'b',name:'OPD B'}];window.SATRIA_ADMIN_USERS={getOpds:()=>catalog};window.client={auth:{getUser:async()=>({data:{user:{id:'admin'}}})},functions:{invoke:async()=>{calls++;await new Promise(r=>setTimeout(r,200));return fail?{error:{}}:{data:{ok:true,user:{id:'new'}}}}}};}''')
    page.add_script_tag(path=str(ROOT/'frontend/satria-cloud-admin-create.js'))
    page.evaluate('SATRIA_INSTALL_CLOUD_ADMIN_CREATE(()=>({client,member,orgId:"org"}))')
    page.click('#satriaOpenCreateUser');page.fill('#satriaNewUserName','Test User');page.fill('#satriaNewUserEmail','test@example.org');page.fill('#satriaNewUserPassword','Password12345');page.fill('#satriaNewUserPasswordConfirm','Password12345');page.check('input[name=satria_create_opd_ids][value=a]')
    page.keyboard.press('Escape');assert page.locator('#satriaCreateUserModal').is_visible()
    page.evaluate('''()=>{document.querySelector('#view').innerHTML='<p>rerender</p>';dispatchEvent(new CustomEvent('satria:opds-loaded',{detail:{opds:[]}}));dispatchEvent(new CustomEvent('satria:opds-loaded',{detail:{opds:catalog}}));}''')
    assert page.locator('input[name=satria_create_opd_ids][value=a]').is_checked()
    assert page.input_value('#satriaNewUserName')=='Test User'
    page.click('#satriaCreateUserSubmit');page.wait_for_function("document.querySelector('#satriaCreateUserMessage').dataset.kind==='error'")
    assert page.input_value('#satriaNewUserPassword')=='Password12345'
    page.evaluate('fail=false');page.click('#satriaCreateUserSubmit');page.wait_for_function("document.querySelector('#satriaCreateUserMessage').dataset.kind==='ok'")
    assert page.locator('#satriaCreateUserModal').is_visible() and page.locator('#satriaCreateUserSubmit').is_disabled()
    assert page.input_value('#satriaNewUserPassword')=='' and page.evaluate('calls')==2
    page.click('#satriaCreateAnother');assert page.input_value('#satriaNewUserName')==''
    page.fill('#satriaNewUserPassword','Password12345');page.evaluate("dispatchEvent(new Event('satria:cloud-session-reset'))")
    assert not page.locator('#satriaCreateUserModal').is_visible() and page.input_value('#satriaNewUserPassword')==''
    assert not errors,errors
    browser.close()
print('PASS: dialog, Escape, rerender, catalog refresh, failure/retry, success, new draft, session reset')
