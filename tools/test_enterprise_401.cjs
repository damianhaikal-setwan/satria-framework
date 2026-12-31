'use strict';
/* Tests presentation helpers and DOM state transitions with synthetic DOM nodes.
   Browser layout/real CSS cascade must be tested separately with test_enterprise_401_browser.py. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const api=require('../frontend/satria-enterprise-401.js');
const all=['dash','workspace','doccenter','paket','kerja','jkk','kalk','input','spse','monitor','finance','quality','brief','satria360','dok','lap','master','set','care','user','panduan','chat','sampah'];
const fixtures=all.map(k=>({href:'#'+k,identity:{k}}));
const groups=api.groupEntries(fixtures);
assert.equal(groups.length,6);
assert.equal(groups.flatMap(g=>g.items).length,all.length);
assert.deepEqual(groups.flatMap(g=>g.items).map(x=>x.href).sort(),fixtures.map(x=>x.href).sort());
for(const row of groups.flatMap(g=>g.items))assert(fixtures.includes(row),'preserve original row');
for(const role of [['dash','workspace','doccenter','paket','panduan'],['dash','workspace','care','chat']]){
 const input=fixtures.filter(x=>role.includes(api.routeKey(x.href)));
 const output=api.groupEntries(input).flatMap(g=>g.items);
 assert.deepEqual(output.map(x=>x.href).sort(),input.map(x=>x.href).sort());
 assert(!output.some(x=>['#set','#user','#master'].includes(x.href)));
}
const future={href:'#modul-future/42',name:'Future'};
assert.deepEqual(api.groupEntries([future]),[{label:'Lainnya',items:[future]}]);
assert.equal(api.routeKey('#jkk/abc'),'jkk');
const html=read('index.html'),css=read('frontend/satria-enterprise-401.css'),sw=read('sw.js'),source=read('frontend/satria-enterprise-401.js');
for(const id of ['nav','s401-sidebar','satriaMobileMenuToggle','s401-controls-toggle','s401-backdrop','s401-scope','s401-tools','s401-breadcrumb','hPemda','hSub','selUser','selTahun','selOpd','selEngine','dirty','satriaCloudOpen','satriaCloudSyncIndicator','themeToggle','scPlatformQuick','scLogoutQuick']){
 assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id+' must be unique');
}
assert(html.includes('data-s4-action="palette-open"'));
const release=JSON.parse(read('manifest.json')).description.match(/SATRIA NEXT ([0-9.]+)/)[1];assert(html.includes('content="'+release+'"'));assert(sw.includes('satria-v'+release+'-'));
for(const f of ['frontend/satria-enterprise-401.js','frontend/satria-enterprise-401.css','frontend/fonts/Inter-400Regular.woff','frontend/fonts/Inter-700Bold.woff','frontend/fonts/Inter-OFL.txt']){
 assert(fs.existsSync(path.join(root,f)));assert(sw.includes('"./'+f+'"'),'PWA missing '+f);
}
assert(css.includes('@media screen'));assert(css.includes('@media print'));
assert(css.includes('container-name:s401-workspace'));assert(css.includes('@container s401-workspace (min-width:980px)'));
assert(css.includes('prefers-reduced-motion'));assert(css.includes('[data-theme="dark"]'));
assert(!/\b(?:fetch\s*\(|\.rpc\(|\.from\(|S\.paket\s*=|S\.rupBank\s*=|S\.ui\s*=|supabase\.auth)/.test(source),'UI cannot mutate data or call server');
assert(read('frontend/satria-v4-workspace.js').includes('v4-shell s401-dashboard no-print'));
// DOM fixture: the drawer and rail operate without any app state or backend.
let doc;
class Node{
 constructor(tag='DIV',text=''){this.tagName=tag.toUpperCase();this._text=text;this.children=[];this.attrs={};this.dataset={};this.style={setProperty:(k,v)=>{this[k]=v}};this.events={};this.hidden=false;this.offsetHeight=100;this.classes=new Set();this.classList={toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k),contains:k=>this.classes.has(k)};}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
 set textContent(v){this._text=v;this.children=[];}
 append(...xs){for(const x of xs){if(x.tagName==='FRAGMENT'){this.append(...x.children);continue;}if(x.parentNode)x.parentNode.children=x.parentNode.children.filter(v=>v!==x);x.parentNode=this;this.children.push(x);}}
 replaceChildren(...xs){for(const x of this.children)x.parentNode=null;this.children=[];this._text='';this.append(...xs);}
 setAttribute(k,v){this.attrs[k]=String(v);}
 getAttribute(k){return this.attrs[k]??null;}
 removeAttribute(k){delete this.attrs[k];}
 addEventListener(k,f){this.events[k]=f;}
 click(){this.events.click?.({target:this,preventDefault(){}});}
 focus(){doc.activeElement=this;}
 getClientRects(){return this.hidden?[]:[{}];}
 contains(x){return this===x||this.children.some(c=>c.contains(x));}
 descendants(){return this.children.flatMap(x=>[x,...x.descendants()]);}
 querySelector(q){
  const list=this.descendants();
  if(q==='a.on')return list.find(x=>x.tagName==='A'&&x.classes.has('on'))||null;
  if(q==='a[aria-current="page"]')return list.find(x=>x.tagName==='A'&&x.getAttribute('aria-current')==='page')||null;
  if(q==='a[href="#dash"]')return list.find(x=>x.tagName==='A'&&x.getAttribute('href')==='#dash')||null;
  return null;
 }
 querySelectorAll(){return this.descendants().filter(x=>['A','BUTTON'].includes(x.tagName));}
}
const ids={};for(const id of ['nav','s401-sidebar','satriaMobileMenuToggle','s401-controls-toggle','s401-backdrop','s401-drawer-close','s401-breadcrumb','main'])ids[id]=new Node(id.includes('Toggle')||id.includes('toggle')||id.includes('close')||id.includes('backdrop')?'BUTTON':'DIV');
const header=new Node('HEADER'),htmlNode=new Node('HTML'),nav=ids.nav,side=ids['s401-sidebar'],toggle=ids.satriaMobileMenuToggle,backdrop=ids['s401-backdrop'],contextButton=ids['s401-controls-toggle'];
side.append(ids['s401-drawer-close'],nav);
const makeAnchors=list=>list.map((k,i)=>{const a=new Node('A','Label '+k);a.setAttribute('href','#'+k);if(i===0){a.classes.add('on');a.setAttribute('aria-current','page');}return a;});
const originals=makeAnchors(['dash','workspace','doccenter','paket','care']);nav.append(...originals);
doc={readyState:'complete',documentElement:htmlNode,getElementById:k=>ids[k]||null,querySelector:q=>q==='header.s401-header'?header:null,createDocumentFragment:()=>new Node('FRAGMENT'),createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),addEventListener(){},activeElement:null};
const desktop={matches:true,addEventListener:(k,f)=>desktop.change=f},compact={matches:false,addEventListener:(k,f)=>compact.change=f},storage=new Map();let observer;
const w={document:doc,matchMedia:q=>q.includes('min-width')?desktop:compact,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},MutationObserver:class{constructor(fn){observer=fn}observe(){}},ResizeObserver:class{observe(){}},addEventListener(){},requestAnimationFrame:f=>f()};
api.install(w);
assert.equal(htmlNode.dataset.satriaEnterprise,'401');assert.equal(htmlNode.dataset.s401Rail,'expanded');
assert.equal(nav.descendants().filter(x=>x.tagName==='A').length,originals.length);
for(const a of originals){assert(nav.contains(a));assert.equal(a.getAttribute('aria-label'),'Label '+api.routeKey(a.getAttribute('href')));}
toggle.click();assert.equal(htmlNode.dataset.s401Rail,'collapsed');assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(storage.get('satria-ui401-rail'),'collapsed');
toggle.click();assert.equal(htmlNode.dataset.s401Rail,'expanded');assert.equal(toggle.getAttribute('aria-expanded'),'true');
desktop.matches=false;compact.matches=true;desktop.change();
assert.equal(htmlNode.dataset.s401Drawer,'closed');assert.equal(side.inert,true);assert(backdrop.hidden);
toggle.click();assert.equal(htmlNode.dataset.s401Drawer,'open');assert.equal(side.inert,false);assert(!backdrop.hidden);assert.equal(side.getAttribute('aria-modal'),'true');assert.equal(doc.activeElement,ids['s401-drawer-close']);
backdrop.click();assert.equal(htmlNode.dataset.s401Drawer,'closed');assert.equal(side.inert,true);assert(backdrop.hidden);assert.equal(doc.activeElement,toggle);
contextButton.click();assert(header.classes.has('s401-controls-open'));assert.equal(contextButton.getAttribute('aria-expanded'),'true');
contextButton.click();assert(!header.classes.has('s401-controls-open'));
nav.replaceChildren(...makeAnchors(['dash','workspace','panduan']));observer();
assert.equal(nav.descendants().filter(x=>x.tagName==='A').length,3);assert(!nav.descendants().some(x=>x.getAttribute('href')==='#doccenter'));
observer();assert.equal(nav.descendants().filter(x=>x.tagName==='A').length,3,'idempotent after own mutation');
// Real quick-search guard exercised in a VM, without exporting extra app data APIs.
const win={SATRIA_CLOUD_CONFIGURED:true,SATRIA_CLOUD_ROLE:'operator',SATRIA_CLOUD_MEMBER:{is_super_admin:false},SATRIA_SYNC_HEALTH:{inspect:()=>({authenticated:false,baselineLoaded:false})},addEventListener(){}};
const ctx={window:win,document:{addEventListener(){},getElementById(){return null}},console,satriaOpsVisiblePaket:()=>[{id:'fixture'}],activeCloudScope:()=>({opdIds:['x'],years:[2026]})};
let next=read('frontend/satria-next4.js').replace('window.SATRIA_NEXT4=Object.freeze','window.__testPalette=palettePackages;window.SATRIA_NEXT4=Object.freeze');
vm.createContext(ctx);vm.runInContext(next,ctx);
assert.equal(win.__testPalette().length,0);
win.SATRIA_SYNC_HEALTH.inspect=()=>({authenticated:true,baselineLoaded:true});
assert.equal(win.__testPalette().length,1);
ctx.activeCloudScope=()=>null;assert.equal(win.__testPalette().length,0);
win.SATRIA_CLOUD_ROLE='admin';assert.equal(win.__testPalette().length,0);
win.SATRIA_CLOUD_MEMBER.is_super_admin=true;assert.equal(win.__testPalette().length,1);
win.SATRIA_CLOUD_MEMBER=null;assert.equal(win.__testPalette().length,0);
win.SATRIA_CLOUD_CONFIGURED=false;assert.equal(win.__testPalette().length,1);
console.log('PASS 4.0.1: authorized anchor inventory, groups, role subsets, drawer, rail, filter controls, rerender, offline assets and fail-closed package search.');
