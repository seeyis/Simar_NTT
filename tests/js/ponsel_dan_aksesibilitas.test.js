// Tampilan ponsel (kartu, tabel kecil) dan aksesibilitas (label, landmark, fokus, kontras warna).
// Pemeriksaan tata letak sungguhan (lebar halaman) butuh browser nyata: lihat tests/visual/.
const fs = require('fs');
const path = require('path');
const { ok, tick, iso, boot, selesai, appDir } = require('./helpers');

const css = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');

// ---- kontras WCAG
const lum = (h) => { h = h.replace('#', ''); const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const kontras = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const v = (nama) => (css.match(new RegExp('--' + nama + ':\\s*(#[0-9a-fA-F]{6})')) || [])[1];

const admin = { id: 'u-admin', nama: 'Admin', name: 'Admin', role: 'administrator' };
const petugas = { id: 'u-p', nama: 'Petugas', name: 'Petugas', role: 'petugas', puskesmas_id: 'p1' };
const kolomTanpaLabel = (doc) => [...doc.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(e =>
  !(e.id && doc.querySelector(`label[for="${e.id}"]`)) && !e.closest('label') && !e.getAttribute('aria-label')).map(e => e.id || e.name || e.tagName);

(async () => {
  console.log('== AKSESIBILITAS: label, th, landmark');
  const t = await boot({ demo: true });
  const doc = t.w.document;
  const publik = async (halaman) => { t.run(`state.user=null; state.role=null; state.page='${halaman}'; render();`); await tick(80); };
  for (const h of ['home', 'report-public', 'check-public', 'login']) {
    await publik(h);
    const salah = kolomTanpaLabel(doc);
    ok(salah.length === 0, `halaman publik "${h}": semua kolom punya label terhubung` + (salah.length ? ' — tanpa label: ' + salah.join(',') : ''));
  }
  await publik('report-public');
  ok(doc.querySelector('.public-main[role="main"]'), 'halaman publik punya landmark role="main"');
  await publik('report-public');
  const lblNama = doc.querySelector('label[for="r_nama"]');
  ok(lblNama && lblNama.textContent.includes('Nama pelapor'), 'label "Nama pelapor" terhubung ke #r_nama (klik label memfokuskan kolom)');

  for (const h of ['dashboard', 'kasus', 'terlambat', 'peta', 'laporan', 'pengguna', 'pengaturan']) {
    await t.go('administrator', admin, h);
    if (h === 'kasus') { t.run("document.getElementById('toggleCaseForm') && document.getElementById('toggleCaseForm').click();"); await tick(60); }
    const salah = kolomTanpaLabel(doc);
    ok(salah.length === 0, `halaman "${h}": semua kolom punya label terhubung` + (salah.length ? ' — tanpa label: ' + salah.join(',') : ''));
    const thTanpaScope = [...doc.querySelectorAll('thead th')].filter(x => x.getAttribute('scope') !== 'col').length;
    if (doc.querySelector('thead th')) ok(thTanpaScope === 0, `halaman "${h}": semua th di thead ber-scope="col"`);
  }
  await t.go('administrator', admin, 'dashboard');
  ok(doc.querySelectorAll('nav[aria-label]').length === 1 && doc.querySelector('main') && doc.querySelector('header') && doc.querySelector('aside'), 'kerangka aplikasi: satu <nav> berlabel, <main>, <header>, <aside>');
  ok(doc.querySelector('nav[aria-label="Menu utama"] button[aria-current="page"]').textContent.includes('Dashboard'), 'menu aktif ditandai aria-current="page"');
  ok(doc.querySelector('a.skip-link[href="#view"]') && doc.getElementById('view').getAttribute('tabindex') === '-1', 'ada tautan "Lewati ke konten" yang menuju #view');
  ok(/id="toast"[^>]*role="status"[^>]*aria-live="polite"/.test(indexHtml), 'toast adalah live region (role="status", aria-live="polite")');

  console.log('== KARTU PONSEL (daftar kasus dan pasien terlambat)');
  t.run(`
    demoData.kasus.length = 0; demoData.jadwal.length = 0;
    const _t = todayISO();
    const mk = (id, kode, nama, kontak, status, extra = {}) => Object.assign({ id, kode_kasus: kode, nama_pasien: nama, kontak, wilayah: 'Kota Kupang', lokasi_kejadian: 'Jl. Uji', tanggal_gigitan: addDaysISO(_t, -9), tanggal_suntikan_pertama: addDaysISO(_t, -9), status, status_laporan: status === 'ditolak' ? 'ditolak' : (status === 'menunggu_verifikasi' ? 'menunggu_verifikasi' : 'terverifikasi') }, extra);
    demoData.kasus.push(
      mk('1', 'KAS-K-NOMOR', 'Pasien Nomor', '0812-3456-789', 'aktif'),
      mk('2', 'KAS-K-SAMAR', 'Pasien Samar', '0813••••9090', 'aktif'),
      mk('3', 'KAS-K-XSS', '<img src=x onerror=alert(1)>', '0821 1111 2222', 'menunggu_verifikasi', { sumber_laporan: 'warga' }),
      mk('4', 'KAS-K-TOLAK', 'Pasien Ditolak', '0855 000 111', 'ditolak', { sumber_laporan: 'warga', alasan_penolakan: 'Duplikat laporan' }));
    demoData.jadwal.push({ kode_kasus: 'KAS-K-NOMOR', tahap: 'Suntikan pertama', tanggal: addDaysISO(_t, -9), status: 'diberikan' },
                         { kode_kasus: 'KAS-K-NOMOR', tahap: 'Suntikan berikutnya 1', tanggal: addDaysISO(_t, -4), status: 'belum' },
                         { kode_kasus: 'KAS-K-SAMAR', tahap: 'Suntikan berikutnya 1', tanggal: addDaysISO(_t, -3), status: 'belum' });`);
  await t.go('petugas', petugas, 'kasus');
  const kartu = [...doc.querySelectorAll('.case-card')];
  const baris = [...doc.querySelectorAll('.cases-table tbody tr')];
  ok(kartu.length === 3 && baris.length === 3, 'jumlah kartu sama dengan jumlah baris tabel (3; laporan ditolak disembunyikan)');
  const tombol = (el) => [...el.querySelectorAll('button')].map(b => b.textContent.trim()).join('|');
  ok(kartu.every((k, i) => tombol(k) === tombol(baris[i])), 'tiap kartu memuat tombol aksi yang sama dengan barisnya: ' + kartu.map(tombol).join(' / '));
  ok(kartu[0].querySelector('a[href="tel:0812-3456-789"]') === null && kartu[0].querySelector('a[href="tel:08123456789"]'), 'kontak berupa nomor menjadi tautan panggilan (tel:08123456789)');
  ok(!kartu[1].querySelector('a[href^="tel:"]') && kartu[1].textContent.includes('0813••••9090'), 'kontak tersamar tidak dijadikan tautan');
  ok(!doc.querySelector('.case-card img') && kartu[2].textContent.includes('<img src=x onerror=alert(1)>'), 'nama berisi HTML ditampilkan sebagai teks di kartu (tidak ada elemen <img>)');
  t.run("state.tampilDitolak = true; renderApp();"); await tick(80);
  const kartuDitolak = [...doc.querySelectorAll('.case-card')].find(k => k.textContent.includes('KAS-K-TOLAK'));
  ok(kartuDitolak && kartuDitolak.textContent.includes('Duplikat laporan') && tombol(kartuDitolak) === 'Buka kembali', 'kartu laporan ditolak menampilkan alasan dan tombol "Buka kembali"');
  t.run("state.tampilDitolak = false;");

  await t.go('petugas', petugas, 'terlambat');
  const kartuLate = [...doc.querySelectorAll('.case-card')], barisLate = [...doc.querySelectorAll('.cases-table tbody tr')];
  ok(kartuLate.length === barisLate.length && kartuLate.length === 2, 'Pasien Terlambat: kartu sama dengan baris (2)');
  ok(kartuLate.some(k => k.querySelector('a[href="tel:08123456789"]')) && kartuLate.some(k => k.textContent.includes('Suntikan berikutnya')), 'kartu terlambat: nomor bisa ditelepon dan menyebut suntikan yang terlewat');
  ok(!!doc.querySelector('.cases-table a[href="tel:08123456789"]'), 'tabel desktop juga memakai tautan panggilan');

  console.log('== TABEL KECIL');
  await t.go('administrator', admin, 'laporan');
  const tabel = [...doc.querySelectorAll('table')];
  ok(tabel.length > 0 && tabel.every(x => (x.querySelectorAll('thead th').length <= 5) === x.classList.contains('tabel-ringkas')), 'tabel dengan ≤ 5 kolom bertanda tabel-ringkas; lainnya tidak');
  await t.go('administrator', admin, 'pengguna');
  ok([...doc.querySelectorAll('table')].some(x => x.querySelectorAll('thead th').length > 5 && !x.classList.contains('tabel-ringkas')), 'tabel lebar (> 5 kolom) tetap boleh digeser ke samping');

  console.log('== CSS (statis)');
  const media700 = css.slice(css.indexOf('@media (max-width: 700px)'));
  ok(/\.cases-cards\s*\{\s*display:none;/.test(css) && /\.cases-table\s*\{\s*display:none;/.test(css) && /\.cases-cards\s*\{\s*display:grid/.test(css), 'kartu tersembunyi di desktop, tabel kasus tersembunyi di ponsel');
  ok(/\.grid-4, \.grid-3, \.grid-2, \.form-grid \{ grid-template-columns:minmax\(0,1fr\)/.test(css), 'grid satu kolom di ponsel memakai minmax(0,1fr) (tidak melebar mengikuti tabel)');
  ok(/\.shell \{ grid-template-columns:minmax\(0,1fr\)/.test(css) && /\.public-wrap \{[^}]*grid-template-columns:minmax\(0,1fr\)/.test(css), 'kerangka aplikasi dan halaman publik memakai minmax(0,1fr)');
  ok(!/grid-template-columns:\s*1fr\s*[;}]/.test(css), 'tidak ada lagi grid-template-columns: 1fr polos');
  ok(/:focus-visible[^{]*\{[^}]*outline:\s*3px/.test(css.replace(/\n/g, ' ')), 'ada indikator fokus papan ketik (outline 3px)');
  ok(!/outline:\s*none;\s*\}\s*\ninput:focus/.test(css) && !/select[^{]*\{[^}]*outline:\s*none/.test(css), 'kolom isian tidak lagi menghilangkan outline fokus');
  ok(/\.btn,\s*\.nav button\s*\{\s*min-height:44px/.test(media700), 'tombol dan menu di ponsel setinggi minimal 44px');

  console.log('== KONTRAS WARNA (WCAG AA)');
  const cek = (nama, depan, latar, min) => { const r = kontras(depan, latar); ok(r >= min, `${nama}: ${r.toFixed(2)}:1 (minimal ${min}:1)`); };
  cek('teks redup di kartu putih', v('muted'), v('surface'), 4.5);
  cek('teks redup di latar halaman', v('muted'), v('bg'), 4.5);
  cek('teks redup di latar lembut', v('muted'), v('surface-soft'), 4.5);
  cek('lencana Menunggu (kuning)', v('warning'), v('warning-soft'), 4.5);
  cek('lencana Terlambat (merah)', v('danger'), v('danger-soft'), 4.5);
  cek('lencana Selesai/Sukses (hijau)', v('success'), v('success-soft'), 4.5);
  cek('teks putih pada tombol primer', '#ffffff', v('primary'), 4.5);
  cek('teks primer gelap pada latar lembut', v('primary-dark'), v('primary-soft'), 4.5);
  const batas = (css.match(/input, select, textarea \{[^}]*border:1px solid (#[0-9a-fA-F]{6})/) || [])[1];
  ok(batas, 'batas kolom isian terbaca dari CSS: ' + batas);
  if (batas) cek('batas kolom isian terhadap putih (komponen UI)', batas, '#ffffff', 3);
  ok(t.errors.length === 0, 'tanpa error JS (' + t.errors.join('|') + ')');
  selesai();
})();
