/* SATRIA PWA: network-first, precache all refactored assets for offline use. */
const CACHE_NAME = 'satria-v4.2.0-pbj-2026-20261112-combined-p0p3-opt5-stability6-scope7-trash8-rel9-integrity10-rup-trash-fix2-nego-status1-smart-sync1-paket-sub2-stage-filter1-table-card1-doc-context1-followup1-contract-filter2-adaptive-p0p2-20261211-ui3-follow-color-unified-sa1-commercial-rc3-isolasi-opd-20261216-user-management4-dialog-audit-guide1-v4-workspace-20261228-enterprise-ui-20261231-idp-local-410-compliance-420';
const APP_ASSETS = [
  "./frontend/satria-compliance-core.js",
  "./frontend/satria-compliance-ui.js",
  "./frontend/satria-compliance.css",
  "./frontend/satria-idp-core.js",
  "./frontend/satria-idp-readers.js",
  "./frontend/satria-idp-ui.js",
  "./frontend/satria-idp.css",
  "./frontend/satria-ui-410.css",
  "./frontend/vendor/pdfjs/pdf.min.mjs",
  "./frontend/vendor/pdfjs/pdf.worker.min.mjs",
  "./frontend/vendor/pdfjs/LICENSE",
  "./frontend/vendor/pdfjs/NOTICE.txt",

  "./frontend/satria-guide.js",
  "./frontend/satria-guide.css",
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./frontend/refactor/maintenance/diagnostics.js",
  "./frontend/refactor/maintenance/care-center.js",
  "./frontend/refactor/maintenance/care-center.css",
  "./frontend/satria-procurement-core.js",
  "./frontend/satria-operational-integrity.js",
  "./frontend/pbj2026-policy.js",
  "./frontend/satria-spse-selection-document.js",
  "./frontend/satria-spse-selection-document.css",
  "./frontend/pbj2026-workspace.js",
  "./frontend/pbj2026-ppkerja-adapter.js",
  "./frontend/satria-hps-generator.js",
  "./frontend/satria-hps-generator.css",
  "./frontend/satria-pp-ecosystem.js",
  "./frontend/satria-pp-ecosystem.css",
  "./frontend/satria-jkk-schema.js",
  "./frontend/satria-jkk-core.js",
  "./frontend/satria-pl-integration.js",
  "./frontend/satria-jkk-docs.js",
  "./frontend/satria-jkk-workspace.js",
  "./frontend/satria-jkk-workspace.css",
  "./frontend/pbj2026-workspace.css",
  "./frontend/satria-next4.css",
  "./frontend/satria-next4.js",
  "./frontend/satria-operator-studio.css",
  "./frontend/satria-operator-studio.js",
  "./frontend/satria-price-analysis.css",
  "./frontend/satria-price-analysis.js",
  "./frontend/refactor/css/01-base-design.css",
  "./frontend/refactor/css/02-legacy-theme-print.css",
  "./frontend/refactor/css/03-dpp-control-panel.css",
  "./frontend/refactor/css/04-cloud-bridge.css",
  "./frontend/refactor/css/05-shell-mobile.css",
  "./frontend/refactor/css/06-genz-design.css",
  "./frontend/refactor/css/07-mobile-navigation.css",
  "./frontend/refactor/css/08-smart-survey-and-theme.css",
  "./frontend/refactor/css/09-seller-ui.css",
  "./frontend/refactor/css/10-survey-one-door.css",
  "./frontend/refactor/css/11-branding-photo.css",
  "./frontend/refactor/css/12-photo-controls.css",
  "./frontend/refactor/css/13-dpp-layout-and-print.css",
  "./frontend/refactor/css/14-dpp-pagination.css",
  "./frontend/refactor/css/15-dpp-quality-and-ppk.css",
  "./frontend/refactor/css/16-idkb.css",
  "./frontend/refactor/css/17-bahp-and-dpp-example.css",
  "./frontend/refactor/css/18-ops.css",
  "./frontend/refactor/css/19-executive-briefing.css",
  "./frontend/refactor/css/20-human-first.css",
  "./frontend/refactor/css/21-human-first-docs.css",
  "./frontend/refactor/css/22-briefing-visual.css",
  "./frontend/refactor/css/23-hps-draft-batch.css",
  "./frontend/refactor/css/24-laporan-rekening.css",
  "./frontend/satria-document-templates.js",
  "./frontend/satria-controller-access.js",
  "./frontend/satria-controller-master-settings.js",
  "./frontend/satria-controller-recycle.js",
  "./frontend/satria-cloud-delta.js",
  "./frontend/satria-cloud-scope.js",
  "./frontend/satria-cloud-admin-create.js",
  "./frontend/satria-cloud-admin-roster.js",
  "./frontend/satria-view-performance.js",
  "./frontend/satria-shared-modal-ui.css",
  "./frontend/satria-stage4-ux.css",
  "./frontend/satria-combined-ux.css",
  "./frontend/refactor/js/00-core-guards.js",
  "./frontend/refactor/js/01-app-core.js",
  "./frontend/refactor/js/02-premium-ui.js",
  "./frontend/refactor/js/03-analytics-dashboard.js",
  "./frontend/refactor/js/05-cloud-sync.js",
  "./frontend/refactor/js/06-pwa-startup.js",
  "./frontend/refactor/js/07-cloud-config-bridge.js",
  "./frontend/refactor/js/08-satriaheaderheightsync.js",
  "./frontend/refactor/js/09-architecture-32-concepts.js",
  "./frontend/refactor/js/10-lifecycle-table.js",
  "./frontend/refactor/js/11-access-guard.js",
  "./frontend/refactor/js/12-document-field-navigation.js",
  "./frontend/refactor/js/13-data-validation.js",
  "./frontend/refactor/js/14-satria-document-print-engine-v31.js",
  "./frontend/refactor/js/15-satria-integrity-v32.js",
  "./frontend/refactor/js/16-satria-mobile-menu-334.js",
  "./frontend/refactor/js/17-satria-smart-survey-code.js",
  "./frontend/refactor/js/18-satria326-seller-correction.js",
  "./frontend/refactor/js/19-satria-359-smart-survey-pro.js",
  "./frontend/refactor/js/20-satria-survey-one-door-v1.js",
  "./frontend/refactor/js/21-satria-document-quality-engine-v340.js",
  "./frontend/refactor/js/22-satria-genz-shell-341.js",
  "./frontend/refactor/js/23-satria-351-photo-appendix-script.js",
  "./frontend/refactor/js/24-satria-354-cloud-media.js",
  "./frontend/refactor/js/25-satria-3594-dpp-validation.js",
  "./frontend/refactor/js/26-satria-3597-dpp-signature-controls.js",
  "./frontend/refactor/js/27-satria35914-doc-ppk-control.js",
  "./frontend/refactor/js/28-satria35917-idkb-preparer-control.js",
  "./frontend/refactor/js/29-satria-dpp-example-controls-20261102.js",
  "./frontend/refactor/js/30-satria-spse-monitor-v1.js",
  "./frontend/refactor/js/31-satria-ops-v2.js",
  "./frontend/refactor/js/32-satria-exec-brief-327.js",
  "./frontend/refactor/js/33-satria-human-first-flow-20261103.js",
  "./frontend/refactor/js/34-satria-human-first-spse-dok-20261103.js",
  "./frontend/satria-v4-workspace.js",
  "./frontend/satria-enterprise-401.js",
  "./frontend/satria-enterprise-401.css",
  "./frontend/fonts/Inter-400Regular.woff",
  "./frontend/fonts/Inter-700Bold.woff",
  "./frontend/fonts/Inter-OFL.txt",
  "./frontend/satria-v4-workspace.css",
  "./frontend/refactor/js/35-satria-brief-hotfix-329-script.js"
];

// Cache only shipped application assets. Never cache arbitrary same-origin API,
// download, login, OAuth callback, or query-string responses.
// Resolve relative to sw.js so this also works on GitHub Pages project subpaths.
const APP_ROOT = new URL('./', self.location.href || self.location.origin + '/');
const APP_PATHS = new Set(APP_ASSETS.map(asset => new URL(asset, APP_ROOT).pathname));
const APP_HOME = new URL('./', APP_ROOT).pathname;
const APP_INDEX = new URL('./index.html', APP_ROOT).pathname;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      // Atomic install: do not activate a release with missing JS/CSS assets.
      await cache.addAll(APP_ASSETS);
      await self.skipWaiting();
    } catch (error) {
      await caches.delete(CACHE_NAME);
      console.warn('[SATRIA PWA] Cache versi baru tidak lengkap; versi lama tetap dipakai.', error);
      throw error;
    }
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('satria-v') && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never store URLs with query parameters (including auth redirects and tokens).
  if (url.search || !APP_PATHS.has(url.pathname)) return;
  // Limit offline HTML fallback to the actual application entry point.
  const isEntry = url.pathname === APP_HOME || url.pathname === APP_INDEX;
  if (request.mode === 'navigate' && !isEntry) return;
  event.respondWith(fetch(request).then(async response => {
    if (response.ok && response.type !== 'opaque') {
      const copy = response.clone();
      try { (await caches.open(CACHE_NAME)).put(request, copy).catch(() => {}); } catch (_) {}
    }
    return response;
  }).catch(async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    // Missing JS/CSS must never receive an HTML response.
    if (request.mode === 'navigate' && isEntry)
      return await caches.match('./index.html') || Response.error();
    return Response.error();
  }));
});
