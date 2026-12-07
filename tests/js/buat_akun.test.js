// Uji pembuatan akun lewat Edge Function "buat-akun":
//  - logika server (supabase/functions/buat-akun/logika.ts) dengan dependensi tiruan, tanpa Deno dan tanpa jaringan;
//  - kode app.js: tidak lagi memakai signUp dan menerjemahkan galat fungsi menjadi pesan yang jelas.
// Berkas ini sengaja tidak memakai jsdom. Butuh Node 22.18+ (membaca berkas .ts langsung).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appDir = process.env.SIMAR_DIR || path.resolve(__dirname, '..', '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  GAGAL ' + m); } };

const PUS = '11111111-1111-4111-8111-111111111111';
const WIL = '22222222-2222-4222-8222-222222222222';

function buatDep(o = {}) {
  const catatan = { dibuat: [], profil: [], dihapus: [] };
  const dep = {
    ambilIdPemanggil: async (t) => (t === 'token-admin' || t === 'token-petugas' ? t : null),
    ambilPeran: async (id) => (id === 'token-admin' ? 'administrator' : id === 'token-petugas' ? 'petugas' : null),
    puskesmasAda: async (id) => id === PUS,
    wilayahAda: async (id) => id === WIL,
    buatAkunAuth: async (email, sandi, nama) => {
      catatan.dibuat.push({ email, sandi, nama });
      return o.akun || { id: 'uid-baru' };
    },
    simpanProfil: async (p) => { catatan.profil.push(p); return o.galatProfil || null; },
    hapusAkunAuth: async (id) => { catatan.dihapus.push(id); }
  };
  return { dep, catatan };
}

const sah = { nama: 'Rina', email: 'Rina@NTT.id', password: 'rahasia123', role: 'petugas', puskesmas_id: PUS, wilayah_id: WIL };

(async () => {
  const { proses } = await import(path.join(appDir, 'supabase/functions/buat-akun/logika.ts'));

  // --- Otorisasi
  let t = buatDep();
  let r = await proses('GET', 'Bearer token-admin', sah, t.dep);
  ok(r.status === 405 && !t.catatan.dibuat.length, 'metode selain POST ditolak (405)');
  r = await proses('POST', null, sah, t.dep);
  ok(r.status === 401 && !t.catatan.dibuat.length, 'tanpa token ditolak (401)');
  r = await proses('POST', 'Bearer palsu', sah, t.dep);
  ok(r.status === 401 && !t.catatan.dibuat.length, 'token tidak sah ditolak (401)');
  r = await proses('POST', 'Bearer token-petugas', sah, t.dep);
  ok(r.status === 403 && !t.catatan.dibuat.length, 'petugas non-admin ditolak (403), akun tidak dibuat');

  // --- Validasi masukan (semua harus ditolak sebelum akun dibuat)
  const tolak = async (judul, ubah, kode = 400) => {
    const x = buatDep();
    const res = await proses('POST', 'Bearer token-admin', { ...sah, ...ubah }, x.dep);
    ok(res.status === kode && !x.catatan.dibuat.length, judul);
  };
  await tolak('nama kosong ditolak', { nama: '   ' });
  await tolak('email tidak valid ditolak', { email: 'bukan-email' });
  await tolak('kata sandi 7 karakter ditolak (minimal 8)', { password: '1234567' });
  await tolak('kata sandi lebih dari 72 karakter ditolak', { password: 'a'.repeat(73) });
  await tolak('peran tidak dikenal ditolak', { role: 'superadmin' });
  await tolak('petugas tanpa puskesmas ditolak', { puskesmas_id: '' });
  await tolak('id puskesmas bukan UUID ditolak', { puskesmas_id: "x'; drop table kasus_gigitan;--" });
  await tolak('puskesmas yang tidak ada ditolak', { puskesmas_id: '33333333-3333-4333-8333-333333333333' });
  await tolak('wilayah yang tidak ada ditolak', { wilayah_id: '44444444-4444-4444-8444-444444444444' });
  t = buatDep();
  r = await proses('POST', 'Bearer token-admin', null, t.dep);
  ok(r.status === 400 && !t.catatan.dibuat.length, 'badan kosong ditolak');

  // --- Jalur berhasil
  t = buatDep();
  r = await proses('POST', 'Bearer token-admin', sah, t.dep);
  ok(r.status === 200 && r.isi.ok === true && r.isi.id === 'uid-baru', 'admin berhasil membuat akun petugas');
  ok(t.catatan.dibuat[0].email === 'rina@ntt.id', 'email dinormalkan ke huruf kecil');
  ok(JSON.stringify(t.catatan.profil[0]) === JSON.stringify({ id: 'uid-baru', nama: 'Rina', email: 'rina@ntt.id', role: 'petugas', puskesmas_id: PUS, wilayah_id: WIL }), 'profil disimpan dengan peran dan penempatan yang diminta');
  ok(!JSON.stringify(r.isi).includes('rahasia123'), 'kata sandi tidak muncul di respons');

  t = buatDep();
  r = await proses('POST', 'bearer token-admin', { ...sah, role: 'dinas', puskesmas_id: PUS, wilayah_id: '' }, t.dep);
  ok(r.status === 200 && t.catatan.profil[0].puskesmas_id === null && t.catatan.profil[0].wilayah_id === null, 'peran Dinas: puskesmas dikosongkan, wilayah kosong = semua wilayah');

  t = buatDep();
  r = await proses('POST', 'Bearer token-admin', { ...sah, role: 'administrator', puskesmas_id: undefined }, t.dep);
  ok(r.status === 200 && t.catatan.profil[0].role === 'administrator', 'admin dapat membuat Administrator lain tanpa puskesmas');

  // --- Galat dari Supabase
  t = buatDep({ akun: { sudahAda: true } });
  r = await proses('POST', 'Bearer token-admin', sah, t.dep);
  ok(r.status === 409 && /sudah terdaftar/.test(r.isi.error) && !t.catatan.profil.length, 'email yang sudah terdaftar -> 409, profil tidak disentuh');

  t = buatDep({ akun: { galat: 'Password should contain letters' } });
  r = await proses('POST', 'Bearer token-admin', sah, t.dep);
  ok(r.status === 400 && /Password/.test(r.isi.error), 'galat dari Auth diteruskan apa adanya (mis. aturan kata sandi)');

  t = buatDep({ galatProfil: 'boom' });
  r = await proses('POST', 'Bearer token-admin', sah, t.dep);
  ok(r.status === 500 && t.catatan.dihapus.join() === 'uid-baru', 'profil gagal disimpan -> akun Auth dibatalkan (tidak ada akun yatim)');
  ok(!/boom/.test(JSON.stringify(r.isi)), 'detail galat internal tidak bocor ke pemanggil');

  // --- Sisi aplikasi (app.js)
  const app = fs.readFileSync(path.join(appDir, 'app.js'), 'utf8');
  ok(!/auth\.signUp\s*\(/.test(app), 'app.js tidak lagi memanggil auth.signUp (pendaftaran publik bisa dimatikan)');
  ok(/functions\.invoke\(\s*'buat-akun'/.test(app), 'app.js memanggil Edge Function buat-akun');
  ok(!/service_role/i.test(app.replace(/\/\/.*$/gm, '')) || !/service_role['"]?\s*[:=]\s*['"]ey/.test(app), 'app.js tidak memuat kunci service_role');
  ok(/const SANDI_MINIMAL = 8;/.test(app) && !/minimal 6 karakter/i.test(app), 'kata sandi minimal 8 karakter di antarmuka');

  const bundel = fs.readFileSync(path.join(appDir, 'supabase/functions/buat-akun/satu_berkas.ts'), 'utf8');
  const idx = fs.readFileSync(path.join(appDir, 'supabase/functions/buat-akun/index.ts'), 'utf8');
  ok(/async function proses\(/.test(bundel) && !/logika\.ts/.test(bundel.replace(/^\/\/.*$/gm, '')) && /Deno\.serve/.test(bundel), 'berkas gabungan untuk dashboard memuat logika + server tanpa impor lokal');
  ok(!/SUPABASE_ANON_KEY/.test(idx) && /SUPABASE_SERVICE_ROLE_KEY/.test(idx) && /Deno\.env\.get/.test(idx), 'fungsi hanya memakai kunci rahasia dari environment server');

  const m = app.match(/async function pesanBuatAkun\(err\) \{[\s\S]*?\n\}\n/);
  ok(Boolean(m), 'fungsi pesanBuatAkun ditemukan di app.js');
  if (m) {
    const pesan = vm.runInNewContext(`(${m[0].replace('async function pesanBuatAkun', 'async function')})`);
    const resp = (status, json) => ({ status, json: async () => { if (json === undefined) throw new Error('bukan json'); return json; } });
    ok(await pesan({ context: resp(409, { error: 'Alamat email tersebut sudah terdaftar di Supabase Authentication.' }) }) === 'Alamat email tersebut sudah terdaftar di Supabase Authentication.', 'pesan galat dari server ditampilkan ke pengguna');
    ok(/belum di-deploy/.test(await pesan({ context: resp(404) })), '404 -> petunjuk deploy fungsi');
    ok(/masuk kembali/.test(await pesan({ context: resp(401) })), '401 -> minta masuk kembali');
    ok(/Administrator/.test(await pesan({ context: resp(403) })), '403 -> hanya Administrator');
    ok(/tidak dapat dihubungi/.test(await pesan({ name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' })), 'galat jaringan supabase-js (FunctionsFetchError) -> pesan koneksi');
    ok(/tidak dapat dihubungi/.test(await pesan({ message: 'Failed to fetch' })), 'galat "Failed to fetch" -> pesan koneksi');
    ok(/belum dapat dibuat/.test(await pesan({ context: resp(500) })), 'galat lain -> pesan umum tanpa detail teknis');
  }

  console.log(`\nLulus ${pass}, gagal ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('GAGAL galat tak terduga: ' + (e && e.stack || e)); process.exit(1); });
