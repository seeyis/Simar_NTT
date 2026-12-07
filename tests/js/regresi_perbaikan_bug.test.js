// Uji regresi perbaikan bug: layout responsif CSS, SWR cache race, filter jadwal/kasus, validasi tanggal,
// tambah akun (fallback wilayah_id & spasi kata sandi), lapor gigitan, dan Cek Jadwal dosis tunggal.
const fs = require('fs');
const path = require('path');
const { ok, tick, iso, boot, selesai, appDir } = require('./helpers');

const admin = { id: 'u-admin', nama: 'Admin', name: 'Admin', role: 'administrator' };
const petugas = { id: 'u-p1', nama: 'Petugas 1', name: 'Petugas 1', role: 'petugas', puskesmas_id: 'p1', wilayah_id: 'w1' };
const dinas = { id: 'u-d', nama: 'Dinas', name: 'Dinas', role: 'dinas' };

(async () => {
  console.log('== 1. CSS RESPONSIF & KONTRAS UI REFRESH');
  const css = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
  const uiRefresh = css.slice(css.indexOf('SIMAR-NTT UI Refresh'));
  const m1040 = uiRefresh.slice(uiRefresh.indexOf('@media (max-width: 1040px)'));
  const m700 = uiRefresh.slice(uiRefresh.indexOf('@media (max-width: 700px)'));
  ok(/\.shell\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(m1040), 'UI Refresh @media (max-width: 1040px) memulihkan .shell menjadi 1 kolom minmax(0,1fr)');
  ok(/\.page-head\s*\{[^}]*align-items:\s*flex-start/.test(m700), 'UI Refresh @media (max-width: 700px) meratakan .page-head ke kiri');
  ok(/\.btn,\s*\.nav button\s*\{\s*min-height:\s*44px/.test(m700), 'UI Refresh @media (max-width: 700px) menjaga touch target minimal 44px');
  ok(/input\[type="date"\][^}]*-webkit-appearance:\s*none/.test(uiRefresh) && /\.filter-bar\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(m700), 'input[type="date"] dan .filter-bar di ponsel mencegah overflow iOS Safari');
  ok(/@media print\s*\{[^}]*\.main\s*\{\s*padding:\s*0;?\s*\}[^}]*\.card\s*\{\s*box-shadow:\s*none/.test(uiRefresh), 'UI Refresh memulihkan @media print');
  ok(/\.connection-status\s*\{[^}]*position:\s*relative/.test(css), 'banner offline memakai position: relative agar tidak menutupi topbar');

  console.log('== 2. FILTER KASUS, JADWAL, VALIDASI TANGGAL & DOSIS TUNGGAL');
  const t = await boot({ demo: true });
  const w = t.w;
  t.run(`
    demoData.kasus.length = 0; demoData.jadwal.length = 0;
    const _t = todayISO();
    demoData.kasus.push(
      { id: 'c1', kode_kasus: 'KAS-1', nama_pasien: 'Ani', kontak: '081200001', wilayah_id: 'w1', wilayah: 'Kota Kupang', puskesmas_id: 'p1', puskesmas: 'Puskesmas Oesapa', tanggal_gigitan: addDaysISO(_t, -5), tanggal_suntikan_pertama: addDaysISO(_t, -4), status: 'aktif', status_laporan: 'terverifikasi' },
      { id: 'c2', kode_kasus: 'KAS-2', nama_pasien: 'Budi', kontak: '081200002', wilayah_id: 'w2', wilayah: 'Kabupaten Kupang', puskesmas_id: 'p2', puskesmas: 'Puskesmas Baumata', tanggal_gigitan: addDaysISO(_t, -5), tanggal_suntikan_pertama: null, status: 'ditolak', status_laporan: 'ditolak', alasan_penolakan: 'Duplikat' },
      { id: 'c3', kode_kasus: 'KAS-3', nama_pasien: 'Cici', kontak: '081200003', wilayah_id: 'w1', wilayah: 'Kota Kupang', puskesmas_id: 'p1', puskesmas: 'Puskesmas Oesapa', tanggal_gigitan: addDaysISO(_t, -3), tanggal_suntikan_pertama: addDaysISO(_t, -3), status: 'aktif', status_laporan: 'terverifikasi' }
    );
    demoData.jadwal.push({ kode_kasus: 'KAS-3', tahap: 'Suntikan pertama', tanggal: addDaysISO(_t, -3), status: 'diberikan' });
  `);

  // Filter "terverifikasi" tidak boleh memuat laporan ditolak
  t.run(`window.__fVer = filterCasesList(demoData.kasus, '', 'terverifikasi').map(c => c.kode_kasus);`);
  ok(!w.__fVer.includes('KAS-2') && w.__fVer.includes('KAS-1'), 'filter "Sudah terverifikasi" mengecualikan laporan ditolak');

  // Validasi tanggal kalender & CSV
  t.run(`window.__dOk = isValidISODate('2026-02-28'); window.__dBad = isValidISODate('2026-02-31');`);
  ok(w.__dOk === true && w.__dBad === false, 'isValidISODate menolak tanggal kalender palsu (2026-02-31)');
  t.run(`window.__csvBad = parseJadwalCsv('kode,tgl\\nKAS-1,2026-02-31\\nKAS-1,' + addDaysISO(todayISO(), -20), demoData.kasus, 3, 7);`);
  ok(w.__csvBad.items.length === 0 && w.__csvBad.errors.length === 2, 'parseJadwalCsv menolak tanggal tidak valid & tanggal lebih awal dari tanggal gigitan');

  // Filter wilayah/puskesmas di Jadwal langsung diterapkan saat render & direset saat ganti sesi
  t.run(`state.scheduleWilayah = 'Kota Kupang'; state.schedulePuskesmas = 'Puskesmas Oesapa';`);
  await t.go('administrator', admin, 'jadwal');
  ok(w.document.getElementById('scheduleCount').textContent === '2 data', 'paintSchedules menerapkan filter wilayah/puskesmas sejak render awal');
  t.run(`resetUserSessionState(); window.__sw = state.scheduleWilayah; window.__sp = state.schedulePuskesmas;`);
  ok(w.__sw === '' && w.__sp === '', 'resetUserSessionState mereset scheduleWilayah dan schedulePuskesmas');

  // Dosis tunggal (1/1 diberikan) tidak dianggap "Lengkap" atau "Semua suntikan sudah diberikan"
  t.run(`window.__kel = kelengkapanVarText(demoData.kasus.find(c => c.kode_kasus === 'KAS-3'));`);
  ok(/Jadwal lanjutan belum disusun/.test(w.__kel) && !/Lengkap/.test(w.__kel), 'kelengkapanVarText tidak menandai 1 suntikan tunggal sebagai "Lengkap"');
  t.run(`state.user = null; state.role = null; state.page = 'check-public'; render();`);
  await tick(40);
  w.document.getElementById('c_kode').value = 'KAS-3';
  w.document.getElementById('checkForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(40);
  const cekTxt = w.document.getElementById('scheduleResult').textContent;
  ok(/Jadwal suntikan lanjutan belum tersusun/.test(cekTxt) && !/Semua suntikan pada jadwal sudah diberikan/.test(cekTxt), 'Cek Jadwal publik untuk 1 suntikan tunggal memberi tahu jadwal lanjutan belum tersusun');

  // Lapor gigitan: tolak '+++++' dan catatan gabungan > 1000 karakter
  t.run(`state.page = 'report-public'; render();`);
  await tick(40);
  w.document.getElementById('r_nama').value = 'Pelapor Uji';
  w.document.getElementById('r_kontak').value = '+++++';
  w.document.getElementById('r_lokasi').value = 'Kupang';
  w.document.getElementById('r_wilayah').value = 'w1';
  w.document.getElementById('r_tgl').value = iso(0);
  w.document.getElementById('publicReportForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(40);
  t.run(`window.__pg1 = state.page;`);
  ok(/Kontak pelapor tidak valid/.test(t.toast()) && w.__pg1 === 'report-public', 'Lapor Gigitan menolak kontak "+++++" tanpa digit/huruf');
  w.document.getElementById('r_kontak').value = '08123456789';
  w.document.getElementById('r_korban').value = 'Korban Uji';
  w.document.getElementById('r_catatan').value = 'x'.repeat(995);
  w.document.getElementById('publicReportForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(40);
  t.run(`window.__pg2 = state.page;`);
  ok(/maksimal 1000 karakter/.test(t.toast()) && w.__pg2 === 'report-public', 'Lapor Gigitan menolak catatan gabungan melebihi 1000 karakter');

  // Dashboard peran dinas tidak menampilkan tombol menuju halaman di luar menunya
  await t.go('dinas', dinas, 'dashboard');
  ok(!w.document.getElementById('btnLihatLaporanWarga') && !w.document.querySelector('[data-page="kasus"]') && !w.document.querySelector('[data-page="jadwal"]'), 'Dashboard peran Dinas menyembunyikan tombol Kasus, Jadwal, dan Periksa Laporan Warga');

  console.log('== 3. SWR INFLIGHT RACE, USER-ADD FALLBACK WILAYAH, & OPENCASEFORM PETUGAS');
  let invokedPayload = null;
  const dbS = {
    wilayah: [{ id: 'w1', nama: 'Kota Kupang' }],
    puskesmas: [{ id: 'p1', nama: 'Puskesmas Oesapa', wilayah_id: 'w1' }, { id: 'p2', nama: 'Puskesmas Bakunase', wilayah_id: 'w1' }],
    profil_pengguna: [{ id: 'u-admin', nama: 'Admin', email: 'a@b.id', role: 'administrator', puskesmas_id: null, wilayah_id: null }],
    kasus_gigitan: [{
      id: 'k-antre', kode_kasus: 'KAS-ANTRE', nama_pasien: 'Warga Antre', kontak_pasien: '0812',
      wilayah_id: 'w1', puskesmas_id: 'p2', wilayah: { id: 'w1', nama: 'Kota Kupang' }, puskesmas: { id: 'p2', nama: 'Puskesmas Bakunase' },
      tanggal_gigitan: iso(-1), status: 'menunggu_verifikasi', status_laporan: 'menunggu_verifikasi', sumber_laporan: 'warga', jadwal: []
    }]
  };
  const s = await boot({ demo: false, db: dbS });
  // Uji invalidateAppCache membatalkan inflight & rev bertambah
  s.run(`
    const mem = getMemCache();
    mem.inflight.cases = Promise.resolve(['lama']);
    invalidateAppCache('cases');
    window.__invOk = !mem.inflight.cases && (mem.rev.cases || 0) > 0;
  `);
  ok(s.w.__invOk === true, 'invalidateAppCache menghapus inflight dan menaikkan versi cache');

  // Uji openCaseForm untuk petugas pada antrean wilayah tidak menyuntik UUID mentah
  await s.go('petugas', petugas, 'kasus');
  await tick(40);
  s.run(`openCaseForm('k-antre');`);
  await tick(20);
  const fPus = s.w.document.getElementById('f_puskesmas');
  ok(fPus && fPus.value === 'p1' && !fPus.querySelector('option[value="p2"]'), 'openCaseForm petugas pada laporan antrean memilih puskesmas petugas (bukan UUID mentah)');

  // Uji user-add meneruskan fallback wilayahId dari puskesmas dan tidak trim spasi kata sandi
  await s.go('administrator', admin, 'pengguna');
  await tick(40);
  s.run(`supabaseClient.functions = { invoke: async (_name, opts) => { window.__invokedPayload = opts.body; return { data: { ok: true }, error: null }; } };`);
  s.w.document.querySelector('[data-ua="user-add"]').click();
  await tick(20);
  s.w.document.getElementById('mf_nama').value = 'Petugas Baru';
  s.w.document.getElementById('mf_email').value = 'baru@ntt.id';
  s.w.document.getElementById('mf_password').value = ' sandi123 ';
  s.w.document.getElementById('mf_ok').click();
  await tick(50);
  invokedPayload = s.w.__invokedPayload;
  ok(invokedPayload && invokedPayload.wilayah_id === 'w1' && invokedPayload.password === ' sandi123 ', 'user-add meneruskan fallback wilayah_id puskesmas dan tidak memotong spasi kata sandi');

  console.log('== 4. PEMILIH KOORDINAT GPS/PETA LIPAT & VALIDASI KOORDINAT NTT');
  t.run(`window.__nttOk = isInNttBounds(-10.1718, 123.6075); window.__nttLuar = isInNttBounds(6.9, 2.9); window.__nttPos = isInNttBounds(10.17, 123.60);`);
  ok(w.__nttOk === true && w.__nttLuar === false && w.__nttPos === false, 'isInNttBounds menerima koordinat NTT dan menandai koordinat luar NTT');

  t.run(`state.user = null; state.role = null; state.page = 'report-public'; render();`);
  await tick(40);
  const mapBox = w.document.getElementById('r_coord_map_box');
  const toggleBtn = w.document.getElementById('r_coord_map_toggle');
  const warnEl = w.document.getElementById('r_coord_warn');
  ok(mapBox && mapBox.hidden === true && toggleBtn && toggleBtn.getAttribute('aria-expanded') === 'false', 'Form Lapor Gigitan menyembunyikan peta secara bawaan agar tidak ramai');
  w.document.getElementById('r_lat').value = '10.17';
  w.document.getElementById('r_lng').value = '123.60';
  w.document.getElementById('r_lat').dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(warnEl && !warnEl.hidden && /minus/i.test(warnEl.textContent), 'input latitude positif di NTT memunculkan peringatan tanda minus');
  toggleBtn.click();
  ok(!mapBox.hidden && toggleBtn.getAttribute('aria-expanded') === 'true', 'klik Pilih Titik di Peta membuka peta pemilih koordinat');
  toggleBtn.click();
  ok(mapBox.hidden && toggleBtn.getAttribute('aria-expanded') === 'false', 'klik Tutup Peta melipat kembali peta');

  // Auto-pilih wilayah terdekat saat ambil GPS (mis. dropdown di Flores Timur, GPS di Kota Kupang)
  w.document.getElementById('r_wilayah').value = 'w5'; // Flores Timur
  Object.defineProperty(w.navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: (cb) => cb({ coords: { latitude: -10.1718, longitude: 123.6075 } }) }
  });
  w.document.getElementById('r_coord_gps').click();
  ok(w.document.getElementById('r_wilayah').value === 'w1' && /Kota Kupang/.test(t.toast()), 'GPS di Kupang otomatis menyesuaikan dropdown Wilayah dari Flores Timur ke Kota Kupang');

  // Peringatan ketidaksesuaian bila koordinat di Kupang tetapi Wilayah diubah manual ke Flores Timur
  w.document.getElementById('r_wilayah').value = 'w5';
  w.document.getElementById('r_wilayah').dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(!warnEl.hidden && /lebih dekat ke Kota Kupang/.test(warnEl.textContent), 'koordinat Kupang dengan wilayah Flores Timur menampilkan peringatan ketidaksesuaian');
  warnEl.querySelector('[data-apply-wil]').click();
  ok(w.document.getElementById('r_wilayah').value === 'w1' && warnEl.hidden, 'tombol Sesuaikan ke Kota Kupang memperbaiki dropdown Wilayah dan menghapus peringatan');

  // Peta Sebaran: koordinat di luar NTT tidak menarik fokus peta keluar dari NTT
  t.run(`
    demoData.kasus.push({ id: 'c-luar', kode_kasus: 'KAS-LUAR', nama_pasien: 'Uji Luar', kontak: '0812', wilayah_id: 'w1', wilayah: 'Kota Kupang', tanggal_gigitan: todayISO(), status: 'aktif', status_laporan: 'terverifikasi', lat: 6.9, lng: 2.9 });
  `);
  await t.go('administrator', admin, 'peta');
  const petaTxt = w.document.getElementById('view').textContent;
  ok(/koordinat di luar wilayah NTT/i.test(petaTxt) && petaTxt.includes('KAS-LUAR') && Boolean(w.document.getElementById('focusMapNtt')), 'Peta Sebaran menampilkan peringatan koordinat luar NTT dan tombol Fokus ke NTT');
  ok(w.document.querySelectorAll('.map-chip').length >= 2, 'Peta Sebaran menampilkan chip pilihan cepat wilayah NTT');
  t.run(`
    const pts = spreadOverlappingCoords([{lat:-10.17,lng:123.60},{lat:-10.17,lng:123.60},{lat:-10.17,lng:123.60}], c => [c.lat, c.lng]);
    window.__spreadUnique = new Set(pts.map(p => p.lat.toFixed(6) + ',' + p.lng.toFixed(6))).size;
  `);
  ok(w.__spreadUnique === 3, 'spreadOverlappingCoords memisahkan 3 kasus di koordinat sama agar seluruh pin terlihat');

  ok(t.errors.length === 0 && s.errors.length === 0, 'tanpa error JS tak terduga');
  selesai();
})();
