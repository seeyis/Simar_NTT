// Pengaman konfigurasi: kunci service_role/secret ditolak; konfigurasi kosong dan library hilang tampil jelas.
const { JSDOM, appSrc, ok, tick, selesai } = require('./helpers');

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (role) => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ iss: 'supabase', role })}.firma`;

async function boot(cfg, { lib = true } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><div id="toast" hidden></div><div id="app"></div>', { runScripts: 'dangerously', pretendToBeVisual: true });
  const w = dom.window; const calls = [];
  w.SIMAR_CONFIG = cfg;
  if (lib) w.supabase = { createClient: (...a) => { calls.push(a); return { auth: { getSession: async () => ({ data: { session: null }, error: null }), onAuthStateChange() {} }, from() { const b = { select() { return b; }, order() { return b; }, then(r) { return Promise.resolve({ data: [], error: null }).then(r); } }; return b; } }; } };
  const errors = []; w.addEventListener('error', e => errors.push(e.message));
  const s = w.document.createElement('script'); s.textContent = appSrc; w.document.body.appendChild(s); await tick();
  return { w, calls, errors, text: () => w.document.getElementById('app').textContent };
}
const base = { DEMO_MODE: false, SUPABASE_URL: 'https://abc.supabase.co' };

(async () => {
  console.log('== PENGAMAN KUNCI DI config.js');
  let t = await boot({ ...base, SUPABASE_KEY: jwt('service_role') });
  ok(/Kunci tidak aman/.test(t.text()) && /service_role/.test(t.text()) && t.calls.length === 0, 'JWT role service_role -> layar galat, klien Supabase TIDAK dibuat');
  ok(!t.text().includes(jwt('service_role')), 'kunci tidak ditampilkan ulang di layar');
  ok(!/Lapor Gigitan|Cek Jadwal/.test(t.text()), 'aplikasi tidak melanjutkan ke halaman publik');
  t = await boot({ ...base, SUPABASE_KEY: 'sb_secret_abcdefg123' });
  ok(/Kunci tidak aman/.test(t.text()) && t.calls.length === 0, 'kunci format baru sb_secret_... -> ditolak');
  t = await boot({ ...base, SUPABASE_KEY: '  ' + jwt('service_role') + '  ' });
  ok(/Kunci tidak aman/.test(t.text()), 'spasi di sekitar kunci tidak mengelabui pemeriksaan');
  t = await boot({ ...base, SUPABASE_KEY: jwt('anon') });
  ok(t.calls.length === 1 && !/Kunci tidak aman/.test(t.text()), 'JWT role anon -> diterima, klien dibuat');
  t = await boot({ ...base, SUPABASE_KEY: 'sb_publishable_abc123' });
  ok(t.calls.length === 1 && !/Kunci tidak aman/.test(t.text()), 'publishable key -> diterima');
  t = await boot({ ...base, SUPABASE_KEY: 'aaa.bbb.ccc' });
  ok(t.calls.length === 1, 'string berbentuk JWT yang tidak bisa dibaca tidak diblokir (tidak bisa dipastikan berbahaya)');

  console.log('== KONFIGURASI BELUM LENGKAP / LIBRARY HILANG');
  t = await boot({ DEMO_MODE: false, SUPABASE_URL: 'https://YOUR_PROJECT.supabase.co', SUPABASE_KEY: 'YOUR_PUBLISHABLE_KEY' });
  ok(/Konfigurasi belum lengkap/.test(t.text()) && t.calls.length === 0, 'nilai contoh bawaan -> layar "Konfigurasi belum lengkap"');
  t = await boot({ DEMO_MODE: false, SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_KEY: '' });
  ok(/Konfigurasi belum lengkap/.test(t.text()), 'kunci kosong -> "Konfigurasi belum lengkap"');
  t = await boot({ ...base, SUPABASE_KEY: jwt('anon') }, { lib: false });
  ok(/Library Supabase gagal dimuat/.test(t.text()), 'library Supabase tidak termuat -> pesan jelas');
  t = await boot({ DEMO_MODE: true, SUPABASE_URL: '', SUPABASE_KEY: jwt('service_role') });
  ok(!/Kunci tidak aman/.test(t.text()) && /Lapor Gigitan|Cek Jadwal|Masuk/i.test(t.text()), 'mode demo tidak terpengaruh');
  ok(t.errors.length === 0, 'tanpa error JS');
  selesai();
})();
