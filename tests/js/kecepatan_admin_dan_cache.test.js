// Kecepatan halaman admin: tampil cepat lewat cache SWR, navigasi responsif saat memuat, filter lokal tanpa query ulang, dan login feedback.
const fs = require('fs');
const path = require('path');
const { ok, tick, iso, boot, selesai, appDir } = require('./helpers');

const admin = { id: 'u-admin', nama: 'Admin', name: 'Admin', role: 'administrator' };
const mkRow = (id, kode, status = 'aktif', extra = {}) => ({
  id, kode_kasus: kode, nama_pasien: 'Pasien ' + kode, kontak_pasien: '081234',
  status, status_laporan: status === 'ditolak' ? 'ditolak' : 'terverifikasi',
  wilayah: { id: 'w1', nama: 'Kota Kupang' }, puskesmas: { id: 'p1', nama: 'PKM' },
  tanggal_gigitan: iso(-2), tanggal_suntikan_pertama: iso(-2), jadwal: [], ...extra
});

(async () => {
  console.log('== NAVIGASI RESPONSIF SAAT MEMUAT & STALE TOKEN GUARD');
  const db = {
    wilayah: [{ id: 'w1', nama: 'Kota Kupang' }],
    puskesmas: [{ id: 'p1', nama: 'PKM', wilayah_id: 'w1' }],
    profil_pengguna: [{ id: 'u-admin', nama: 'Admin', email: 'a@b.id', role: 'administrator', puskesmas_id: null, wilayah_id: null }],
    pengaturan: [{ kode: 'ambang_klaster', nama: 'Ambang klaster', nilai_angka: 3, satuan: 'kasus' }],
    kasus_gigitan: [mkRow('1', 'KAS-1'), mkRow('2', 'KAS-2', 'ditolak')]
  };
  const log = [];
  const t = await boot({ demo: false, db, log });
  t.run(`
    const origFrom = supabaseClient.from.bind(supabaseClient);
    window.__delayMs = 50;
    supabaseClient.from = (tbl) => {
      const b = origFrom(tbl);
      const origThen = b.then.bind(b);
      b.then = (res, rej) => new Promise(r => setTimeout(() => origThen(r, rej), window.__delayMs)).then(res, rej);
      return b;
    };
  `);
  t.run(`state.user=${JSON.stringify(admin)}; state.role='administrator'; state.page='dashboard'; render();`);
  const view = () => t.w.document.getElementById('view');
  ok(/Memuat data/.test(view().textContent), 'saat memuat awal, #view menampilkan "Memuat data…"');
  const navPengaturan = t.w.document.querySelector('#sidebarNav [data-page="pengaturan"]');
  ok(!!navPengaturan, 'menu sidebar sudah terpasang sebelum data selesai dimuat');
  navPengaturan.click();
  await tick(90);
  ok(/Ambang klaster/.test(view().textContent) && !/Ringkasan pemantauan/.test(view().textContent), 'pindah tab saat tab lama masih memuat membatalkan render basi');

  console.log('== CACHE SWR ANTAR-TAB & FILTER LOKAL TANPA QUERY ULANG');
  t.run("window.__delayMs = 40;");
  t.w.document.querySelector('#sidebarNav [data-page="dashboard"]').click();
  await tick(90);
  ok(/Ringkasan pemantauan/.test(view().textContent), 'Dashboard selesai dimuat');

  log.length = 0;
  t.w.document.querySelector('#sidebarNav [data-page="laporan"]').click();
  ok(/Laporan & Rekap/.test(view().textContent) && /Total kasus/.test(view().textContent), 'pindah ke Laporan langsung tampil (0ms) dari cache SWR');
  await tick(70);
  const queriesBeforeFilter = log.length;
  t.w.document.querySelector('[data-preset="7"]').click();
  ok(/7 hari|Periode/.test(view().textContent) && log.length === queriesBeforeFilter, 'filter preset di Laporan langsung update tanpa query ulang ke Supabase');

  t.w.document.querySelector('#sidebarNav [data-page="kasus"]').click();
  ok(/Kasus Gigitan/.test(view().textContent) && /KAS-1/.test(view().textContent), 'pindah ke Kasus Gigitan langsung tampil (0ms) dari cache');
  await tick(70);
  log.length = 0;
  t.w.document.getElementById('toggleDitolak').click();
  ok(/KAS-2/.test(view().textContent) && log.length === 0, 'toggle laporan ditolak langsung tampil tanpa query Supabase');

  console.log('== FORM TERBUKA TIDAK TERTIMPA REFRESH LATAR BELAKANG');
  t.w.document.querySelector('#sidebarNav [data-page="dashboard"]').click();
  await tick(70);
  db.kasus_gigitan.push(mkRow('3', 'KAS-3'));
  t.w.document.querySelector('#sidebarNav [data-page="kasus"]').click();
  t.w.document.getElementById('toggleCaseForm').click();
  t.w.document.getElementById('f_nama').value = 'Input Sedang Diketik';
  await tick(70);
  ok(t.w.document.getElementById('caseFormWrap').style.display !== 'none' && t.w.document.getElementById('f_nama').value === 'Input Sedang Diketik', 'refresh latar belakang tidak menutup/menghapus form yang sedang dibuka');
  t.w.document.getElementById('cancelCase').click();

  console.log('== TOMBOL SEGARKAN MEMAKSA MUAT ULANG & USER ACTION TANPA QUERY GANDA');
  t.w.document.querySelector('#sidebarNav [data-page="dashboard"]').click();
  await tick(70);
  log.length = 0;
  t.w.document.querySelector('[data-action="refresh"]').click();
  await tick(70);
  ok(log.some(l => l.table === 'kasus_gigitan' && l.op === 'select') && /KAS-3/.test(view().textContent), 'tombol Segarkan memuat ulang data terbaru dari server');

  t.w.document.querySelector('#sidebarNav [data-page="pengguna"]').click();
  await tick(70);
  log.length = 0;
  t.w.document.querySelector('[data-ua="user-edit"]').click();
  await tick(10);
  t.w.document.querySelector('#mf_ok').click();
  await tick(150);
  const wilHits = log.filter(l => l.table === 'wilayah' && l.op === 'select').length;
  const pusHits = log.filter(l => l.table === 'puskesmas' && l.op === 'select').length;
  ok(log.some(l => l.table === 'profil_pengguna' && l.op === 'update') && wilHits === 1 && pusHits === 1, `simpan di Pengguna & Wilayah hanya memuat ulang wilayah/puskesmas 1x (wil=${wilHits}, pus=${pusHits})`);

  console.log('== TOMBOL MASUK MENAMPILKAN STATUS LOADING & PULIH SAAT GALAT');
  const tLogin = await boot({ demo: false, db });
  tLogin.run(`
    state.page = 'login'; render();
    supabaseClient.auth.signInWithPassword = () => new Promise(r => setTimeout(() => r({ data: null, error: { message: 'Kata sandi salah' } }), 50));
  `);
  await tick(20);
  tLogin.w.document.getElementById('email').value = 'admin@contoh.id';
  tLogin.w.document.getElementById('password').value = 'salah';
  const btnLogin = tLogin.w.document.querySelector('#loginForm button[type="submit"]');
  tLogin.w.document.getElementById('loginForm').dispatchEvent(new tLogin.w.Event('submit', { cancelable: true, bubbles: true }));
  ok(btnLogin.disabled && /Masuk…/.test(btnLogin.textContent), 'tombol Masuk langsung disabled dan menampilkan "Masuk…"');
  await tick(80);
  ok(!btnLogin.disabled && btnLogin.textContent.trim() === 'Masuk' && tLogin.toast().includes('Kata sandi salah'), 'tombol Masuk pulih setelah galat dan menampilkan pesan');

  console.log('== LAYANAN WARGA HANYA DI HALAMAN WARGA (TIDAK DI SIDEBAR STAF)');
  const hasLayananWargaInSidebar = !!t.w.document.querySelector('#sidebarNav [data-action="public-report"], #sidebarNav [data-action="public-check"]');
  ok(!hasLayananWargaInSidebar && !/Layanan warga/i.test(t.w.document.getElementById('sidebarNav').textContent), 'sidebar staf tidak menampilkan menu Layanan warga');
  tLogin.run("state.user=null; state.role=null; state.page='report-public'; render();");
  await tick(40);
  ok(!!tLogin.w.document.getElementById('publicReportForm') && !!tLogin.w.document.querySelector('.public-nav [data-action="public-check"]'), 'Lapor Gigitan tetap tersedia di halaman warga');
  tLogin.w.document.querySelector('.public-nav [data-action="public-check"]').click();
  await tick(40);
  ok(!!tLogin.w.document.getElementById('checkForm') && tLogin.w.document.getElementById('checkForm').classList.contains('check-form'), 'Cek Jadwal Suntikan tetap tersedia di halaman warga dengan tata letak sejajar');

  const css = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
  ok(/\.shell \{ display:grid; grid-template-columns:\s*268px/.test(css) && /\.nav button \{[^}]*min-width:0;[^}]*font-size:14px/.test(css), 'sidebar cukup lebar dan teks tombol menu pas tanpa keluar batas');
  ok(/\.public-wrap \{[^}]*align-content:start/.test(css) && /\.check-form \{[^}]*grid-template-columns:minmax\(0,1fr\) auto/.test(css), 'halaman publik rata atas dan form Cek Jadwal sejajar rapi');
  ok(/\.field \{[^}]*align-content:start/.test(css) && /#scheduleResult:empty \{ display:none; \}/.test(css), 'field rata atas dan #scheduleResult kosong tidak menambah jarak');

  console.log('== PENYESUAIAN SKPL/DPPL (pencarian, umur/alamat, catatan suntikan, ekspor CSV, menu admin)');
  ok(!!t.w.document.querySelector('#sidebarNav [data-page="terlambat"]') && !!t.w.document.querySelector('#sidebarNav [data-page="klaster"]'), 'Administrator memiliki menu Pasien Terlambat dan Peringatan Klaster');

  t.w.document.querySelector('#sidebarNav [data-page="kasus"]').click();
  await tick(70);
  const cari = t.w.document.getElementById('cariKasus');
  ok(!!cari && t.w.document.getElementById('casesList').textContent.includes('KAS-3'), 'kotak pencarian kasus tampil dan semua kasus awalnya muncul');
  log.length = 0;
  cari.value = 'KAS-1';
  cari.dispatchEvent(new t.w.Event('input', { bubbles: true }));
  const listTxt = t.w.document.getElementById('casesList').textContent;
  ok(listTxt.includes('KAS-1') && !listTxt.includes('KAS-3') && log.length === 0, 'pencarian kasus menyaring baris secara instan tanpa query Supabase');
  cari.value = '';
  cari.dispatchEvent(new t.w.Event('input', { bubbles: true }));

  t.w.document.getElementById('toggleCaseForm').click();
  t.w.document.getElementById('f_nama').value = 'Korban Baru';
  t.w.document.getElementById('f_umur').value = '27';
  t.w.document.getElementById('f_kontak').value = '0812345678';
  t.w.document.getElementById('f_alamat').value = 'Jl. Timor Raya No. 10';
  t.w.document.getElementById('f_lokasi').value = 'Oesapa';
  t.w.document.getElementById('f_tgl').value = iso(-2);
  t.w.document.getElementById('f_tgl1').value = iso(-1);
  log.length = 0;
  t.w.document.getElementById('caseForm').dispatchEvent(new t.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(120);
  const insCase = log.find(l => l.table === 'kasus_gigitan' && l.op === 'insert');
  ok(insCase && insCase.payload.umur === 27 && insCase.payload.alamat_pasien === 'Jl. Timor Raya No. 10', 'insert kasus mengirim umur dan alamat_pasien');

  db.jadwal_var = [{ id: 'j1', kasus_id: '1', tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: iso(-2), status_suntikan: 'belum' }];
  t.w.document.querySelector('[data-action="mark-injection"][data-id="1"]').click();
  await tick(70);
  t.w.document.getElementById('m_catatan').value = 'Pasien kondisi baik';
  log.length = 0;
  t.w.document.getElementById('m_ok').click();
  await tick(120);
  const upJad = log.find(l => l.table === 'jadwal_var' && l.op === 'update');
  ok(upJad && upJad.payload.catatan === 'Pasien kondisi baik', 'catat suntikan mengirim catatan tambahan ke jadwal_var');

  t.w.document.querySelector('#sidebarNav [data-page="laporan"]').click();
  await tick(70);
  let csvBlob = null;
  t.w.URL.createObjectURL = (b) => { csvBlob = b; return 'blob:uji'; };
  t.w.URL.revokeObjectURL = () => {};
  t.w.HTMLAnchorElement.prototype.click = () => {};
  const expBtn = t.w.document.getElementById('exportCsv');
  ok(!!expBtn, 'tombol Ekspor CSV tampil di Laporan & Rekap');
  expBtn.click();
  const csvText = csvBlob ? await new Promise(r => { const fr = new t.w.FileReader(); fr.onload = () => r(String(fr.result || '')); fr.readAsText(csvBlob); }) : '';
  ok(csvText.includes('Wilayah,Jumlah kasus,Aktif,Terlambat,Selesai') && csvText.includes('Kota Kupang') && csvText.includes('Total'), 'Ekspor CSV menghasilkan header, baris wilayah, dan baris Total');

  t.run("window.__origInsertError = null;");
  t.w.document.querySelector('#sidebarNav [data-page="kasus"]').click();
  await tick(70);
  t.run(`
    const prevFrom = supabaseClient.from.bind(supabaseClient);
    let triedUmur = 0;
    window.__triedUmur = () => triedUmur;
    supabaseClient.from = (tbl) => {
      const b = prevFrom(tbl);
      if (tbl !== 'kasus_gigitan') return b;
      const origIns = b.insert.bind(b);
      b.insert = (p) => {
        if ('umur' in p) {
          triedUmur++;
          const q = { select() { return q; }, single() { return q; }, then(res) { return Promise.resolve({ data: null, error: { code: 'PGRST204', message: "Could not find the 'umur' column" } }).then(res); } };
          return q;
        }
        return origIns(p);
      };
      return b;
    };
  `);
  t.w.document.getElementById('toggleCaseForm').click();
  t.w.document.getElementById('f_nama').value = 'Fallback Umur';
  t.w.document.getElementById('f_umur').value = '30';
  t.w.document.getElementById('f_kontak').value = '0812345678';
  t.w.document.getElementById('f_lokasi').value = 'Oesapa';
  t.w.document.getElementById('f_tgl').value = iso(-2);
  t.w.document.getElementById('f_tgl1').value = iso(-1);
  log.length = 0;
  t.w.document.getElementById('caseForm').dispatchEvent(new t.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(120);
  ok(t.w.__triedUmur() === 1 && log.some(l => l.table === 'kasus_gigitan' && l.op === 'insert' && !('umur' in l.payload)), 'fallback otomatis bila kolom umur belum ada di DB');

  tLogin.run("state.page='report-public'; render();"); await tick(40);
  ok(tLogin.w.document.querySelector('.public-nav [data-action="public-report"]').classList.contains('is-active'), 'header publik menandai Lapor Gigitan aktif');
  tLogin.run("state.page='check-public'; render();"); await tick(40);
  ok(tLogin.w.document.querySelector('.public-nav [data-action="public-check"]').classList.contains('is-active'), 'header publik menandai Cek Jadwal Suntikan aktif');

  console.log('== LAPORAN WARGA & HALAMAN JADWAL SUNTIKAN (SUSUN & UPLOAD CSV)');
  const dbJad = {
    wilayah: [{ id: 'w1', nama: 'Kota Kupang' }],
    puskesmas: [{ id: 'p1', nama: 'PKM', wilayah_id: 'w1' }],
    pengaturan: [
      { kode: 'jadwal_var_2', nilai_angka: 3 },
      { kode: 'jadwal_var_3', nilai_angka: 7 }
    ],
    kasus_gigitan: [
      mkRow('k1', 'KAS-A1', 'aktif', { sumber_laporan: 'petugas' }),
      mkRow('k2', 'KAS-W1', 'menunggu_verifikasi', { sumber_laporan: 'warga', status_laporan: 'menunggu_verifikasi', tanggal_suntikan_pertama: null })
    ]
  };
  const logJad = [];
  const tj = await boot({ demo: false, db: dbJad, log: logJad });
  await tj.go('administrator', admin, 'dashboard');
  const btnWarga = tj.w.document.getElementById('btnLihatLaporanWarga');
  ok(!!btnWarga, 'Dashboard memiliki tombol Periksa Laporan Warga');
  btnWarga.click();
  await tick(70);
  ok(tj.w.document.getElementById('filterKasusSumber').value === 'warga_menunggu' && tj.w.document.getElementById('casesList').textContent.includes('KAS-W1') && !tj.w.document.getElementById('casesList').textContent.includes('KAS-A1'), 'klik Periksa Laporan Warga membuka Kasus Gigitan tersaring ke laporan warga menunggu verifikasi');

  tj.w.document.querySelector('#sidebarNav [data-page="jadwal"]').click();
  await tick(70);
  const vJad = tj.w.document.getElementById('view');
  ok(/Jadwal Suntikan VAR/.test(vJad.textContent) && vJad.textContent.includes('KAS-A1') && vJad.textContent.includes('KAS-W1'), 'halaman Jadwal Suntikan menampilkan kasus dan status jadwalnya');
  const adaBtnEqualJadwal = Boolean(vJad.querySelector('.page-head .btn-row.btn-equal #toggleScheduleForm') && vJad.querySelector('.page-head .btn-row.btn-equal #toggleUploadJadwal'));
  const tanpaLabelJad = [...vJad.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(e =>
    !(e.id && tj.w.document.querySelector(`label[for="${e.id}"]`)) && !e.closest('label') && !e.getAttribute('aria-label'));
  ok(tanpaLabelJad.length === 0, 'semua input/select di halaman Jadwal Suntikan punya label terhubung');

  tj.w.document.getElementById('toggleScheduleForm').click();
  tj.w.document.getElementById('js_kasus').value = 'k2';
  tj.w.document.getElementById('js_tgl1').value = iso(-1);
  tj.w.document.getElementById('js_hitung').click();
  ok(tj.w.document.getElementById('js_t1').value === iso(-1) && tj.w.document.getElementById('js_t2').value === iso(2) && tj.w.document.getElementById('js_t3').value === iso(6), 'Hitung Ulang Tanggal Otomatis memakai jarak dari Pengaturan (0, +3, +7)');
  logJad.length = 0;
  tj.w.document.getElementById('scheduleForm').dispatchEvent(new tj.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(80);
  const insJad = logJad.find(l => l.table === 'jadwal_var' && l.op === 'insert');
  ok(insJad && Array.isArray(insJad.payload) && insJad.payload.length === 3 && insJad.payload[1].tanggal_jadwal === iso(2), 'Simpan Jadwal menyimpan 3 tahap ke jadwal_var');

  tj.run(`window.__csvRes = parseJadwalCsv("kode_kasus,tanggal_suntikan_pertama\\nKAS-A1,${iso(0)}\\nKAS-TIDAK-ADA,${iso(0)}", state.casesCache, 3, 7);`);
  ok(tj.w.__csvRes.items.length === 1 && tj.w.__csvRes.items[0].stages.length === 3 && tj.w.__csvRes.errors.length === 1, 'parseJadwalCsv memparse baris valid (3 tahap) dan melaporkan kode tidak ditemukan');

  tj.w.document.getElementById('toggleUploadJadwal').click();
  tj.run(`
    const f = new File(["kode_kasus,tahap,tanggal_jadwal,status_suntikan\\nKAS-A1,1,${iso(-2)},diberikan\\nKAS-A1,2,${iso(1)},belum\\nKAS-A1,3,${iso(5)},belum"], "jadwal.csv", { type: "text/csv" });
    const inp = document.getElementById('js_csv');
    Object.defineProperty(inp, 'files', { value: [f], configurable: true });
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  `);
  await tick(50);
  ok(!tj.w.document.getElementById('uploadJadwalSubmit').disabled && tj.w.document.getElementById('uploadJadwalPreview').textContent.includes('KAS-A1'), 'unggah file CSV menampilkan pratinjau jadwal');
  logJad.length = 0;
  tj.w.document.getElementById('uploadJadwalForm').dispatchEvent(new tj.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(90);
  const upCsvIns = logJad.find(l => l.table === 'jadwal_var' && l.op === 'insert');
  ok(
    upCsvIns &&
      upCsvIns.payload.length === 3 &&
      upCsvIns.payload[0].status_suntikan === 'diberikan' &&
      upCsvIns.payload[0].dicatat_oleh === 'u-admin' &&
      upCsvIns.payload[0].tanggal_realisasi === iso(-2) &&
      upCsvIns.payload[1].dicatat_oleh === null &&
      upCsvIns.payload[1].tanggal_realisasi === null,
    'Unggah & Simpan Jadwal menyimpan jadwal dari CSV termasuk dicatat_oleh dan tanggal_realisasi untuk status diberikan'
  );

  // Verifikasi field hewan kasus_gigitan (kondisi_hewan, nama_hewan, pemilik_hewan, keterangan_hewan)
  tj.w.document.querySelector('#sidebarNav [data-page="kasus"]').click();
  await tick(90);
  tj.run(`
    const srcSel = document.getElementById('filterKasusSumber');
    if (srcSel && srcSel.value !== 'semua') {
      srcSel.value = 'semua';
      srcSel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  `);
  await tick(30);
  tj.w.document.getElementById('toggleCaseForm').click();
  await tick(30);
  tj.run(`
    document.getElementById('f_nama').value = 'Pasien Uji Hewan';
    document.getElementById('f_kontak').value = '081234500001';
    document.getElementById('f_lokasi').value = 'Jl. Timor Raya';
    const fWil = document.getElementById('f_wilayah');
    if (!fWil.value && fWil.options.length > 1) fWil.value = fWil.options[1].value;
    document.getElementById('f_tgl').value = '${iso(-1)}';
    document.getElementById('f_hewan').value = 'Anjing';
    document.getElementById('f_kondisi_hewan').value = 'diamati';
    document.getElementById('f_nama_hewan').value = 'Bleki';
    document.getElementById('f_pemilik_hewan').value = 'Pak Jonas';
    document.getElementById('f_ket_hewan').value = 'Sedang diobservasi';
  `);
  logJad.length = 0;
  dbJad.kasus_gigitan.push(mkRow('k3', 'KAS-H1', 'aktif', { nama_pasien: 'Pasien Uji Hewan', jenis_hewan: 'Anjing', kondisi_hewan: 'diamati', nama_hewan: 'Bleki', pemilik_hewan: 'Pak Jonas', keterangan_hewan: 'Sedang diobservasi' }));
  tj.w.document.getElementById('caseForm').dispatchEvent(new tj.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(120);
  const insKasus = logJad.find(l => l.table === 'kasus_gigitan' && l.op === 'insert');
  const insRow = Array.isArray(insKasus?.payload) ? insKasus.payload[0] : insKasus?.payload;
  ok(
    insRow &&
      insRow.kondisi_hewan === 'diamati' &&
      insRow.nama_hewan === 'Bleki' &&
      insRow.pemilik_hewan === 'Pak Jonas' &&
      insRow.keterangan_hewan === 'Sedang diobservasi',
    'simpan kasus mengirim kondisi_hewan, nama_hewan, pemilik_hewan, dan keterangan_hewan ke kasus_gigitan'
  );
  const casesTxt = tj.w.document.getElementById('casesList').textContent;
  ok(
    casesTxt.includes('Bleki') &&
      casesTxt.includes('Pak Jonas') &&
      casesTxt.includes('Sedang diobservasi') &&
      /Diamati/i.test(casesTxt),
    'daftar kasus menampilkan ringkasan detail hewan (kondisi, nama, pemilik, keterangan)'
  );
  tj.run(`
    const cari = document.getElementById('cariKasus');
    cari.value = 'Bleki';
    cari.dispatchEvent(new Event('input', { bubbles: true }));
  `);
  await tick(30);
  ok(tj.w.document.getElementById('casesList').textContent.includes('Pasien Uji Hewan'), 'pencarian #cariKasus dapat mencari berdasarkan nama_hewan/pemilik_hewan/keterangan_hewan');
  const btnEditBleki = tj.w.document.querySelector('#casesList [data-action="edit-case"]');
  ok(Boolean(btnEditBleki), 'tombol edit kasus tersedia pada hasil pencarian');
  btnEditBleki.click();
  await tick(30);
  ok(
    tj.w.document.getElementById('f_kondisi_hewan').value === 'diamati' &&
      tj.w.document.getElementById('f_nama_hewan').value === 'Bleki' &&
      tj.w.document.getElementById('f_pemilik_hewan').value === 'Pak Jonas' &&
      tj.w.document.getElementById('f_ket_hewan').value === 'Sedang diobservasi',
    'openCaseForm mengisi kembali kondisi_hewan, nama_hewan, pemilik_hewan, dan keterangan_hewan'
  );
  tj.run(`document.getElementById('f_ket_hewan').value = 'Observasi hari ke-3';`);
  logJad.length = 0;
  tj.w.document.getElementById('caseForm').dispatchEvent(new tj.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(120);
  const updKasus = logJad.find(l => l.table === 'kasus_gigitan' && l.op === 'update');
  ok(updKasus && updKasus.payload.keterangan_hewan === 'Observasi hari ke-3', 'edit kasus memperbarui keterangan_hewan ke kasus_gigitan');

  console.log('== SINKRONISASI SKEMA PENUH & LAPORAN SKPL/DPPL (audit, UC-002/006/008/010)');
  const dbFull = {
    wilayah: [{ id: 'w1', nama: 'Kota Kupang', latitude: -10.1718, longitude: 123.6075 }],
    puskesmas: [{ id: 'p1', nama: 'PKM Oesapa', wilayah_id: 'w1', alamat: 'Jl. Timor Raya', telepon: '0380111' }],
    profil_pengguna: [
      { id: 'u-admin', nama: 'Admin NTT', email: 'admin@ntt.id', role: 'administrator', puskesmas_id: null, wilayah_id: null, updated_at: '2026-12-01T10:00:00Z' },
      { id: 'u-p1', nama: 'Bidan Rina', email: 'rina@ntt.id', role: 'petugas', puskesmas_id: 'p1', wilayah_id: 'w1', updated_at: '2026-12-01T10:00:00Z' }
    ],
    pengaturan: [
      { kode: 'jadwal_var_1', nama: 'Parameter Jadwal VAR 1', nilai_angka: 0, satuan: 'hari', catatan: 'Hari ke-0', updated_by: 'u-admin', updated_at: '2026-12-01T11:00:00Z' },
      { kode: 'jadwal_var_2', nama: 'Parameter Jadwal VAR 2', nilai_angka: 3, satuan: 'hari', catatan: '+3 hari', updated_by: 'u-admin', updated_at: '2026-12-01T11:00:00Z' },
      { kode: 'jadwal_var_3', nama: 'Parameter Jadwal VAR 3', nilai_angka: 7, satuan: 'hari', catatan: '+7 hari', updated_by: 'u-admin', updated_at: '2026-12-01T11:00:00Z' },
      { kode: 'ambang_klaster', nama: 'Ambang klaster', nilai_angka: 5, satuan: 'kasus', catatan: 'Ambang', updated_by: 'u-admin', updated_at: '2026-12-01T11:00:00Z' }
    ],
    kasus_gigitan: [
      mkRow('kf1', 'KAS-FULL-1', 'aktif', {
        puskesmas: { id: 'p1', nama: 'PKM Oesapa' }, puskesmas_id: 'p1',
        catatan: 'Luka di betis', created_by: 'u-p1', verified_by: 'u-admin',
        created_at: '2026-12-01T08:00:00Z', updated_at: '2026-12-02T09:00:00Z',
        jadwal: [
          { id: 'jf1', kasus_id: 'kf1', tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: iso(-2), status_suntikan: 'diberikan', tanggal_realisasi: iso(-2), dicatat_oleh: 'u-p1', catatan: 'Lengan kiri' },
          { id: 'jf2', kasus_id: 'kf1', tahap: 2, nama_tahap: 'Suntikan berikutnya 1', tanggal_jadwal: iso(1), status_suntikan: 'belum' },
          { id: 'jf3', kasus_id: 'kf1', tahap: 3, nama_tahap: 'Suntikan berikutnya 2', tanggal_jadwal: iso(5), status_suntikan: 'belum' }
        ]
      }),
      mkRow('kf2', 'KAS-NOJADWAL', 'aktif', {
        puskesmas: { id: 'p1', nama: 'PKM Oesapa' }, puskesmas_id: 'p1',
        tanggal_suntikan_pertama: null, jadwal: []
      })
    ]
  };
  const logFull = [];
  const tk = await boot({ demo: false, db: dbFull, log: logFull });
  const adminFull = { id: 'u-admin', nama: 'Admin NTT', name: 'Admin NTT', email: 'admin@ntt.id', role: 'administrator', wilayah: 'Kota Kupang' };
  await tk.go('administrator', adminFull, 'kasus');
  await tick(40);
  ok(tk.w.document.querySelector('.user-chip').textContent.includes('Kota Kupang'), 'topbar menampilkan wilayah/puskesmas pengguna');
  const kListTxt = tk.w.document.getElementById('casesList').textContent;
  ok(
    kListTxt.includes('PKM Oesapa') &&
      kListTxt.includes('Luka di betis') &&
      kListTxt.includes('1/3 suntikan') &&
      kListTxt.includes('Bidan Rina') &&
      kListTxt.includes('Admin NTT'),
    'daftar kasus menampilkan puskesmas, catatan, kelengkapan VAR, serta audit created_by dan verified_by'
  );
  tk.run(`{ const ck = document.getElementById('cariKasus'); ck.value = 'Luka di betis'; ck.dispatchEvent(new Event('input', { bubbles: true })); }`);
  await tick(20);
  ok(tk.w.document.getElementById('casesList').textContent.includes('KAS-FULL-1'), 'pencarian kasus dapat mencari lewat catatan/puskesmas');
  tk.run(`{ const ck = document.getElementById('cariKasus'); ck.value = ''; ck.dispatchEvent(new Event('input', { bubbles: true })); }`);

  // UC-006 E-2: pilih tahap yang sudah diberikan ditolak dengan pesan jelas
  dbFull.jadwal_var = dbFull.kasus_gigitan[0].jadwal;
  tk.w.document.querySelector('[data-action="mark-injection"][data-id="kf1"]').click();
  await tick(60);
  ok(Boolean(tk.w.document.getElementById('m_tahap')), 'modal Catat suntikan menampilkan pilihan tahap suntikan');
  tk.run(`document.getElementById('m_tahap').value = 'jf1';`);
  tk.w.document.getElementById('m_ok').click();
  await tick(30);
  ok(/sudah tercatat sebelumnya/.test(tk.toast()) && Boolean(tk.w.document.getElementById('m_ok')), 'memilih tahap yang sudah diberikan menampilkan pesan E-2 dan menjaga modal terbuka');
  tk.w.document.getElementById('m_cancel').click();
  await tick(20);

  // UC-006 A-1 & A-2: kasus tanpa jadwal tetap bisa mencatat suntikan pertama
  logFull.length = 0;
  tk.w.document.querySelector('[data-action="mark-injection"][data-id="kf2"]').click();
  await tick(60);
  ok(tk.w.document.getElementById('m_tahap').value === 'awal', 'kasus tanpa jadwal menawarkan pilihan Suntikan pertama (awal)');
  tk.w.document.getElementById('m_ok').click();
  await tick(90);
  const insAwal = logFull.find(l => l.table === 'jadwal_var' && l.op === 'insert');
  ok(
    insAwal && insAwal.payload.tahap === 1 && insAwal.payload.status_suntikan === 'diberikan' && /Jadwal suntikan lanjutan belum tersusun/.test(tk.toast()),
    'UC-006 A-1/A-2 mencatat suntikan pertama ke jadwal_var dan mengarahkan penyusunan lanjutan'
  );

  // Halaman Jadwal: tampilkan dicatat_oleh + catatan suntikan, dan cek E-1 pada tombol hitung
  await tk.go('administrator', adminFull, 'jadwal');
  await tick(40);
  const jTxt = tk.w.document.getElementById('scheduleList').textContent;
  ok(jTxt.includes('oleh Bidan Rina') && jTxt.includes('Lengan kiri'), 'halaman Jadwal menampilkan dicatat_oleh (nama) dan catatan suntikan');
  tk.w.document.getElementById('toggleScheduleForm').click();
  tk.run(`document.getElementById('js_tgl1').value = '';`);
  tk.w.document.getElementById('js_hitung').click();
  ok(/belum tercatat/.test(tk.toast()), 'tombol Hitung Ulang saat tanggal suntikan pertama kosong memberi peringatan UC-005 E-1');

  // Pengaturan menampilkan updated_at & updated_by
  await tk.go('administrator', adminFull, 'pengaturan');
  await tick(40);
  ok(/Diperbarui:.*oleh Admin NTT/.test(tk.w.document.getElementById('view').textContent), 'Pengaturan menampilkan updated_at dan updated_by');

  // Pengguna & Wilayah: UC-002 (Tambah akun + cekEmail + Hapus + koordinat wilayah opsional)
  await tk.go('administrator', adminFull, 'pengguna');
  await tick(40);
  ok(
    Boolean(tk.w.document.querySelector('[data-ua="user-add"]')) &&
      Boolean(tk.w.document.querySelector('[data-ua="user-del"][data-id="u-p1"]')) &&
      !tk.w.document.querySelector('[data-ua="user-del"][data-id="u-admin"]'),
    'halaman Pengguna memiliki tombol Tambah akun dan Hapus (bukan diri sendiri)'
  );
  tk.w.document.querySelector('[data-ua="user-add"]').click();
  await tick(20);
  tk.run(`
    document.getElementById('mf_nama').value = 'Duplikat';
    document.getElementById('mf_email').value = 'rina@ntt.id';
    document.getElementById('mf_password').value = 'rahasia123';
  `);
  tk.w.document.getElementById('mf_ok').click();
  ok(/sudah dipakai/.test(tk.toast()) && Boolean(tk.w.document.getElementById('mf_ok')), 'cekEmail menolak email duplikat saat menambah akun');
  tk.w.document.getElementById('mf_cancel').click();
  await tick(20);
  logFull.length = 0;
  tk.w.document.querySelector('[data-ua="user-del"][data-id="u-p1"]').click();
  await tick(20);
  tk.w.document.getElementById('mc_ok').click();
  await tick(90);
  ok(logFull.some(l => l.table === 'profil_pengguna' && l.op === 'delete'), 'konfirmasi Hapus menghapus profil dari profil_pengguna');

  // Peta Sebaran dengan circleMarker wilayah (UC-008) & Laporan Ekspor Detail Kasus
  tk.run(`
    window.__circles = [];
    L.circleMarker = (ll, opts) => {
      const m = { ll, opts, addTo() { window.__circles.push(m); return m; }, bindPopup() { return m; }, on(ev, fn) { m._click = fn; return m; } };
      return m;
    };
  `);
  await tk.go('administrator', adminFull, 'peta');
  await tick(40);
  ok(tk.w.__circles.length === 1 && tk.w.__circles[0].ll[0] === -10.1718, 'Peta menggambar penanda wilayah (circleMarker) walau kasus belum berkoordinat GPS');
  tk.w.__circles[0]._click();
  await tick(20);
  ok(/Kasus terbaru di Kota Kupang/.test(tk.w.document.getElementById('view').textContent), 'klik circleMarker wilayah di peta memfilter daftar kasus terbaru wilayah');

  await tk.go('administrator', adminFull, 'laporan');
  await tick(40);
  let detailCsv = '';
  tk.w.URL.createObjectURL = (b) => { tk._blob = b; return 'blob:detail'; };
  tk.w.URL.revokeObjectURL = () => {};
  tk.w.HTMLAnchorElement.prototype.click = () => {};
  const btnDetailCsv = tk.w.document.getElementById('exportCasesCsv');
  ok(Boolean(btnDetailCsv) && /Rekap hewan penggigit/.test(tk.w.document.getElementById('view').textContent), 'Laporan menampilkan ringkasan hewan/sumber dan tombol Ekspor Detail Kasus CSV');
  btnDetailCsv.click();
  detailCsv = tk._blob ? await new Promise(r => { const fr = new tk.w.FileReader(); fr.onload = () => r(String(fr.result || '')); fr.readAsText(tk._blob); }) : '';
  ok(detailCsv.includes('Kode kasus,Tanggal gigitan') && detailCsv.includes('KAS-FULL-1') && detailCsv.includes('PKM Oesapa'), 'Ekspor Detail Kasus CSV mengekspor rincian kasus lengkap');

  // Lapor Gigitan warga dengan Nama korban opsional (Class Diagram KasusGigitan.Nama pelapor + Nama korban) & tombol Kembali ke Beranda
  tk.run("state.user=null; state.role=null; state.page='report-public'; render();");
  await tick(40);
  const btnHomeLapor = Array.from(tk.w.document.querySelectorAll('.page-head [data-action="public-home"]')).find(b => /Kembali ke Beranda/i.test(b.textContent));
  ok(Boolean(btnHomeLapor), 'halaman Lapor Gigitan menampilkan tombol Kembali ke Beranda');
  btnHomeLapor.click();
  await tick(30);
  ok(Boolean(tk.w.document.querySelector('.public-hero')), 'klik tombol Kembali ke Beranda di Lapor Gigitan kembali ke halaman utama');
  tk.run("state.page='report-public'; render();");
  await tick(40);
  let rpcArgs = null;
  dbFull.rpc = async (n, a) => { rpcArgs = { n, a }; return { data: 'KAS-BARU-99', error: null }; };
  tk.run(`
    document.getElementById('r_nama').value = 'Ibu Maria';
    document.getElementById('r_korban').value = 'Adik Niko';
    document.getElementById('r_kontak').value = '0812345678';
    document.getElementById('r_lokasi').value = 'Lasiana';
    document.getElementById('r_tgl').value = '${iso(-1)}';
  `);
  tk.w.document.getElementById('publicReportForm').dispatchEvent(new tk.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(60);
  ok(rpcArgs && rpcArgs.a.p_nama === 'Adik Niko' && String(rpcArgs.a.p_catatan).includes('Pelapor: Ibu Maria'), 'form warga meneruskan Nama korban (opsional) dan menyimpan Nama pelapor ke catatan');

  console.log('== PERBAIKAN BUG: VALIDASI KOORDINAT, PRESERVASI JADWAL, CSV ALIAS, RESET SESI, CSS');
  const dbBug = {
    wilayah: [{ id: 'w1', nama: 'Kota Kupang' }],
    puskesmas: [{ id: 'p1', nama: 'PKM', wilayah_id: 'w1' }],
    pengaturan: [
      { kode: 'jadwal_var_2', nilai_angka: 3 },
      { kode: 'jadwal_var_3', nilai_angka: 7 }
    ],
    kasus_gigitan: [
      mkRow('kb1', 'KAS-PRESERVE', 'aktif', {
        tanggal_suntikan_pertama: iso(-2),
        jadwal: [{ id: 'jb1', kasus_id: 'kb1', tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: iso(-2), status_suntikan: 'diberikan', tanggal_realisasi: iso(-2), dicatat_oleh: 'u-p1', catatan: 'Dosis 1 OK' }]
      }),
      mkRow('kb2', 'KAS-UNSCHED', 'aktif', { tanggal_suntikan_pertama: null, jadwal: [] })
    ]
  };
  const logBug = [];
  const tb = await boot({ demo: false, db: dbBug, log: logBug });
  await tb.go('administrator', admin, 'jadwal');
  await tick(40);
  const trUnsched = [...tb.w.document.querySelectorAll('#scheduleList tbody tr')].find(r => r.textContent.includes('KAS-UNSCHED'));
  ok(Boolean(trUnsched && trUnsched.querySelector('[data-action="mark-injection"]')), 'halaman Jadwal menampilkan tombol Catat suntikan untuk kasus aktif yang belum berjadwal');
  const btnUbahKb1 = [...tb.w.document.querySelectorAll('#scheduleList tbody tr')].find(r => r.textContent.includes('KAS-PRESERVE')).querySelector('[data-jadwal-edit]');
  btnUbahKb1.click();
  await tick(20);
  logBug.length = 0;
  tb.w.document.getElementById('scheduleForm').dispatchEvent(new tb.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(15);
  tb.w.document.getElementById('mc_ok').click();
  await tick(90);
  const insPreserved = logBug.find(l => l.table === 'jadwal_var' && l.op === 'insert');
  ok(
    insPreserved &&
      insPreserved.payload.length === 3 &&
      insPreserved.payload[0].status_suntikan === 'diberikan' &&
      insPreserved.payload[0].dicatat_oleh === 'u-p1' &&
      insPreserved.payload[0].catatan === 'Dosis 1 OK' &&
      insPreserved.payload[1].status_suntikan === 'belum',
    'susun ulang jadwal di halaman Jadwal tetap mempertahankan status diberikan, dicatat_oleh, dan catatan tahap 1'
  );
  tb.run(`window.__aliasCsv = parseJadwalCsv("kode,tahap,tgl,status\\nKAS-UNSCHED,1,${iso(-1)},sudah diberikan", state.casesCache, 3, 7);`);
  ok(tb.w.__aliasCsv.items.length === 1 && tb.w.__aliasCsv.items[0].stages[0].status_suntikan === 'diberikan', 'parseJadwalCsv menerima alias status "sudah diberikan"');

  tb.w.document.getElementById('toggleUploadJadwal').click();
  tb.run(`
    const f = new File(["kode_kasus,tanggal_suntikan_pertama\\nKAS-PRESERVE,${iso(-1)}"], "timpa.csv", { type: "text/csv" });
    const inp = document.getElementById('js_csv');
    Object.defineProperty(inp, 'files', { value: [f], configurable: true });
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  `);
  await tick(50);
  logBug.length = 0;
  tb.w.document.getElementById('uploadJadwalForm').dispatchEvent(new tb.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(20);
  const adaKonfirmCsv = Boolean(tb.w.document.getElementById('mc_ok'));
  if (adaKonfirmCsv) {
    tb.w.document.dispatchEvent(new tb.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick(20);
  }
  const batalEsc = !tb.w.document.getElementById('mc_ok') && !logBug.some(l => l.table === 'jadwal_var' && l.op === 'insert');
  tb.w.document.getElementById('uploadJadwalForm').dispatchEvent(new tb.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(20);
  if (tb.w.document.getElementById('mc_ok')) tb.w.document.getElementById('mc_ok').click();
  await tick(90);
  ok(adaKonfirmCsv && batalEsc && logBug.some(l => l.table === 'jadwal_var' && l.op === 'insert'), 'unggah CSV menimpa jadwal meminta konfirmasi (#mc_ok), batal via Escape, dan lanjut simpan saat dikonfirmasi');

  tb.w.document.querySelector('#sidebarNav [data-page="peta"]').click();
  await tick(40);
  const leg = tb.w.document.querySelector('.map-legend');
  ok(Boolean(leg && /Lingkaran wilayah/.test(leg.textContent) && /Pin lokasi/.test(leg.textContent)), 'Peta Sebaran menampilkan legenda lingkaran wilayah dan pin lokasi');

  await tb.go('administrator', admin, 'kasus');
  await tick(30);
  const btnDelKb1 = tb.w.document.querySelector('#casesList [data-action="delete-case"]');
  if (btnDelKb1) btnDelKb1.click();
  await tick(20);
  const adaModalDel = Boolean(tb.w.document.getElementById('mc_ok'));
  if (tb.w.document.getElementById('mc_cancel')) tb.w.document.getElementById('mc_cancel').click();
  await tick(20);
  ok(adaModalDel && !tb.w.document.getElementById('mc_ok'), 'Hapus kasus menggunakan modal konfirmasi (#mc_ok / #mc_cancel) bukan dialog browser');

  tb.w.document.getElementById('toggleCaseForm').click();
  tb.run(`
    document.getElementById('f_nama').value = 'Uji Koordinat';
    document.getElementById('f_kontak').value = '0812345';
    document.getElementById('f_lokasi').value = 'Kupang';
    document.getElementById('f_tgl').value = '${iso(-1)}';
    document.getElementById('f_lat').value = '-95';
    document.getElementById('f_lng').value = '123.6';
  `);
  logBug.length = 0;
  tb.w.document.getElementById('caseForm').dispatchEvent(new tb.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(40);
  ok(/Koordinat tidak valid/.test(tb.toast()) && !logBug.some(l => l.table === 'kasus_gigitan' && l.op === 'insert'), 'saveCase menolak koordinat latitude di luar rentang -90..90');

  tb.run("state.filters = { peta: { dari: '2026-01-01', sampai: '', wilayah: 'Sikka' } }; state.tampilDitolak = true; state.caseSourceFilter = 'warga';");
  tb.w.document.querySelector('[data-action="logout"]').click();
  await tick(30);
  tb.run("window.__afterOut = { filters: Object.keys(state.filters).length, dt: state.tampilDitolak, sf: state.caseSourceFilter, mc: state._memCache };");
  ok(tb.w.__afterOut.filters === 0 && !tb.w.__afterOut.dt && tb.w.__afterOut.sf === 'semua' && tb.w.__afterOut.mc === null, 'logout mereset seluruh filter sesi dan cache agar tidak bocor ke akun berikutnya');

  const tdDemo = await boot({ demo: true });
  await tdDemo.go('administrator', { id: 'demo-user', nama: 'Admin Demo', name: 'Admin Demo', role: 'administrator' }, 'kasus');
  tdDemo.run(`
    demoSettingsInit().find(r => r.kode === 'jadwal_2').nilai_angka = 5;
    demoSettingsInit().find(r => r.kode === 'jadwal_3').nilai_angka = 14;
  `);
  tdDemo.w.document.getElementById('toggleCaseForm').click();
  tdDemo.run(`
    document.getElementById('f_nama').value = 'Demo Pengaturan VAR';
    document.getElementById('f_kontak').value = '08123456';
    document.getElementById('f_lokasi').value = 'Oesapa';
    document.getElementById('f_tgl').value = '${iso(-5)}';
    document.getElementById('f_tgl1').value = '${iso(-5)}';
  `);
  tdDemo.w.document.getElementById('caseForm').dispatchEvent(new tdDemo.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(40);
  tdDemo.run("window.__demoSched = demoData.jadwal.filter(j => j.kode_kasus === demoData.kasus[0].kode_kasus).map(j => j.tanggal);");
  ok(tdDemo.w.__demoSched.length === 3 && tdDemo.w.__demoSched[1] === iso(0) && tdDemo.w.__demoSched[2] === iso(9), 'demoBuildSchedule membaca jarak hari VAR dari Pengaturan demo');
  tdDemo.run("state.user=null; state.role=null; state.page='report-public'; render();");
  await tick(40);
  tdDemo.run(`
    document.getElementById('r_nama').value = 'Warga Demo Lat';
    document.getElementById('r_kontak').value = '081234567';
    document.getElementById('r_lokasi').value = 'Lasiana';
    document.getElementById('r_tgl').value = '${iso(-1)}';
    document.getElementById('r_lat').value = '';
    document.getElementById('r_lng').value = '';
  `);
  tdDemo.w.document.getElementById('publicReportForm').dispatchEvent(new tdDemo.w.Event('submit', { cancelable: true, bubbles: true }));
  await tick(40);
  tdDemo.run("window.__demoPub = { lat: demoData.kasus[0].lat, lng: demoData.kasus[0].lng };");
  ok(tdDemo.w.__demoPub.lat === null && tdDemo.w.__demoPub.lng === null, 'submitPublicReport demo menyimpan lat/lng null bila dikosongkan');

  const cssBug = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
  ok(/\.modal \{[^}]*max-height:90vh; overflow-y:auto/.test(cssBug) && /\.upload-box \{[^}]*minmax\(0,1fr\)/.test(cssBug) && /\.case-card \{[^}]*minmax\(0,1fr\)/.test(cssBug), 'styles.css memperbaiki scroll modal dan pencegahan overflow horisontal pada upload-box dan case-card');
  ok(adaBtnEqualJadwal && /\.page-head > \.btn-row \{[^}]*flex:none/.test(cssBug) && /\.btn-row\.btn-equal \{[^}]*grid-auto-flow:column/.test(cssBug) && /\.btn-row\.btn-equal \{[^}]*align-items:stretch/.test(cssBug), 'tombol header Jadwal Suntikan memakai grid sejajar dengan lebar dan tinggi seragam (.btn-equal)');

  ok(t.errors.length === 0 && tLogin.errors.length === 0 && tj.errors.length === 0 && tk.errors.length === 0 && tb.errors.length === 0 && tdDemo.errors.length === 0, 'tanpa error JS (' + t.errors.concat(tLogin.errors, tj.errors, tk.errors, tb.errors, tdDemo.errors).join('|') + ')');
  selesai();
})();
