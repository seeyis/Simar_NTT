// Banner pertolongan pertama di halaman publik (bawaan dan dapat diganti lewat config.js) dan menu ponsel yang bisa dilipat.
const fs = require('fs');
const path = require('path');
const { ok, tick, boot, selesai, appDir } = require('./helpers');

const css = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
const configJs = fs.readFileSync(path.join(appDir, 'config.js'), 'utf8');
const lum = (h) => { h = h.replace('#', ''); const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const kontras = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const admin = { id: 'u-admin', nama: 'Admin', name: 'Admin', role: 'administrator' };

(async () => {
  console.log('== BANNER PERTOLONGAN PERTAMA (teks bawaan)');
  const t = await boot({ demo: true });
  const doc = t.w.document;
  const publik = async (halaman) => { t.run(`state.user=null; state.role=null; state.page='${halaman}'; render();`); await tick(100); };
  await publik('home');
  let b = doc.querySelector('.alert-darurat');
  ok(b && /Digigit hewan\? Jangan tunggu/.test(b.textContent), 'beranda menampilkan banner "Digigit hewan? Jangan tunggu."');
  ok(b && b.querySelectorAll('li').length === 3 && /sabun dan air mengalir selama sekitar 15 menit/.test(b.textContent), 'tiga langkah, termasuk cuci luka dengan sabun dan air mengalir sekitar 15 menit');
  ok(/Segera datang ke puskesmas/.test(b.textContent) && /Vaksin Anti Rabies/.test(b.textContent) && /walau lukanya tampak kecil/.test(b.textContent), 'langkah 2: segera ke puskesmas untuk VAR, walau luka kecil / hewan tampak sehat');
  ok(/tidak menggantikan kunjungan ke puskesmas/.test(b.textContent), 'langkah 3: laporan di situs tidak menggantikan kunjungan ke puskesmas');
  ok(b.getAttribute('role') === 'region' && b.getAttribute('aria-label'), 'banner punya role="region" dan aria-label');
  ok(!b.querySelector('a[href^="tel:"]'), 'tanpa KONTAK_DARURAT, tidak ada nomor telepon yang dikarang');
  ok(doc.querySelector('.public-main').firstElementChild !== b && doc.querySelector('.public-main').children[1] === b, 'banner tepat di bawah header, sebelum bagian hero');
  await publik('report-public');
  ok(doc.querySelector('.alert-darurat') && doc.querySelector('.alert-darurat').compareDocumentPosition(doc.getElementById('publicReportForm')) & 4, 'form Lapor Gigitan: banner tampil di atas formulir');
  await publik('check-public');
  ok(!doc.querySelector('.alert-darurat'), 'Cek Jadwal tidak diberi banner (halaman sudah memuat arahan ke puskesmas)');
  await t.go('administrator', admin, 'dashboard');
  ok(!doc.querySelector('.alert-darurat'), 'halaman petugas/administrator tidak menampilkan banner');
  await publik('report-public');
  const isi = (id, v) => { doc.getElementById(id).value = v; };
  isi('r_nama', 'Budi'); isi('r_kontak', '0812345678'); isi('r_lokasi', 'Jl. Uji');
  const d = new Date(); d.setDate(d.getDate() - 1); isi('r_tgl', `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  doc.getElementById('publicReportForm').dispatchEvent(new t.w.Event('submit', { cancelable: true, bubbles: true })); await tick(120);
  const kode = doc.getElementById('kodeKasus');
  const banner2 = doc.querySelector('.alert-darurat');
  ok(kode && banner2 && (kode.compareDocumentPosition(banner2) & 4), 'layar "Laporan terkirim": kode tampil dulu, banner pertolongan pertama di bawahnya');

  console.log('== BANNER DIGANTI LEWAT config.js');
  const t2 = await boot({ demo: true, config: {
    PESAN_DARURAT: { judul: 'Pedoman Dinkes <b>NTT</b>', langkah: ['Langkah A <img src=x onerror=alert(1)>', 'Langkah B'] },
    KONTAK_DARURAT: { label: 'Puskesmas Oesapa', telepon: '0380-123456' } } });
  t2.run("state.page='home'; render();"); await tick(100);
  const d2 = t2.w.document, b2 = d2.querySelector('.alert-darurat');
  ok(b2 && b2.querySelectorAll('li').length === 2 && /Langkah B/.test(b2.textContent) && !/Cuci luka/.test(b2.textContent), 'teks dari config.js menggantikan teks bawaan');
  ok(!b2.querySelector('img') && !b2.querySelector('h2 b') && b2.textContent.includes('<b>NTT</b>') && b2.textContent.includes('<img src=x onerror=alert(1)>'), 'teks dari config.js ditampilkan sebagai teks biasa (HTML di-escape)');
  const tel = b2.querySelector('a[href="tel:0380123456"]');
  ok(tel && /Puskesmas Oesapa/.test(b2.textContent) && tel.textContent === '0380-123456', 'KONTAK_DARURAT tampil sebagai tautan panggilan');
  const t3 = await boot({ demo: true, config: { PESAN_DARURAT: { judul: '', langkah: [] } } });
  t3.run("state.page='home'; render();"); await tick(100);
  ok(t3.w.document.querySelectorAll('.alert-darurat li').length === 3 && /Digigit hewan/.test(t3.w.document.querySelector('.alert-darurat h2').textContent), 'config kosong (judul/langkah tidak diisi) kembali ke teks bawaan');
  ok(/\/\/ PESAN_DARURAT:/.test(configJs) && /\/\/ KONTAK_DARURAT:/.test(configJs) && /Dinas Kesehatan/.test(configJs), 'config.js memuat contoh (dikomentari) dan peringatan agar sesuai pedoman Dinas Kesehatan');
  ok(t.errors.length === 0 && t2.errors.length === 0 && t3.errors.length === 0, 'tanpa error JS');

  console.log('== MENU PONSEL YANG BISA DILIPAT');
  await t.go('administrator', admin, 'dashboard');
  const tombol = doc.getElementById('menuToggle'), samping = doc.getElementById('sidebarNav');
  ok(tombol && samping && tombol.getAttribute('aria-controls') === 'sidebarNav' && tombol.getAttribute('aria-expanded') === 'false', 'tombol menu ada, mengontrol #sidebarNav, aria-expanded="false" saat tertutup');
  ok(!samping.classList.contains('terbuka'), 'menu tertutup secara bawaan');
  tombol.click();
  ok(samping.classList.contains('terbuka') && tombol.getAttribute('aria-expanded') === 'true' && tombol.getAttribute('aria-label') === 'Tutup menu', 'klik membuka menu: kelas terbuka, aria-expanded="true", label "Tutup menu"');
  tombol.click();
  ok(!samping.classList.contains('terbuka') && tombol.getAttribute('aria-expanded') === 'false', 'klik lagi menutup menu');
  tombol.click();
  ok(/^\d+(\.\d+)?px$/.test(samping.style.top) && /calc\(100vh - /.test(samping.style.maxHeight), 'saat dibuka, panel ditempel di bawah topbar (top dan max-height diatur)');
  doc.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  ok(!samping.classList.contains('terbuka') && tombol.getAttribute('aria-expanded') === 'false', 'tombol Escape menutup menu');
  tombol.click();
  doc.querySelector('#view').click();
  ok(!samping.classList.contains('terbuka') && tombol.getAttribute('aria-expanded') === 'false', 'ketuk di luar panel menu menutup menu ponsel');
  tombol.click();
  doc.querySelector('#sidebarNav [data-page="kasus"]').click(); await tick(100);
  ok(doc.getElementById('menuToggle').getAttribute('aria-expanded') === 'false' && !doc.getElementById('sidebarNav').classList.contains('terbuka') && /Kasus Gigitan/.test(doc.getElementById('view').textContent), 'memilih menu pindah halaman dan menutup menu kembali');
  ok(doc.querySelector('.topbar .top-left #menuToggle'), 'tombol menu berada di topbar');
  const sebelum = t.w.__gulir;
  doc.querySelector('#sidebarNav [data-page="peta"]').click(); await tick(100);
  ok(t.w.__gulir > sebelum, 'pindah halaman lewat menu menggulir kembali ke atas');
  const sebelum2 = t.w.__gulir;
  doc.querySelector('[data-action="refresh"]') && doc.querySelector('[data-action="refresh"]').click(); await tick(100);
  ok(t.w.__gulir === sebelum2, 'menyegarkan halaman yang sama tidak menggulir ke atas');

  console.log('== CSS (statis)');
  ok(/\.menu-toggle \{ display:none;/.test(css), 'tombol menu tersembunyi di desktop');
  const m1040 = css.slice(css.lastIndexOf('@media (max-width: 1040px) {\n  .menu-toggle'));
  ok(/\.menu-toggle \{ display:inline-flex; \}/.test(m1040) && /\.sidebar \{ display:none; \}/.test(m1040) && /\.sidebar\.terbuka \{ display:block;/.test(m1040), 'di ≤ 1040px: tombol tampil, sidebar tersembunyi kecuali berkelas terbuka');
  ok(/\.menu-toggle \{[^}]*width:44px; height:44px/.test(css), 'tombol menu 44×44px (target sentuh)');
  ok(/\.sidebar\.terbuka \{[^}]*position:fixed[^}]*overflow:auto/.test(css), 'menu terbuka berupa panel fixed yang bisa digulir, bukan blok di awal halaman');
  const zTop = Number((css.match(/\.topbar\s*\{[^}]*z-index:\s*(\d+)/) || [])[1] || 0);
  const zMenu = Number((m1040.match(/\.sidebar\.terbuka\s*\{[^}]*z-index:\s*(\d+)/) || [])[1] || 0);
  ok(/#map\s*\{[^}]*position:relative;[^}]*z-index:0;[^}]*isolation:isolate/.test(css) && zMenu > zTop, `peta terisolasi (z-index:0) di bawah topbar (${zTop}) dan menu ponsel terbuka (${zMenu})`);
  ok(/#view,\s*#caseFormWrap,\s*#scheduleFormWrap,\s*#uploadJadwalWrap\s*\{\s*scroll-margin-top:\s*86px/.test(css), 'form & konten punya scroll-margin-top agar tidak tertutup topbar');
  const r1 = kontras('#7f1d1d', '#fee2e2'), r2 = kontras('#b91c1c', '#fee2e2');
  ok(r1 >= 4.5 && r2 >= 4.5, `kontras banner: isi ${r1.toFixed(2)}:1, judul/tautan ${r2.toFixed(2)}:1 (minimal 4,5:1)`);
  selesai();
})();
