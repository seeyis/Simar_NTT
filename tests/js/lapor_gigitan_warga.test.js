// Form Lapor Gigitan warga: RPC server, layar kode, kirim ganda, galat jaringan.
const { ok, tick, iso, boot, selesai } = require('./helpers');

const $ = (w, id) => w.document.getElementById(id);
const submit = async (w, ms = 60) => { $(w, 'publicReportForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true })); await tick(ms); };
const fill = (w, over = {}) => {
  const v = { r_nama: 'Budi', r_kontak: '0812345', r_lokasi: 'Jl. Uji', r_tgl: iso(-1), r_hewan: 'Anjing', r_lat: '', r_lng: '', r_catatan: '', ...over };
  for (const [k, x] of Object.entries(v)) $(w, k).value = x;
};
const openForm = async (t) => { t.run("state.user=null; state.role=null; state.page='report-public'; render();"); await tick(80); };

(async () => {
  console.log('== DEMO: layar kode & alur ke Cek Jadwal');
  const d = await boot({ demo: true });
  await openForm(d);
  ok(d.w.document.getElementById('r_tgl').max === iso(0), 'kolom tanggal dibatasi sampai hari ini');
  fill(d.w, { r_tgl: iso(2) }); await submit(d.w);
  ok(/tidak boleh melewati hari ini/.test(d.toast()) && $(d.w, 'publicReportForm'), 'tanggal masa depan ditolak, formulir tetap tampil');
  fill(d.w, { r_lat: '-10.1', r_lng: '' }); await submit(d.w);
  ok(/latitude dan longitude/i.test(d.toast()) && $(d.w, 'publicReportForm'), 'hanya latitude terisi ditolak');
  fill(d.w); await submit(d.w);
  const box = $(d.w, 'kodeKasus');
  const kode = box && box.textContent;
  ok(box && /^KAS-\d{6}-[0-9A-F]{5}$/.test(kode), 'layar "Laporan terkirim" menampilkan kode format KAS-YYMMDD-XXXXX: ' + kode);
  ok(/Simpan kode ini/.test(d.w.document.body.textContent), 'ada pesan agar warga menyimpan kode');
  d.run("window.__first = demoData.kasus[0];");
  ok(d.w.__first.kode_kasus === kode && d.w.__first.status === 'menunggu_verifikasi' && d.w.__first.sumber_laporan === 'warga' && d.w.__first.wilayah, 'laporan tersimpan: menunggu verifikasi, sumber warga, wilayah terisi');
  ok(d.toast() === '' || !/Kode kasus:/.test(d.toast()), 'kode tidak lagi hanya muncul di notifikasi sesaat');
  $(d.w, 'goCheck').click(); await tick(60);
  ok($(d.w, 'c_kode') && $(d.w, 'c_kode').value === kode, 'tombol "Cek Jadwal" membuka Cek Jadwal dengan kode terisi');
  $(d.w, 'checkForm').dispatchEvent(new d.w.Event('submit', { cancelable: true, bubbles: true })); await tick(40);
  const hasil = $(d.w, 'scheduleResult').textContent;
  ok(/belum tersusun/i.test(hasil) && !/tidak ditemukan/i.test(hasil), 'kode baru dikenali: "jadwal belum tersusun" (bukan "tidak ditemukan")');
  d.run("setPage('home');"); await tick(30); d.run("setPage('check-public');"); await tick(30);
  ok($(d.w, 'c_kode').value === '', 'isi otomatis kode tidak terbawa ke kunjungan berikutnya');
  await openForm(d); fill(d.w, { r_nama: 'Sari' }); await submit(d.w);
  const kode2 = $(d.w, 'kodeKasus').textContent;
  ok(kode2 !== kode, 'laporan kedua mendapat kode berbeda');
  d.w.document.querySelector('[data-action="public-home"]').click(); await tick(30);
  ok(!$(d.w, 'kodeKasus') && /Lapor Gigitan|Cek Jadwal/i.test(d.w.document.body.textContent), 'tombol "Kembali ke beranda" bekerja');
  ok(d.errors.length === 0, 'tanpa error JS (' + d.errors.join('|') + ')');

  console.log('== SUPABASE (klien tiruan): RPC lapor_gigitan_public');
  const db = { wilayah: [{ id: 'w1', nama: 'Kota Kupang' }], puskesmas: [], kasus_gigitan: [] };
  const log = [];
  const s = await boot({ demo: false, db, log });
  db.rpc = async () => ({ data: 'KAS-261122-A1B2C', error: null });
  await openForm(s);
  fill(s.w, { r_nama: ' Budi ', r_lat: '-10.16', r_lng: '123.6', r_catatan: 'dekat pasar' }); await submit(s.w);
  const call = log.find(l => l.rpc === 'lapor_gigitan_public');
  ok(call && call.args.p_nama === 'Budi' && call.args.p_wilayah_id === 'w1' && call.args.p_hewan === 'Anjing' && call.args.p_latitude === -10.16 && call.args.p_longitude === 123.6 && call.args.p_catatan === 'dekat pasar' && call.args.p_tanggal === iso(-1), 'memanggil rpc dengan parameter yang benar (isian dirapikan)');
  ok($(s.w, 'kodeKasus') && $(s.w, 'kodeKasus').textContent === 'KAS-261122-A1B2C', 'menampilkan kode dari server');
  ok(!log.some(l => l.table === 'kasus_gigitan' && l.op === 'insert'), 'tidak ada insert langsung ke tabel kasus_gigitan');

  log.length = 0; await openForm(s); fill(s.w); await submit(s.w);
  const c2 = log.find(l => l.rpc === 'lapor_gigitan_public');
  ok(c2 && c2.args.p_latitude === null && c2.args.p_longitude === null && c2.args.p_catatan === null, 'koordinat dan catatan kosong dikirim sebagai null');

  db.rpc = async () => ({ data: null, error: { message: 'Jenis hewan tidak valid.' } });
  await openForm(s); fill(s.w, { r_nama: 'Tetap Ada' }); await submit(s.w);
  ok(s.toast().includes('Jenis hewan tidak valid.') && $(s.w, 'publicReportForm') && $(s.w, 'r_nama').value === 'Tetap Ada', 'galat server tampil apa adanya, isian formulir dipertahankan');
  ok(!$(s.w, 'publicReportForm').querySelector('button[type=submit]').disabled, 'tombol kirim aktif kembali setelah galat');

  db.rpc = async () => { throw new Error('Failed to fetch'); };
  await openForm(s); fill(s.w); await submit(s.w);
  ok(/periksa koneksi/i.test(s.toast()) && !/Failed to fetch/.test(s.toast()) && !$(s.w, 'kodeKasus'), 'gangguan jaringan -> pesan ramah, tidak ada layar kode palsu');

  db.rpc = async () => ({ data: null, error: null });
  await openForm(s); fill(s.w); await submit(s.w);
  ok(!$(s.w, 'kodeKasus') && /belum dapat dikirim/i.test(s.toast()), 'respons tanpa kode tidak dianggap berhasil');

  let n = 0; db.rpc = async () => { n++; await tick(80); return { data: 'KAS-261122-DDDDD', error: null }; };
  await openForm(s); fill(s.w);
  $(s.w, 'publicReportForm').dispatchEvent(new s.w.Event('submit', { cancelable: true, bubbles: true }));
  $(s.w, 'publicReportForm').dispatchEvent(new s.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(200);
  ok(n === 1, 'klik kirim dua kali hanya memanggil server sekali (dipanggil ' + n + 'x)');
  ok(s.errors.length === 0, 'tanpa error JS (' + s.errors.join('|') + ')');

  console.log('== TAMPIL CEPAT & CACHE WILAYAH SAAT MEMBUKA LAPOR GIGITAN');
  const s2 = await boot({ demo: false, db: { wilayah: [] }, log: [] });
  s2.run(`
    state.wilayah = [];
    const origFrom = supabaseClient.from.bind(supabaseClient);
    let hits = 0;
    window.__wilHits = () => hits;
    supabaseClient.from = (tbl) => {
      if (tbl !== 'wilayah') return origFrom(tbl);
      hits++;
      const b = {
        select() { return b; },
        order() { return b; },
        then(res, rej) {
          return new Promise(r => setTimeout(() => r({ data: [{ id: 'w-real', nama: 'Sikka' }], error: null }), 60)).then(res, rej);
        }
      };
      return b;
    };
  `);
  s2.w.document.querySelector('[data-action="public-report"]').click();
  ok(!!$(s2.w, 'publicReportForm'), 'klik Lapor Gigitan langsung menampilkan formulir tanpa menunggu server');
  ok($(s2.w, 'r_wilayah').disabled && /Memuat wilayah/.test($(s2.w, 'r_wilayah').textContent), 'pilihan wilayah menampilkan status memuat sementara');
  fill(s2.w, { r_nama: 'Ani' });
  await submit(s2.w, 20);
  ok(/masih dimuat/i.test(s2.toast()), 'kirim saat wilayah masih dimuat ditolak dengan pesan jelas');
  await tick(70);
  ok(!$(s2.w, 'r_wilayah').disabled && $(s2.w, 'r_wilayah').value === 'w-real' && $(s2.w, 'r_nama').value === 'Ani', 'pilihan wilayah terisi setelah dimuat tanpa menghapus isian pengguna');
  s2.run("setPage('home');"); await tick(10);
  s2.w.document.querySelector('[data-action="public-report"]').click();
  ok(s2.w.__wilHits() === 1 && $(s2.w, 'r_wilayah').value === 'w-real', 'kunjungan berikutnya memakai cache wilayah tanpa query ulang');

  const sErr = await boot({ demo: false, db: { wilayah: [] }, log: [] });
  sErr.run(`
    state.wilayah = [];
    supabaseClient.from = () => ({ select() { return this; }, order() { return this; }, then(res, rej) { return Promise.resolve({ data: null, error: { message: 'Koneksi wilayah gagal' } }).then(res, rej); } });
  `);
  await openForm(sErr);
  ok(sErr.toast().includes('Koneksi wilayah gagal') && $(sErr.w, 'r_wilayah').value === '', 'gagal memuat wilayah -> pesan galat tampil dan tidak memakai id demo palsu');
  ok(s2.errors.length === 0 && sErr.errors.length === 0, 'tanpa error JS pada pemuatan cepat wilayah');
  selesai();
})();
