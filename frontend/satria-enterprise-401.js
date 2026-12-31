/* SATRIA NEXT 4.0.1 — presentation-only shell.
 * Existing route/authorization/render/sync/data and storage schema remain authoritative.
 * No business state, role, Supabase API, or document generator is touched here.
 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root&&root.document)api.install(root);
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  const GROUPS=Object.freeze([
    Object.freeze({label:'Ringkasan',routes:['dash','workspace','satria360']}),
    Object.freeze({label:'Pengadaan',routes:['input','paket','kerja','jkk','kalk','analisa']}),
    Object.freeze({label:'Dokumen',routes:['doccenter','dok']}),
    Object.freeze({label:'Monitoring & laporan',routes:['spse','monitor','finance','quality','brief','lap']}),
    Object.freeze({label:'Administrasi',routes:['master','set','user','sampah']}),
    Object.freeze({label:'Dukungan',routes:['panduan','care','chat']})
  ]);
  const index=new Map(GROUPS.flatMap((g,i)=>g.routes.map((r,j)=>[r,[i,j]])));
  const routeKey=href=>String(href||'').replace(/^#/,'').split('/')[0];
  // Groups only existing entries, never creates/routes additional links or bypasses allowed().
  function groupEntries(entries){
    const groups=GROUPS.map(g=>({label:g.label,items:[]}));
    groups.push({label:'Lainnya',items:[]});
    entries.forEach((entry,order)=>{
      const pos=index.get(routeKey(entry.href))||[groups.length-1,order];
      groups[pos[0]].items.push({entry,order,rank:pos[1]});
    });
    return groups.filter(g=>g.items.length).map(g=>({label:g.label,items:g.items.sort((a,b)=>a.rank-b.rank||a.order-b.order).map(x=>x.entry)}));
  }
  // Simple, original line pictograms for functional navigation, not decorative artwork.
  const paths={
    dash:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    workspace:'M4 5h16v14H4z M4 9h16 M8 13h4 M8 16h8',
    satria360:'M12 3a9 9 0 1 1-9 9h9z M12 3v9l7 6',
    input:'M7 3h10v18H7z M9 8h6 M9 12h6 M9 16h4',
    paket:'M3 7l9-4 9 4-9 4z M3 7v10l9 4 9-4V7 M12 11v10',
    kerja:'M4 7h16v13H4z M8 7V4h8v3 M4 12h16 M10 12v3h4v-3',
    jkk:'M5 3h10l4 4v14H5z M15 3v5h4 M8 12h8 M8 16h6',
    kalk:'M6 3h12v18H6z M9 6h6v3H9z M9 12h2 M13 12h2 M9 16h2 M13 16h2',
    analisa:'M4 20V5 M4 20h16 M8 16l4-6 4 3 4-7',
    doccenter:'M3 6h7l2 2h9v12H3z M7 12h10 M7 16h7',
    dok:'M6 3h9l3 3v15H6z M14 3v5h4 M9 12h6 M9 16h6',
    spse:'M3 5h18v12H3z M8 21h8 M12 17v4 M6 9h9 M6 13h5',
    monitor:'M4 4h16v16H4z M7 13l3 3 7-8',
    finance:'M3 6h18v12H3z M8 9c-1 0-2 1-2 3s1 3 2 3 M16 9c1 0 2 1 2 3s-1 3-2 3 M10 12h4',
    quality:'M12 3l8 3v6c0 5-4 7-8 9-4-2-8-4-8-9V6z M8 12l3 3 5-6',
    brief:'M3 4h18v14H3z M12 18v3 M8 21h8 M7 14v-3 M12 14V7 M17 14V9',
    lap:'M4 20V4 M4 20h16 M8 16h2v-5H8z M13 16h2V8h-2z M18 16h2V5h-2z',
    master:'M4 6c0-2 4-3 8-3s8 1 8 3-4 3-8 3-8-1-8-3v12c0 2 4 3 8 3s8-1 8-3V6 M4 12c0 2 4 3 8 3s8-1 8-3',
    set:'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l3 3 M15 15l3 3 M18 6l-3 3 M9 15l-3 3 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
    user:'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8 M5 21v-2c0-3 3-5 7-5s7 2 7 5v2',
    sampah:'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 10v7 M14 10v7',
    panduan:'M3 4h7l2 3 2-3h7v15h-7l-2 2-2-2H3z M12 7v14',
    care:'M12 3a9 9 0 1 0 9 9 M12 3v4 M21 12h-4 M12 12l5-5',
    chat:'M3 4h18v13H10l-5 4v-4H3z M7 9h10 M7 13h7',
    default:'M5 5h14v14H5z M9 9h6 M9 13h6'
  };
  const svgNS='http://www.w3.org/2000/svg';
  function install(w){
    const d=w.document;
    function init(){
      const nav=d.getElementById('nav'),side=d.getElementById('s401-sidebar'),toggle=d.getElementById('satriaMobileMenuToggle'),header=d.querySelector('header.s401-header'),contextButton=d.getElementById('s401-controls-toggle'),backdrop=d.getElementById('s401-backdrop'),close=d.getElementById('s401-drawer-close'),crumb=d.getElementById('s401-breadcrumb');
      if(!nav||!side||!toggle||!header||!contextButton||!backdrop||!close||!crumb)return;
      const html=d.documentElement;html.dataset.satriaEnterprise='401';
      const mq=w.matchMedia('(min-width: 1024px)'),compact=w.matchMedia('(max-width: 1199px)');
      const key='satria-ui401-rail';let collapsed=false,drawer=false,controls=false,navScroll=0;
      try{collapsed=w.localStorage.getItem(key)==='collapsed';}catch(_){}
      const updateHeaderHeight=()=>html.style.setProperty('--header-h',header.offsetHeight+'px');
      function sync(){
        const desktop=mq.matches;
        html.dataset.s401Rail=desktop&&collapsed?'collapsed':'expanded';
        html.dataset.s401Drawer=!desktop&&drawer?'open':'closed';
        header.classList.toggle('s401-controls-open',compact.matches&&controls);
        contextButton.setAttribute('aria-expanded',String(compact.matches&&controls));
        const open=desktop?!collapsed:drawer;
        toggle.setAttribute('aria-expanded',String(open));
        const label=desktop?(collapsed?'Lebarkan sidebar':'Ringkas sidebar'):(drawer?'Tutup menu navigasi':'Buka menu navigasi');
        toggle.setAttribute('aria-label',label);toggle.title=label;
        backdrop.hidden=desktop||!drawer;
        // Closed off-canvas navigation is not keyboard-accessible.
        side.inert=!desktop&&!drawer;
        if(!desktop&&!drawer)side.setAttribute('aria-hidden','true');else side.removeAttribute('aria-hidden');
        if(!desktop&&drawer){side.setAttribute('role','dialog');side.setAttribute('aria-modal','true');}else{side.removeAttribute('role');side.removeAttribute('aria-modal');}
        updateHeaderHeight();
      }
      function closeDrawer(restoreFocus=false){if(!drawer)return;drawer=false;sync();if(restoreFocus)toggle.focus();}
      function decorate(){
        const anchors=[...nav.children].filter(n=>n.tagName==='A'&&String(n.getAttribute('href')||'').startsWith('#'));
        if(!anchors.length){updateBreadcrumb();return;}
        const groups=groupEntries(anchors.map(a=>({href:a.getAttribute('href'),node:a})));
        const frag=d.createDocumentFragment();
        for(const group of groups){
          const section=d.createElement('div');section.className='s401-nav-group';
          const caption=d.createElement('div');caption.className='s401-nav-caption';caption.textContent=group.label;section.append(caption);
          for(const {node:a,href} of group.items){
            // Preserve exact original anchor, href, class and native event handling.
            const text=a.textContent.trim(),icon=d.createElementNS(svgNS,'svg'),path=d.createElementNS(svgNS,'path'),label=d.createElement('span');
            icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');icon.setAttribute('class','s401-nav-icon');
            path.setAttribute('d',paths[routeKey(href)]||paths.default);icon.append(path);
            label.className='s401-nav-label';label.textContent=text;a.replaceChildren(icon,label);
            a.setAttribute('aria-label',text);a.title=text;section.append(a);
          }
          frag.append(section);
        }
        nav.replaceChildren(frag);nav.scrollTop=navScroll;updateBreadcrumb();
      }
      function updateBreadcrumb(){
        const currentModule=d.getElementById('main')?.dataset?.satriaModule;
        const currentLink=currentModule?[...nav.querySelectorAll('a[href^="#"]')].find(a=>routeKey(a.getAttribute('href'))===currentModule):null;
        // Core may redirect a package to JKK/SPSE; highlight only its existing authorized link.
        if(currentLink){for(const a of nav.querySelectorAll('a[href^="#"]')){a.classList.toggle('on',a===currentLink);a.setAttribute('aria-current',a===currentLink?'page':'false');}}
        const active=currentLink||nav.querySelector('a.on')||nav.querySelector('a[aria-current="page"]');
        const home=nav.querySelector('a[href="#dash"]');
        const label=active?.getAttribute('aria-label')||active?.textContent.trim()||'Ringkasan Utama';
        const parts=[];
        if(home&&active&&active!==home){const a=d.createElement('a');a.href=home.getAttribute('href');a.textContent='Ringkasan';parts.push(a);const sep=d.createElement('span');sep.className='s401-crumb-sep';sep.setAttribute('aria-hidden','true');sep.textContent='/';parts.push(sep);}
        const current=d.createElement('span');current.textContent=label;current.setAttribute('aria-current','page');parts.push(current);
        crumb.replaceChildren(...parts);
      }
      toggle.addEventListener('click',()=>{
        if(mq.matches){collapsed=!collapsed;try{w.localStorage.setItem(key,collapsed?'collapsed':'expanded');}catch(_){}sync();}
        else{drawer=!drawer;controls=false;sync();if(drawer)close.focus();else toggle.focus();}
      });
      close.addEventListener('click',()=>closeDrawer(true));backdrop.addEventListener('click',()=>closeDrawer(true));
      contextButton.addEventListener('click',()=>{controls=!controls;closeDrawer(false);sync();});
      side.addEventListener('click',e=>{
        if(e.target.closest('a[href^="#"]')){if(drawer){closeDrawer(false);w.requestAnimationFrame(()=>d.getElementById('main')?.focus({preventScroll:true}));}}
        else if(e.target.closest('[data-s4-action="palette-open"]'))closeDrawer(false);
      });
      d.addEventListener('keydown',e=>{
        if(e.key==='Escape'){if(!mq.matches&&drawer){e.preventDefault();closeDrawer(true);}else if(compact.matches&&controls){controls=false;sync();contextButton.focus();}}
        if(!mq.matches&&drawer&&e.key==='Tab'){
          const focusable=[...side.querySelectorAll('button:not([disabled]),a[href]')].filter(el=>el.getClientRects().length);
          if(!focusable.length)return;
          const first=focusable[0],last=focusable.at(-1);
          if(e.shiftKey&&(d.activeElement===first||!side.contains(d.activeElement))){e.preventDefault();last.focus();}
          else if(!e.shiftKey&&(d.activeElement===last||!side.contains(d.activeElement))){e.preventDefault();first.focus();}
        }
      });
      w.addEventListener('hashchange',()=>{closeDrawer(false);updateBreadcrumb();});
      // New renders replace #nav's anchors. Re-group only those direct anchors; generated groups are idempotent.
      nav.addEventListener('scroll',()=>{navScroll=nav.scrollTop;},{passive:true});
      const observer=new w.MutationObserver(()=>decorate());observer.observe(nav,{childList:true});
      const resize=()=>{drawer=false;controls=false;sync();};
      for(const media of [mq,compact]){if(media.addEventListener)media.addEventListener('change',resize);else media.addListener(resize);}
      if(w.ResizeObserver)new w.ResizeObserver(updateHeaderHeight).observe(header);
      w.addEventListener('resize',updateHeaderHeight);
      decorate();sync();
    }
    if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',init,{once:true});else init();
  }
  return Object.freeze({GROUPS,groupEntries,routeKey,install});
});
