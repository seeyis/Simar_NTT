// Pemuatan kasus berhalaman: data di atas batas baris server (bawaan Supabase 1.000) tidak boleh terpotong.
const { ok, tick, iso, boot, selesai } = require('./helpers');

const admin = { id: 'u-admin', nama: 'Admin', name: 'Admin', role: 'administrator' };
const buat = (n, awal = 0) => Array.from({ length: n }, (_, i) => ({
  id: 'id-' + (awal + i), kode_kasus: 'KAS-' + (awal + i), nama_pasien: 'P' + (awal + i), kontak_pasien: '0',
  status: 'aktif', status_laporan: 'terverifikasi', wilayah: { id: 'w1', nama: 'Kota Kupang' }, tanggal_gigitan: iso(-3), jadwal: []
}));
const rentang = (log) => log.filter(l => l.table === 'kasus_gigitan' && l.op === 'select').map(l => l.range.join('-'));

async function ambil(t) {
  t.run("window.__r = null; window.__e = null; getCases().then(c => { window.__r = c; }, e => { window.__e = String(e.message || e); });");
  await tick(120);
  return { data: t.w.__r, galat: t.w.__e };
}

(async () => {
  console.log('== PEMUATAN KASUS BERHALAMAN (Supabase tiruan)');
  let log = [], db = { kasus_gigitan: buat(2500), maxRows: 1000, wilayah: [], puskesmas: [], jadwal_var: [] };
  let t = await boot({ demo: false, db, log });
  log.length = 0;
  let h = await ambil(t);
  ok(h.data && h.data.length === 2500 && new Set(h.data.map(c => c.id)).size === 2500, '2.500 kasus dengan batas server 1.000: semua termuat, tanpa duplikat');
  ok(rentang(log).join() === '0-999,1000-1999,2000-2999', 'tiga permintaan berurutan: ' + rentang(log).join());

  db.maxRows = 400; log.length = 0;
  h = await ambil(t);
  ok(h.data && h.data.length === 2500, 'server membatasi hanya 400 baris (lebih kecil dari ukuran halaman): tetap termuat semua');
  ok(rentang(log).length === 7 && rentang(log)[1] === '400-1399', '7 permintaan, lanjut dari baris terakhir yang diterima: ' + rentang(log).slice(0, 3).join(' | '));

  db.maxRows = 0; db.kasus_gigitan = buat(1000); log.length = 0;
  h = await ambil(t);
  ok(h.data.length === 1000 && rentang(log).length === 1, 'tepat 1.000 kasus: satu permintaan, berhenti tanpa meminta halaman kosong');

  db.kasus_gigitan = buat(0); log.length = 0;
  h = await ambil(t);
  ok(h.data.length === 0 && rentang(log).length === 1 && !h.galat, 'tanpa kasus: daftar kosong, tanpa galat');

  db.kasus_gigitan = buat(1); log.length = 0;
  h = await ambil(t);
  ok(h.data.length === 1 && h.data[0].status === 'aktif', 'satu kasus: dinormalkan seperti biasa (status efektif tetap dihitung)');

  console.log('== KETAHANAN');
  // data berkurang di tengah pemuatan: halaman ke-2 melewati akhir -> berhenti, bukan galat
  db.maxRows = 1000; db.kasus_gigitan = buat(2500);
  const asli = db.kasus_gigitan; let panggilan = 0;
  Object.defineProperty(db, 'kasus_gigitan', { get() { panggilan++; return panggilan === 1 ? asli : asli.slice(0, 1000); }, configurable: true });
  h = await ambil(t);
  ok(h.data && h.data.length === 1000 && !h.galat, 'data berkurang di tengah pemuatan: hasil sebagian dikembalikan tanpa galat');
  Object.defineProperty(db, 'kasus_gigitan', { value: buat(5), writable: true, configurable: true });

  // galat nyata harus naik, bukan ditelan
  const origFrom = t.w; t.run("window.__asli = supabaseClient.from.bind(supabaseClient); supabaseClient.from = (n) => { const b = window.__asli(n); b.range = () => ({ then: (r) => r({ data: null, error: { code: '500', message: 'galat server' } }) }); return b; };");
  h = await ambil(t);
  ok(h.galat === 'galat server' && h.data === null, 'galat server pada halaman pertama dilempar (tidak disamarkan jadi data kosong)');

  console.log('== DAMPAK KE HALAMAN');
  const t2 = await boot({ demo: false, db: { kasus_gigitan: buat(2500), maxRows: 1000, wilayah: [], puskesmas: [], jadwal_var: [], pengaturan: [] }, log: [] });
  await t2.go('administrator', admin, 'laporan');
  const teks = t2.w.document.getElementById('view').textContent;
  ok(/Total kasus\W*2500(?!\d)/.test(teks), 'Laporan menampilkan Total kasus 2500 (bukan 1000)');
  ok(t2.errors.length === 0 && t.errors.length === 0, 'tanpa error JS (' + t.errors.concat(t2.errors).join('|') + ')');
  selesai();
})();
