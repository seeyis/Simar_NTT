// Pemeriksaan tampilan di browser sungguhan (opsional). Membuka mode demo di layar desktop (1366px) dan ponsel (390px),
// memotret halaman, dan memeriksa: halaman tidak melebar ke samping, semua kolom isian punya label, tanpa galat JS.
//
// Pemakaian:   CHROME_PATH="/path/ke/chrome" npm run test:visual
//   (Windows PowerShell:  $env:CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"; npm run test:visual)
// Hasil gambar ada di tests/visual/hasil/. Butuh internet agar peta (Leaflet) termuat; tanpa itu pesan "peta belum dapat
// ditampilkan" muncul dan pemeriksaan lain tetap berjalan.
const http = require('http'), fs = require('fs'), path = require('path');
const puppeteer = require('puppeteer-core');

const raiz = process.env.SIMAR_DIR || path.resolve(__dirname, '..', '..');
const chrome = process.env.CHROME_PATH;
if (!chrome) { console.error('Atur CHROME_PATH ke Chrome/Chromium/Edge di komputer Anda. Contoh: CHROME_PATH=/usr/bin/google-chrome npm run test:visual'); process.exit(2); }
const keluar = path.join(__dirname, 'hasil'); fs.mkdirSync(keluar, { recursive: true });

const tipe = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((q, r) => {
  const u = q.url.split('?')[0]; const f = path.join(raiz, u === '/' ? 'index.html' : u);
  if (!f.startsWith(raiz)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, d) => {
    if (e) { r.writeHead(404); return r.end(); }
    // Paksa DEMO_MODE: true di memori agar pemeriksaan visual tetap berjalan meski config.js terhubung ke Supabase.
    const body = u === '/config.js'
      ? Buffer.from(d.toString('utf8').replace(/DEMO_MODE\s*:\s*false/g, 'DEMO_MODE: true'), 'utf8')
      : d;
    r.writeHead(200, { 'Content-Type': tipe[path.extname(f)] || 'application/octet-stream' });
    r.end(body);
  });
}).listen(0);

const ukur = () => {
  const tanpaLabel = [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(e =>
    !(e.id && document.querySelector('label[for="' + e.id + '"]')) && !e.closest('label') && !e.getAttribute('aria-label')).map(e => e.id || e.tagName);
  const bocor = [...document.querySelectorAll('.table-wrap')].filter(w => w.offsetParent !== null && w.scrollWidth > w.clientWidth + 1)
    .map(w => (w.closest('.card') && w.closest('.card').querySelector('h3') ? w.closest('.card').querySelector('h3').textContent : 'tabel') + ' (' + w.querySelectorAll('thead th').length + ' kolom)');
  const samping = document.getElementById('sidebarNav'), h1 = document.querySelector('h1');
  const banner = document.querySelector('.alert-darurat');
  return {
    lebarDokumen: document.documentElement.scrollWidth, tanpaLabel, tabelDigeser: bocor,
    menuTerbukaBawaan: !!(samping && samping.offsetParent !== null),            // sidebar tampil tanpa diminta
    adaTombolMenu: !!document.getElementById('menuToggle') && document.getElementById('menuToggle').offsetParent !== null,
    judulY: h1 ? Math.round(h1.getBoundingClientRect().top) : null,             // jarak judul halaman dari atas layar
    adaBannerTampil: !!(banner && banner.offsetParent !== null),
    lebarNamaHeaderPublik: document.querySelector('.public-nav .brand-text') ? Math.round(document.querySelector('.public-nav .brand-text').getBoundingClientRect().width) : null
  };
};

(async () => {
  await new Promise(r => server.on('listening', r));
  const url = 'http://localhost:' + server.address().port + '/';
  const browser = await puppeteer.launch({ executablePath: chrome, headless: process.env.CHROME_HEADLESS || 'new', args: ['--no-sandbox'] });
  const masalah = [], info = [];
  const langkah = [
    ['01_beranda', "setPage('home')"], ['02_lapor', "setPage('report-public')"], ['04_cek_jadwal', null], ['03_login', "setPage('login')"],
    ['05_dashboard', null], ['06_kasus', "setPage('kasus')"], ['07_peta', "setPage('peta')"], ['08_laporan', "setPage('laporan')"],
    ['09_pengguna', "setPage('pengguna')"], ['10_pengaturan', "setPage('pengaturan')"],
    ['12_klaster', "state.user={id:'d',nama:'Dinas',name:'Dinas',role:'dinas'}; state.role='dinas'; setPage('klaster')"],
    ['13_terlambat', "state.user={id:'p',nama:'Petugas',name:'Petugas',role:'petugas'}; state.role='petugas'; setPage('terlambat')"]
  ];
  for (const [nama, vp] of [['desktop', { width: 1366, height: 850 }], ['ponsel', { width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 }]]) {
    const p = await browser.newPage(); await p.setViewport(vp);
    const galat = []; p.on('pageerror', e => galat.push(e.message));
    await p.goto(url, { waitUntil: 'networkidle2' });
    const tunggu = (ms) => new Promise(r => setTimeout(r, ms));
    for (const [kode, js] of langkah) {
      if (kode === '04_cek_jadwal') { await p.evaluate("setPage('check-public')"); await tunggu(300); await p.type('#c_kode', 'KAS-260930-A1'); await p.click('#checkForm button[type=submit]'); }
      else if (kode === '05_dashboard') { await p.evaluate("setPage('login')"); await tunggu(300); await p.click('[data-action="demo-login"][data-role="administrator"]'); }
      else await p.evaluate(js);
      await tunggu(600);
      await p.screenshot({ path: path.join(keluar, `${nama}_${kode}.png`), fullPage: true });
      const h = await p.evaluate(ukur);
      if (nama === 'ponsel' && h.lebarDokumen > vp.width + 1) masalah.push(`${nama}/${kode}: halaman melebar ${h.lebarDokumen}px (layar ${vp.width}px)`);
      if (nama === 'ponsel' && h.menuTerbukaBawaan) masalah.push(`${nama}/${kode}: menu sidebar terbuka di ponsel (seharusnya terlipat)`);
      if (nama === 'ponsel' && kode >= '05' && !h.adaTombolMenu) masalah.push(`${nama}/${kode}: tombol menu tidak tampil di ponsel`);
      if (nama === 'ponsel' && kode >= '05' && h.judulY > 300) masalah.push(`${nama}/${kode}: judul halaman terlalu jauh dari atas (${h.judulY}px); menu memakan tempat`);
      if (nama === 'desktop' && kode >= '05' && h.adaTombolMenu) masalah.push(`${nama}/${kode}: tombol menu tampil di desktop (seharusnya tersembunyi)`);
      if (nama === 'ponsel' && h.lebarNamaHeaderPublik !== null && h.lebarNamaHeaderPublik < 150) masalah.push(`${nama}/${kode}: nama aplikasi di header publik terjepit (${h.lebarNamaHeaderPublik}px)`);
      if (['01_beranda', '02_lapor'].includes(kode) && !h.adaBannerTampil) masalah.push(`${nama}/${kode}: banner pertolongan pertama tidak tampil`);
      if (h.tanpaLabel.length) masalah.push(`${nama}/${kode}: kolom tanpa label: ${h.tanpaLabel.join(', ')}`);
      if (h.tabelDigeser.length) info.push(`${nama}/${kode}: tabel yang harus digeser ke samping: ${h.tabelDigeser.join('; ')}`);
    }
    if (nama === 'ponsel') {                               // menu harus terlihat walau halaman sedang digulir
      await p.evaluate("state.user={id:'a',nama:'Admin',name:'Admin',role:'administrator'}; state.role='administrator'; setPage('dashboard')"); await tunggu(600);
      await p.evaluate('window.scrollTo(0, 700)'); await tunggu(200);
      await p.click('#menuToggle'); await tunggu(300);
      const rc = await p.evaluate(() => { const e = document.getElementById('sidebarNav'), r = e.getBoundingClientRect(); return { tampil: e.offsetParent !== null || getComputedStyle(e).position === 'fixed', atas: Math.round(r.top), tinggi: Math.round(r.height), layar: window.innerHeight }; });
      await p.screenshot({ path: path.join(keluar, 'ponsel_menu_terbuka_saat_digulir.png') });
      if (!rc.tampil || rc.atas < 0 || rc.atas >= rc.layar || rc.tinggi < 100) masalah.push(`ponsel: menu terbuka tidak terlihat saat halaman digulir (atas=${rc.atas}px, tinggi=${rc.tinggi}px, layar=${rc.layar}px)`);
    }
    if (galat.length) masalah.push(`${nama}: galat JS: ${galat.join(' | ')}`);
    await p.close();
  }
  await browser.close(); server.close();
  console.log(`Gambar disimpan di ${keluar}`);
  if (info.length) console.log('\nInfo (bukan kegagalan):\n  ' + info.join('\n  '));
  if (masalah.length) { console.log('\nMASALAH:\n  ' + masalah.join('\n  ')); process.exit(1); }
  console.log('\nPemeriksaan tampilan LULUS'); process.exit(0);
})().catch(e => { console.error('GAGAL menjalankan pemeriksaan:', e.message); process.exit(2); });
