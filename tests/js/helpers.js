// Pembantu bersama uji jsdom: memuat app.js di jsdom dengan klien Supabase tiruan dan Leaflet tiruan.
// Tidak ada koneksi jaringan; yang diuji hanya logika aplikasi di browser.
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const appDir = process.env.SIMAR_DIR || process.argv[2] || path.resolve(__dirname, '..', '..');
const appSrc = fs.readFileSync(path.join(appDir, 'app.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  GAGAL ' + m); } };
const tick = (n = 25) => new Promise(r => setTimeout(r, n));
const iso = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const selesai = () => { console.log(`\nLulus ${pass}, gagal ${fail}`); process.exit(fail ? 1 : 0); };

function fakeClient(db, log) {
  const run = (q) => {
    log.push({ table: q.table, op: q.op, payload: q.payload, filters: q.filters, range: q.range });
    if (q.op === 'insert') return db.insertError ? { data: null, error: db.insertError } : { data: q.single ? { id: 'new-id' } : null, error: null };
    if (q.op === 'update' || q.op === 'delete') return { data: null, error: null };
    let rows = db[q.table] || [];
    for (const [k, v] of q.filters) rows = rows.filter(r => r[k] === v);
    const total = rows.length;
    if (q.range) {
      const [dari, sampai] = q.range;
      if (dari > 0 && dari >= total) return { data: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' } };
      const akhir = db.maxRows ? Math.min(sampai, dari + db.maxRows - 1) : sampai;   // meniru batas baris server
      rows = rows.slice(dari, akhir + 1);
    } else if (db.maxRows) rows = rows.slice(0, db.maxRows);   // batas baris server berlaku juga tanpa rentang
    if (q.single) return { data: rows[0] || null, error: rows[0] ? null : { message: 'no rows' } };
    return { data: rows, error: null, count: q.count ? total : null };
  };
  return {
    auth: { getSession: async () => ({ data: { session: null }, error: null }), onAuthStateChange() {} },
    rpc: async (name, args) => { log.push({ rpc: name, args }); return db.rpc ? db.rpc(name, args) : { data: null, error: null }; },
    from(table) {
      const q = { table, op: 'select', payload: null, filters: [] };
      const b = {
        select(cols, opts) { q.count = opts && opts.count; return b; }, range(a, z) { q.range = [a, z]; return b; }, insert(p) { q.op = 'insert'; q.payload = p; return b; },
        update(p) { q.op = 'update'; q.payload = p; return b; }, delete() { q.op = 'delete'; return b; },
        eq(k, v) { q.filters.push([k, v]); return b; }, order() { return b; }, single() { q.single = true; return b; },
        then(res, rej) { return Promise.resolve(run(q)).then(res, rej); }
      };
      return b;
    }
  };
}

async function boot({ demo, db = {}, log = [], leaflet = true, config = {} }) {
  const dom = new JSDOM('<!DOCTYPE html><div id="toast" hidden></div><div id="app"></div>', { runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window;
  w.SIMAR_CONFIG = { DEMO_MODE: demo, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_KEY: 'k', ...config };
  w.supabase = { createClient: () => fakeClient(db, log) };
  w.crypto.randomUUID = w.crypto.randomUUID || (() => 'uuid-' + Math.random());
  w.confirm = () => true;
  w.__gulir = 0; w.scrollTo = () => { w.__gulir++; };   // jsdom tidak mengimplementasikan scrollTo; dihitung agar bisa diuji
  const lf = { markers: [], fit: [], removed: 0, maps: 0 };
  if (leaflet) w.L = {
    map: () => { lf.maps++; lf.markers = []; const m = { setView() { return m; }, remove() { lf.removed++; }, fitBounds(b) { lf.fit.push(b); } }; return m; },
    tileLayer: () => ({ addTo() {} }),
    marker: (ll) => { const mk = { ll, addTo() { lf.markers.push(mk); return mk; }, bindPopup() { return mk; } }; return mk; }
  };
  const run = code => { const s = w.document.createElement('script'); s.textContent = code; w.document.body.appendChild(s); };
  const errors = []; w.addEventListener('error', e => errors.push(e.message));
  w.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.message)));
  run(appSrc); await tick(30);
  return { w, run, errors, log, lf, toast: () => w.document.getElementById('toast').textContent, go: async (role, user, page) => {
    run(`state.user=${JSON.stringify(user)}; state.role='${role}'; state.page='${page}'; render();`); await tick(60); } };
}


module.exports = { appDir, appSrc, ok, tick, iso, boot, selesai, JSDOM };
