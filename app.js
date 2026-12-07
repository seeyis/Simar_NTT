/*
  SIMAR-NTT — prototype aligned to SKPL-SIMAR-01.
  Demo mode lets the UI run immediately. Set DEMO_MODE=false and fill Supabase config
  when the database is ready.
*/
const CONFIG = window.SIMAR_CONFIG || { DEMO_MODE: true, SUPABASE_URL: '', SUPABASE_KEY: '' };
let supabaseClient = null;

const demoUser = {
  id: 'demo-user',
  email: 'admin@simar-ntt.local',
  role: 'administrator',
  name: 'Administrator Demo',
  wilayah: 'Kota Kupang'
};

const demoData = {
  wilayah: [
    { id: 'w1', nama: 'Kota Kupang' },
    { id: 'w2', nama: 'Kabupaten Kupang' },
    { id: 'w3', nama: 'TTS' },
    { id: 'w4', nama: 'Sikka' },
    { id: 'w5', nama: 'Flores Timur' }
  ],
  puskesmas: [
    { id: 'p1', nama: 'Puskesmas Oesapa', wilayah_id: 'w1' },
    { id: 'p2', nama: 'Puskesmas Baumata', wilayah_id: 'w2' },
    { id: 'p3', nama: 'Puskesmas Soe', wilayah_id: 'w3' }
  ],
  kasus: [
    { id:'k1', kode_kasus:'KAS-260930-A1', nama_pasien:'Andi L.', kontak:'0812••••1122', wilayah_id:'w1', wilayah:'Kota Kupang', lokasi_kejadian:'Kelurahan Oesapa', tanggal_gigitan:'2026-09-28', tanggal_suntikan_pertama:'2026-09-29', status:'aktif', status_laporan:'terverifikasi', lat:-10.148, lng:123.608 },
    { id:'k2', kode_kasus:'KAS-260929-B4', nama_pasien:'Bunga S.', kontak:'0813••••2300', wilayah_id:'w2', wilayah:'Kabupaten Kupang', lokasi_kejadian:'Baumata', tanggal_gigitan:'2026-09-27', tanggal_suntikan_pertama:'2026-09-27', status:'aktif', status_laporan:'terverifikasi', lat:-10.169, lng:123.684 },
    { id:'k3', kode_kasus:'KAS-260926-C7', nama_pasien:'Citra D.', kontak:'0821••••4455', wilayah_id:'w4', wilayah:'Sikka', lokasi_kejadian:'Maumere', tanggal_gigitan:'2026-09-20', tanggal_suntikan_pertama:'2026-09-20', status:'terlambat', status_laporan:'terverifikasi', lat:-8.619, lng:122.212 },
    { id:'k4', kode_kasus:'KAS-260918-D2', nama_pasien:'Dion P.', kontak:'0852••••7821', wilayah_id:'w5', wilayah:'Flores Timur', lokasi_kejadian:'Larantuka', tanggal_gigitan:'2026-09-18', tanggal_suntikan_pertama:'2026-09-18', status:'selesai', status_laporan:'terverifikasi', lat:-8.345, lng:123.387 },
    { id:'k5', kode_kasus:'KAS-261022-W5', nama_pasien:'Maria T.', kontak:'0813••••9090', wilayah_id:'w1', wilayah:'Kota Kupang', lokasi_kejadian:'Kelurahan Liliba', tanggal_gigitan:'2026-10-22', tanggal_suntikan_pertama:null, jenis_hewan:'Anjing', status:'menunggu_verifikasi', status_laporan:'menunggu_verifikasi', sumber_laporan:'warga', lat:-10.152, lng:123.602 }
  ],
  jadwal: [
    { kode_kasus:'KAS-260930-A1', tahap:'Suntikan berikutnya', tanggal:'2026-10-06', status:'belum' },
    { kode_kasus:'KAS-260929-B4', tahap:'Suntikan berikutnya', tanggal:'2026-10-02', status:'terlambat' },
    { kode_kasus:'KAS-260926-C7', tahap:'Suntikan berikutnya', tanggal:'2026-09-30', status:'terlambat' }
  ],
  pengaturan: [
    { kode:'jadwal_1', nama:'Parameter Jadwal 1', nilai:'0 hari', catatan:'Contoh prototipe; sesuaikan dengan parameter resmi instansi/dosen.' },
    { kode:'jadwal_2', nama:'Parameter Jadwal 2', nilai:'3 hari', catatan:'Contoh prototipe; sesuaikan dengan parameter resmi instansi/dosen.' },
    { kode:'jadwal_3', nama:'Parameter Jadwal 3', nilai:'7 hari', catatan:'Contoh prototipe; sesuaikan dengan parameter resmi instansi/dosen.' },
    { kode:'ambang_klaster', nama:'Ambang klaster', nilai:'5 kasus', catatan:'Nilai contoh untuk simulasi.' }
  ]
};

let state = {
  user: null,
  page: 'home',
  map: null,
  role: null,
  wilayah: [],
  puskesmas: []
};

const app = document.getElementById('app');
const toast = document.getElementById('toast');

function notify(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(notify._timer);
  notify._timer = setTimeout(() => { toast.hidden = true; }, 3300);
}

// Status koneksi hanya memberi informasi; tidak menganggap data tersimpan saat offline.
function updateConnectionStatus(online = navigator.onLine) {
  const el = document.getElementById('connectionStatus');
  if (!el) return;
  el.hidden = !!online;
  el.textContent = online ? '' : 'Koneksi internet terputus. Perubahan belum tentu tersimpan; periksa koneksi sebelum mengirim ulang.';
  el.setAttribute('data-state', online ? 'online' : 'offline');
}
window.addEventListener('offline', () => updateConnectionStatus(false));
window.addEventListener('online', () => {
  updateConnectionStatus(true);
  notify('Koneksi internet kembali. Segarkan data sebelum melanjutkan.');
});

function escapeHtml(value='') {
  return String(value)
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#039;');
}

function isValidISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const [y, m, d] = String(value).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value + (value.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(d.getTime())) return escapeHtml(String(value));
  return d.toLocaleDateString('id-ID', { day:'2-digit', month:'short', year:'numeric' });
}

function fmtDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return fmtDate(value);
  return d.toLocaleString('id-ID', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}

const NTT_CENTER = [-9.6, 123.7];
const NTT_BOUNDS = { latMin: -12.0, latMax: -7.0, lngMin: 118.0, lngMax: 126.5 };

function isInNttBounds(lat, lng) {
  const la = Number(lat), ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln)
    && la >= NTT_BOUNDS.latMin && la <= NTT_BOUNDS.latMax
    && ln >= NTT_BOUNDS.lngMin && ln <= NTT_BOUNDS.lngMax;
}

function jarakKm(la1, ln1, la2, ln2) {
  const rad = Math.PI / 180;
  const dLat = (la2 - la1) * rad;
  const dLng = (ln2 - ln1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function nearestWilayahOption(la, ln, wilEl) {
  if (!wilEl || !wilEl.options) return null;
  const wilRows = CONFIG.DEMO_MODE ? demoData.wilayah : (state.wilayah || []);
  let best = null;
  for (const opt of [...wilEl.options]) {
    if (!opt.value) continue;
    const nama = opt.textContent.trim();
    const ll = koordinatWilayah(nama, wilRows);
    if (!ll) continue;
    const km = jarakKm(la, ln, ll[0], ll[1]);
    if (!best || km < best.km) best = { value: opt.value, nama, km };
  }
  return best;
}

const KOORDINAT_WILAYAH_NTT = {
  'kota kupang': [-10.1718, 123.6075],
  'kabupaten kupang': [-10.0725, 123.8617],
  'timor tengah selatan': [-9.8667, 124.2833],
  'tts': [-9.8667, 124.2833],
  'timor tengah utara': [-9.4472, 124.4781],
  'ttu': [-9.4472, 124.4781],
  'belu': [-9.1069, 124.8925],
  'malaka': [-9.5667, 124.9000],
  'alor': [-8.2167, 124.5333],
  'lembata': [-8.3700, 123.4300],
  'flores timur': [-8.3447, 122.9817],
  'sikka': [-8.6194, 122.2122],
  'ende': [-8.8432, 121.6623],
  'nagekeo': [-8.7500, 121.3000],
  'ngada': [-8.7833, 120.9667],
  'manggarai': [-8.6167, 120.4667],
  'manggarai timur': [-8.6500, 120.7500],
  'manggarai barat': [-8.4833, 119.8833],
  'sumba timur': [-9.6500, 120.2667],
  'sumba tengah': [-9.6333, 119.6167],
  'sumba barat': [-9.6333, 119.4167],
  'sumba barat daya': [-9.4167, 119.2333],
  'rote ndao': [-10.7333, 123.1167],
  'sabu raijua': [-10.5167, 121.8500]
};

// Perkiraan radius geografis (meter) tiap kabupaten/kota di NTT agar lingkaran wilayah mengikuti ukuran wilayah sebenarnya saat peta di-zoom in/out.
const RADIUS_WILAYAH_NTT = {
  'kota kupang': 7500,
  'kabupaten kupang': 22000,
  'timor tengah selatan': 22000,
  'tts': 22000,
  'timor tengah utara': 20000,
  'ttu': 20000,
  'belu': 15000,
  'malaka': 14000,
  'alor': 20000,
  'lembata': 15000,
  'flores timur': 18000,
  'sikka': 17000,
  'ende': 18000,
  'nagekeo': 16000,
  'ngada': 17000,
  'manggarai': 17000,
  'manggarai timur': 20000,
  'manggarai barat': 20000,
  'sumba timur': 26000,
  'sumba tengah': 18000,
  'sumba barat': 12000,
  'sumba barat daya': 16000,
  'rote ndao': 15000,
  'sabu raijua': 10000
};

function radiusWilayahMeter(nama) {
  const norm = String(nama || '').trim().toLowerCase();
  if (RADIUS_WILAYAH_NTT[norm]) return RADIUS_WILAYAH_NTT[norm];
  return norm.startsWith('kota ') ? 7500 : 16000;
}

function koordinatWilayah(nama, wilRows = []) {
  const norm = String(nama || '').trim().toLowerCase();
  const row = (wilRows || []).find(w => String(w.nama || '').trim().toLowerCase() === norm);
  if (row && row.latitude != null && row.longitude != null && Number.isFinite(Number(row.latitude)) && Number.isFinite(Number(row.longitude))) {
    return [Number(row.latitude), Number(row.longitude)];
  }
  return KOORDINAT_WILAYAH_NTT[norm] || null;
}

function resolveUserName(userId, fallback = '') {
  if (!userId) return fallback || '—';
  if (state.user && String(state.user.id) === String(userId)) return state.user.name || state.user.nama || fallback || 'Petugas';
  const mem = state._memCache?.entries || {};
  const list = state.usersCache?.users || mem.userNames || mem.users?.users || (CONFIG.DEMO_MODE ? demoUsersInit() : []);
  const found = (list || []).find(u => String(u.id) === String(userId));
  return found?.nama || found?.email || fallback || 'Petugas';
}

function ensureUserNamesLoaded(onReady) {
  if (CONFIG.DEMO_MODE || state.role !== 'administrator' || !supabaseClient) return;
  const mem = getMemCache();
  if (Object.prototype.hasOwnProperty.call(mem.entries, 'userNames') || (mem.entries.users && mem.entries.users.users)) return;
  const token = _appRenderToken;
  fetchDeduped('userNames', async () => {
    const r = await supabaseClient.from('profil_pengguna').select('id,nama,email').order('nama');
    if (r.error) return [];
    mem.entries.userNames = r.data || [];
    return mem.entries.userNames;
  }).then(() => {
    if (token === _appRenderToken && getMemCache() === mem && !hasOpenInputUi() && typeof onReady === 'function') onReady();
  }).catch(() => {});
}

function roleLabel(role) {
  return ({administrator:'Administrator', petugas:'Petugas Puskesmas', dinas:'Dinas', warga:'Warga'})[role] || role;
}

function badgeStatus(status) {
  const map = {
    aktif: ['Aktif','success'],
    terlambat: ['Terlambat','danger'],
    selesai: ['Selesai','info'],
    belum: ['Belum','neutral'],
    diberikan: ['Sudah diberikan','success'],
    terverifikasi: ['Terverifikasi','success'],
    menunggu_verifikasi: ['Menunggu verifikasi','warn'],
    ditolak: ['Ditolak','danger']
  };
  const [label, cls] = map[status] || [status || '—','neutral'];
  return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

function setPage(page) {
  state.page = page;
  render();
  window.scrollTo(0, 0);                         // halaman baru selalu dimulai dari atas
}

function publicHeader() {
  const repActive = state.page === 'report-public' || state.page === 'report-done';
  const cekActive = state.page === 'check-public';
  return `<div class="public-nav">
    <button type="button" class="brand brand-link" data-action="public-home" aria-label="SIMAR-NTT Beranda">
      <div class="brand-mark">＋</div>
      <div class="brand-text">SIMAR-NTT<small>Pemantauan Vaksinasi Anti Rabies</small></div>
    </button>
    <div class="btn-row">
      <button class="btn small${repActive ? ' is-active' : ''}"${repActive ? ' aria-current="page"' : ''} data-action="public-report">Lapor Gigitan</button>
      <button class="btn small${cekActive ? ' is-active' : ''}"${cekActive ? ' aria-current="page"' : ''} data-action="public-check">Cek Jadwal Suntikan</button>
      <button class="btn small primary" data-action="login">Masuk Petugas</button>
    </div>
  </div>`;
}

function renderPublicHome() {
  app.innerHTML = `<div class="public-wrap">
    <div class="public-main">
      ${publicHeader()}
      ${bannerDarurat()}
      <section class="card public-hero">
        <div>
          <div class="eyebrow">SIMAR-NTT</div>
          <h1>Pemantauan kasus gigitan dan jadwal VAR dalam satu sistem.</h1>
          <p>Warga dapat melaporkan gigitan dan mengecek jadwal suntikan dengan kode kasus. Petugas puskesmas dan dinas memantau kasus, pasien yang terlambat suntik, sebaran kasus, dan laporan.</p>
          <div class="btn-row" style="margin-top:18px">
            <button class="btn primary" data-action="public-report">Lapor Gigitan</button>
            <button class="btn" data-action="public-check">Cek Jadwal Suntikan</button>
          </div>
          <p class="help" style="margin-top:14px">${CONFIG.DEMO_MODE ? 'Mode demo: semua data di sini hanyalah contoh. Penggunaan data pasien nyata memerlukan izin dan pengamanan yang sesuai.' : 'Data pasien bersifat pribadi dan hanya dapat dilihat petugas kesehatan yang berwenang.'}</p>
        </div>
        <ol class="langkah-warga" aria-label="Cara kerja untuk warga">
          <li><b>Laporkan gigitan</b><span>Isi formulir tanpa login. Anda mendapat kode kasus; simpan kode itu.</span></li>
          <li><b>Petugas memeriksa</b><span>Petugas puskesmas memeriksa laporan. Jadwal suntikan tersedia setelah itu.</span></li>
          <li><b>Cek jadwal</b><span>Masukkan kode kasus untuk melihat tanggal suntikan berikutnya.</span></li>
        </ol>
      </section>
    </div>
  </div>`;
  document.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', handleAction));
}

function renderLogin() {
  app.innerHTML = `<div class="login-wrap">
    <div class="card login-grid">
      <div class="login-hero">
        <div class="brand"><div class="brand-mark">＋</div><div class="brand-text">SIMAR-NTT<small style="color:#ccfbf1">Sistem Informasi Pemantauan Vaksinasi Anti Rabies</small></div></div>
        <h1>Dashboard pemantauan yang sederhana.</h1>
        <p>Login dibatasi untuk Administrator, Petugas Puskesmas, dan Dinas. Warga menggunakan layanan publik tanpa login.</p>
        <div class="hero-points">
          <div class="hero-point"><span>✓</span><div><b>Kasus</b><br><small>Catat dan pantau data gigitan.</small></div></div>
          <div class="hero-point"><span>✓</span><div><b>Jadwal VAR</b><br><small>Kelola jadwal berbasis parameter sistem.</small></div></div>
          <div class="hero-point"><span>✓</span><div><b>Peta & Klaster</b><br><small>Lihat sebaran dan wilayah yang melewati ambang.</small></div></div>
        </div>
      </div>
      <div class="login-form">
        <div class="eyebrow">Akses internal</div>
        <h2>Masuk ke SIMAR-NTT</h2>
        <p>Gunakan email dan kata sandi akun Supabase.</p>
        <form id="loginForm" class="grid">
          <div class="field"><label>Email</label><input id="email" type="email" required placeholder="nama@instansi.id" /></div>
          <div class="field"><label>Kata sandi</label><input id="password" type="password" required placeholder="••••••••" /></div>
          <button class="btn primary" type="submit">Masuk</button>
        </form>${CONFIG.DEMO_MODE ? `
        <div class="card pad" style="margin-top:16px;background:#f8fafc;box-shadow:none">
          <b style="font-size:12px">Mode demo aktif</b>
          <p style="font-size:12px;color:var(--muted);margin:6px 0 10px">Agar kamu bisa melihat website tanpa membuat database dulu, gunakan akun demo.</p>
          <div class="btn-row">
            <button class="btn small" data-action="demo-login" data-role="administrator">Demo Admin</button>
            <button class="btn small" data-action="demo-login" data-role="petugas">Demo Petugas</button>
            <button class="btn small" data-action="demo-login" data-role="dinas">Demo Dinas</button>
          </div>
        </div>` : ''}
        <button class="btn ghost small" style="margin-top:12px" data-action="public-home">← Kembali ke halaman warga</button>
      </div>
    </div>
  </div>`;

  document.getElementById('loginForm').addEventListener('submit', loginSubmit);
  document.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', handleAction));
}

async function loginSubmit(event) {
  event.preventDefault();
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  if (CONFIG.DEMO_MODE) {
    notify('Mode demo aktif. Gunakan tombol akun demo.');
    return;
  }
  const btn = event.currentTarget.querySelector('button[type="submit"]');
  if (btn && btn.disabled) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Masuk…'; }
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) return notify(error.message);
    resetUserSessionState({ keepPage: true });
    try {
      await hydrateUser(data.user);
    } catch (hydrateErr) {
      if (supabaseClient?.auth?.signOut) await supabaseClient.auth.signOut().catch(() => {});
      throw hydrateErr;
    }
    setPage('dashboard');
  } catch (err) {
    notify(err.message || 'Gagal memuat profil pengguna.');
  } finally {
    if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = 'Masuk'; }
  }
}

function shellSidebar() {
  const common = [
    ['dashboard','▦','Dashboard'],
    ['kasus','▤','Kasus Gigitan'],
    ['terlambat','!','Pasien Terlambat'],
    ['peta','⌖','Peta Sebaran']
  ];
  if (state.role === 'dinas') {
    common.splice(1, 1); // Dinas mostly reads monitoring data.
  }
  let links = common;
  if (state.role === 'administrator') links = [['dashboard','▦','Dashboard'], ['kasus','▤','Kasus Gigitan'], ['jadwal','◷','Jadwal Suntikan'], ['terlambat','!','Pasien Terlambat'], ['peta','⌖','Peta Sebaran'], ['klaster','△','Peringatan Klaster'], ['laporan','▥','Laporan'], ['pengguna','◉','Pengguna & Wilayah'], ['pengaturan','⚙','Pengaturan']];
  if (state.role === 'petugas') links = [['dashboard','▦','Dashboard'], ['kasus','▤','Kasus Gigitan'], ['jadwal','◷','Jadwal Suntikan'], ['terlambat','!','Pasien Terlambat'], ['peta','⌖','Peta Sebaran']];
  if (state.role === 'dinas') links = [['dashboard','▦','Dashboard'], ['terlambat','!','Pasien Terlambat'], ['peta','⌖','Peta Sebaran'], ['klaster','△','Peringatan Klaster'], ['laporan','▥','Laporan']];
  return `<aside class="sidebar" id="sidebarNav">
    <div class="nav-title">Menu</div>
    <nav class="nav" aria-label="Menu utama">${links.map(([key,icon,label]) => `<button class="${state.page===key?'active':''}" data-page="${key}"${state.page===key?' aria-current="page"':''}><span>${icon}</span>${label}</button>`).join('')}</nav>
    <div class="sidebar-footer">SIMAR-NTT<br><span>Pemantauan vaksinasi anti rabies</span></div>
  </aside>`;
}

function topbar() {
  const lokasiAkun = state.user?.puskesmas || state.user?.wilayah || '';
  return `<header class="topbar">
    <div class="top-left"><button class="menu-toggle" type="button" id="menuToggle" aria-label="Buka menu" aria-expanded="false" aria-controls="sidebarNav">☰</button>
    <div class="brand"><div class="brand-mark">＋</div><div class="brand-text">SIMAR-NTT<small>Monitoring Anti Rabies NTT</small></div></div></div>
    <div class="top-actions">
      ${CONFIG.DEMO_MODE ? '<span class="badge warn">Mode Demo</span>' : ''}
      <div class="user-chip"><div class="user-dot">${escapeHtml((state.user?.name || 'U').slice(0,1).toUpperCase())}</div><div><b style="font-size:12px">${escapeHtml(state.user?.name || 'Pengguna')}</b><div style="font-size:10px;color:var(--muted)">${escapeHtml(roleLabel(state.role))}${lokasiAkun ? ' · ' + escapeHtml(lokasiAkun) : ''}</div></div></div>
      <button class="btn small" data-action="logout">Keluar</button>
    </div>
  </header>`;
}

let _appRenderToken = 0;

function destroyCoordPicker(key) {
  if (!state._coordPickers) return;
  const keys = key ? [key] : Object.keys(state._coordPickers);
  keys.forEach(k => {
    const p = state._coordPickers[k];
    if (p && p.map) { try { p.map.remove(); } catch (err) { /* abaikan */ } }
    delete state._coordPickers[k];
  });
}

function coordPickerHtml(prefix) {
  return `<div class="field full coord-picker" id="${prefix}_picker">
    <div class="btn-row coord-tools">
      <button class="btn small" type="button" id="${prefix}_gps">⌖ Gunakan Lokasi Saat Ini</button>
      <button class="btn small" type="button" id="${prefix}_map_toggle" aria-expanded="false">Pilih Titik di Peta</button>
      <button class="btn small ghost" type="button" id="${prefix}_clear" hidden>Hapus koordinat</button>
    </div>
    <div class="notice coord-warn" id="${prefix}_warn" hidden></div>
    <div class="coord-map-box" id="${prefix}_map_box" hidden>
      <p class="help" style="margin:0 0 8px">Ketuk peta untuk menandai titik kejadian, atau geser pin untuk menyesuaikan.</p>
      <div class="coord-map-canvas" id="${prefix}_map_canvas"></div>
    </div>
  </div>`;
}

function bindCoordPicker({ prefix, latId, lngId, wilayahId }) {
  destroyCoordPicker(prefix);
  const latEl = document.getElementById(latId);
  const lngEl = document.getElementById(lngId);
  const wilEl = document.getElementById(wilayahId);
  const gpsBtn = document.getElementById(`${prefix}_gps`);
  const toggleBtn = document.getElementById(`${prefix}_map_toggle`);
  const clearBtn = document.getElementById(`${prefix}_clear`);
  const warnEl = document.getElementById(`${prefix}_warn`);
  const mapBox = document.getElementById(`${prefix}_map_box`);
  const mapCanvas = document.getElementById(`${prefix}_map_canvas`);
  if (!latEl || !lngEl || !gpsBtn || !toggleBtn || !mapBox || !mapCanvas) return null;

  state._coordPickers = state._coordPickers || {};
  const ctx = { map: null, marker: null, open: false };
  state._coordPickers[prefix] = ctx;

  const getWilayahCenter = () => {
    const selOpt = wilEl && wilEl.selectedOptions && wilEl.selectedOptions[0];
    const nama = selOpt ? selOpt.textContent.trim() : '';
    const wilRows = CONFIG.DEMO_MODE ? demoData.wilayah : (state.wilayah || []);
    return koordinatWilayah(nama, wilRows) || NTT_CENTER;
  };

  const readCoords = () => {
    const laS = latEl.value.trim(), lnS = lngEl.value.trim();
    if (laS === '' || lnS === '') return null;
    const la = Number(laS), ln = Number(lnS);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) return null;
    return [la, ln];
  };

  const syncWarnAndClear = () => {
    const hasAny = latEl.value.trim() !== '' || lngEl.value.trim() !== '';
    if (clearBtn) clearBtn.hidden = !hasAny;
    if (!warnEl) return;
    const pt = readCoords();
    if (!pt) {
      warnEl.hidden = true;
      warnEl.innerHTML = '';
      return;
    }
    if (!isInNttBounds(pt[0], pt[1])) {
      const lupaMinus = pt[0] >= 7 && pt[0] <= 12 && pt[1] >= 118 && pt[1] <= 126.5;
      warnEl.textContent = lupaMinus
        ? `Koordinat (${pt[0]}, ${pt[1]}) berada di luar NTT. Untuk wilayah NTT, latitude biasanya bertanda minus (mis. -${pt[0]}).`
        : `Koordinat (${pt[0]}, ${pt[1]}) berada di luar wilayah NTT (sekitar -12 s.d. -7, 118 s.d. 126.5). Periksa kembali atau pilih titik lewat tombol peta/GPS.`;
      warnEl.hidden = false;
      return;
    }
    if (wilEl && wilEl.value) {
      const selOpt = wilEl.selectedOptions && wilEl.selectedOptions[0];
      const selNama = selOpt ? selOpt.textContent.trim() : '';
      const wilRows = CONFIG.DEMO_MODE ? demoData.wilayah : (state.wilayah || []);
      const selCenter = koordinatWilayah(selNama, wilRows);
      const nearest = nearestWilayahOption(pt[0], pt[1], wilEl);
      if (selCenter && nearest && nearest.value !== wilEl.value) {
        const selKm = jarakKm(pt[0], pt[1], selCenter[0], selCenter[1]);
        if (selKm > 45 && nearest.km < selKm * 0.6) {
          warnEl.innerHTML = `<span>Koordinat ini lebih dekat ke <b>${escapeHtml(nearest.nama)}</b> (~${Math.round(nearest.km)} km) dibanding <b>${escapeHtml(selNama)}</b> (~${Math.round(selKm)} km).</span> <button type="button" class="btn small" data-apply-wil="${escapeHtml(nearest.value)}" style="margin-top:6px">Sesuaikan ke ${escapeHtml(nearest.nama)}</button>`;
          const applyBtn = warnEl.querySelector('[data-apply-wil]');
          if (applyBtn) applyBtn.addEventListener('click', () => {
            wilEl.value = applyBtn.dataset.applyWil;
            syncWarnAndClear();
            notify(`Wilayah disesuaikan ke ${nearest.nama}.`);
          });
          warnEl.hidden = false;
          return;
        }
      }
    }
    warnEl.hidden = true;
    warnEl.innerHTML = '';
  };

  const matchWilayahFromCoords = (la, ln) => {
    if (!wilEl || !isInNttBounds(la, ln)) return null;
    const nearest = nearestWilayahOption(la, ln, wilEl);
    if (nearest && nearest.km <= 120 && wilEl.value !== nearest.value) {
      wilEl.value = nearest.value;
      return nearest.nama;
    }
    return null;
  };

  const setMarker = (la, ln, pan = false) => {
    if (!ctx.map || typeof L === 'undefined') return;
    if (!ctx.marker) {
      ctx.marker = L.marker([la, ln], { draggable: true }).addTo(ctx.map);
      if (ctx.marker && typeof ctx.marker.on === 'function') {
        ctx.marker.on('dragend', () => {
          const p = ctx.marker.getLatLng();
          latEl.value = p.lat.toFixed(6);
          lngEl.value = p.lng.toFixed(6);
          const matched = matchWilayahFromCoords(p.lat, p.lng);
          syncWarnAndClear();
          if (matched) notify(`Wilayah otomatis disesuaikan ke ${matched}.`);
        });
      }
    } else if (typeof ctx.marker.setLatLng === 'function') {
      ctx.marker.setLatLng([la, ln]);
    }
    if (pan && typeof ctx.map.setView === 'function') ctx.map.setView([la, ln], Math.max(ctx.map.getZoom ? ctx.map.getZoom() : 14, 14));
  };

  const setCoords = (la, ln, pan = true, autoWilayah = false) => {
    latEl.value = Number(la).toFixed(6);
    lngEl.value = Number(ln).toFixed(6);
    const matched = autoWilayah ? matchWilayahFromCoords(la, ln) : null;
    syncWarnAndClear();
    setMarker(la, ln, pan);
    return matched;
  };

  const openMap = () => {
    ctx.open = true;
    mapBox.hidden = false;
    toggleBtn.setAttribute('aria-expanded', 'true');
    toggleBtn.textContent = 'Tutup Peta';
    if (typeof L === 'undefined') {
      mapCanvas.innerHTML = '<div class="notice" style="margin:8px">Peta belum dapat dimuat. Periksa koneksi internet atau gunakan tombol Lokasi Saat Ini.</div>';
      return;
    }
    if (!ctx.map) {
      const existing = readCoords();
      const center = existing || getWilayahCenter();
      const zoom = existing ? 15 : (center === NTT_CENTER ? 7 : 11);
      ctx.map = L.map(mapCanvas).setView(center, zoom);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(ctx.map);
      if (existing) setMarker(existing[0], existing[1], false);
      if (typeof ctx.map.on === 'function') {
        ctx.map.on('click', (ev) => {
          if (ev && ev.latlng) {
            const matched = setCoords(ev.latlng.lat, ev.latlng.lng, false, true);
            if (matched) notify(`Wilayah otomatis disesuaikan ke ${matched}.`);
          }
        });
      }
    } else {
      const existing = readCoords();
      if (existing) setMarker(existing[0], existing[1], true);
      if (typeof ctx.map.invalidateSize === 'function') setTimeout(() => ctx.map && ctx.map.invalidateSize(), 60);
    }
    if (ctx.map && typeof ctx.map.invalidateSize === 'function') setTimeout(() => ctx.map && ctx.map.invalidateSize(), 80);
  };

  const closeMap = () => {
    ctx.open = false;
    mapBox.hidden = true;
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.textContent = 'Pilih Titik di Peta';
  };

  toggleBtn.addEventListener('click', () => { if (ctx.open) closeMap(); else openMap(); });
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      latEl.value = '';
      lngEl.value = '';
      if (ctx.marker && ctx.map && typeof ctx.map.removeLayer === 'function') {
        ctx.map.removeLayer(ctx.marker);
        ctx.marker = null;
      }
      syncWarnAndClear();
    });
  }
  gpsBtn.addEventListener('click', () => {
    if (!navigator.geolocation) return notify('Browser ini tidak mendukung pengambilan lokasi GPS. Pilih titik di peta atau isi koordinat manual.');
    const orig = gpsBtn.textContent;
    gpsBtn.disabled = true;
    gpsBtn.textContent = 'Mengambil lokasi…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        gpsBtn.disabled = false;
        gpsBtn.textContent = orig;
        const matched = setCoords(pos.coords.latitude, pos.coords.longitude, true, true);
        notify(matched ? `Koordinat lokasi diisi & wilayah disesuaikan ke ${matched}.` : 'Koordinat lokasi saat ini berhasil diisi.');
      },
      (err) => {
        gpsBtn.disabled = false;
        gpsBtn.textContent = orig;
        if (err && err.code === 1) notify('Izin lokasi ditolak. Aktifkan izin lokasi browser atau gunakan "Pilih Titik di Peta".');
        else notify('Lokasi GPS tidak dapat diperoleh. Coba lagi atau gunakan "Pilih Titik di Peta".');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });

  const onInput = () => {
    syncWarnAndClear();
    const pt = readCoords();
    if (pt && ctx.open) setMarker(pt[0], pt[1], true);
  };
  latEl.addEventListener('input', onInput);
  lngEl.addEventListener('input', onInput);
  if (wilEl) {
    wilEl.addEventListener('change', () => {
      syncWarnAndClear();
      if (ctx.open && ctx.map && !readCoords() && typeof ctx.map.setView === 'function') {
        const c = getWilayahCenter();
        ctx.map.setView(c, c === NTT_CENTER ? 7 : 11);
      }
    });
  }

  ctx.sync = () => {
    syncWarnAndClear();
    if (ctx.open) {
      const pt = readCoords();
      if (pt) setMarker(pt[0], pt[1], true);
      else if (ctx.marker && ctx.map && typeof ctx.map.removeLayer === 'function') {
        ctx.map.removeLayer(ctx.marker);
        ctx.marker = null;
      }
    }
  };
  ctx.close = closeMap;
  syncWarnAndClear();
  return ctx;
}

function resetUserSessionState({ keepPage = false } = {}) {
  destroyCoordPicker();
  if (state.map) { try { state.map.remove(); } catch (err) { /* abaikan */ } state.map = null; }
  state.user = null;
  state.role = null;
  state._memCache = null;
  state.casesCache = null;
  state.usersCache = null;
  state.settingsCache = null;
  state.filters = {};
  state.tampilDitolak = false;
  state.caseSearch = '';
  state.caseSourceFilter = 'semua';
  state.scheduleSearch = '';
  state.scheduleFilter = 'semua';
  state.scheduleWilayah = '';
  state.schedulePuskesmas = '';
  if (!keepPage) state.page = 'home';
}

function validateLatLngPair(latStr, lngStr, label = 'Koordinat') {
  const laRaw = String(latStr ?? '').trim(), lnRaw = String(lngStr ?? '').trim();
  if ((laRaw === '') !== (lnRaw === '')) return 'Isi latitude dan longitude bersamaan, atau kosongkan keduanya.';
  if (laRaw === '') return '';
  const la = Number(laRaw), ln = Number(lnRaw);
  if (!Number.isFinite(la) || la < -90 || la > 90 || !Number.isFinite(ln) || ln < -180 || ln > 180) {
    return `${label} tidak valid (latitude -90..90, longitude -180..180).`;
  }
  return '';
}

function currentUserKey() {
  return `${state.user?.id || ''}:${state.role || ''}`;
}

function getMemCache() {
  const key = currentUserKey();
  if (!state._memCache || state._memCache.key !== key) {
    state._memCache = { key, entries: {}, inflight: {}, rev: {} };
  }
  return state._memCache;
}

function invalidateAppCache(scope) {
  if (!state._memCache) return;
  const mem = state._memCache;
  if (!scope) {
    const keys = new Set([...Object.keys(mem.entries), ...Object.keys(mem.inflight), ...Object.keys(mem.rev)]);
    keys.forEach(k => { mem.rev[k] = (mem.rev[k] || 0) + 1; });
    mem.entries = {};
    mem.inflight = {};
    return;
  }
  mem.rev[scope] = (mem.rev[scope] || 0) + 1;
  delete mem.entries[scope];
  delete mem.inflight[scope];
}

function hasOpenInputUi() {
  if (document.querySelector('.modal-backdrop')) return true;
  for (const id of ['caseFormWrap', 'scheduleFormWrap', 'uploadJadwalWrap']) {
    const el = document.getElementById(id);
    if (el && el.style.display !== 'none') return true;
  }
  const ae = document.activeElement;
  const view = document.getElementById('view');
  return !!(ae && view && view.contains(ae) && ae.matches('input, select, textarea'));
}

function fetchDeduped(key, loader) {
  const mem = getMemCache();
  if (!mem.inflight[key]) {
    const p = Promise.resolve().then(loader).finally(() => {
      if (state._memCache === mem && mem.inflight[key] === p) delete mem.inflight[key];
    });
    mem.inflight[key] = p;
  }
  return mem.inflight[key];
}

async function renderApp() {
  destroyCoordPicker();
  if (state.page !== 'peta' && state.map) {
    try { state.map.remove(); } catch (err) { /* peta lama sudah hilang */ }
    state.map = null;
  }
  const token = ++_appRenderToken;
  const placeholder = CONFIG.DEMO_MODE ? '' : '<div class="card pad"><p class="help" style="margin:0">Memuat data…</p></div>';
  app.innerHTML = `<a class="skip-link" href="#view">Lewati ke konten</a>${topbar()}<div class="shell">${shellSidebar()}<main class="main"><div class="container" id="view" tabindex="-1">${placeholder}</div></main></div>`;
  bindNav();
  bindMenuPonsel();
  try {
    await renderPage();
  } catch (err) {
    if (token !== _appRenderToken) return;
    const view = document.getElementById('view');
    if (view) view.innerHTML = `<div class="card pad"><div class="notice danger">Data belum dapat dimuat: ${escapeHtml(dbMessage(err))}</div></div>`;
  }
  if (token === _appRenderToken) bindNav();
}

function bindNav() {
  document.querySelectorAll('[data-page]').forEach(btn => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', async () => { state.page = btn.dataset.page; window.scrollTo(0, 0); await renderApp(); });
  });
  document.querySelectorAll('[data-action]').forEach(btn => {
    if (btn.dataset.boundAction) return;
    btn.dataset.boundAction = '1';
    btn.addEventListener('click', handleAction);
  });
}

async function handleAction(event) {
  const action = event.currentTarget.dataset.action;
  if (action === 'login') return setPage('login');
  if (action === 'public-home') return setPage('home');
  if (action === 'public-report') return setPage('report-public');
  if (action === 'public-check') return setPage('check-public');
  if (action === 'logout') {
    if (!CONFIG.DEMO_MODE && supabaseClient?.auth?.signOut) {
      try { await supabaseClient.auth.signOut(); } catch (err) { /* tetap keluarkan sesi lokal bila offline */ }
    }
    resetUserSessionState();
    return render();
  }
  if (action === 'demo-login') {
    if (!CONFIG.DEMO_MODE) return notify('Mode demo tidak aktif. Masuk dengan email dan kata sandi akun Supabase.');
    const role = event.currentTarget.dataset.role;
    resetUserSessionState({ keepPage: true });
    state.user = { ...demoUser, role, name: roleLabel(role) + ' Demo' };
    state.role = role;
    state.page = 'dashboard';
    return render();
  }
  if (action === 'save-case') return saveCase(event);
  if (action === 'mark-injection') return markInjection(event);
  if (action === 'edit-case') return openCaseForm(event.currentTarget.dataset.id);
  if (action === 'delete-case') return deleteCase(event);
  if (action === 'reject-case') return rejectCase(event);
  if (action === 'reopen-case') return reopenCase(event);
  if (action === 'refresh') { invalidateAppCache(); return renderApp(); }
}

async function renderPage() {
  const view = document.getElementById('view');
  if (!view) return;
  if (state.page === 'dashboard') return renderDashboard(view);
  if (state.page === 'kasus') return renderCases(view);
  if (state.page === 'jadwal') return renderSchedules(view);
  if (state.page === 'terlambat') return renderLate(view);
  if (state.page === 'peta') return renderMap(view);
  if (state.page === 'klaster') return renderClusters(view);
  if (state.page === 'laporan') return renderReports(view);
  if (state.page === 'pengguna') return renderUsers(view);
  if (state.page === 'pengaturan') return renderSettings(view);
  view.innerHTML = '<div class="empty">Halaman belum tersedia.</div>';
}

function normalizeCase(row) {
  const base = {
    ...row,
    kontak: row.kontak || row.kontak_pasien || '',
    wilayah: typeof row.wilayah === 'object' ? row.wilayah?.nama : row.wilayah,
    puskesmas: typeof row.puskesmas === 'object' ? row.puskesmas?.nama : row.puskesmas,
    lat: row.lat ?? row.latitude,
    lng: row.lng ?? row.longitude
  };
  return { ...base, status_tersimpan: row.status, status: row.status_laporan === 'ditolak' ? 'ditolak' : statusEfektif(base) };
}

/* ===== v7: status "terlambat" dihitung dari jadwal, bukan dari kolom status ===== */
function jadwalKasus(c) {
  if (CONFIG.DEMO_MODE) {
    return demoData.jadwal.filter(j => j.kode_kasus === c.kode_kasus)
      .sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || ''))
      .map((j, idx) => ({ tahap: idx + 1, nama: j.tahap, tanggal: j.tanggal, status: j.status, tanggal_realisasi: j.tanggal_realisasi || null, dicatat_oleh: j.dicatat_oleh || null, catatan: j.catatan || '', updated_at: j.updated_at || null }));
  }
  return [...(c.jadwal || [])]
    .sort((a, b) => (a.tahap || 0) - (b.tahap || 0))
    .map(j => ({ id: j.id, tahap: j.tahap, nama: j.nama_tahap || ('Tahap ' + j.tahap), tanggal: j.tanggal_jadwal, status: j.status_suntikan, tanggal_realisasi: j.tanggal_realisasi || null, dicatat_oleh: j.dicatat_oleh || null, catatan: j.catatan || '', updated_at: j.updated_at || null }));
}

function kelengkapanVarText(c) {
  const rows = jadwalKasus(c);
  if (!rows.length) return 'Jadwal belum disusun';
  const given = rows.filter(r => r.status === 'diberikan').length;
  if (rows.length === 1 && given === 1 && c.status !== 'selesai') return '1 suntikan tercatat · Jadwal lanjutan belum disusun';
  if (given === rows.length) return `Lengkap (${given}/${rows.length} suntikan)`;
  const next = rows.find(r => r.status !== 'diberikan');
  return `${given}/${rows.length} suntikan${next ? ' · Berikutnya: ' + fmtDate(next.tanggal) : ''}`;
}

function auditSummaryText(c) {
  const parts = [];
  if (c.sumber_laporan === 'warga') parts.push('Pelapor: Warga');
  else if (c.created_by) parts.push('Dicatat: ' + resolveUserName(c.created_by));
  if (c.created_at) parts.push('Masuk: ' + fmtDate(c.created_at));
  if (c.verified_by) parts.push('Pemeriksa: ' + resolveUserName(c.verified_by));
  if (c.updated_at && c.updated_at !== c.created_at) parts.push('Diperbarui: ' + fmtDateTime(c.updated_at));
  return parts.join(' · ');
}
function suntikanTerlewat(c) {
  const hariIni = todayISO();
  return jadwalKasus(c).filter(j => j.status !== 'diberikan' && j.tanggal < hariIni).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
}
function statusEfektif(c) {
  if (c.status !== 'aktif' && c.status !== 'terlambat') return c.status; // menunggu_verifikasi dan selesai tidak diubah
  return suntikanTerlewat(c).length ? 'terlambat' : 'aktif';
}

/* ===== v15: aksesibilitas — label terhubung ke kolomnya, th ber-scope, landmark halaman publik ===== */
let _idKolom = 0;
function perbaikiAksesibilitas(akar = document) {
  akar.querySelectorAll('label:not([for])').forEach(l => {
    if (l.querySelector('input, select, textarea')) return;            // label yang membungkus kolom sudah terhubung
    const sebelah = l.nextElementSibling;
    const kontrol = (sebelah && sebelah.matches('input, select, textarea')) ? sebelah : (l.parentElement && l.parentElement.querySelector('input, select, textarea'));
    if (!kontrol) return;
    if (!kontrol.id) kontrol.id = 'kolom_' + (++_idKolom);
    l.htmlFor = kontrol.id;
  });
  akar.querySelectorAll('thead th:not([scope])').forEach(th => th.setAttribute('scope', 'col'));
  // tabel dengan paling banyak 5 kolom muat di layar ponsel tanpa digeser ke samping
  akar.querySelectorAll('table:not(.tabel-ringkas)').forEach(t => { if (t.querySelectorAll('thead th').length <= 5) t.classList.add('tabel-ringkas'); });
  akar.querySelectorAll('.public-main:not([role])').forEach(e => e.setAttribute('role', 'main'));
}
if (typeof MutationObserver !== 'undefined') {
  new MutationObserver(() => perbaikiAksesibilitas(document)).observe(document.body, { childList: true, subtree: true });
}

/* ===== v14: muat SEMUA kasus secara berhalaman =====
   Supabase membatasi satu permintaan (bawaan 1.000 baris) dan server boleh mengembalikan lebih sedikit
   dari yang diminta. Tanpa pemuatan berhalaman, data di atas batas itu terpotong tanpa tanda. */
const UKURAN_HALAMAN_KASUS = 1000;
const MAKS_HALAMAN_KASUS = 200;   // pagar pengaman (200.000 baris); lebih dari itu dianggap kesalahan, bukan dipotong diam-diam

async function ambilSemuaKasus() {
  const pilih = '*, wilayah:wilayah_id(id,nama), puskesmas:puskesmas_id(id,nama), jadwal:jadwal_var(*)';
  const hasil = [];
  let total = null;
  for (let halaman = 0; ; halaman++) {
    if (halaman >= MAKS_HALAMAN_KASUS) throw new Error('Jumlah kasus terlalu besar untuk dimuat sekaligus.');
    const dari = hasil.length;
    const { data, error, count } = await supabaseClient.from('kasus_gigitan')
      .select(pilih, { count: 'exact' })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })               // pengurut tetap agar halaman tidak tumpang tindih
      .range(dari, dari + UKURAN_HALAMAN_KASUS - 1);
    if (error) {
      // data berkurang di tengah pemuatan (rentang melewati akhir): anggap selesai
      if (hasil.length && (error.code === 'PGRST103' || /range not satisfiable/i.test(error.message || ''))) break;
      throw error;
    }
    if (total === null && typeof count === 'number') total = count;
    if (!data || !data.length) break;
    hasil.push(...data);
    if (total !== null ? hasil.length >= total : data.length < UKURAN_HALAMAN_KASUS) break;
  }
  const lihat = new Set();                              // buang duplikat bila ada data baru masuk di tengah pemuatan
  return hasil.filter(r => (lihat.has(r.id) ? false : (lihat.add(r.id), true)));
}

async function getCases({ denganDitolak = false } = {}) {
  const semua = CONFIG.DEMO_MODE
    ? (demoData.kasus.forEach(k => { k.status = statusEfektif(k); }), demoData.kasus)
    : (await ambilSemuaKasus()).map(normalizeCase);
  return denganDitolak ? semua : semua.filter(c => c.status !== 'ditolak');
}

function computeLateCases(cases) {
  return cases.filter(c => c.status !== 'ditolak' && c.status === 'terlambat').map(c => {
    const lewat = suntikanTerlewat(c);
    return { ...c, jadwal_tanggal: lewat[0]?.tanggal, tahap: lewat[0]?.nama, jumlah_terlewat: lewat.length };
  }).sort((a, b) => (a.jadwal_tanggal || '').localeCompare(b.jadwal_tanggal || ''));
}

/* Satu baris per pasien; yang ditampilkan adalah suntikan terlewat paling awal. */
async function getLateCases() {
  return computeLateCases(await getCases());
}

async function fetchReferenceSnapshot() {
  await loadReferenceData();
  return { wilayah: state.wilayah, puskesmas: state.puskesmas };
}

async function fetchUsersSnapshot() {
  if (CONFIG.DEMO_MODE) return { users: demoUsersInit(), pus: demoData.puskesmas, wil: demoData.wilayah };
  const [u, p, w] = await Promise.all([
    supabaseClient.from('profil_pengguna').select('id,nama,email,role,puskesmas_id,wilayah_id,created_at,updated_at').order('nama'),
    supabaseClient.from('puskesmas').select('id,nama,wilayah_id,alamat,telepon,created_at,updated_at').order('nama'),
    supabaseClient.from('wilayah').select('*').order('nama')
  ]);
  const gagal = u.error || p.error || w.error;
  if (gagal) throw gagal;
  const wil = w.data || [], pus = p.data || [];
  state.wilayah = wil;
  state.puskesmas = pus;
  return { users: u.data || [], pus, wil };
}

async function fetchSettingsSnapshot() {
  if (CONFIG.DEMO_MODE) return demoSettingsInit();
  const r = await supabaseClient.from('pengaturan').select('kode,nama,nilai_text,nilai_angka,satuan,catatan,updated_by,updated_at').order('kode');
  if (r.error) throw r.error;
  return r.data || [];
}

const VIEW_LOADERS = {
  cases: () => getCases({ denganDitolak: true }),
  ref: fetchReferenceSnapshot,
  ambang: ambilAmbangKlaster,
  users: fetchUsersSnapshot,
  settings: fetchSettingsSnapshot
};

async function runSwrView(keys, paint, onColdError) {
  const token = _appRenderToken;
  if (CONFIG.DEMO_MODE) {
    const entries = await Promise.all(keys.map(async k => [k, await VIEW_LOADERS[k]()]));
    if (token !== _appRenderToken) return;
    paint(Object.fromEntries(entries));
    bindNav();
    return;
  }

  const mem = getMemCache();
  const hasAll = keys.every(k => Object.prototype.hasOwnProperty.call(mem.entries, k));
  const loadFresh = async () => {
    const startRevs = Object.fromEntries(keys.map(k => [k, mem.rev[k] || 0]));
    const pairs = await Promise.all(keys.map(async k => {
      const val = await fetchDeduped(k, VIEW_LOADERS[k]);
      if (state._memCache === mem && (mem.rev[k] || 0) === startRevs[k]) {
        mem.entries[k] = val;
      }
      return [k, val];
    }));
    const stale = keys.some(k => state._memCache !== mem || (mem.rev[k] || 0) !== startRevs[k]);
    return { data: Object.fromEntries(pairs), stale };
  };

  if (hasAll) {
    const cached = Object.fromEntries(keys.map(k => [k, mem.entries[k]]));
    if (cached.ref) { state.wilayah = cached.ref.wilayah; state.puskesmas = cached.ref.puskesmas; }
    const prevSig = JSON.stringify(cached);
    paint(cached);
    bindNav();
    loadFresh().then(({ data: fresh, stale }) => {
      if (stale || token !== _appRenderToken || getMemCache() !== mem) return;
      if (JSON.stringify(fresh) === prevSig || hasOpenInputUi()) return;
      paint(fresh);
      bindNav();
    }).catch(() => {});
    return;
  }

  try {
    const { data: fresh, stale } = await loadFresh();
    if (stale || token !== _appRenderToken || getMemCache() !== mem) return;
    paint(fresh);
    bindNav();
  } catch (err) {
    if (token !== _appRenderToken || getMemCache() !== mem) return;
    if (onColdError) return onColdError(err);
    throw err;
  }
}

function dashboardMonthTrend(cases) {
  const today = todayISO();
  const base = new Date(`${today}T12:00:00`);
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1, 12);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.push({ key, label: d.toLocaleDateString('id-ID', { month: 'short' }), count: 0 });
  }
  const lookup = new Map(months.map(m => [m.key, m]));
  cases.forEach(c => {
    const date = String(c.tanggal_gigitan || c.created_at || '').slice(0, 7);
    if (lookup.has(date)) lookup.get(date).count++;
  });
  const max = Math.max(1, ...months.map(m => m.count));
  return months.map(m => ({ ...m, height: Math.max(m.count ? 8 : 3, Math.round(m.count / max * 100)) }));
}

function dashboardRegionSummary(cases) {
  const counts = new Map();
  cases.forEach(c => {
    const name = String(c.wilayah?.nama || c.wilayah || c.nama_wilayah || 'Wilayah belum diisi');
    counts.set(name, (counts.get(name) || 0) + 1);
  });
  return [...counts.entries()].map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'id'))
    .slice(0, 5);
}

function dashboardUpcoming(cases) {
  const today = todayISO();
  return cases.flatMap(c => jadwalKasus(c)
    .filter(j => j.status !== 'diberikan' && j.tanggal && j.tanggal >= today)
    .map(j => ({ kode: c.kode_kasus, pasien: c.nama_pasien, wilayah: c.wilayah?.nama || c.wilayah || '—', tanggal: j.tanggal, tahap: j.nama || `Tahap ${j.tahap}` }))
  ).sort((a, b) => a.tanggal.localeCompare(b.tanggal)).slice(0, 5);
}

function paintDashboard(view, semua) {
  const cases = semua.filter(c => c.status !== 'ditolak');
  const late = cases.filter(c => c.status === 'terlambat').length;
  const active = cases.filter(c => c.status === 'aktif').length;
  const finished = cases.filter(c => c.status === 'selesai').length;
  const pending = cases.filter(c => c.status === 'menunggu_verifikasi').length;
  const totalStages = cases.reduce((sum, c) => sum + jadwalKasus(c).length, 0);
  const givenStages = cases.reduce((sum, c) => sum + jadwalKasus(c).filter(j => j.status === 'diberikan').length, 0);
  const progress = totalStages ? Math.round(givenStages / totalStages * 100) : 0;
  const trend = dashboardMonthTrend(cases);
  const regions = dashboardRegionSummary(cases);
  const upcoming = dashboardUpcoming(cases);
  const maxRegion = Math.max(1, ...regions.map(r => r.count));
  const monthTotal = trend.reduce((sum, m) => sum + m.count, 0);
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Dashboard pemantauan</div><h1>Ringkasan pemantauan</h1><p>Pantau perkembangan kasus gigitan, tindak lanjut VAR, dan kondisi wilayah sesuai hak akses <b>${escapeHtml(roleLabel(state.role))}</b>.</p></div><div class="btn-row"><span class="dashboard-live"><i></i> Data terbaru</span><button class="btn" data-action="refresh">↻ Segarkan</button></div></div>
    <div class="grid grid-4 dashboard-stats">
      ${statCard('Total kasus', cases.length, 'Data kasus yang dapat diakses', '▤')}
      ${statCard('Kasus aktif', active, 'Sedang dalam pemantauan', '◷')}
      ${statCard('Pasien terlambat', late, 'Perlu tindak lanjut segera', '!')}
      ${statCard('Kasus selesai', finished, 'Seluruh suntikan sudah diberikan', '✓')}
    </div>
    <div class="dashboard-insight-grid section-gap">
      <section class="card pad dashboard-panel dashboard-trend"><div class="dashboard-panel-head"><div><span class="dashboard-kicker">Perkembangan</span><h3>Tren kasus gigitan</h3><p>Jumlah kasus berdasarkan tanggal gigitan dalam 6 bulan terakhir</p></div><span class="dashboard-total">${monthTotal}<small>kasus</small></span></div>
        <div class="trend-chart" role="img" aria-label="Grafik tren kasus enam bulan terakhir">${trend.map(m => `<div class="trend-column"><b>${m.count}</b><div class="trend-track"><span style="height:${m.height}%"></span></div><small>${escapeHtml(m.label)}</small></div>`).join('')}</div>
      </section>
      <section class="card pad dashboard-panel"><div class="dashboard-panel-head"><div><span class="dashboard-kicker">Cakupan tindak lanjut</span><h3>Progres suntikan VAR</h3><p>Akumulasi status suntikan pada jadwal yang tersedia</p></div><span class="dashboard-progress-value">${progress}%</span></div>
        <div class="progress-track" role="progressbar" aria-label="Progres suntikan VAR" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div>
        <div class="progress-legend"><span><i class="legend-done"></i> Diberikan <b>${givenStages}</b></span><span><i class="legend-pending"></i> Belum diberikan <b>${Math.max(0, totalStages-givenStages)}</b></span></div>
        <div class="dashboard-mini-stats"><div><b>${totalStages}</b><small>Total tahapan jadwal</small></div><div><b>${pending}</b><small>Menunggu verifikasi</small></div></div>
      </section>
    </div>
    <div class="dashboard-insight-grid section-gap">
      <section class="card pad dashboard-panel"><div class="dashboard-panel-head"><div><span class="dashboard-kicker">Sebaran data</span><h3>Kasus berdasarkan wilayah</h3><p>Lima wilayah dengan jumlah kasus terbanyak</p></div><button class="btn small" data-page="peta">Buka peta</button></div>
        ${regions.length ? `<div class="region-ranking">${regions.map((r, i) => `<div class="region-row"><div class="region-name"><span>${i+1}</span><b>${escapeHtml(r.name)}</b><strong>${r.count}</strong></div><div class="region-track"><i style="width:${Math.round(r.count/maxRegion*100)}%"></i></div></div>`).join('')}</div>` : '<div class="empty">Belum ada data wilayah.</div>'}
      </section>
      <section class="card pad dashboard-panel"><div class="dashboard-panel-head"><div><span class="dashboard-kicker">Agenda tindak lanjut</span><h3>Jadwal VAR berikutnya</h3><p>Jadwal yang belum berstatus diberikan</p></div>${state.role !== 'dinas' ? '<button class="btn small" data-page="jadwal">Lihat jadwal</button>' : ''}</div>
        ${upcoming.length ? `<div class="upcoming-list">${upcoming.map(j => `<div class="upcoming-item"><div class="upcoming-date"><b>${escapeHtml(String(j.tanggal).slice(8,10))}</b><small>${escapeHtml(new Date(`${j.tanggal}T12:00:00`).toLocaleDateString('id-ID',{month:'short'}))}</small></div><div class="upcoming-info"><b>${escapeHtml(j.pasien || 'Pasien')}</b><small>${escapeHtml(j.kode)} · ${escapeHtml(j.tahap)}</small></div><span class="badge info">${escapeHtml(j.wilayah)}</span></div>`).join('')}</div>` : '<div class="empty">Tidak ada jadwal mendatang yang tercatat.</div>'}
      </section>
    </div>
    <div class="grid grid-2 section-gap dashboard-bottom-grid">
      <div class="card pad"><div class="kpi-row"><h3>Kasus terbaru</h3>${state.role !== 'dinas' ? '<button class="btn small" data-page="kasus">Lihat semua</button>' : ''}</div>${caseMiniTable(cases.slice(0,5))}</div>
      <div class="card pad"><div class="kpi-row"><h3>Peringatan dan tindak lanjut</h3></div>${alertPanel(late, pending)}</div>
    </div>`;
  const btnWarga = document.getElementById('btnLihatLaporanWarga');
  if (btnWarga) btnWarga.addEventListener('click', () => { state.caseSourceFilter = 'warga_menunggu'; state.page = 'kasus'; window.scrollTo(0, 0); renderApp(); });
}

async function renderDashboard(view) {
  await runSwrView(['cases'], ({ cases }) => paintDashboard(view, cases));
  if (!CONFIG.DEMO_MODE) {
    const mem = getMemCache();
    if (!Object.prototype.hasOwnProperty.call(mem.entries, 'ref')) {
      fetchDeduped('ref', fetchReferenceSnapshot).then(v => { mem.entries.ref = v; }).catch(() => {});
    }
  }
}

function statCard(label, value, hint, icon) {
  return `<div class="card stat"><div class="stat-top"><div class="stat-label">${escapeHtml(label)}</div><div class="stat-icon">${icon}</div></div><div class="stat-value">${value}</div><div class="stat-hint">${escapeHtml(hint)}</div></div>`;
}

function caseMiniTable(rows) {
  if (!rows.length) return '<div class="empty">Belum ada data.</div>';
  return `<div class="table-wrap"><table><thead><tr><th>Kode</th><th>Pasien</th><th>Wilayah</th><th>Status</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${escapeHtml(r.kode_kasus)}</b></td><td>${escapeHtml(r.nama_pasien)}</td><td>${escapeHtml(r.wilayah || r.wilayah_id || '—')}</td><td>${badgeStatus(r.status)}</td></tr>`).join('')}</tbody></table></div>`;
}

function alertPanel(late, pending) {
  const canVerify = state.role === 'administrator' || state.role === 'petugas';
  return `<div class="grid">
    <div class="card pad" style="background:${late ? 'var(--danger-soft)' : 'var(--surface-soft)'};box-shadow:none;border:0"><b>Pasien terlambat: ${late}</b><p style="margin:6px 0 0;color:var(--muted);font-size:12px">Daftar ini menjadi dasar tindak lanjut oleh petugas.</p></div>
    <div class="card pad" style="background:${pending ? 'var(--warning-soft)' : 'var(--surface-soft)'};box-shadow:none;border:0"><b>Laporan warga menunggu verifikasi: ${pending}</b><p style="margin:6px 0 0;color:var(--muted);font-size:12px">Laporan dari halaman Lapor Gigitan warga masuk ke menu Kasus Gigitan untuk diperiksa petugas.</p>${canVerify ? '<div class="btn-row" style="margin-top:8px"><button class="btn small" type="button" id="btnLihatLaporanWarga">Periksa Laporan Warga</button></div>' : ''}</div>
    <div class="card pad" style="background:var(--primary-soft);box-shadow:none;border:0"><b>Jadwal Suntikan VAR &amp; Peta</b><p style="margin:6px 0 0;color:var(--muted);font-size:12px">Gunakan menu Jadwal Suntikan untuk menyusun/mengunggah jadwal VAR, atau Peta Sebaran untuk sebaran wilayah.</p></div>
  </div>`;
}

async function loadReferenceData() {
  if (CONFIG.DEMO_MODE) return;
  const [wil, pus] = await Promise.all([
    supabaseClient.from('wilayah').select('*').order('nama'),
    supabaseClient.from('puskesmas').select('id,nama,wilayah_id,alamat,telepon').order('nama')
  ]);
  if (wil.error) throw wil.error;
  if (pus.error) throw pus.error;
  state.wilayah = wil.data || [];
  state.puskesmas = pus.data || [];
}

function filterCasesList(cases, query, sourceFilter = 'semua') {
  const q = String(query || '').trim().toLowerCase();
  return cases.filter(c => {
    if (sourceFilter === 'warga_menunggu' && !(c.sumber_laporan === 'warga' && c.status === 'menunggu_verifikasi')) return false;
    if (sourceFilter === 'warga' && c.sumber_laporan !== 'warga') return false;
    if (sourceFilter === 'terverifikasi' && (c.status_laporan === 'menunggu_verifikasi' || c.status_laporan === 'ditolak' || c.status === 'ditolak')) return false;
    if (!q) return true;
    return [c.kode_kasus, c.nama_pasien, c.kontak, c.alamat_pasien, c.lokasi_kejadian, c.wilayah, c.puskesmas, c.jenis_hewan, c.nama_hewan, c.pemilik_hewan, c.keterangan_hewan, c.catatan]
      .some(v => String(v || '').toLowerCase().includes(q));
  });
}

function paintCases(view, semua) {
  const jumlahDitolak = semua.filter(c => c.status === 'ditolak').length;
  const cases = state.tampilDitolak ? semua : semua.filter(c => c.status !== 'ditolak');
  const sourceFilter = state.caseSourceFilter || 'semua';
  const filtered = filterCasesList(cases, state.caseSearch, sourceFilter);
  const canWrite = state.role === 'administrator' || state.role === 'petugas';
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Data kasus</div><h1>Kasus Gigitan</h1><p>Tambah, lihat, ubah, periksa laporan warga, dan pantau data kasus sesuai hak akses.</p></div><div class="btn-row">${canWrite ? '<button class="btn primary" id="toggleCaseForm">＋ Tambah Kasus</button>' : ''}</div></div>
    ${canWrite ? `<div id="caseFormWrap" class="card pad" style="display:none;margin-bottom:18px">${caseForm()}</div>` : ''}
    <div class="card pad"><div class="kpi-row"><h3>Daftar kasus</h3><span class="badge neutral" id="casesCount">${filtered.length} data</span></div>
      <div class="cases-tools">
        <div class="cases-tools-grid">
          <div class="field"><label for="cariKasus">Cari kasus</label><input id="cariKasus" type="search" placeholder="Cari kode kasus, nama pasien, kontak, atau wilayah…" value="${escapeHtml(state.caseSearch || '')}" /></div>
          <div class="field"><label for="filterKasusSumber">Filter sumber / status</label><select id="filterKasusSumber">
            <option value="semua"${sourceFilter==='semua'?' selected':''}>Semua kasus</option>
            <option value="warga_menunggu"${sourceFilter==='warga_menunggu'?' selected':''}>Laporan warga (menunggu verifikasi)</option>
            <option value="warga"${sourceFilter==='warga'?' selected':''}>Semua laporan warga</option>
            <option value="terverifikasi"${sourceFilter==='terverifikasi'?' selected':''}>Sudah terverifikasi</option>
          </select></div>
        </div>
        ${jumlahDitolak ? `<label class="help" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="toggleDitolak"${state.tampilDitolak ? ' checked' : ''} /> Tampilkan laporan yang ditolak (${jumlahDitolak})</label>` : ''}
      </div>
      <div id="casesList">${casesTable(filtered)}</div></div>`;
  const applyLocalCaseFilter = () => {
    const hasil = filterCasesList(cases, state.caseSearch, state.caseSourceFilter || 'semua');
    const listEl = document.getElementById('casesList');
    const countEl = document.getElementById('casesCount');
    if (listEl) listEl.innerHTML = casesTable(hasil);
    if (countEl) countEl.textContent = `${hasil.length} data`;
    bindNav();
  };
  const cari = document.getElementById('cariKasus');
  if (cari) cari.addEventListener('input', () => { state.caseSearch = cari.value; applyLocalCaseFilter(); });
  const srcSel = document.getElementById('filterKasusSumber');
  if (srcSel) srcSel.addEventListener('change', () => { state.caseSourceFilter = srcSel.value; applyLocalCaseFilter(); });
  const tg = document.getElementById('toggleDitolak');
  if (tg) tg.addEventListener('change', () => {
    state.tampilDitolak = tg.checked;
    const latest = CONFIG.DEMO_MODE ? semua : (getMemCache().entries.cases || semua);
    paintCases(view, latest);
    bindNav();
  });
  state.casesCache = cases;
  if (canWrite) {
    document.getElementById('toggleCaseForm').addEventListener('click', () => {
      const el = document.getElementById('caseFormWrap');
      if (el.style.display === 'none') openCaseForm(null); else closeCaseForm();
    });
    document.getElementById('caseForm').addEventListener('submit', saveCase);
    document.getElementById('cancelCase').addEventListener('click', closeCaseForm);
    bindCoordPicker({ prefix: 'f_coord', latId: 'f_lat', lngId: 'f_lng', wilayahId: 'f_wilayah' });
  }
}

async function renderCases(view) {
  await runSwrView(['ref', 'cases'], ({ cases }) => paintCases(view, cases));
  ensureUserNamesLoaded(() => {
    const latest = getMemCache().entries.cases;
    if (state.page === 'kasus' && latest && !hasOpenInputUi()) { paintCases(view, latest); bindNav(); }
  });
}

function caseForm() {
  return `<form id="caseForm" class="form-grid"><input type="hidden" id="f_id" /><div id="caseFormInfo" class="field full" style="display:none"></div>
    <div class="field"><label>Nama pasien</label><input id="f_nama" required /></div>
    <div class="field"><label>Umur (tahun)</label><input id="f_umur" type="number" min="0" max="150" placeholder="Opsional" /></div>
    <div class="field"><label>Kontak</label><input id="f_kontak" required placeholder="Nomor kontak" /></div>
    <div class="field"><label>Alamat pasien</label><input id="f_alamat" placeholder="Alamat tempat tinggal (opsional)" /></div>
    <div class="field"><label>Lokasi kejadian</label><input id="f_lokasi" required /></div>
    <div class="field"><label>Wilayah</label><select id="f_wilayah" required>${(state.wilayah.length?state.wilayah:demoData.wilayah).map(w=>`<option value="${w.id}">${escapeHtml(w.nama)}</option>`).join('')}</select></div>
    <div class="field"><label>Puskesmas</label><select id="f_puskesmas">${state.role === 'administrator' ? '<option value="">— belum ditentukan —</option>' : ''}${(state.puskesmas.length?state.puskesmas:demoData.puskesmas).filter(p => state.role==='petugas' && state.user?.puskesmas_id ? p.id===state.user.puskesmas_id : true).map(p=>`<option value="${p.id}">${escapeHtml(p.nama)}</option>`).join('')}</select></div>
    <div class="field"><label>Tanggal gigitan</label><input id="f_tgl" type="date" max="${todayISO()}" required /></div>
    <div class="field"><label>Tanggal suntikan pertama (opsional jika belum)</label><input id="f_tgl1" type="date" /></div>
    <div class="field"><label>Jenis hewan</label><select id="f_hewan" required><option>Anjing</option><option>Kucing</option><option>Hewan lain</option><option>Tidak diketahui</option></select></div>
    <div class="field"><label>Kondisi hewan</label><select id="f_kondisi_hewan"><option value="tidak_diketahui">Tidak diketahui</option><option value="hidup">Hidup</option><option value="diamati">Diamati</option><option value="mati">Mati</option></select></div>
    <div class="field"><label>Nama hewan</label><input id="f_nama_hewan" placeholder="Opsional" /></div>
    <div class="field"><label>Pemilik hewan</label><input id="f_pemilik_hewan" placeholder="Nama pemilik / liar (opsional)" /></div>
    <div class="field"><label>Keterangan hewan</label><input id="f_ket_hewan" placeholder="Ciri / observasi hewan (opsional)" /></div>
    <div class="field"><label>Latitude</label><input id="f_lat" type="number" step="any" placeholder="-10.1718" /></div>
    <div class="field"><label>Longitude</label><input id="f_lng" type="number" step="any" placeholder="123.6075" /></div>
    ${coordPickerHtml('f_coord')}
    <div class="field full"><label>Catatan</label><textarea id="f_catatan" placeholder="Catatan kasus..." ></textarea></div>
    <div class="field full"><div class="btn-row"><button class="btn primary" type="submit" id="caseSubmit">Simpan Kasus</button><button class="btn" type="button" id="cancelCase">Batal</button></div></div>
  </form>`;
}

/* ===== v16: menu ponsel yang bisa dilipat ===== */
function tutupMenuPonsel() {
  const samping = document.getElementById('sidebarNav'), tombol = document.getElementById('menuToggle');
  if (!samping || !tombol) return;
  samping.classList.remove('terbuka');
  tombol.setAttribute('aria-expanded', 'false');
  tombol.setAttribute('aria-label', 'Buka menu');
}
function bindMenuPonsel() {
  const samping = document.getElementById('sidebarNav'), tombol = document.getElementById('menuToggle');
  if (!samping || !tombol) return;
  tombol.addEventListener('click', () => {
    const buka = samping.classList.toggle('terbuka');
    if (buka) {                                            // tempel tepat di bawah topbar (tingginya berubah menurut lebar layar)
      const bar = document.querySelector('.topbar').getBoundingClientRect().bottom;
      samping.style.top = bar + 'px';
      samping.style.maxHeight = `calc(100vh - ${bar}px)`;
    }
    tombol.setAttribute('aria-expanded', String(buka));
    tombol.setAttribute('aria-label', buka ? 'Tutup menu' : 'Buka menu');
  });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') tutupMenuPonsel(); });
document.addEventListener('click', (e) => {
  const samping = document.getElementById('sidebarNav'), tombol = document.getElementById('menuToggle');
  if (samping && samping.classList.contains('terbuka') && !samping.contains(e.target) && !(tombol && tombol.contains(e.target))) tutupMenuPonsel();
});
window.addEventListener('resize', () => {
  const samping = document.getElementById('sidebarNav');
  if (!samping || !samping.classList.contains('terbuka')) return;
  if (window.innerWidth > 1040) return tutupMenuPonsel();
  const topbarEl = document.querySelector('.topbar');
  if (topbarEl) {
    const bar = topbarEl.getBoundingClientRect().bottom;
    samping.style.top = bar + 'px';
    samping.style.maxHeight = `calc(100vh - ${bar}px)`;
  }
});

/* ===== v16: banner pertolongan pertama (halaman publik) =====
   Teks bawaan bersifat umum. Instansi dapat menggantinya lewat PESAN_DARURAT / KONTAK_DARURAT di config.js. */
const PESAN_DARURAT_BAWAAN = {
  judul: 'Digigit hewan? Jangan tunggu.',
  langkah: [
    'Cuci luka dengan sabun dan air mengalir selama sekitar 15 menit.',
    'Segera datang ke puskesmas atau fasilitas kesehatan terdekat untuk pemeriksaan dan Vaksin Anti Rabies (VAR), walau lukanya tampak kecil atau hewannya terlihat sehat.',
    'Laporan di situs ini membantu petugas memantau jadwal suntikan, tetapi tidak menggantikan kunjungan ke puskesmas.'
  ]
};
function bannerDarurat() {
  const p = CONFIG.PESAN_DARURAT || {};
  const langkah = Array.isArray(p.langkah) && p.langkah.length ? p.langkah : PESAN_DARURAT_BAWAAN.langkah;
  const k = CONFIG.KONTAK_DARURAT;
  const kontak = k && k.telepon ? `<p class="alert-darurat-kontak">${escapeHtml(k.label || 'Hubungi')}: ${telLink(k.telepon)}</p>` : '';
  return `<section class="alert-darurat" role="region" aria-label="Pertolongan pertama gigitan hewan">
    <h2>${escapeHtml(p.judul || PESAN_DARURAT_BAWAAN.judul)}</h2>
    <ol>${langkah.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ol>${kontak}
  </section>`;
}

/* ===== v15: tampilan kartu untuk ponsel ===== */
// Kontak berupa nomor telepon utuh dijadikan tautan panggilan; yang tersamar/bukan nomor tetap teks biasa.
function telLink(kontak) {
  const mentah = String(kontak || '').trim();
  const angka = mentah.replace(/[\s().-]/g, '');
  return /^\+?\d{6,15}$/.test(angka) ? `<a href="tel:${angka}">${escapeHtml(mentah)}</a>` : escapeHtml(mentah || '—');
}
function kondisiHewanLabel(k) {
  return ({ tidak_diketahui: 'Tidak diketahui', hidup: 'Hidup', mati: 'Mati', diamati: 'Diamati' })[k] || k || 'Tidak diketahui';
}
function hewanSummary(c) {
  const parts = [];
  if (c.jenis_hewan) parts.push(c.jenis_hewan);
  if (c.kondisi_hewan && c.kondisi_hewan !== 'tidak_diketahui') parts.push(kondisiHewanLabel(c.kondisi_hewan));
  if (c.nama_hewan) parts.push(`nama: ${c.nama_hewan}`);
  if (c.pemilik_hewan) parts.push(`pemilik: ${c.pemilik_hewan}`);
  return parts.join(' · ');
}
function caseDetailPanel(c) {
  const sumber = c.sumber_laporan === 'warga' ? 'Laporan warga' : 'Dicatat petugas';
  const statusLaporan = ({ menunggu_verifikasi: 'Menunggu verifikasi', terverifikasi: 'Terverifikasi', ditolak: 'Ditolak' })[c.status_laporan] || (c.status === 'menunggu_verifikasi' ? 'Menunggu verifikasi' : c.status === 'ditolak' ? 'Ditolak' : 'Terverifikasi');
  const dibuat = c.created_at ? fmtDateTime(c.created_at) : 'Tidak tersedia';
  const diperbarui = c.updated_at ? fmtDateTime(c.updated_at) : 'Belum ada informasi perubahan';
  const pemeriksa = c.verified_by ? resolveUserName(c.verified_by) : 'Belum tercatat';
  const koordinat = (c.latitude ?? c.lat) != null && (c.longitude ?? c.lng) != null
    ? `${escapeHtml(String(c.latitude ?? c.lat))}, ${escapeHtml(String(c.longitude ?? c.lng))}` : 'Belum tersedia';
  return `<details class="case-detail"><summary>Detail laporan & informasi pencatatan</summary>
    <dl class="case-detail-grid">
      <div><dt>Sumber laporan</dt><dd>${escapeHtml(sumber)}</dd></div>
      <div><dt>Status laporan</dt><dd>${escapeHtml(statusLaporan)}</dd></div>
      <div><dt>Dibuat</dt><dd>${escapeHtml(dibuat)}</dd></div>
      <div><dt>Pembaruan terakhir</dt><dd>${escapeHtml(diperbarui)}</dd></div>
      <div><dt>Petugas verifikasi</dt><dd>${escapeHtml(pemeriksa)}</dd></div>
      <div><dt>Koordinat lokasi</dt><dd>${koordinat}</dd></div>
      ${c.alasan_penolakan ? `<div class="full"><dt>Alasan penolakan</dt><dd>${escapeHtml(c.alasan_penolakan)}</dd></div>` : ''}
    </dl>
    <p class="help">Informasi ini berasal dari kolom pencatatan yang tersedia. Ini bukan riwayat perubahan lengkap/audit log.</p>
  </details>`;
}

function caseCard(c) {
  const umurTxt = c.umur != null && c.umur !== '' ? ` (${escapeHtml(String(c.umur))} th)` : '';
  const sumberBadge = c.sumber_laporan === 'warga' ? '<span class="badge info">Laporan warga</span>' : '';
  const hewanTxt = hewanSummary(c);
  const kelengkapan = c.status !== 'ditolak' ? kelengkapanVarText(c) : '';
  const auditTxt = auditSummaryText(c);
  return `<article class="case-card">
    <div class="case-card-head"><b>${escapeHtml(c.kode_kasus)}</b><div class="btn-row">${sumberBadge}${badgeStatus(c.status)}</div></div>
    <div>${escapeHtml(c.nama_pasien)}${umurTxt}</div>
    <dl class="case-card-info">
      <div><dt>Wilayah</dt><dd>${escapeHtml(c.wilayah || c.wilayah_id || '—')}${c.puskesmas ? `<div class="help">${escapeHtml(c.puskesmas)}</div>` : ''}</dd></div>
      <div><dt>Kontak</dt><dd>${telLink(c.kontak)}</dd></div>
      <div><dt>Tanggal gigitan</dt><dd>${fmtDate(c.tanggal_gigitan)}</dd></div>
      <div><dt>Suntikan pertama</dt><dd>${fmtDate(c.tanggal_suntikan_pertama)}</dd></div>
      ${kelengkapan ? `<div style="grid-column:1/-1"><dt>Kelengkapan VAR</dt><dd>${escapeHtml(kelengkapan)}</dd></div>` : ''}
      ${hewanTxt ? `<div style="grid-column:1/-1"><dt>Hewan penggigit</dt><dd>${escapeHtml(hewanTxt)}${c.keterangan_hewan ? ' (' + escapeHtml(c.keterangan_hewan) + ')' : ''}</dd></div>` : ''}
      ${c.alamat_pasien ? `<div style="grid-column:1/-1"><dt>Alamat pasien</dt><dd>${escapeHtml(c.alamat_pasien)}</dd></div>` : ''}
      <div style="grid-column:1/-1"><dt>Lokasi kejadian</dt><dd>${escapeHtml(c.lokasi_kejadian || '—')}</dd></div>
      ${c.catatan ? `<div style="grid-column:1/-1"><dt>Catatan</dt><dd>${escapeHtml(c.catatan)}</dd></div>` : ''}
    </dl>
    ${auditTxt ? `<div class="help">${escapeHtml(auditTxt)}</div>` : ''}
    ${c.status === 'ditolak' && c.alasan_penolakan ? `<div class="help">Alasan penolakan: ${escapeHtml(c.alasan_penolakan)}</div>` : ''}
    ${caseDetailPanel(c)}
    <div class="btn-row">${caseActions(c)}</div>
  </article>`;
}

function casesTable(cases) {
  if (!cases.length) return '<div class="empty">Belum ada data kasus.</div>';
  return `<div class="cases-cards">${cases.map(caseCard).join('')}</div><div class="table-wrap cases-table"><table><thead><tr><th>Kode</th><th>Pasien</th><th>Wilayah</th><th>Tanggal gigitan</th><th>Suntikan pertama</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${cases.map(c => {
    const umurTxt = c.umur != null && c.umur !== '' ? ` (${escapeHtml(String(c.umur))} th)` : '';
    const sumberBadge = c.sumber_laporan === 'warga' ? ' <span class="badge info">Warga</span>' : '';
    const hewanTxt = hewanSummary(c);
    const kelengkapan = c.status !== 'ditolak' ? kelengkapanVarText(c) : '';
    const auditTxt = auditSummaryText(c);
    return `<tr>
    <td><b>${escapeHtml(c.kode_kasus)}</b>${sumberBadge}<div class="help">${escapeHtml(c.lokasi_kejadian || '')}${hewanTxt ? ' · ' + escapeHtml(hewanTxt) : ''}</div>${c.catatan ? `<div class="help">Catatan: ${escapeHtml(c.catatan)}</div>` : ''}${auditTxt ? `<div class="help">${escapeHtml(auditTxt)}</div>` : ''}</td>
    <td>${escapeHtml(c.nama_pasien)}${umurTxt}<div class="help">${escapeHtml(c.kontak || '')}${c.alamat_pasien ? ' · ' + escapeHtml(c.alamat_pasien) : ''}</div></td>
    <td>${escapeHtml(c.wilayah || c.wilayah_id || '—')}${c.puskesmas ? `<div class="help">${escapeHtml(c.puskesmas)}</div>` : ''}</td>
    <td>${fmtDate(c.tanggal_gigitan)}</td>
    <td>${fmtDate(c.tanggal_suntikan_pertama)}</td>
    <td>${badgeStatus(c.status)}${kelengkapan ? `<div class="help">${escapeHtml(kelengkapan)}</div>` : ''}${c.status === 'ditolak' && c.alasan_penolakan ? `<div class="help">${escapeHtml(c.alasan_penolakan)}</div>` : ''}${caseDetailPanel(c)}</td>
    <td><div class="btn-row">${caseActions(c)}</div></td>
  </tr>`;
  }).join('')}</tbody></table></div>`;
}

/* ===== v4: tanggal, formulir kasus (tambah / ubah / periksa laporan), catat suntikan ===== */

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysISO(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d + days);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

function caseActions(c) {
  if (state.role !== 'petugas' && state.role !== 'administrator') return '';
  const parts = [];
  if (c.status === 'ditolak') {
    parts.push(`<button class="btn small" data-action="reopen-case" data-id="${c.id}">Buka kembali</button>`);
  } else if (c.status === 'menunggu_verifikasi') {
    parts.push(`<button class="btn small primary" data-action="edit-case" data-id="${c.id}">Periksa laporan</button>`);
    parts.push(`<button class="btn small danger" data-action="reject-case" data-id="${c.id}">Tolak</button>`);
  } else {
    parts.push(`<button class="btn small" data-action="edit-case" data-id="${c.id}">Ubah</button>`);
    parts.push(`<button class="btn small" data-action="mark-injection" data-id="${c.id}">Catat suntikan</button>`);
  }
  if (state.role === 'administrator') {
    parts.push(`<button class="btn small danger" data-action="delete-case" data-id="${c.id}">Hapus</button>`);
  }
  return parts.join('');
}

function clearTempSelectOptions(root = document) {
  root.querySelectorAll('option[data-temp-option="1"]').forEach(o => o.remove());
}

function closeCaseForm() {
  const wrap = document.getElementById('caseFormWrap');
  if (!wrap) return;
  if (state._coordPickers?.f_coord?.close) state._coordPickers.f_coord.close();
  wrap.style.display = 'none';
  clearTempSelectOptions(wrap);
  document.getElementById('caseForm').reset();
  document.getElementById('f_id').value = '';
  if (state._coordPickers?.f_coord?.sync) state._coordPickers.f_coord.sync();
}

function setSelectValue(id, value) {
  const el = document.getElementById(id);
  if (!el) return;
  el.querySelectorAll('option[data-temp-option="1"]').forEach(o => o.remove());
  const v = value == null ? '' : String(value);
  if (v && ![...el.options].some(o => o.value === v)) {
    const opt = document.createElement('option');
    opt.value = v; opt.textContent = v; opt.dataset.tempOption = '1';
    el.appendChild(opt);
  }
  el.value = v;
}

function openCaseForm(id) {
  const wrap = document.getElementById('caseFormWrap');
  if (!wrap) return;
  const form = document.getElementById('caseForm');
  const info = document.getElementById('caseFormInfo');
  const submit = document.getElementById('caseSubmit');
  clearTempSelectOptions(wrap);
  form.reset();
  document.getElementById('f_id').value = '';
  info.style.display = 'none';
  info.innerHTML = '';
  submit.textContent = 'Simpan Kasus';

  if (id) {
    const c = (state.casesCache || []).find(x => String(x.id) === String(id));
    if (!c) return notify('Data kasus tidak ditemukan. Segarkan halaman lalu coba lagi.');
    document.getElementById('f_id').value = c.id;
    document.getElementById('f_nama').value = c.nama_pasien || '';
    document.getElementById('f_umur').value = c.umur ?? '';
    document.getElementById('f_kontak').value = c.kontak || c.kontak_pasien || '';
    document.getElementById('f_alamat').value = c.alamat_pasien || '';
    document.getElementById('f_lokasi').value = c.lokasi_kejadian || '';
    setSelectValue('f_wilayah', c.wilayah_id);
    const targetPuskesmasId = (state.role === 'petugas' && c.status === 'menunggu_verifikasi' && state.user?.puskesmas_id)
      ? state.user.puskesmas_id
      : c.puskesmas_id;
    setSelectValue('f_puskesmas', targetPuskesmasId);
    setSelectValue('f_hewan', c.jenis_hewan);
    setSelectValue('f_kondisi_hewan', c.kondisi_hewan || 'tidak_diketahui');
    document.getElementById('f_nama_hewan').value = c.nama_hewan || '';
    document.getElementById('f_pemilik_hewan').value = c.pemilik_hewan || '';
    document.getElementById('f_ket_hewan').value = c.keterangan_hewan || '';
    document.getElementById('f_tgl').value = c.tanggal_gigitan || '';
    document.getElementById('f_tgl1').value = c.tanggal_suntikan_pertama || '';
    document.getElementById('f_lat').value = (c.lat ?? c.latitude) ?? '';
    document.getElementById('f_lng').value = (c.lng ?? c.longitude) ?? '';
    document.getElementById('f_catatan').value = c.catatan || '';
    const auditInfo = auditSummaryText(c);
    if (c.status === 'menunggu_verifikasi') {
      info.innerHTML = `<div class="notice">Laporan ini dikirim oleh warga dan belum masuk data terverifikasi. Cocokkan identitas serta informasi kejadian dengan warga, periksa wilayah dan puskesmas, lalu simpan setelah data dinyatakan benar. Isi tanggal suntikan pertama hanya jika sudah dikonfirmasi.${auditInfo ? `<div class="help" style="margin-top:4px">${escapeHtml(auditInfo)}</div>` : ''}</div>`;
      info.style.display = 'block';
      submit.textContent = 'Verifikasi & simpan';
    } else {
      if (auditInfo) {
        info.innerHTML = `<div class="help">Kode kasus: <b>${escapeHtml(c.kode_kasus)}</b> · ${escapeHtml(auditInfo)}</div>`;
        info.style.display = 'block';
      }
      submit.textContent = 'Simpan perubahan';
    }
  }
  wrap.style.display = 'block';
  if (state._coordPickers?.f_coord?.sync) state._coordPickers.f_coord.sync();
  if (wrap.scrollIntoView) wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---- jadwal (mode demo) ---- */
function demoBuildSchedule(c) {
  demoData.jadwal = demoData.jadwal.filter(j => j.kode_kasus !== c.kode_kasus);
  if (!c.tanggal_suntikan_pertama) return;
  const [d2, d3] = getJadwalIntervals(demoSettingsInit());
  buildStagesFromBase(c.tanggal_suntikan_pertama, d2, d3, 0).forEach(s => {
    demoData.jadwal.push({ kode_kasus: c.kode_kasus, tahap: s.nama_tahap, tanggal: s.tanggal_jadwal, status: s.status_suntikan });
  });
}

function demoSyncSchedule(c, before) {
  const rows = demoData.jadwal.filter(j => j.kode_kasus === c.kode_kasus);
  const given = rows.some(j => j.status === 'diberikan');
  const changed = (before || '') !== (c.tanggal_suntikan_pertama || '');
  if (!rows.length || (changed && !given)) { demoBuildSchedule(c); return 'Jadwal VAR dihitung.'; }
  if (changed && given) return 'Jadwal tidak dihitung ulang karena sudah ada suntikan yang tercatat.';
  return '';
}

/* ---- jadwal (Supabase): jangan hitung ulang bila sudah ada suntikan tercatat ---- */
async function syncSchedule(id, before, newDate) {
  const { data: rows, error } = await supabaseClient.from('jadwal_var').select('id,status_suntikan').eq('kasus_id', id);
  if (error) return 'Perubahan tersimpan, tetapi jadwal belum dapat diperiksa: ' + error.message;
  const hasSchedule = (rows || []).length > 0;
  const given = (rows || []).some(r => r.status_suntikan === 'diberikan');
  const changed = (before || '') !== (newDate || '');
  if (!hasSchedule || (changed && !given)) {
    const r = await supabaseClient.rpc('generate_jadwal_var', { p_kasus_id: id });
    if (r.error) return 'Perubahan tersimpan, tetapi jadwal belum dibuat: ' + r.error.message;
    return 'Jadwal VAR dihitung.';
  }
  if (changed && given) return 'Jadwal tidak dihitung ulang karena sudah ada suntikan yang tercatat.';
  return '';
}

function isMissingColError(err) {
  const msg = String(err?.message || '');
  return err?.code === 'PGRST204' || err?.code === '42703' || /column .* does not exist|could not find .* column/i.test(msg);
}

async function saveCase(event) {
  event.preventDefault();
  const val = (k) => document.getElementById(k).value;
  const id = val('f_id');
  const existing = id ? (state.casesCache || []).find(x => String(x.id) === String(id)) : null;
  if (id && !existing) return notify('Data kasus tidak ditemukan. Segarkan halaman lalu coba lagi.');

  const tglGigitan = val('f_tgl');
  const tgl1 = val('f_tgl1');
  if (tglGigitan > todayISO()) return notify('Tanggal gigitan tidak boleh melewati hari ini.');
  if (tgl1 && tgl1 < tglGigitan) return notify('Tanggal suntikan pertama tidak boleh lebih awal dari tanggal gigitan.');

  const umurRaw = val('f_umur').trim();
  const umurNum = umurRaw === '' ? null : Number(umurRaw);
  if (umurRaw !== '' && (!Number.isInteger(umurNum) || umurNum < 0 || umurNum > 150)) {
    return notify('Umur pasien harus berupa bilangan bulat antara 0 sampai 150.');
  }

  const lat = val('f_lat'), lng = val('f_lng');
  const coordErr = validateLatLngPair(lat, lng);
  if (coordErr) return notify(coordErr);
  const payload = {
    nama_pasien: val('f_nama').trim(),
    kontak_pasien: val('f_kontak').trim(),
    alamat_pasien: val('f_alamat').trim() || null,
    lokasi_kejadian: val('f_lokasi').trim(),
    wilayah_id: val('f_wilayah'),
    tanggal_gigitan: tglGigitan,
    tanggal_suntikan_pertama: tgl1 || null,
    puskesmas_id: val('f_puskesmas') || null,
    jenis_hewan: val('f_hewan'),
    kondisi_hewan: val('f_kondisi_hewan') || 'tidak_diketahui',
    nama_hewan: val('f_nama_hewan').trim() || null,
    pemilik_hewan: val('f_pemilik_hewan').trim() || null,
    keterangan_hewan: val('f_ket_hewan').trim() || null,
    latitude: lat === '' ? null : Number(lat),
    longitude: lng === '' ? null : Number(lng),
    catatan: val('f_catatan').trim()
  };
  if (CONFIG.DEMO_MODE || umurNum !== null || (existing && existing.umur != null)) {
    payload.umur = umurNum;
  }
  const waiting = !!existing && existing.status === 'menunggu_verifikasi';

  /* ---------- mode demo ---------- */
  if (CONFIG.DEMO_MODE) {
    const wilayahNama = demoData.wilayah.find(w => w.id === payload.wilayah_id)?.nama;
    const puskesmasNama = demoData.puskesmas.find(p => p.id === payload.puskesmas_id)?.nama || '';
    const demoFields = { ...payload, kontak: payload.kontak_pasien, wilayah: wilayahNama, puskesmas: puskesmasNama, lat: payload.latitude, lng: payload.longitude };
    if (existing) {
      const before = existing.tanggal_suntikan_pertama;
      Object.assign(existing, demoFields);
      if (waiting) { existing.status = 'aktif'; existing.status_laporan = 'terverifikasi'; }
      const msg = demoSyncSchedule(existing, before);
      notify((waiting ? 'Laporan diperiksa dan ditandai terverifikasi. ' : 'Perubahan tersimpan. ') + msg);
    } else {
      const baru = {
        id: crypto.randomUUID(),
        kode_kasus: `KAS-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-D${Math.floor(Math.random() * 9)}`,
        ...demoFields, status: 'aktif', status_laporan: 'terverifikasi', sumber_laporan: 'petugas'
      };
      demoData.kasus.unshift(baru);
      demoBuildSchedule(baru);
      notify(tgl1 ? 'Kasus berhasil ditambahkan dan jadwal VAR dihitung (data demo).' : 'Kasus tersimpan (data demo). Tanggal suntikan pertama belum diisi.');
    }
    closeCaseForm();
    return renderApp();
  }

  /* ---------- Supabase ---------- */
  const btn = document.getElementById('caseSubmit');
  if (btn && btn.disabled) return;
  const origText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan…'; }
  try {
    if (existing) {
      const changes = { ...payload };
      if (waiting) {
        changes.status = 'aktif';
        changes.status_laporan = 'terverifikasi';
        changes.verified_by = state.user?.id || null;
      }
      let { error } = await supabaseClient.from('kasus_gigitan').update(changes).eq('id', id);
      if (error && 'umur' in changes && isMissingColError(error)) {
        delete changes.umur;
        ({ error } = await supabaseClient.from('kasus_gigitan').update(changes).eq('id', id));
      }
      if (error) return notify(error.message);
      const msg = tgl1 ? await syncSchedule(id, existing.tanggal_suntikan_pertama, tgl1) : 'Tanggal suntikan pertama belum diisi.';
      notify((waiting ? 'Laporan diperiksa dan ditandai terverifikasi. ' : 'Perubahan tersimpan. ') + msg);
    } else {
      const ins = { ...payload, status: 'aktif', status_laporan: 'terverifikasi', sumber_laporan: 'petugas', created_by: state.user?.id || null };
      let { data, error } = await supabaseClient.from('kasus_gigitan').insert(ins).select('id').single();
      if (error && 'umur' in ins && isMissingColError(error)) {
        delete ins.umur;
        ({ data, error } = await supabaseClient.from('kasus_gigitan').insert(ins).select('id').single());
      }
      if (error) return notify(dbMessage(error));
      if (!tgl1) {
        notify('Kasus berhasil disimpan. Tanggal suntikan pertama belum diisi.');
      } else {
        const schedule = await supabaseClient.rpc('generate_jadwal_var', { p_kasus_id: data.id });
        if (schedule.error) {
          notify('Kasus tersimpan, tetapi jadwal belum dibuat: ' + schedule.error.message);
        } else {
          notify('Kasus berhasil disimpan dan jadwal VAR dibuat.');
        }
      }
    }
    invalidateAppCache('cases');
    closeCaseForm();
    renderApp();
  } finally {
    if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = origText; }
  }
}

/* Memasang dialog modal dengan dukungan fokus awal, tombol Escape, dan pemulihan fokus saat ditutup. */
function mountModal(back, resolve, cancelValue = null) {
  const prevFocus = document.activeElement;
  document.body.appendChild(back);
  const done = (v) => {
    document.removeEventListener('keydown', onKey);
    back.remove();
    if (prevFocus && typeof prevFocus.focus === 'function' && document.contains(prevFocus)) {
      prevFocus.focus();
    }
    resolve(v);
  };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    const all = document.querySelectorAll('.modal-backdrop');
    if (all[all.length - 1] !== back) return;
    e.preventDefault();
    done(cancelValue);
  };
  document.addEventListener('keydown', onKey);
  back.addEventListener('click', (e) => { if (e.target === back) done(cancelValue); });
  const firstFocusable = back.querySelector('input:not([type="hidden"]), select, textarea, button');
  if (firstFocusable && typeof firstFocusable.focus === 'function') firstFocusable.focus();
  return done;
}

/* ---- jendela kecil untuk mengisi tanggal suntikan ---- */
function askInjectionDate(info) {
  return new Promise(resolve => {
    const stages = Array.isArray(info.stages) && info.stages.length ? info.stages : null;
    const defStage = stages ? (stages.find(s => !s.given) || stages[0]) : null;
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `
      <div class="modal card pad" role="dialog" aria-modal="true" aria-label="Catat suntikan">
        <h3>Catat suntikan</h3>
        <p class="help">${escapeHtml(info.pasien || '')} ${info.kode ? '· ' + escapeHtml(info.kode) : ''}</p>
        ${stages
          ? `<div class="field"><label for="m_tahap">Tahap suntikan</label><select id="m_tahap">${stages.map(s => `<option value="${escapeHtml(String(s.value))}"${defStage && String(defStage.value) === String(s.value) ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}</select></div>`
          : `<p><strong>${escapeHtml(info.tahap || 'Suntikan berikutnya')}</strong>${info.jadwal ? ' — dijadwalkan ' + escapeHtml(fmtDate(info.jadwal)) : ''}</p>`}
        <div class="field" style="margin-top:10px"><label for="m_tgl">Tanggal suntikan diberikan</label>
          <input type="date" id="m_tgl" value="${todayISO()}" max="${todayISO()}" /></div>
        <div class="field" style="margin-top:10px"><label for="m_catatan">Catatan tambahan (opsional)</label>
          <textarea id="m_catatan" maxlength="300" placeholder="Catatan kondisi atau pemberian suntikan..."></textarea></div>
        <div class="btn-row" style="margin-top:14px">
          <button class="btn primary" id="m_ok" type="button">Simpan</button>
          <button class="btn" id="m_cancel" type="button">Batal</button>
        </div>
      </div>`;
    const done = mountModal(back, resolve, null);
    back.querySelector('#m_ok').addEventListener('click', () => {
      if (stages) {
        const chosenVal = back.querySelector('#m_tahap').value;
        const picked = stages.find(s => String(s.value) === String(chosenVal));
        if (picked && picked.given) return notify('Suntikan tersebut sudah tercatat sebelumnya.');
      }
      const v = back.querySelector('#m_tgl').value;
      if (!v) return notify('Isi tanggal suntikan terlebih dahulu.');
      const salah = info.validate ? info.validate(v) : '';
      if (salah) return notify(salah);   // jendela tetap terbuka agar petugas bisa memperbaiki tanggal
      const catatan = back.querySelector('#m_catatan').value.trim();
      const tahapValue = stages ? back.querySelector('#m_tahap').value : '';
      done({ tanggal: v, catatan, tahapValue });
    });
    back.querySelector('#m_cancel').addEventListener('click', () => done(null));
  });
}

/* Mencatat suntikan pada jadwal (atau suntikan pertama bila jadwal belum tersusun). */
async function markInjection(event) {
  const id = event.currentTarget.dataset.id;
  const c = (state.casesCache || []).find(x => String(x.id) === String(id));
  if (!c) return notify('Data kasus tidak ditemukan. Segarkan halaman lalu coba lagi.');

  const cekTanggal = (tanggal) => {
    if (tanggal > todayISO()) return 'Tanggal suntikan tidak boleh melewati hari ini.';
    if (c.tanggal_gigitan && tanggal < c.tanggal_gigitan) return 'Tanggal suntikan tidak boleh lebih awal dari tanggal gigitan.';
    return '';
  };

  /* ---------- mode demo ---------- */
  if (CONFIG.DEMO_MODE) {
    const rows = demoData.jadwal.filter(j => j.kode_kasus === c.kode_kasus).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    if (!rows.length) {
      const hasil = await askInjectionDate({
        pasien: c.nama_pasien, kode: c.kode_kasus, validate: cekTanggal,
        stages: [{ value: 'awal', label: 'Suntikan pertama (Tahap 1 — awal)', given: false }]
      });
      if (!hasil) return;
      c.tanggal_suntikan_pertama = hasil.tanggal;
      c.status = 'aktif';
      if (c.status_laporan === 'menunggu_verifikasi') c.status_laporan = 'terverifikasi';
      demoData.jadwal.push({ kode_kasus: c.kode_kasus, tahap: 'Suntikan pertama', tanggal: hasil.tanggal, status: 'diberikan', tanggal_realisasi: hasil.tanggal, dicatat_oleh: state.user?.id || null, catatan: hasil.catatan || '' });
      notify(`Suntikan pertama tercatat tanggal ${fmtDate(hasil.tanggal)}. Jadwal suntikan lanjutan belum tersusun dan dapat disusun di menu Jadwal Suntikan.`);
      return renderApp();
    }
    if (rows.every(j => j.status === 'diberikan')) return notify('Semua suntikan pada jadwal ini sudah tercatat.');
    const stages = rows.map((j, idx) => ({
      value: String(idx),
      label: `${j.tahap} — ${fmtDate(j.tanggal)}${j.status === 'diberikan' ? ' (Sudah tercatat)' : ''}`,
      given: j.status === 'diberikan'
    }));
    const hasil = await askInjectionDate({ pasien: c.nama_pasien, kode: c.kode_kasus, stages, validate: cekTanggal });
    if (!hasil) return;
    const { tanggal, catatan, tahapValue } = hasil;
    const salah = cekTanggal(tanggal);
    if (salah) return notify(salah);
    const picked = rows[Number(tahapValue)] || rows.find(j => j.status !== 'diberikan');
    if (!picked || picked.status === 'diberikan') return notify('Suntikan tersebut sudah tercatat sebelumnya.');
    picked.status = 'diberikan';
    picked.tanggal_realisasi = tanggal;
    picked.dicatat_oleh = state.user?.id || null;
    if (catatan) picked.catatan = catatan;
    const rest = rows.filter(j => j !== picked && j.status !== 'diberikan');
    c.status = rest.length === 0 ? 'selesai' : (rest.some(j => j.tanggal < todayISO()) ? 'terlambat' : 'aktif');
    notify(`${picked.tahap} tercatat tanggal ${fmtDate(tanggal)}.` + (rest.length ? ` Suntikan berikutnya: ${fmtDate(rest[0].tanggal)}.` : ' Seluruh suntikan sudah lengkap.'));
    return renderApp();
  }

  /* ---------- Supabase ---------- */
  const { data: rows, error } = await supabaseClient.from('jadwal_var')
    .select('id,tahap,nama_tahap,tanggal_jadwal,status_suntikan,tanggal_realisasi,dicatat_oleh').eq('kasus_id', id).order('tahap', { ascending: true });
  if (error) return notify(error.message);

  if (!rows || !rows.length) {
    const hasil = await askInjectionDate({
      pasien: c.nama_pasien, kode: c.kode_kasus, validate: cekTanggal,
      stages: [{ value: 'awal', label: 'Suntikan pertama (Tahap 1 — awal)', given: false }]
    });
    if (!hasil) return;
    const { tanggal, catatan } = hasil;
    const casePatch = { tanggal_suntikan_pertama: tanggal, status: 'aktif' };
    if (c.status === 'menunggu_verifikasi' || c.status_laporan === 'menunggu_verifikasi') {
      casePatch.status_laporan = 'terverifikasi';
      casePatch.verified_by = state.user?.id || null;
    }
    const upCase = await supabaseClient.from('kasus_gigitan').update(casePatch).eq('id', id);
    if (upCase.error) return notify(dbMessage(upCase.error));
    const insRow = {
      kasus_id: id, tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: tanggal,
      status_suntikan: 'diberikan', tanggal_realisasi: tanggal, dicatat_oleh: state.user?.id || null
    };
    if (catatan) insRow.catatan = catatan;
    let ins = await supabaseClient.from('jadwal_var').insert(insRow);
    if (ins.error && 'catatan' in insRow && isMissingColError(ins.error)) {
      delete insRow.catatan;
      ins = await supabaseClient.from('jadwal_var').insert(insRow);
    }
    if (ins.error) return notify(dbMessage(ins.error));
    notify(`Suntikan pertama tercatat tanggal ${fmtDate(tanggal)}. Jadwal suntikan lanjutan belum tersusun dan dapat disusun di menu Jadwal Suntikan.`);
    invalidateAppCache('cases');
    return renderApp();
  }

  if (rows.every(r => r.status_suntikan === 'diberikan')) return notify('Semua suntikan pada jadwal ini sudah tercatat.');
  const stages = rows.map(r => ({
    value: String(r.id),
    label: `${r.nama_tahap || ('Tahap ' + r.tahap)} — ${fmtDate(r.tanggal_jadwal)}${r.status_suntikan === 'diberikan' ? ' (Sudah tercatat)' : ''}`,
    given: r.status_suntikan === 'diberikan'
  }));
  const hasil = await askInjectionDate({ pasien: c.nama_pasien, kode: c.kode_kasus, stages, validate: cekTanggal });
  if (!hasil) return;
  const { tanggal, catatan, tahapValue } = hasil;
  const salah = cekTanggal(tanggal);
  if (salah) return notify(salah);
  const picked = rows.find(r => String(r.id) === String(tahapValue)) || rows.find(r => r.status_suntikan !== 'diberikan');
  if (!picked || picked.status_suntikan === 'diberikan') return notify('Suntikan tersebut sudah tercatat sebelumnya.');

  const updPayload = { status_suntikan: 'diberikan', tanggal_realisasi: tanggal, dicatat_oleh: state.user?.id || null };
  if (catatan) updPayload.catatan = catatan;
  let up = await supabaseClient.from('jadwal_var').update(updPayload).eq('id', picked.id);
  if (up.error && 'catatan' in updPayload && isMissingColError(up.error)) {
    delete updPayload.catatan;
    up = await supabaseClient.from('jadwal_var').update(updPayload).eq('id', picked.id);
  }
  if (up.error) return notify(up.error.message);

  const rest = rows.filter(r => r.id !== picked.id && r.status_suntikan !== 'diberikan');
  const statusBaru = rest.length === 0 ? 'selesai' : (rest.some(r => r.tanggal_jadwal < todayISO()) ? 'terlambat' : 'aktif');
  if ((c.status_tersimpan ?? c.status) !== statusBaru) {
    const st = await supabaseClient.from('kasus_gigitan').update({ status: statusBaru }).eq('id', id);
    if (st.error) notify('Suntikan tercatat, tetapi status kasus belum diperbarui: ' + st.error.message);
  }
  notify(`${picked.nama_tahap} tercatat tanggal ${fmtDate(tanggal)}.` + (rest.length ? ` Suntikan berikutnya: ${fmtDate(rest[0].tanggal_jadwal)}.` : ' Seluruh suntikan sudah lengkap.'));
  invalidateAppCache('cases');
  renderApp();
}

/* ===== v10: tolak laporan warga (dengan alasan) dan buka kembali ===== */
const ALASAN_TOLAK = ['Laporan palsu / uji coba', 'Duplikat laporan', 'Data tidak lengkap atau tidak dapat dihubungi', 'Di luar wilayah layanan', 'Lainnya'];

function askRejectReason(info) {
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `
      <div class="modal card pad" role="dialog" aria-modal="true" aria-label="Tolak laporan">
        <h3>Tolak laporan</h3>
        <p class="help">${escapeHtml(info.pasien || '')} ${info.kode ? '· ' + escapeHtml(info.kode) : ''}</p>
        <div class="field"><label for="m_alasan">Alasan penolakan</label>
          <select id="m_alasan">${ALASAN_TOLAK.map(a => `<option>${escapeHtml(a)}</option>`).join('')}</select></div>
        <div class="field" style="margin-top:10px"><label for="m_catatan">Keterangan tambahan (wajib bila memilih "Lainnya")</label>
          <textarea id="m_catatan" maxlength="250"></textarea></div>
        <div class="notice" style="margin-top:12px">Pelapor akan melihat bahwa laporannya ditolak dan diminta datang ke puskesmas bila masih membutuhkan penanganan. Alasan hanya terlihat oleh petugas.</div>
        <div class="btn-row" style="margin-top:14px">
          <button class="btn danger" id="m_ok" type="button">Tolak laporan</button>
          <button class="btn" id="m_cancel" type="button">Batal</button>
        </div>
      </div>`;
    const done = mountModal(back, resolve, null);
    back.querySelector('#m_ok').addEventListener('click', () => {
      const pilihan = back.querySelector('#m_alasan').value;
      const catatan = back.querySelector('#m_catatan').value.trim();
      if (pilihan === 'Lainnya' && catatan.length < 3) return notify('Tulis keterangan alasan penolakan.');
      const alasan = catatan ? `${pilihan}: ${catatan}` : pilihan;
      if (alasan.length > 300) return notify('Alasan terlalu panjang (maksimal 300 karakter).');
      done(alasan);
    });
    back.querySelector('#m_cancel').addEventListener('click', () => done(null));
  });
}

async function rejectCase(event) {
  const id = event.currentTarget.dataset.id;
  const c = (state.casesCache || []).find(x => String(x.id) === String(id));
  if (!c) return notify('Data kasus tidak ditemukan. Segarkan halaman lalu coba lagi.');
  if (c.status !== 'menunggu_verifikasi') return notify('Hanya laporan yang menunggu verifikasi yang dapat ditolak.');
  const alasan = await askRejectReason({ pasien: c.nama_pasien, kode: c.kode_kasus });
  if (!alasan) return;
  if (CONFIG.DEMO_MODE) {
    c.status = 'ditolak'; c.status_laporan = 'ditolak'; c.alasan_penolakan = alasan;
  } else {
    const { error } = await supabaseClient.from('kasus_gigitan')
      .update({ status_laporan: 'ditolak', alasan_penolakan: alasan, verified_by: state.user?.id || null }).eq('id', id);
    if (error) return notify(dbMessage(error));
  }
  notify('Laporan ditolak.');
  invalidateAppCache('cases');
  closeCaseForm();
  renderApp();
}

async function reopenCase(event) {
  const id = event.currentTarget.dataset.id;
  const c = (state.casesCache || []).find(x => String(x.id) === String(id));
  if (!c) return notify('Data kasus tidak ditemukan. Segarkan halaman lalu coba lagi.');
  if (!(await askConfirm('Buka kembali laporan?', `Buka kembali laporan ${c.kode_kasus} agar dapat diperiksa ulang?`, 'Ya, buka kembali'))) return;
  if (CONFIG.DEMO_MODE) {
    c.status = 'menunggu_verifikasi'; c.status_laporan = 'menunggu_verifikasi'; c.alasan_penolakan = null;
  } else {
    const { error } = await supabaseClient.from('kasus_gigitan')
      .update({ status_laporan: 'menunggu_verifikasi', alasan_penolakan: null, verified_by: null }).eq('id', id);
    if (error) return notify(dbMessage(error));
  }
  notify('Laporan dibuka kembali dan menunggu pemeriksaan.');
  invalidateAppCache('cases');
  renderApp();
}

async function deleteCase(event) {
  const id = event.currentTarget.dataset.id;
  const c = (state.casesCache || []).find(x => String(x.id) === String(id));
  if (!(await askConfirm('Hapus data kasus?', `Hapus data kasus ${c ? `${c.kode_kasus} (${c.nama_pasien})` : 'ini'}? Tindakan ini tidak dapat dibatalkan.`, 'Ya, hapus'))) return;
  if (CONFIG.DEMO_MODE) {
    demoData.kasus = demoData.kasus.filter(x => x.id !== id);
    notify('Data demo dihapus.');
    closeCaseForm();
    return renderApp();
  }
  const { error } = await supabaseClient.from('kasus_gigitan').delete().eq('id', id);
  if (error) return notify(error.message);
  notify('Kasus dihapus.');
  invalidateAppCache('cases');
  closeCaseForm();
  renderApp();
}

function lateCard(r) {
  const lainnya = r.jumlah_terlewat > 1 ? ' (+' + (r.jumlah_terlewat - 1) + ' lainnya)' : '';
  return `<article class="case-card">
    <div class="case-card-head"><b>${escapeHtml(r.kode_kasus)}</b>${badgeStatus('terlambat')}</div>
    <div>${escapeHtml(r.nama_pasien)}</div>
    <dl class="case-card-info">
      <div><dt>Kontak</dt><dd>${telLink(r.kontak || r.kontak_pasien)}</dd></div>
      <div><dt>Wilayah</dt><dd>${escapeHtml(r.wilayah || r.wilayah_id || '—')}</dd></div>
      <div style="grid-column:1/-1"><dt>Jadwal terlewat</dt><dd>${fmtDate(r.jadwal_tanggal)}${r.tahap ? ' · ' + escapeHtml(r.tahap) : ''}${escapeHtml(lainnya)}</dd></div>
    </dl>
  </article>`;
}

function paintLate(view, semua) {
  const rows = computeLateCases(semua);
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Pemantauan</div><h1>Pasien Terlambat</h1><p>Pasien yang melewati jadwal dan perlu ditindaklanjuti.</p></div></div>
    <div class="card pad">${rows.length ? `<div class="cases-cards">${rows.map(lateCard).join('')}</div><div class="table-wrap cases-table"><table><thead><tr><th>Kode</th><th>Pasien</th><th>Kontak</th><th>Wilayah</th><th>Jadwal</th><th>Status</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${escapeHtml(r.kode_kasus)}</b></td><td>${escapeHtml(r.nama_pasien)}</td><td>${telLink(r.kontak || r.kontak_pasien)}</td><td>${escapeHtml(r.wilayah || r.wilayah_id || '—')}</td><td>${fmtDate(r.jadwal_tanggal)}<div class="help">${escapeHtml(r.tahap || '')}${r.jumlah_terlewat > 1 ? ' (+' + (r.jumlah_terlewat - 1) + ' lainnya)' : ''}</div></td><td>${badgeStatus('terlambat')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Tidak ada pasien terlambat.</div>'}</div>`;
}

async function renderLate(view) {
  await runSwrView(['cases'], ({ cases }) => paintLate(view, cases));
}

/* ===== Halaman Jadwal Suntikan: lihat seluruh jadwal, susun/ubah jadwal, dan upload CSV jadwal ===== */
const TAHAP_NAMA_DEFAULT = { 1: 'Suntikan pertama', 2: 'Suntikan berikutnya 1', 3: 'Suntikan berikutnya 2' };

function getJadwalIntervals(settings = []) {
  const d1Raw = settings.find(s => s.kode === 'jadwal_var_1' || s.kode === 'jadwal_1')?.nilai_angka;
  const d1 = d1Raw == null ? 0 : Number(d1Raw);
  const d2 = Number(settings.find(s => s.kode === 'jadwal_var_2' || s.kode === 'jadwal_2')?.nilai_angka);
  const d3 = Number(settings.find(s => s.kode === 'jadwal_var_3' || s.kode === 'jadwal_3')?.nilai_angka);
  return [Number.isFinite(d2) && d2 >= 0 ? d2 : 3, Number.isFinite(d3) && d3 >= 0 ? d3 : 7, Number.isFinite(d1) && d1 >= 0 ? d1 : 0];
}

function buildStagesFromBase(t1, d2, d3, d1 = 0) {
  return [
    { tahap: 1, nama_tahap: TAHAP_NAMA_DEFAULT[1], tanggal_jadwal: d1 ? addDaysISO(t1, d1) : t1, status_suntikan: 'belum' },
    { tahap: 2, nama_tahap: TAHAP_NAMA_DEFAULT[2], tanggal_jadwal: addDaysISO(t1, d2), status_suntikan: 'belum' },
    { tahap: 3, nama_tahap: TAHAP_NAMA_DEFAULT[3], tanggal_jadwal: addDaysISO(t1, d3), status_suntikan: 'belum' }
  ];
}

function readFileText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result || ''));
    fr.onerror = () => rej(fr.error || new Error('Gagal membaca berkas.'));
    fr.readAsText(file);
  });
}

function splitCsvLine(line, delim) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === delim && !inQ) {
      out.push(cur.trim()); cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseJadwalCsv(text, accessibleCases, d2, d3, d1 = 0) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return { items: [], errors: ['Berkas CSV kosong.'] };
  const delim = (lines[0].split(';').length > lines[0].split(',').length) ? ';' : ',';
  const start = /kode/i.test(splitCsvLine(lines[0], delim)[0]) ? 1 : 0;
  const byKode = new Map(accessibleCases.map(c => [String(c.kode_kasus || '').toLowerCase(), c]));
  const grouped = new Map();
  const errors = [];
  const isoRe = /^\d{4}-\d{2}-\d{2}$/;

  for (let idx = start; idx < lines.length; idx++) {
    const cols = splitCsvLine(lines[idx], delim);
    const no = idx + 1;
    if (cols.length < 2) { errors.push(`Baris ${no}: kolom kurang (minimal kode_kasus dan tanggal).`); continue; }
    const kode = cols[0];
    const target = byKode.get(kode.toLowerCase());
    if (!target) { errors.push(`Baris ${no}: kode kasus "${kode}" tidak ditemukan.`); continue; }

    if (cols.length === 2 || !/^\d+$/.test(cols[1])) {
      const t1 = cols[1];
      if (!isValidISODate(t1)) { errors.push(`Baris ${no}: tanggal tidak valid, gunakan format YYYY-MM-DD (${t1}).`); continue; }
      if (target.tanggal_gigitan && t1 < target.tanggal_gigitan) { errors.push(`Baris ${no}: tanggal suntikan (${t1}) lebih awal dari tanggal gigitan (${target.tanggal_gigitan}).`); continue; }
      const prevByTahap = new Map(jadwalKasus(target).map(j => [Number(j.tahap), j]));
      const stages = buildStagesFromBase(t1, d2, d3, d1).map(s => {
        const prev = prevByTahap.get(s.tahap);
        if (prev && prev.status === 'diberikan') {
          return { ...s, tanggal_jadwal: prev.tanggal || s.tanggal_jadwal, status_suntikan: 'diberikan', tanggal_realisasi: prev.tanggal_realisasi || prev.tanggal, dicatat_oleh: prev.dicatat_oleh || state.user?.id || null, catatan: prev.catatan || '' };
        }
        return s;
      });
      grouped.set(target.id, { kasus: target, tgl1: t1, stages });
    } else {
      const tahap = Number(cols[1]);
      const tgl = cols[2] || '';
      const rawStatus = (cols[3] || 'belum').toLowerCase();
      const status = (rawStatus === 'sudah' || rawStatus === 'sudah diberikan') ? 'diberikan' : rawStatus;
      if (!Number.isInteger(tahap) || tahap < 1 || tahap > 10) { errors.push(`Baris ${no}: tahap tidak valid (${cols[1]}).`); continue; }
      if (!isValidISODate(tgl)) { errors.push(`Baris ${no}: tanggal tidak valid, gunakan format YYYY-MM-DD (${tgl}).`); continue; }
      if (target.tanggal_gigitan && tgl < target.tanggal_gigitan) { errors.push(`Baris ${no}: tanggal jadwal (${tgl}) lebih awal dari tanggal gigitan (${target.tanggal_gigitan}).`); continue; }
      if (!['belum', 'diberikan', 'terlambat'].includes(status)) { errors.push(`Baris ${no}: status tidak valid (${cols[3]}).`); continue; }
      const entry = grouped.get(target.id) || { kasus: target, tgl1: target.tanggal_suntikan_pertama || '', stages: [] };
      const nama = TAHAP_NAMA_DEFAULT[tahap] || `Suntikan tahap ${tahap}`;
      entry.stages = entry.stages.filter(s => s.tahap !== tahap);
      entry.stages.push({ tahap, nama_tahap: nama, tanggal_jadwal: tgl, status_suntikan: status });
      if (tahap === 1) entry.tgl1 = tgl;
      grouped.set(target.id, entry);
    }
  }
  const items = [];
  for (const it of grouped.values()) {
    it.stages.sort((a, b) => a.tahap - b.tahap);
    let urutanValid = true;
    for (let i = 1; i < it.stages.length; i++) {
      if (it.stages[i].tanggal_jadwal < it.stages[i - 1].tanggal_jadwal) {
        errors.push(`Kasus ${it.kasus.kode_kasus}: tanggal tahap ${it.stages[i].tahap} (${it.stages[i].tanggal_jadwal}) lebih awal dari tahap ${it.stages[i - 1].tahap} (${it.stages[i - 1].tanggal_jadwal}).`);
        urutanValid = false;
        break;
      }
    }
    if (!urutanValid) continue;
    if (!it.tgl1 && it.stages.length) it.tgl1 = it.stages[0].tanggal_jadwal;
    items.push(it);
  }
  return { items, errors };
}

async function persistCaseSchedule(c, stages, tglPertama) {
  const t1 = tglPertama || stages[0]?.tanggal_jadwal || c.tanggal_suntikan_pertama || null;
  const hariIni = todayISO();
  const rest = stages.filter(s => s.status_suntikan !== 'diberikan');
  const nextStatus = rest.length === 0 ? 'selesai' : (rest.some(s => s.tanggal_jadwal < hariIni) ? 'terlambat' : 'aktif');

  if (CONFIG.DEMO_MODE) {
    c.tanggal_suntikan_pertama = t1;
    if (c.status === 'menunggu_verifikasi') c.status_laporan = 'terverifikasi';
    demoData.jadwal = demoData.jadwal.filter(j => j.kode_kasus !== c.kode_kasus);
    stages.forEach(s => demoData.jadwal.push({
      kode_kasus: c.kode_kasus, tahap: s.nama_tahap, tanggal: s.tanggal_jadwal, status: s.status_suntikan,
      tanggal_realisasi: s.status_suntikan === 'diberikan' ? (s.tanggal_realisasi || s.tanggal_jadwal) : null,
      dicatat_oleh: s.status_suntikan === 'diberikan' ? (s.dicatat_oleh || state.user?.id || null) : null,
      catatan: s.catatan || ''
    }));
    c.status = nextStatus;
    return;
  }

  const casePatch = { tanggal_suntikan_pertama: t1, status: nextStatus };
  if (c.status === 'menunggu_verifikasi' || c.status_laporan === 'menunggu_verifikasi') {
    casePatch.status_laporan = 'terverifikasi';
    casePatch.verified_by = state.user?.id || null;
  }
  const upCase = await supabaseClient.from('kasus_gigitan').update(casePatch).eq('id', c.id);
  if (upCase.error) throw upCase.error;

  const del = await supabaseClient.from('jadwal_var').delete().eq('kasus_id', c.id);
  if (del.error) throw del.error;

  const rows = stages.map(s => {
    const r = {
      kasus_id: c.id,
      tahap: s.tahap,
      nama_tahap: s.nama_tahap,
      tanggal_jadwal: s.tanggal_jadwal,
      status_suntikan: s.status_suntikan || 'belum',
      tanggal_realisasi: s.status_suntikan === 'diberikan' ? (s.tanggal_realisasi || s.tanggal_jadwal) : null,
      dicatat_oleh: s.status_suntikan === 'diberikan' ? (s.dicatat_oleh || state.user?.id || null) : null
    };
    if (s.catatan) r.catatan = s.catatan;
    return r;
  });
  let ins = await supabaseClient.from('jadwal_var').insert(rows);
  if (ins.error && rows.some(r => 'catatan' in r) && isMissingColError(ins.error)) {
    rows.forEach(r => delete r.catatan);
    ins = await supabaseClient.from('jadwal_var').insert(rows);
  }
  if (ins.error) throw ins.error;
}

function renderScheduleItemsHtml(c) {
  const rows = jadwalKasus(c);
  if (!rows.length) return '<span class="badge warn">Jadwal belum disusun</span>';
  const hariIni = todayISO();
  return `<ul class="jadwal-list">${rows.map(j => {
    const lewat = j.status !== 'diberikan' && j.tanggal < hariIni;
    const st = lewat ? 'terlambat' : j.status;
    const oleh = j.dicatat_oleh ? ` · oleh ${resolveUserName(j.dicatat_oleh)}` : '';
    const cat = j.catatan ? ` · ${j.catatan}` : '';
    return `<li class="jadwal-item${lewat ? ' late' : ''}">
      <span><b>${escapeHtml(j.nama)}</b> · ${fmtDate(j.tanggal)}${j.tanggal_realisasi ? ` (diberikan ${fmtDate(j.tanggal_realisasi)}${escapeHtml(oleh)})` : ''}${cat ? `<span class="help">${escapeHtml(cat)}</span>` : ''}</span>
      ${badgeStatus(st)}
    </li>`;
  }).join('')}</ul>`;
}

function filterScheduleCases(cases, query, statusFilter) {
  const q = String(query || '').trim().toLowerCase();
  return cases.filter(c => {
    const rows = jadwalKasus(c);
    if (statusFilter === 'terjadwal' && !rows.length) return false;
    if (statusFilter === 'belum_ada' && rows.length > 0) return false;
    if (statusFilter === 'terlambat' && c.status !== 'terlambat') return false;
    if (statusFilter === 'selesai' && c.status !== 'selesai') return false;
    if (!q) return true;
    return [c.kode_kasus, c.nama_pasien, c.wilayah, c.puskesmas, c.lokasi_kejadian].some(v => String(v || '').toLowerCase().includes(q));
  });
}

function scheduleCard(c, canWrite) {
  const rows = jadwalKasus(c);
  const canMark = c.status !== 'menunggu_verifikasi' && c.status !== 'selesai' && (!rows.length || rows.some(r => r.status !== 'diberikan'));
  return `<article class="case-card">
    <div class="case-card-head"><b>${escapeHtml(c.kode_kasus)}</b>${badgeStatus(c.status)}</div>
    <div>${escapeHtml(c.nama_pasien)} · <span class="help">${escapeHtml(c.wilayah || '—')}${c.puskesmas ? ' · ' + escapeHtml(c.puskesmas) : ''}</span></div>
    <div class="help">${escapeHtml(kelengkapanVarText(c))}</div>
    ${renderScheduleItemsHtml(c)}
    ${canWrite ? `<div class="btn-row">${canMark ? `<button class="btn small primary" data-action="mark-injection" data-id="${c.id}">Catat suntikan</button>` : ''}<button class="btn small" data-jadwal-edit="${c.id}">${rows.length ? 'Ubah jadwal' : 'Susun jadwal'}</button></div>` : ''}
  </article>`;
}

function scheduleTable(cases, canWrite) {
  if (!cases.length) return '<div class="empty">Tidak ada data jadwal yang cocok.</div>';
  return `<div class="cases-cards">${cases.map(c => scheduleCard(c, canWrite)).join('')}</div>
    <div class="table-wrap cases-table"><table><thead><tr><th>Kode &amp; Pasien</th><th>Wilayah</th><th>Rincian Jadwal VAR</th><th>Status</th>${canWrite ? '<th>Aksi</th>' : ''}</tr></thead>
    <tbody>${cases.map(c => {
      const rows = jadwalKasus(c);
      const canMark = c.status !== 'menunggu_verifikasi' && c.status !== 'selesai' && (!rows.length || rows.some(r => r.status !== 'diberikan'));
      return `<tr>
        <td><b>${escapeHtml(c.kode_kasus)}</b><div class="help">${escapeHtml(c.nama_pasien)}</div></td>
        <td>${escapeHtml(c.wilayah || c.wilayah_id || '—')}${c.puskesmas ? `<div class="help">${escapeHtml(c.puskesmas)}</div>` : ''}</td>
        <td>${renderScheduleItemsHtml(c)}</td>
        <td>${badgeStatus(c.status)}<div class="help">${escapeHtml(kelengkapanVarText(c))}</div></td>
        ${canWrite ? `<td><div class="btn-row">${canMark ? `<button class="btn small primary" data-action="mark-injection" data-id="${c.id}">Catat suntikan</button>` : ''}<button class="btn small" data-jadwal-edit="${c.id}">${rows.length ? 'Ubah jadwal' : 'Susun jadwal'}</button></div></td>` : ''}
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

function downloadCsvText(filename, content) {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function paintSchedules(view, semua, settings) {
  const all = semua.filter(c => c.status !== 'ditolak');
  state.casesCache = all;
  const [d2, d3, d1] = getJadwalIntervals(settings);
  const canWrite = state.role === 'administrator' || state.role === 'petugas';
  const query = state.scheduleSearch || '';
  const stFilter = state.scheduleFilter || 'semua';
  const wilayahOptions = [...new Set(all.map(c => c.wilayah || c.wilayah_id).filter(Boolean))].sort((a,b) => String(a).localeCompare(String(b)));
  const puskesmasOptions = [...new Set(all.map(c => c.puskesmas).filter(Boolean))].sort((a,b) => String(a).localeCompare(String(b)));
  state.scheduleWilayah = wilayahOptions.includes(state.scheduleWilayah) ? state.scheduleWilayah : '';
  state.schedulePuskesmas = puskesmasOptions.includes(state.schedulePuskesmas) ? state.schedulePuskesmas : '';
  const filtered = filterScheduleCases(all, query, stFilter)
    .filter(c => !state.scheduleWilayah || String(c.wilayah || c.wilayah_id || '') === state.scheduleWilayah)
    .filter(c => !state.schedulePuskesmas || String(c.puskesmas || '') === state.schedulePuskesmas);
  const jmlTerjadwal = all.filter(c => jadwalKasus(c).length > 0).length;
  const jmlBelum = all.length - jmlTerjadwal;
  const jmlTerlambat = all.filter(c => c.status === 'terlambat').length;
  const jadwalSemua = all.flatMap(c => jadwalKasus(c));
  const jmlDiberikan = jadwalSemua.filter(j => j.status === 'diberikan').length;
  const batasDekat = addDaysISO(todayISO(), 7);
  const jmlAkanDatang = jadwalSemua.filter(j => j.status !== 'diberikan' && j.tanggal >= todayISO() && j.tanggal <= batasDekat).length;

  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Pemantauan</div><h1>Jadwal Suntikan VAR</h1><p>Pantau jadwal suntikan per pasien, susun jadwal manual, atau unggah jadwal dari berkas CSV.</p></div>
    ${canWrite ? '<div class="btn-row btn-equal"><button class="btn primary" type="button" id="toggleScheduleForm">＋ Susun Jadwal</button><button class="btn" type="button" id="toggleUploadJadwal">↑ Upload Jadwal (CSV)</button></div>' : ''}</div>
    <div class="grid grid-3">
      ${statCard('Sudah terjadwal', jmlTerjadwal, 'Kasus memiliki jadwal VAR', '◷')}
      ${statCard('Belum ada jadwal', jmlBelum, 'Perlu disusun oleh petugas', '＋')}
      ${statCard('Jadwal terlewat', jmlTerlambat, 'Kasus dengan suntikan terlambat', '!')}
      ${statCard('Akan datang (7 hari)', jmlAkanDatang, 'Suntikan yang perlu dipersiapkan', '◷')}
      ${statCard('Suntikan tercatat', jmlDiberikan, 'Realisasi suntikan tersimpan', '✓')}
    </div>
    ${canWrite ? `
    <div id="scheduleFormWrap" class="card pad section-gap" style="display:none">
      <h3 style="margin-top:0">Susun / Ubah Jadwal Suntikan</h3>
      <div id="scheduleHint" class="notice" style="display:none;margin-bottom:12px"></div>
      <form id="scheduleForm" class="form-grid">
        <div class="field"><label for="js_kasus">Pilih kasus pasien</label><select id="js_kasus" required>${all.map(c => `<option value="${c.id}">${escapeHtml(c.kode_kasus)} — ${escapeHtml(c.nama_pasien)}</option>`).join('')}</select></div>
        <div class="field"><label for="js_tgl1">Tanggal suntikan pertama</label><input id="js_tgl1" type="date" required /></div>
        <div class="field"><label for="js_t1">Tahap 1 — Suntikan pertama${d1 ? ` (+${d1} hari)` : ''}</label><input id="js_t1" type="date" required /></div>
        <div class="field"><label for="js_t2">Tahap 2 — Suntikan berikutnya 1 (+${d2} hari)</label><input id="js_t2" type="date" required /></div>
        <div class="field"><label for="js_t3">Tahap 3 — Suntikan berikutnya 2 (+${d3} hari)</label><input id="js_t3" type="date" required /></div>
        <div class="field" style="align-self:end"><button class="btn" type="button" id="js_hitung">Hitung Ulang Tanggal Otomatis</button></div>
        <div class="field full"><div class="btn-row"><button class="btn primary" type="submit" id="scheduleSubmit">Simpan Jadwal</button><button class="btn" type="button" id="cancelSchedule">Batal</button></div></div>
      </form>
    </div>
    <div id="uploadJadwalWrap" class="card pad section-gap" style="display:none">
      <h3 style="margin-top:0">Upload Jadwal Suntikan (CSV)</h3>
      <p class="help" style="margin-top:0">Unggah berkas CSV berformat <code>kode_kasus,tanggal_suntikan_pertama</code> (otomatis menghitung 3 tahap sesuai Pengaturan: ${d1}, +${d2}, +${d3} hari) atau <code>kode_kasus,tahap,tanggal_jadwal,status_suntikan</code>.</p>
      <form id="uploadJadwalForm" class="upload-box">
        <div class="field"><label for="js_csv">Pilih berkas CSV jadwal</label><input id="js_csv" type="file" accept=".csv,text/csv" /></div>
        <div class="btn-row"><button class="btn small" type="button" id="downloadJadwalTpl">Unduh Template CSV</button></div>
        <div id="uploadJadwalPreview"></div>
        <div class="btn-row"><button class="btn primary" type="submit" id="uploadJadwalSubmit" disabled>Unggah &amp; Simpan Jadwal</button><button class="btn" type="button" id="cancelUploadJadwal">Batal</button></div>
      </form>
    </div>` : ''}
    <div class="card pad section-gap">
      <div class="kpi-row"><h3>Daftar jadwal suntikan</h3><span class="badge neutral" id="scheduleCount">${filtered.length} data</span></div>
      <div class="cases-tools">
        <div class="cases-tools-grid">
          <div class="field"><label for="cariJadwal">Cari jadwal</label><input id="cariJadwal" type="search" placeholder="Cari kode kasus, nama pasien, atau wilayah…" value="${escapeHtml(query)}" /></div>
          <div class="field"><label for="filterWilayahJadwal">Wilayah</label><select id="filterWilayahJadwal"><option value="">Semua wilayah</option>${wilayahOptions.map(w => `<option value="${escapeHtml(w)}"${state.scheduleWilayah===w?' selected':''}>${escapeHtml(w)}</option>`).join('')}</select></div>
          <div class="field"><label for="filterPuskesmasJadwal">Puskesmas</label><select id="filterPuskesmasJadwal"><option value="">Semua puskesmas</option>${puskesmasOptions.map(w => `<option value="${escapeHtml(w)}"${state.schedulePuskesmas===w?' selected':''}>${escapeHtml(w)}</option>`).join('')}</select></div>
          <div class="field"><label for="filterStatusJadwal">Status jadwal</label><select id="filterStatusJadwal">
            <option value="semua"${stFilter==='semua'?' selected':''}>Semua status</option>
            <option value="terjadwal"${stFilter==='terjadwal'?' selected':''}>Sudah terjadwal</option>
            <option value="belum_ada"${stFilter==='belum_ada'?' selected':''}>Belum ada jadwal</option>
            <option value="terlambat"${stFilter==='terlambat'?' selected':''}>Ada suntikan terlambat</option>
            <option value="selesai"${stFilter==='selesai'?' selected':''}>Selesai</option>
          </select></div>
        </div>
      </div>
      <div id="scheduleList">${scheduleTable(filtered, canWrite)}</div>
    </div>`;

  const bindRowEditButtons = () => {
    view.querySelectorAll('[data-jadwal-edit]').forEach(b => b.addEventListener('click', () => openManualSchedule(b.dataset.jadwalEdit)));
  };
  const applyScheduleFilter = () => {
    const hasil = filterScheduleCases(all, state.scheduleSearch || '', state.scheduleFilter || 'semua')
      .filter(c => !state.scheduleWilayah || String(c.wilayah || c.wilayah_id || '') === state.scheduleWilayah)
      .filter(c => !state.schedulePuskesmas || String(c.puskesmas || '') === state.schedulePuskesmas);
    const listEl = document.getElementById('scheduleList');
    const countEl = document.getElementById('scheduleCount');
    if (listEl) listEl.innerHTML = scheduleTable(hasil, canWrite);
    if (countEl) countEl.textContent = `${hasil.length} data`;
    bindRowEditButtons();
    bindNav();
  };
  const cari = document.getElementById('cariJadwal');
  if (cari) cari.addEventListener('input', () => { state.scheduleSearch = cari.value; applyScheduleFilter(); });
  const stSel = document.getElementById('filterStatusJadwal');
  if (stSel) stSel.addEventListener('change', () => { state.scheduleFilter = stSel.value; applyScheduleFilter(); });
  const wilayahSel = document.getElementById('filterWilayahJadwal');
  if (wilayahSel) wilayahSel.addEventListener('change', () => { state.scheduleWilayah = wilayahSel.value; applyScheduleFilter(); });
  const puskesmasSel = document.getElementById('filterPuskesmasJadwal');
  if (puskesmasSel) puskesmasSel.addEventListener('change', () => { state.schedulePuskesmas = puskesmasSel.value; applyScheduleFilter(); });

  const fillDatesFromBase = (baseDate) => {
    if (!baseDate) return;
    const st = buildStagesFromBase(baseDate, d2, d3, d1);
    document.getElementById('js_t1').value = st[0].tanggal_jadwal;
    document.getElementById('js_t2').value = st[1].tanggal_jadwal;
    document.getElementById('js_t3').value = st[2].tanggal_jadwal;
  };
  const openManualSchedule = (caseId) => {
    const wrap = document.getElementById('scheduleFormWrap');
    const upWrap = document.getElementById('uploadJadwalWrap');
    const hint = document.getElementById('scheduleHint');
    if (!wrap) return;
    if (upWrap) upWrap.style.display = 'none';
    const sel = document.getElementById('js_kasus');
    if (caseId) sel.value = caseId;
    const c = all.find(x => String(x.id) === String(sel.value));
    const existing = c ? jadwalKasus(c) : [];
    const base = c?.tanggal_suntikan_pertama || existing[0]?.tanggal || todayISO();
    if (hint) {
      if (c && !c.tanggal_suntikan_pertama && !existing.length) {
        hint.textContent = 'Tanggal suntikan pertama pasien ini belum tercatat. Pastikan tanggal suntikan pertama diisi sebelum menyimpan jadwal lanjutan.';
        hint.style.display = 'block';
      } else {
        hint.style.display = 'none';
      }
    }
    document.getElementById('js_tgl1').value = base;
    if (existing.length >= 3) {
      document.getElementById('js_t1').value = existing[0].tanggal;
      document.getElementById('js_t2').value = existing[1].tanggal;
      document.getElementById('js_t3').value = existing[2].tanggal;
    } else fillDatesFromBase(base);
    wrap.style.display = 'block';
    if (wrap.scrollIntoView) wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  bindRowEditButtons();

  if (canWrite) {
    document.getElementById('toggleScheduleForm').addEventListener('click', () => {
      if (!all.length) return notify('Belum ada kasus untuk dijadwalkan.');
      const wrap = document.getElementById('scheduleFormWrap');
      if (wrap.style.display === 'none') openManualSchedule(all[0].id);
      else wrap.style.display = 'none';
    });
    document.getElementById('cancelSchedule').addEventListener('click', () => { document.getElementById('scheduleFormWrap').style.display = 'none'; });
    document.getElementById('js_kasus').addEventListener('change', (e) => openManualSchedule(e.target.value));
    document.getElementById('js_tgl1').addEventListener('change', (e) => fillDatesFromBase(e.target.value));
    document.getElementById('js_hitung').addEventListener('click', () => {
      const tgl = document.getElementById('js_tgl1').value;
      if (!tgl) return notify('Tanggal suntikan pertama belum tercatat dan perlu diisi lebih dulu.');
      fillDatesFromBase(tgl);
    });

    document.getElementById('scheduleForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const c = all.find(x => String(x.id) === String(document.getElementById('js_kasus').value));
      if (!c) return notify('Kasus tidak ditemukan.');
      const tgl1 = document.getElementById('js_tgl1').value;
      const t1 = document.getElementById('js_t1').value;
      const t2 = document.getElementById('js_t2').value;
      const t3 = document.getElementById('js_t3').value;
      if (!tgl1 || !t1 || !t2 || !t3) return notify('Lengkapi seluruh tanggal jadwal suntikan.');
      if (!isValidISODate(tgl1) || !isValidISODate(t1) || !isValidISODate(t2) || !isValidISODate(t3)) return notify('Format tanggal jadwal tidak valid.');
      if (c.tanggal_gigitan && (tgl1 < c.tanggal_gigitan || t1 < c.tanggal_gigitan)) return notify('Tanggal suntikan pertama tidak boleh lebih awal dari tanggal gigitan.');
      if (t2 < t1 || t3 < t2) return notify('Urutan tanggal tahap 1, 2, dan 3 harus berurutan.');
      if (jadwalKasus(c).length && !(await askConfirm('Ganti jadwal lama?', `Kasus ${c.kode_kasus} sudah memiliki jadwal. Simpan dan ganti dengan jadwal baru?`, 'Ya, simpan jadwal'))) return;

      const btn = document.getElementById('scheduleSubmit');
      if (btn && btn.disabled) return;
      if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan…'; }
      try {
        const prevByTahap = new Map(jadwalKasus(c).map(j => [Number(j.tahap), j]));
        const stages = [[1, t1], [2, t2], [3, t3]].map(([tahap, tanggal]) => {
          const prev = prevByTahap.get(tahap);
          const keepGiven = prev && prev.status === 'diberikan' && prev.tanggal === tanggal;
          return {
            tahap,
            nama_tahap: TAHAP_NAMA_DEFAULT[tahap],
            tanggal_jadwal: tanggal,
            status_suntikan: keepGiven ? 'diberikan' : 'belum',
            ...(keepGiven ? { tanggal_realisasi: prev.tanggal_realisasi || tanggal, dicatat_oleh: prev.dicatat_oleh || state.user?.id || null, catatan: prev.catatan || '' } : {})
          };
        });
        await persistCaseSchedule(c, stages, tgl1);
        invalidateAppCache('cases');
        notify(`Jadwal suntikan untuk ${c.kode_kasus} berhasil disimpan.`);
        renderApp();
      } catch (err) {
        notify(dbMessage(err));
      } finally {
        if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = 'Simpan Jadwal'; }
      }
    });

    let parsedUpload = null;
    document.getElementById('toggleUploadJadwal').addEventListener('click', () => {
      const wrap = document.getElementById('uploadJadwalWrap');
      const sWrap = document.getElementById('scheduleFormWrap');
      if (sWrap) sWrap.style.display = 'none';
      const open = wrap.style.display === 'none';
      wrap.style.display = open ? 'block' : 'none';
      if (open && wrap.scrollIntoView) wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    document.getElementById('cancelUploadJadwal').addEventListener('click', () => { document.getElementById('uploadJadwalWrap').style.display = 'none'; });
    document.getElementById('downloadJadwalTpl').addEventListener('click', () => {
      const sampleKode = all[0]?.kode_kasus || 'KAS-260930-A1';
      downloadCsvText('template-jadwal-var.csv', `kode_kasus,tanggal_suntikan_pertama\r\n${sampleKode},${todayISO()}\r\n`);
    });
    document.getElementById('js_csv').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      const prevEl = document.getElementById('uploadJadwalPreview');
      const submitBtn = document.getElementById('uploadJadwalSubmit');
      if (!file) { parsedUpload = null; prevEl.innerHTML = ''; submitBtn.disabled = true; return; }
      const text = await readFileText(file);
      parsedUpload = parseJadwalCsv(text, all, d2, d3, d1);
      const errHtml = parsedUpload.errors.length ? `<div class="notice danger">${parsedUpload.errors.map(escapeHtml).join('<br>')}</div>` : '';
      const rowsHtml = parsedUpload.items.length
        ? `<div class="table-wrap"><table><thead><tr><th>Kode kasus</th><th>Pasien</th><th>Jumlah tahap</th><th>Tanggal awal</th></tr></thead><tbody>${parsedUpload.items.map(it => `<tr><td><b>${escapeHtml(it.kasus.kode_kasus)}</b></td><td>${escapeHtml(it.kasus.nama_pasien)}</td><td>${it.stages.length} tahap</td><td>${fmtDate(it.tgl1)}</td></tr>`).join('')}</tbody></table></div>`
        : '';
      prevEl.innerHTML = errHtml + rowsHtml;
      submitBtn.disabled = parsedUpload.items.length === 0;
    });
    document.getElementById('uploadJadwalForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!parsedUpload || !parsedUpload.items.length) return notify('Pilih berkas CSV jadwal yang valid terlebih dahulu.');
      const akanDitumpuk = parsedUpload.items.filter(it => jadwalKasus(it.kasus).length > 0);
      if (akanDitumpuk.length) {
        const sample = akanDitumpuk.slice(0, 3).map(it => it.kasus.kode_kasus).join(', ') + (akanDitumpuk.length > 3 ? ', …' : '');
        if (!(await askConfirm('Ganti jadwal lama?', `${akanDitumpuk.length} kasus (${sample}) sudah memiliki jadwal. Simpan dan ganti dengan data CSV?`, 'Ya, unggah jadwal'))) return;
      }
      const btn = document.getElementById('uploadJadwalSubmit');
      if (btn && btn.disabled) return;
      if (btn) { btn.disabled = true; btn.textContent = 'Mengunggah…'; }
      let savedCount = 0;
      try {
        for (const it of parsedUpload.items) {
          await persistCaseSchedule(it.kasus, it.stages, it.tgl1);
          savedCount++;
        }
        invalidateAppCache('cases');
        notify(`${parsedUpload.items.length} jadwal kasus berhasil diunggah.`);
        renderApp();
      } catch (err) {
        if (savedCount > 0) {
          invalidateAppCache('cases');
          renderApp();
        }
        notify((savedCount > 0 ? `${savedCount} jadwal tersimpan sebelum galat: ` : '') + dbMessage(err));
      } finally {
        if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = 'Unggah & Simpan Jadwal'; }
      }
    });
  }
}

async function renderSchedules(view) {
  await runSwrView(['cases', 'settings'], ({ cases, settings }) => paintSchedules(view, cases, settings));
  ensureUserNamesLoaded(() => {
    const e = getMemCache().entries;
    if (state.page === 'jadwal' && e.cases && e.settings && !hasOpenInputUi()) { paintSchedules(view, e.cases, e.settings); bindNav(); }
  });
}

/* ===== v9: filter periode & wilayah untuk Peta, Klaster, dan Laporan ===== */
function filterDefault(page) {
  // Klaster: bawaan 90 hari terakhir (nilai prototipe; dapat diubah pada filter).
  if (page === 'klaster') return { dari: addDaysISO(todayISO(), -90), sampai: todayISO(), wilayah: '' };
  return { dari: '', sampai: '', wilayah: '' };
}
function getFilter(page) {
  state.filters = state.filters || {};
  if (!state.filters[page]) state.filters[page] = filterDefault(page);
  return state.filters[page];
}
function namaWilayah(c) { return c.wilayah || c.wilayah_id || 'Tidak diketahui'; }
function cocokFilter(c, f) {
  const t = c.tanggal_gigitan || '';
  return (!f.dari || t >= f.dari) && (!f.sampai || (t !== '' && t <= f.sampai)) && (!f.wilayah || namaWilayah(c) === f.wilayah);
}
// Laporan warga yang belum diperiksa petugas tidak dihitung sebagai kasus.
function terapkanFilter(cases, f) { return cases.filter(c => c.status !== 'menunggu_verifikasi' && cocokFilter(c, f)); }
function jumlahMenunggu(cases, f) { return cases.filter(c => c.status === 'menunggu_verifikasi' && cocokFilter(c, f)).length; }
function labelFilter(f, denganWilayah) {
  const periode = (f.dari || f.sampai) ? `${f.dari ? fmtDate(f.dari) : 'awal data'} – ${f.sampai ? fmtDate(f.sampai) : 'sekarang'}` : 'semua periode';
  return `Periode (tanggal kejadian): ${periode}${denganWilayah ? ' · Wilayah: ' + (f.wilayah || 'semua wilayah') : ''}`;
}

function filterBar(page, allCases, { wilayah = true } = {}) {
  const f = getFilter(page);
  const daftar = [...new Set(allCases.map(namaWilayah))].sort((a, b) => a.localeCompare(b));
  const presets = [[7, '7 hari'], [30, '30 hari'], [90, '90 hari'], [0, 'Semua']];
  return `<form id="filterForm" class="card pad filter-bar no-print">
    <div class="field"><label>Dari tanggal kejadian</label><input id="flt_dari" type="date" value="${escapeHtml(f.dari)}" /></div>
    <div class="field"><label>Sampai tanggal</label><input id="flt_sampai" type="date" value="${escapeHtml(f.sampai)}" /></div>
    ${wilayah ? `<div class="field"><label>Wilayah</label><select id="flt_wilayah"><option value="">Semua wilayah</option>${daftar.map(n => `<option value="${escapeHtml(n)}"${n === f.wilayah ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></div>` : ''}
    <div class="btn-row"><button class="btn primary" type="submit">Terapkan</button><button class="btn" type="button" id="flt_reset">Reset</button></div>
    <div class="btn-row"><span class="help">Periode cepat:</span>${presets.map(([d, l]) => `<button class="btn" type="button" data-preset="${d}">${l}</button>`).join('')}</div>
  </form>`;
}
function bindFilterBar(page, { wilayah = true, onChange = renderApp } = {}) {
  const form = document.getElementById('filterForm');
  if (!form) return;
  const set = (patch) => { state.filters[page] = { ...getFilter(page), ...patch }; return onChange(); };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const dari = document.getElementById('flt_dari').value, sampai = document.getElementById('flt_sampai').value;
    if (dari && sampai && dari > sampai) return notify('Tanggal awal tidak boleh setelah tanggal akhir.');
    set({ dari, sampai, wilayah: wilayah ? document.getElementById('flt_wilayah').value : '' });
  });
  document.getElementById('flt_reset').addEventListener('click', () => { state.filters[page] = filterDefault(page); onChange(); });
  form.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
    const d = Number(b.dataset.preset);
    set(d ? { dari: addDaysISO(todayISO(), -d), sampai: todayISO() } : { dari: '', sampai: '' });
  }));
}

function spreadOverlappingCoords(cases, koordinatFn) {
  const groups = new Map();
  cases.forEach((c, idx) => {
    const [la, ln] = koordinatFn(c);
    const key = `${la.toFixed(4)},${ln.toFixed(4)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ c, idx, la, ln });
  });
  const result = new Array(cases.length);
  groups.forEach((list) => {
    if (list.length === 1) {
      const it = list[0];
      result[it.idx] = { lat: it.la, lng: it.ln, stacked: 1 };
      return;
    }
    const radius = 0.0005; // ~55m agar pin yang bertumpuk terlihat rapi berdampingan di zoom jalan/kota tanpa bergeser terlalu jauh
    list.forEach((it, i) => {
      const angle = (2 * Math.PI * i) / list.length;
      result[it.idx] = {
        lat: it.la + radius * Math.cos(angle),
        lng: it.ln + radius * Math.sin(angle),
        stacked: list.length
      };
    });
  });
  return result;
}

function paintMap(view, semua) {
  const all = semua.filter(c => c.status !== 'ditolak');
  const f = getFilter('peta');
  const cases = terapkanFilter(all, f);
  const menunggu = jumlahMenunggu(all, f);
  const koordinat = (c) => [Number(c.lat ?? c.latitude), Number(c.lng ?? c.longitude)];
  const berkoordinat = cases.filter(c => { const [la, ln] = koordinat(c); return la && ln; });
  const berkoordinatNtt = berkoordinat.filter(c => { const [la, ln] = koordinat(c); return isInNttBounds(la, ln); });
  const berkoordinatLuar = berkoordinat.filter(c => { const [la, ln] = koordinat(c); return !isInNttBounds(la, ln); });

  const jmlTerlambat = cases.filter(c => c.status === 'terlambat').length;
  const jmlAktif = cases.filter(c => c.status === 'aktif').length;
  const jmlSelesai = cases.filter(c => c.status === 'selesai').length;

  const perWilayah = {};
  const detailWilayah = {};
  cases.forEach(c => {
    const w = namaWilayah(c);
    perWilayah[w] = (perWilayah[w] || 0) + 1;
    if (!detailWilayah[w]) detailWilayah[w] = { total: 0, aktif: 0, terlambat: 0, selesai: 0 };
    detailWilayah[w].total++;
    if (c.status === 'terlambat') detailWilayah[w].terlambat++;
    else if (c.status === 'selesai') detailWilayah[w].selesai++;
    else detailWilayah[w].aktif++;
  });
  const baris = Object.entries(perWilayah).sort((a, b) => b[1] - a[1]);

  // Daftar chip wilayah berasal dari seluruh kasus pada periode terpilih (agar tetap bisa pindah antar wilayah saat 1 wilayah dipilih)
  const casesPeriode = terapkanFilter(all, { ...f, wilayah: '' });
  const chipMap = {};
  casesPeriode.forEach(c => {
    const w = namaWilayah(c);
    if (!chipMap[w]) chipMap[w] = { total: 0, terlambat: 0 };
    chipMap[w].total++;
    if (c.status === 'terlambat') chipMap[w].terlambat++;
  });
  const chipRows = Object.entries(chipMap).sort((a, b) => b[1].total - a[1].total);

  const terbaru = f.wilayah ? [...cases].sort((a, b) => (b.tanggal_gigitan || '').localeCompare(a.tanggal_gigitan || '')).slice(0, 5) : [];
  const wilRows = CONFIG.DEMO_MODE ? demoData.wilayah : (state.wilayah || []);
  const luarInfo = berkoordinatLuar.length
    ? `<div class="notice" style="margin-bottom:12px"><b>${berkoordinatLuar.length} kasus memiliki koordinat di luar wilayah NTT</b> (${berkoordinatLuar.slice(0, 3).map(c => escapeHtml(c.kode_kasus)).join(', ')}${berkoordinatLuar.length > 3 ? ', …' : ''}). Peta tetap difokuskan ke wilayah NTT; perbaiki koordinat kasus di menu Kasus Gigitan.</div>`
    : '';
  const tanpaKoord = cases.length - berkoordinat.length;
  const infoRingkas = `${escapeHtml(labelFilter(f, true))} · ${cases.length} kasus terverifikasi (${berkoordinat.length} punya titik lokasi${tanpaKoord ? `, ${tanpaKoord} tanpa koordinat` : ''})${menunggu ? ` · ${menunggu} laporan warga menunggu verifikasi tidak ditampilkan` : ''}.`;

  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Sebaran</div><h1>Peta Sebaran Kasus NTT</h1><p>Lihat sebaran kasus gigitan dan status vaksinasi per kabupaten/kota di NTT. Klik nama wilayah atau pin berwarna di peta untuk melihat detail kasus.</p></div><div class="btn-row no-print"><button class="btn" type="button" id="focusMapNtt">⌖ Lihat Seluruh NTT</button><button class="btn" data-action="refresh">↻ Segarkan</button></div></div>
    ${filterBar('peta', all)}
    <div class="grid grid-4 map-kpi-grid">
      ${statCard('Kasus di peta', cases.length, `${baris.length} wilayah · ${berkoordinat.length} berkoordinat`, '⌖')}
      ${statCard('Perlu tindak lanjut', jmlTerlambat, 'Pasien terlambat suntik', '!')}
      ${statCard('Sedang dipantau', jmlAktif, 'Kasus aktif berjalan', '◷')}
      ${statCard('Selesai vaksinasi', jmlSelesai, 'Seluruh suntikan lengkap', '✓')}
    </div>
    <div class="card pad section-gap">
      ${luarInfo}
      ${chipRows.length ? `<div class="map-chips no-print" role="group" aria-label="Pilih cepat wilayah NTT">
        <button type="button" class="map-chip${!f.wilayah ? ' active' : ''}" data-map-chip="">Semua NTT <b>${casesPeriode.length}</b></button>
        ${chipRows.map(([w, st]) => `<button type="button" class="map-chip${f.wilayah === w ? ' active' : ''}${st.terlambat ? ' has-late' : ''}" data-map-chip="${escapeHtml(w)}">${st.terlambat ? '<i class="chip-dot-late" aria-hidden="true"></i>' : ''}${escapeHtml(w)} <b>${st.total}</b></button>`).join('')}
      </div>` : ''}
      <p class="help" style="margin:0 0 10px">${infoRingkas}</p>
      <div id="map"></div>
      <div class="map-legend" aria-label="Legenda peta">
        <span class="map-legend-item"><span class="legend-dot legend-dot-late" aria-hidden="true"></span>Pin lokasi: Terlambat</span>
        <span class="map-legend-item"><span class="legend-dot legend-dot-active" aria-hidden="true"></span>Aktif</span>
        <span class="map-legend-item"><span class="legend-dot legend-dot-done" aria-hidden="true"></span>Selesai</span>
        <span class="map-legend-item"><span class="legend-circle" aria-hidden="true"></span>Lingkaran wilayah (arahkan kursor / klik)</span>
        <span class="map-legend-note">Peta: Leaflet &amp; OpenStreetMap</span>
      </div>
    </div>
    <div class="card pad section-gap"><h3 style="margin-top:0">Jumlah kasus per wilayah</h3><div class="table-wrap"><table><thead><tr><th>Wilayah</th><th>Jumlah</th><th>Rincian status</th><th class="no-print"></th></tr></thead><tbody>${baris.length ? baris.map(([w, n]) => {
      const d = detailWilayah[w] || { aktif: 0, terlambat: 0, selesai: 0 };
      const stBadges = [
        d.terlambat ? `<span class="badge danger">${d.terlambat} terlambat</span>` : '',
        d.aktif ? `<span class="badge success">${d.aktif} aktif</span>` : '',
        d.selesai ? `<span class="badge info">${d.selesai} selesai</span>` : ''
      ].filter(Boolean).join(' ');
      return `<tr><td><b>${escapeHtml(w)}</b></td><td>${n}</td><td><div class="btn-row" style="gap:6px">${stBadges || '—'}</div></td><td class="no-print"><button class="btn small" data-wilayah="${escapeHtml(w)}">Lihat</button></td></tr>`;
    }).join('') : '<tr><td colspan="4">Belum ada kasus gigitan yang tercatat pada periode atau wilayah ini.</td></tr>'}</tbody></table></div></div>
    ${f.wilayah ? `<div class="card pad section-gap"><div class="kpi-row"><h3 style="margin:0">Kasus terbaru di ${escapeHtml(f.wilayah)}</h3><button class="btn small no-print" type="button" id="clearMapWilayah">Semua wilayah</button></div><div class="table-wrap"><table><thead><tr><th>Kode</th><th>Tanggal kejadian</th><th>Status</th></tr></thead><tbody>${terbaru.length ? terbaru.map(c => `<tr><td>${escapeHtml(c.kode_kasus)}${c.puskesmas ? `<div class="help">${escapeHtml(c.puskesmas)}</div>` : ''}</td><td>${fmtDate(c.tanggal_gigitan)}</td><td>${badgeStatus(c.status)}</td></tr>`).join('') : '<tr><td colspan="3">Belum ada kasus.</td></tr>'}</tbody></table></div></div>` : ''}`;

  const repaint = () => {
    const latest = CONFIG.DEMO_MODE ? semua : (getMemCache().entries.cases || semua);
    paintMap(view, latest);
    bindNav();
  };
  bindFilterBar('peta', { onChange: repaint });
  view.querySelectorAll('[data-wilayah]').forEach(b => b.addEventListener('click', () => { state.filters.peta = { ...getFilter('peta'), wilayah: b.dataset.wilayah }; repaint(); }));
  view.querySelectorAll('[data-map-chip]').forEach(b => b.addEventListener('click', () => { state.filters.peta = { ...getFilter('peta'), wilayah: b.dataset.mapChip }; repaint(); }));
  const clrWil = document.getElementById('clearMapWilayah');
  if (clrWil) clrWil.addEventListener('click', () => { state.filters.peta = { ...getFilter('peta'), wilayah: '' }; repaint(); });
  if (state.map) { try { state.map.remove(); } catch (err) { /* peta lama sudah hilang */ } state.map = null; }
  if (typeof L === 'undefined') {
    document.getElementById('map').innerHTML = '<div class="notice" style="margin:12px">Peta belum dapat ditampilkan. Periksa koneksi internet, lalu muat ulang halaman. Jumlah kasus per wilayah tetap tersedia di bawah.</div>';
  } else {
    state.map = L.map('map', {
      minZoom: 6,
      maxBounds: [[-14.5, 113.0], [-4.0, 131.0]],
      maxBoundsViscosity: 0.75
    }).setView(NTT_CENTER, 7);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(state.map);
    const wilCoords = [];
    const casesByWilNtt = {};
    berkoordinatNtt.forEach(c => {
      const w = namaWilayah(c);
      if (!casesByWilNtt[w]) casesByWilNtt[w] = [];
      casesByWilNtt[w].push(koordinat(c));
    });

    if (typeof L.circle === 'function' || typeof L.circleMarker === 'function') {
      baris.forEach(([wNama, n]) => {
        const ptsWil = casesByWilNtt[wNama] || [];
        let ll = koordinatWilayah(wNama, wilRows);
        if (!ll && ptsWil.length) {
          ll = [
            ptsWil.reduce((s, p) => s + p[0], 0) / ptsWil.length,
            ptsWil.reduce((s, p) => s + p[1], 0) / ptsWil.length
          ];
        }
        if (!ll) return;
        wilCoords.push(ll);

        // Gunakan radius geografis murni sesuai luas wilayah (mis. Kota Kupang ~7.5 km) agar ikut mengecil/membesar alami bersama peta saat di-zoom
        let geoMeters = radiusWilayahMeter(wNama);
        if (ptsWil.length) {
          const maxKm = ptsWil.reduce((m, p) => Math.max(m, jarakKm(ll[0], ll[1], p[0], p[1])), 0);
          geoMeters = Math.max(geoMeters, Math.min(45000, Math.round(maxKm * 1000 + 800)));
        }

        const det = detailWilayah[wNama] || { aktif: 0, terlambat: 0, selesai: 0 };
        const hasLate = det.terlambat > 0;
        const styleZona = {
          color: hasLate ? '#b42332' : '#087f78',
          fillColor: hasLate ? '#ef4444' : '#14b8a6',
          fillOpacity: 0.2,
          weight: 2
        };
        const cm = typeof L.circle === 'function'
          ? L.circle(ll, { ...styleZona, radius: geoMeters }).addTo(state.map)
          : L.circleMarker(ll, { ...styleZona, radius: Math.min(28, 10 + n * 4) }).addTo(state.map);
        const tipHtml = `<b>${escapeHtml(wNama)}</b><br>${n} kasus`
          + (det.terlambat ? ` · <span style="color:#b42332">${det.terlambat} terlambat</span>` : '')
          + (det.aktif ? ` · ${det.aktif} aktif` : '')
          + (det.selesai ? ` · ${det.selesai} selesai` : '')
          + '<br><small>Klik untuk fokus ke wilayah ini</small>';
        if (cm && typeof cm.bindTooltip === 'function') cm.bindTooltip(tipHtml, { direction: 'top' });
        else if (cm && typeof cm.bindPopup === 'function') cm.bindPopup(tipHtml);
        if (cm && typeof cm.on === 'function') {
          cm.on('click', () => { state.filters.peta = { ...getFilter('peta'), wilayah: wNama }; repaint(); });
        }
      });
    }

    const posisi = spreadOverlappingCoords(berkoordinat, koordinat);
    const hasDivIcon = typeof L.divIcon === 'function';
    berkoordinat.forEach((c, idx) => {
      const [origLa, origLn] = koordinat(c);
      const pos = posisi[idx];
      const stKey = c.status === 'terlambat' ? 'late' : (c.status === 'selesai' ? 'done' : 'active');
      const markerOpts = hasDivIcon ? {
        icon: L.divIcon({
          className: 'map-case-pin-wrap',
          html: `<span class="map-case-pin pin-${stKey}" title="${escapeHtml(c.nama_pasien || c.kode_kasus)}"></span>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7]
        }),
        zIndexOffset: 200
      } : undefined;
      const luarTag = isInNttBounds(origLa, origLn) ? '' : '<div style="color:#b42332;font-weight:700;margin-top:4px">⚠ Koordinat di luar NTT</div>';
      const tumpukTag = pos.stacked > 1 ? `<div style="color:#526478;font-size:11px;margin-top:4px">Ada ${pos.stacked} kasus di titik berdekatan (digeser tipis agar semua pin terlihat).</div>` : '';
      const popupHtml = `<div class="map-popup">
        <div class="map-popup-head"><b>${escapeHtml(c.nama_pasien || 'Pasien')}</b> ${badgeStatus(c.status)}</div>
        <div class="map-popup-meta"><code>${escapeHtml(c.kode_kasus)}</code> · ${escapeHtml(namaWilayah(c))}</div>
        ${c.lokasi_kejadian ? `<div class="map-popup-row">Lokasi: ${escapeHtml(c.lokasi_kejadian)}</div>` : ''}
        ${c.puskesmas ? `<div class="map-popup-row">Puskesmas: ${escapeHtml(c.puskesmas)}</div>` : ''}
        <div class="map-popup-row">Gigitan: ${fmtDate(c.tanggal_gigitan)} · VAR: ${escapeHtml(kelengkapanVarText(c))}</div>
        ${tumpukTag}${luarTag}
      </div>`;
      const mk = markerOpts ? L.marker([pos.lat, pos.lng], markerOpts) : L.marker([pos.lat, pos.lng]);
      mk.addTo(state.map).bindPopup(popupHtml);
    });

    const syncZoomScale = () => {
      const mapEl = document.getElementById('map');
      if (!state.map || !mapEl || typeof state.map.getZoom !== 'function') return;
      const z = state.map.getZoom();
      mapEl.classList.toggle('map-zoom-far', z <= 7);
      mapEl.classList.toggle('map-zoom-mid', z > 7 && z <= 10);
      mapEl.classList.toggle('map-zoom-near', z > 10);
    };
    if (typeof state.map.on === 'function') state.map.on('zoomend', syncZoomScale);

    const nttPositions = berkoordinat
      .map((c, idx) => ({ c, pos: posisi[idx] }))
      .filter(({ c }) => { const [la, ln] = koordinat(c); return isInNttBounds(la, ln); })
      .map(({ pos }) => [pos.lat, pos.lng]);
    if (nttPositions.length) state.map.fitBounds(nttPositions, { padding: [48, 48], maxZoom: f.wilayah ? 12 : 9 });
    else if (wilCoords.length) state.map.fitBounds(wilCoords, { padding: [48, 48], maxZoom: 9 });
    syncZoomScale();
    const btnFokus = document.getElementById('focusMapNtt');
    if (btnFokus) btnFokus.addEventListener('click', () => {
      if (f.wilayah) { state.filters.peta = { ...getFilter('peta'), wilayah: '' }; repaint(); return; }
      if (state.map && typeof state.map.setView === 'function') state.map.setView(NTT_CENTER, 7);
    });
  }
}

async function renderMap(view) {
  const token = _appRenderToken;
  await runSwrView(['cases'], ({ cases }) => paintMap(view, cases));
  if (!CONFIG.DEMO_MODE && !(state.wilayah || []).length) {
    const mem = getMemCache();
    fetchDeduped('ref', fetchReferenceSnapshot).then(v => {
      if (state._memCache === mem) mem.entries.ref = v;
      if (token === _appRenderToken && getMemCache() === mem && state.page === 'peta' && mem.entries.cases && !hasOpenInputUi()) { paintMap(view, mem.entries.cases); bindNav(); }
    }).catch(() => {});
  }
}

async function ambilAmbangKlaster() {
  let n;
  if (CONFIG.DEMO_MODE) n = Number(demoSettingsInit().find(r => r.kode === 'ambang_klaster')?.nilai_angka);
  else {
    const { data, error } = await supabaseClient.from('pengaturan').select('nilai_angka').eq('kode', 'ambang_klaster').single();
    if (error && error.code !== 'PGRST116' && !/no rows|0 rows/i.test(error.message || '')) throw error;
    n = Number(data?.nilai_angka);
  }
  return Number.isFinite(n) && n > 0 ? n : 3;
}

function paintClusters(view, semua, threshold) {
  const all = semua.filter(c => c.status !== 'ditolak');
  const f = { ...getFilter('klaster'), wilayah: '' };
  const cases = terapkanFilter(all, f);
  const menunggu = jumlahMenunggu(all, f);
  const grouped = {};
  cases.forEach(c => { const w = namaWilayah(c); grouped[w] = (grouped[w] || 0) + 1; });
  const rows = Object.entries(grouped).sort((a, b) => b[1] - a[1]);
  const melewati = rows.filter(([, n]) => n >= threshold).length;
  const maxKlaster = Math.max(threshold, ...rows.map(([, n]) => n));
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Peringatan</div><h1>Peringatan Klaster</h1><p>Wilayah ditandai bila jumlah kasus terverifikasi pada periode terpilih mencapai ambang (≥ ${threshold} kasus). Ambang diubah Administrator di menu Pengaturan.</p></div></div>
    ${filterBar('klaster', all, { wilayah: false })}
    <div class="card pad"><p class="help" style="margin-top:0">${escapeHtml(labelFilter(f, false))} · ${melewati} wilayah melewati ambang${menunggu ? ` · ${menunggu} laporan warga menunggu verifikasi tidak dihitung` : ''}.</p><div class="table-wrap"><table><thead><tr><th>Wilayah</th><th>Jumlah kasus</th><th>Ambang</th><th>Status</th></tr></thead><tbody>${rows.length ? rows.map(([wilayah, jumlah]) => `<tr><td><b>${escapeHtml(wilayah)}</b></td><td>${jumlah}</td><td>${threshold}</td><td><div class="cluster-meter" role="img" aria-label="${jumlah} dari ${threshold} kasus ambang"><span style="width:${Math.min(100, Math.round(jumlah / maxKlaster * 100))}%"></span></div><small class="help">${jumlah >= threshold ? 'Melewati ambang' : 'Di bawah ambang'}</small></td></tr>`).join('') : '<tr><td colspan="4">Belum ada kasus terverifikasi pada periode ini.</td></tr>'}</tbody></table></div></div>`;
  bindFilterBar('klaster', {
    wilayah: false,
    onChange: () => {
      const latest = CONFIG.DEMO_MODE ? semua : (getMemCache().entries.cases || semua);
      const thr = CONFIG.DEMO_MODE ? threshold : (getMemCache().entries.ambang ?? threshold);
      paintClusters(view, latest, thr);
      bindNav();
    }
  });
}

async function renderClusters(view) {
  await runSwrView(['cases', 'ambang'], ({ cases, ambang }) => paintClusters(view, cases, ambang));
}

function csvCell(value) {
  let s = String(value ?? '');
  // Cegah formula injection di Excel/Sheets: teks (bukan angka) yang diawali = + - @ atau tab/CR
  // diberi apostrof di depan, sehingga dibaca sebagai teks, bukan rumus. Isian berasal dari warga.
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function countByField(list, getter) {
  const map = {};
  list.forEach(item => { const k = getter(item); map[k] = (map[k] || 0) + 1; });
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
}

function paintReports(view, semua) {
  const all = semua.filter(c => c.status !== 'ditolak');
  const f = getFilter('laporan');
  const cases = terapkanFilter(all, f);
  const menunggu = jumlahMenunggu(all, f);
  const grouped = {};
  cases.forEach(c => {
    const g = grouped[namaWilayah(c)] = grouped[namaWilayah(c)] || { total: 0, aktif: 0, terlambat: 0, selesai: 0 };
    g.total++;
    if (g[c.status] !== undefined) g[c.status]++;
  });
  const rows = Object.entries(grouped).sort((a, b) => b[1].total - a[1].total);
  const sum = (k) => rows.reduce((n, [, g]) => n + g[k], 0);
  const byHewan = countByField(cases, c => c.jenis_hewan || 'Tidak diketahui');
  const byKondisi = countByField(cases, c => kondisiHewanLabel(c.kondisi_hewan || 'tidak_diketahui'));
  const jmlWarga = cases.filter(c => c.sumber_laporan === 'warga').length;
  const jmlPetugas = cases.length - jmlWarga;
  const bulanLabels = [];
  const bulanCounts = {};
  const anchor = new Date(`${todayISO()}T12:00:00`);
  for (let i = 5; i >= 0; i--) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    bulanLabels.push([key, d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' })]);
    bulanCounts[key] = 0;
  }
  cases.forEach(c => { const key = String(c.tanggal_gigitan || '').slice(0,7); if (Object.hasOwn(bulanCounts, key)) bulanCounts[key]++; });
  const maxBulan = Math.max(1, ...Object.values(bulanCounts));
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Rekap</div><h1>Laporan & Rekap</h1><p>Rekap kasus terverifikasi berdasarkan periode dan wilayah.</p></div><div class="btn-row no-print"><button class="btn" type="button" id="exportCsv">Ekspor CSV</button><button class="btn" type="button" id="exportCasesCsv">Ekspor Detail Kasus CSV</button><button class="btn primary" type="button" onclick="window.print()">Cetak</button></div></div>
    ${filterBar('laporan', all)}
    <p class="help">${escapeHtml(labelFilter(f, true))}${menunggu ? ` · tidak termasuk ${menunggu} laporan warga yang menunggu verifikasi` : ''}.</p>
    <div class="grid grid-3"><div class="card stat"><div class="stat-label">Total kasus</div><div class="stat-value">${cases.length}</div></div><div class="card stat"><div class="stat-label">Terlambat</div><div class="stat-value">${cases.filter(c => c.status === 'terlambat').length}</div></div><div class="card stat"><div class="stat-label">Wilayah terdata</div><div class="stat-value">${rows.length}</div></div></div>
    <div class="grid grid-2 section-gap"><section class="card pad"><h3 style="margin-top:0">Tren kasus 6 bulan terakhir</h3><p class="help">Berdasarkan tanggal kejadian dan filter yang sedang diterapkan.</p><div class="report-bars" role="img" aria-label="Grafik jumlah kasus enam bulan terakhir">${bulanLabels.map(([key,label]) => `<div class="report-bar-item"><b>${bulanCounts[key]}</b><div class="report-bar-track"><span style="height:${Math.max(3, Math.round(bulanCounts[key]/maxBulan*100))}%"></span></div><small>${escapeHtml(label)}</small></div>`).join('')}</div></section><section class="card pad"><h3 style="margin-top:0">Wilayah dengan kasus terbanyak</h3><div class="report-rank">${rows.slice(0,5).map(([w,g],i)=>`<div class="report-rank-row"><span>${i+1}. ${escapeHtml(w)}</span><b>${g.total}</b><div class="report-rank-track"><span style="width:${Math.round(g.total/Math.max(1,rows[0]?.[1]?.total||1)*100)}%"></span></div></div>`).join('') || '<p class="help">Belum ada data.</p>'}</div></section></div>
    <div class="card pad section-gap"><div class="table-wrap"><table><thead><tr><th>Wilayah</th><th>Jumlah kasus</th><th>Aktif</th><th>Terlambat</th><th>Selesai</th></tr></thead><tbody>${rows.length ? rows.map(([w, g]) => `<tr><td>${escapeHtml(w)}</td><td>${g.total}</td><td>${g.aktif}</td><td>${g.terlambat}</td><td>${g.selesai}</td></tr>`).join('') : '<tr><td colspan="5">Tidak ada kasus pada periode atau wilayah ini.</td></tr>'}</tbody>${rows.length ? `<tfoot><tr><th>Total</th><th>${sum('total')}</th><th>${sum('aktif')}</th><th>${sum('terlambat')}</th><th>${sum('selesai')}</th></tr></tfoot>` : ''}</table></div></div>
    ${cases.length ? `<div class="grid grid-2 section-gap">
      <div class="card pad"><h3 style="margin-top:0">Rekap hewan penggigit</h3><div class="table-wrap"><table><thead><tr><th>Jenis hewan</th><th>Jumlah</th></tr></thead><tbody>${byHewan.map(([k, n]) => `<tr><td>${escapeHtml(k)}</td><td>${n}</td></tr>`).join('')}</tbody></table></div><p class="help" style="margin:10px 0 0">Kondisi hewan: ${byKondisi.map(([k, n]) => `${escapeHtml(k)} (${n})`).join(', ')}.</p></div>
      <div class="card pad"><h3 style="margin-top:0">Sumber laporan terverifikasi</h3><div class="table-wrap"><table><thead><tr><th>Sumber laporan</th><th>Jumlah</th></tr></thead><tbody><tr><td>Petugas Puskesmas / Admin</td><td>${jmlPetugas}</td></tr><tr><td>Laporan Warga (terverifikasi)</td><td>${jmlWarga}</td></tr></tbody></table></div></div>
    </div>` : ''}`;
  const csvBtn = document.getElementById('exportCsv');
  if (csvBtn) csvBtn.addEventListener('click', () => {
    const lines = [
      ['Wilayah', 'Jumlah kasus', 'Aktif', 'Terlambat', 'Selesai'],
      ...rows.map(([w, g]) => [w, g.total, g.aktif, g.terlambat, g.selesai]),
      ...(rows.length ? [['Total', sum('total'), sum('aktif'), sum('terlambat'), sum('selesai')]] : [])
    ].map(r => r.map(csvCell).join(',')).join('\r\n');
    downloadCsvText(`rekap-simar-ntt-${todayISO()}.csv`, lines);
    notify('Rekap CSV diunduh.');
  });
  const csvDetailBtn = document.getElementById('exportCasesCsv');
  if (csvDetailBtn) csvDetailBtn.addEventListener('click', () => {
    const lines = [
      ['Kode kasus', 'Tanggal gigitan', 'Suntikan pertama', 'Nama pasien', 'Umur', 'Kontak', 'Alamat pasien', 'Wilayah', 'Puskesmas', 'Lokasi kejadian', 'Jenis hewan', 'Kondisi hewan', 'Nama hewan', 'Pemilik hewan', 'Keterangan hewan', 'Kelengkapan VAR', 'Status', 'Sumber laporan', 'Catatan'],
      ...cases.map(c => [c.kode_kasus, c.tanggal_gigitan || '', c.tanggal_suntikan_pertama || '', c.nama_pasien || '', c.umur ?? '', c.kontak || '', c.alamat_pasien || '', namaWilayah(c), c.puskesmas || '', c.lokasi_kejadian || '', c.jenis_hewan || '', kondisiHewanLabel(c.kondisi_hewan), c.nama_hewan || '', c.pemilik_hewan || '', c.keterangan_hewan || '', kelengkapanVarText(c), c.status || '', c.sumber_laporan || '', c.catatan || ''])
    ].map(r => r.map(csvCell).join(',')).join('\r\n');
    downloadCsvText(`detail-kasus-simar-ntt-${todayISO()}.csv`, lines);
    notify('Detail kasus CSV diunduh.');
  });
  bindFilterBar('laporan', {
    onChange: () => {
      const latest = CONFIG.DEMO_MODE ? semua : (getMemCache().entries.cases || semua);
      paintReports(view, latest);
      bindNav();
    }
  });
}

async function renderReports(view) {
  await runSwrView(['cases'], ({ cases }) => paintReports(view, cases));
}

/* ===== v5: Kelola Pengguna & Wilayah, Pengaturan ===== */
const ROLE_LABEL = { administrator: 'Administrator', petugas: 'Petugas Puskesmas', dinas: 'Petugas Dinas' };

const SANDI_MINIMAL = 8;

// Menerjemahkan galat pemanggilan Edge Function "buat-akun" menjadi pesan yang bisa ditindaklanjuti.
async function pesanBuatAkun(err) {
  const resp = err && err.context;
  const status = resp && typeof resp.status === 'number' ? resp.status : 0;
  if (resp && typeof resp.json === 'function') {
    try {
      const j = await resp.json();
      if (j && j.error) return String(j.error);
    } catch (_) { /* badan bukan JSON: lanjut ke pesan umum */ }
  }
  if (status === 404) return 'Fungsi "buat-akun" belum di-deploy di Supabase. Deploy fungsi itu (lihat PENGATURAN_AKUN.md), atau buat akun di Supabase Dashboard (Authentication → Users → Add user) lalu segarkan halaman ini.';
  if (status === 401) return 'Sesi Anda telah berakhir. Silakan masuk kembali.';
  if (status === 403) return 'Hanya Administrator yang dapat menambah akun.';
  if ((err && err.name === 'FunctionsFetchError') || /failed to send a request|failed to fetch|network|load failed|relay/i.test(String((err && err.message) || ''))) {
    return 'Fungsi "buat-akun" tidak dapat dihubungi. Periksa koneksi internet, atau pastikan fungsi sudah di-deploy (lihat PENGATURAN_AKUN.md).';
  }
  return 'Akun belum dapat dibuat. Coba lagi; jika berulang, periksa log fungsi "buat-akun" di Supabase.';
}

function dbMessage(error, fallbackInUse) {
  if (!error) return '';
  const message = String(error.message || '');
  if (error.code === '23503') return fallbackInUse || 'Data ini masih dipakai data lain sehingga tidak dapat dihapus.';
  if (error.code === '23505') return 'Data dengan nilai tersebut sudah tersedia. Periksa kembali lalu gunakan nilai lain.';
  if (error.code === '42501' || /row-level security/i.test(message)) return 'Akses ditolak. Periksa peran dan puskesmas pada akun Anda, atau hubungi Administrator.';
  if (/failed to fetch|network|fetch failed|load failed/i.test(message)) return 'Layanan tidak dapat dihubungi. Periksa koneksi internet dan coba lagi.';
  if (/jwt expired|token is expired/i.test(message)) return 'Sesi Anda telah berakhir. Silakan masuk kembali.';
  console.warn('[SIMAR-NTT] Operasi database gagal:', { code: error.code, message });
  return 'Data belum dapat diproses. Periksa isian dan hak akses, lalu coba lagi. Jika masalah berlanjut, hubungi Administrator.';
}

async function refreshReference() {
  if (CONFIG.DEMO_MODE) return;
  if (typeof loadReferenceData === 'function') await loadReferenceData();
}

/* jendela isian umum: mengembalikan objek nilai, atau null bila dibatalkan */
function askForm(cfg) {
  const { title, intro, fields, values = {}, okText = 'Simpan', validate } = cfg;
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    const inputs = fields.map(f => {
      const v = values[f.name] == null ? '' : values[f.name];
      const control = f.type === 'select'
        ? `<select id="mf_${f.name}">${f.options.map(o => `<option value="${escapeHtml(String(o.value))}" ${String(o.value) === String(v) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select>`
        : `<input id="mf_${f.name}" type="${f.type || 'text'}" value="${escapeHtml(String(v))}"${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''}${f.step ? ` step="${f.step}"` : ''}${f.placeholder ? ` placeholder="${escapeHtml(f.placeholder)}"` : ''} />`;
      return `<div class="field"><label for="mf_${f.name}">${escapeHtml(f.label)}${f.required ? ' *' : ''}</label>${control}${f.hint ? `<small class="help">${escapeHtml(f.hint)}</small>` : ''}</div>`;
    }).join('');
    back.innerHTML = `<div class="modal card pad modal-form" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <h3>${escapeHtml(title)}</h3>${intro ? `<p class="help">${escapeHtml(intro)}</p>` : ''}${inputs}
      <div class="btn-row" style="margin-top:14px"><button class="btn primary" id="mf_ok" type="button">${escapeHtml(okText)}</button><button class="btn" id="mf_cancel" type="button">Batal</button></div></div>`;
    const done = mountModal(back, resolve, null);
    back.querySelector('#mf_ok').addEventListener('click', () => {
      const out = {};
      for (const f of fields) {
        const raw = back.querySelector('#mf_' + f.name).value;
        out[f.name] = f.type === 'password' ? raw : raw.trim();
      }
      for (const f of fields) if (f.required && out[f.name] === '') return notify(`${f.label} wajib diisi.`);
      const msg = validate ? validate(out) : '';
      if (msg) return notify(msg);          // jendela tetap terbuka agar bisa diperbaiki
      done(out);
    });
    back.querySelector('#mf_cancel').addEventListener('click', () => done(null));
  });
}

function askConfirm(title, text, okText = 'Ya, hapus') {
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `<div class="modal card pad" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>
      <div class="btn-row" style="margin-top:14px"><button class="btn danger" id="mc_ok" type="button">${escapeHtml(okText)}</button><button class="btn" id="mc_cancel" type="button">Batal</button></div></div>`;
    const done = mountModal(back, resolve, false);
    back.querySelector('#mc_ok').addEventListener('click', () => done(true));
    back.querySelector('#mc_cancel').addEventListener('click', () => done(false));
  });
}

function demoUsersInit() {
  if (!demoData.users) {
    demoData.users = [
      { id: 'demo-user', nama: 'Administrator Demo', email: 'admin@simar-ntt.local', role: 'administrator', puskesmas_id: null, wilayah_id: null },
      { id: 'u-petugas', nama: 'Petugas Oesapa', email: 'petugas@simar-ntt.local', role: 'petugas', puskesmas_id: demoData.puskesmas[0] && demoData.puskesmas[0].id, wilayah_id: demoData.puskesmas[0] && demoData.puskesmas[0].wilayah_id },
      { id: 'u-dinas', nama: 'Dinas NTT', email: 'dinas@simar-ntt.local', role: 'dinas', puskesmas_id: null, wilayah_id: null }
    ];
  }
  return demoData.users;
}

function paintUsers(view, { users, pus, wil }) {
  const isAdmin = state.role === 'administrator';
  state.usersCache = { users, pus, wil };
  const wName = (id) => (wil.find(x => String(x.id) === String(id)) || {}).nama || '-';
  const pName = (id) => (pus.find(x => String(x.id) === String(id)) || {}).nama || '-';
  const btn = (act, id, label, cls = '') => isAdmin ? `<button class="btn small ${cls}" data-ua="${act}" data-id="${escapeHtml(String(id))}">${label}</button>` : '';
  const selfId = String((state.user || {}).id || '');

  view.innerHTML = `
    <div class="page-head"><div><div class="eyebrow">Administrasi</div><h1>Kelola Pengguna &amp; Wilayah</h1>
      <p>Atur akun pengguna, data puskesmas, dan data wilayah.${CONFIG.DEMO_MODE ? ' Mode demo: perubahan hanya tersimpan sementara.' : ''}</p></div></div>

    <div class="card pad section-gap">
      <div class="btn-row" style="justify-content:space-between"><h3 style="margin:0">Akun pengguna</h3>${btn('user-add', '', '+ Tambah akun', 'primary')}</div>
      <div class="notice" style="margin:12px 0">Akun baru dibuat lewat tombol di atas (diproses server, pendaftaran publik Supabase boleh dimatikan). Alternatif: Supabase Dashboard (Authentication → Add user), lalu peran dan penempatannya diatur di sini.</div>
      <div class="table-wrap"><table><thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Puskesmas</th><th>Wilayah</th><th></th></tr></thead><tbody>
        ${users.map(x => `<tr><td>${escapeHtml(x.nama || '-')}${x.updated_at ? `<div class="help">Diperbarui ${escapeHtml(fmtDate(x.updated_at))}</div>` : ''}</td><td>${escapeHtml(x.email || '-')}</td><td>${escapeHtml(ROLE_LABEL[x.role] || x.role)}</td><td>${escapeHtml(pName(x.puskesmas_id))}</td><td>${escapeHtml(x.wilayah_id ? wName(x.wilayah_id) : 'Semua wilayah')}</td><td><div class="btn-row">${btn('user-edit', x.id, 'Ubah')}${String(x.id) !== selfId ? btn('user-del', x.id, 'Hapus', 'danger') : ''}</div></td></tr>`).join('') || '<tr><td colspan="6">Belum ada pengguna.</td></tr>'}
      </tbody></table></div>
    </div>

    <div class="card pad section-gap">
      <div class="btn-row" style="justify-content:space-between;margin-bottom:12px"><h3 style="margin:0">Puskesmas</h3>${btn('pus-add', '', '+ Tambah puskesmas', 'primary')}</div>
      <div class="table-wrap"><table><thead><tr><th>Nama</th><th>Wilayah</th><th>Alamat</th><th>Telepon</th><th></th></tr></thead><tbody>
        ${pus.map(x => `<tr><td>${escapeHtml(x.nama)}${x.updated_at ? `<div class="help">Diperbarui ${escapeHtml(fmtDate(x.updated_at))}</div>` : ''}</td><td>${escapeHtml(wName(x.wilayah_id))}</td><td>${escapeHtml(x.alamat || '-')}</td><td>${escapeHtml(x.telepon || '-')}</td><td><div class="btn-row">${btn('pus-edit', x.id, 'Ubah')}${btn('pus-del', x.id, 'Hapus', 'danger')}</div></td></tr>`).join('') || '<tr><td colspan="5">Belum ada puskesmas.</td></tr>'}
      </tbody></table></div>
    </div>

    <div class="card pad section-gap">
      <div class="btn-row" style="justify-content:space-between;margin-bottom:12px"><h3 style="margin:0">Wilayah</h3>${btn('wil-add', '', '+ Tambah wilayah', 'primary')}</div>
      <div class="table-wrap"><table><thead><tr><th>Nama wilayah</th><th>Jumlah puskesmas</th><th></th></tr></thead><tbody>
        ${wil.map(x => {
          const ll = koordinatWilayah(x.nama, wil);
          const coordTxt = x.latitude != null && x.longitude != null ? `${Number(x.latitude).toFixed(4)}, ${Number(x.longitude).toFixed(4)}` : (ll ? `${ll[0].toFixed(4)}, ${ll[1].toFixed(4)} (bawaan)` : '');
          return `<tr><td>${escapeHtml(x.nama)}${coordTxt ? `<div class="help">Koordinat: ${escapeHtml(coordTxt)}</div>` : ''}</td><td>${pus.filter(p => String(p.wilayah_id) === String(x.id)).length}</td><td><div class="btn-row">${btn('wil-edit', x.id, 'Ubah')}${btn('wil-del', x.id, 'Hapus', 'danger')}</div></td></tr>`;
        }).join('') || '<tr><td colspan="3">Belum ada wilayah.</td></tr>'}
      </tbody></table></div>
    </div>`;
  view.querySelectorAll('[data-ua]').forEach(b => b.addEventListener('click', () => userAction(b.dataset.ua, b.dataset.id)));
}

async function renderUsers(view) {
  await runSwrView(
    ['users'],
    ({ users }) => paintUsers(view, users),
    (gagal) => {
      view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Administrasi</div><h1>Kelola Pengguna &amp; Wilayah</h1></div></div><div class="card pad"><div class="notice">Data belum dapat dimuat: ${escapeHtml(gagal.message)}</div></div>`;
    }
  );
}

async function userAction(kind, id) {
  if (state.role !== 'administrator') return notify('Hanya Administrator yang dapat mengubah data ini.');
  const { users, pus, wil } = state.usersCache;
  const demo = CONFIG.DEMO_MODE;
  const sama = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const cekEmail = (email, excludeId) => {
    const e = String(email || '').trim().toLowerCase();
    return Boolean(e) && users.some(x => sama(x.email || '', e) && (!excludeId || String(x.id) !== String(excludeId)));
  };
  const wilOptions = wil.map(w => ({ value: w.id, label: w.nama }));
  let error = null, pesan = '';

  if (kind === 'user-add') {
    const v = await askForm({
      title: 'Tambah akun pengguna',
      fields: [
        { name: 'nama', label: 'Nama lengkap', required: true },
        { name: 'email', label: 'Email', type: 'email', required: true },
        { name: 'password', label: 'Kata sandi awal', type: 'password', required: true, hint: `Minimal ${SANDI_MINIMAL} karakter.` },
        { name: 'role', label: 'Peran', type: 'select', required: true, options: Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label })) },
        { name: 'puskesmas_id', label: 'Puskesmas tempat bertugas', type: 'select', hint: 'Wajib diisi untuk Petugas Puskesmas.', options: [{ value: '', label: '— tidak ada —' }, ...pus.map(p => ({ value: p.id, label: p.nama }))] },
        { name: 'wilayah_id', label: 'Wilayah', type: 'select', options: [{ value: '', label: '— semua wilayah —' }, ...wilOptions] }
      ],
      values: { role: 'petugas', puskesmas_id: pus[0]?.id || '', wilayah_id: '' },
      validate: (o) => {
        if (cekEmail(o.email)) return 'Alamat email tersebut sudah dipakai akun lain.';
        if (String(o.password || '').length < SANDI_MINIMAL) return `Kata sandi awal minimal ${SANDI_MINIMAL} karakter.`;
        if (o.role === 'petugas' && !o.puskesmas_id) return 'Petugas Puskesmas harus memiliki puskesmas tempat bertugas.';
        return '';
      }
    });
    if (!v) return;
    const puskesmasId = v.role === 'petugas' ? v.puskesmas_id : null;
    const wilayahId = v.wilayah_id || (puskesmasId ? (pus.find(p => String(p.id) === String(puskesmasId)) || {}).wilayah_id : null) || null;
    if (demo) {
      demoUsersInit().push({ id: crypto.randomUUID(), nama: v.nama, email: v.email, role: v.role, puskesmas_id: puskesmasId, wilayah_id: wilayahId, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    } else {
      // Akun dibuat oleh Edge Function "buat-akun" (server) sehingga pendaftaran publik Supabase bisa dimatikan.
      const reg = await supabaseClient.functions.invoke('buat-akun', {
        body: { nama: v.nama, email: v.email, password: v.password, role: v.role, puskesmas_id: puskesmasId, wilayah_id: wilayahId }
      });
      if (reg.error) return notify(await pesanBuatAkun(reg.error));
    }
    pesan = 'Akun pengguna baru berhasil ditambahkan.';
  }

  else if (kind === 'user-edit') {
    const u = users.find(x => String(x.id) === String(id));
    if (!u) return;
    const v = await askForm({
      title: 'Ubah pengguna', intro: u.email,
      fields: [
        { name: 'nama', label: 'Nama', required: true },
        { name: 'email', label: 'Email profil', type: 'email', required: Boolean(u.email), hint: 'Email login tetap dikelola di Supabase Authentication.' },
        { name: 'role', label: 'Peran', type: 'select', required: true, options: Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label })) },
        { name: 'puskesmas_id', label: 'Puskesmas tempat bertugas', type: 'select', hint: 'Wajib diisi untuk Petugas Puskesmas.', options: [{ value: '', label: '— tidak ada —' }, ...pus.map(p => ({ value: p.id, label: p.nama }))] },
        { name: 'wilayah_id', label: 'Wilayah', type: 'select', options: [{ value: '', label: '— semua wilayah —' }, ...wilOptions] }
      ],
      values: { nama: u.nama, email: u.email || '', role: u.role, puskesmas_id: u.puskesmas_id || '', wilayah_id: u.wilayah_id || '' },
      validate: (o) => {
        if (o.email && cekEmail(o.email, u.id)) return 'Alamat email tersebut sudah dipakai akun lain.';
        if (o.role === 'petugas' && !o.puskesmas_id) return 'Petugas Puskesmas harus memiliki puskesmas tempat bertugas.';
        if (String(u.id) === String((state.user || {}).id) && o.role !== u.role) return 'Kamu tidak dapat mengubah peran akunmu sendiri. Minta administrator lain untuk melakukannya.';
        return '';
      }
    });
    if (!v) return;
    const puskesmasId = v.role === 'petugas' ? v.puskesmas_id : null;
    const wilayahId = v.wilayah_id || (puskesmasId ? (pus.find(p => String(p.id) === String(puskesmasId)) || {}).wilayah_id : null) || null;
    const changes = { nama: v.nama, ...(v.email ? { email: v.email } : {}), role: v.role, puskesmas_id: puskesmasId, wilayah_id: wilayahId };
    if (demo) Object.assign(u, changes);
    else error = (await supabaseClient.from('profil_pengguna').update(changes).eq('id', id)).error;
    pesan = 'Data pengguna diperbarui.';
  }

  else if (kind === 'user-del') {
    const u = users.find(x => String(x.id) === String(id));
    if (!u) return;
    if (String(u.id) === String((state.user || {}).id)) return notify('Kamu tidak dapat menghapus akunmu sendiri.');
    if (!(await askConfirm('Hapus akun pengguna', `Hapus profil "${u.nama || u.email}" dari daftar pengguna? Tindakan ini tidak dapat dibatalkan.`))) return;
    const dipakai = 'Akun ini masih tercatat pada data kasus/jadwal sehingga profilnya tidak dapat dihapus.';
    if (demo) {
      const idx = demoUsersInit().indexOf(u);
      if (idx >= 0) demoUsersInit().splice(idx, 1);
    } else {
      const r = await supabaseClient.from('profil_pengguna').delete().eq('id', id);
      if (r.error) return notify(dbMessage(r.error, dipakai));
    }
    pesan = 'Profil pengguna dihapus.';
  }

  else if (kind === 'pus-add' || kind === 'pus-edit') {
    const p = kind === 'pus-edit' ? pus.find(x => String(x.id) === String(id)) : null;
    if (!wil.length) return notify('Tambahkan wilayah terlebih dahulu.');
    const v = await askForm({
      title: p ? 'Ubah puskesmas' : 'Tambah puskesmas',
      fields: [
        { name: 'nama', label: 'Nama puskesmas', required: true },
        { name: 'wilayah_id', label: 'Wilayah', type: 'select', required: true, options: wilOptions },
        { name: 'alamat', label: 'Alamat' },
        { name: 'telepon', label: 'Telepon' }
      ],
      values: p ? { nama: p.nama, wilayah_id: p.wilayah_id, alamat: p.alamat || '', telepon: p.telepon || '' } : { wilayah_id: wil[0].id },
      validate: (o) => pus.some(x => sama(x.nama, o.nama) && (!p || String(x.id) !== String(p.id))) ? 'Nama puskesmas tersebut sudah ada.' : ''
    });
    if (!v) return;
    const payload = { nama: v.nama, wilayah_id: v.wilayah_id, alamat: v.alamat || null, telepon: v.telepon || null };
    if (demo) { if (p) Object.assign(p, payload); else demoData.puskesmas.push({ id: crypto.randomUUID(), ...payload }); }
    else error = (p ? await supabaseClient.from('puskesmas').update(payload).eq('id', id) : await supabaseClient.from('puskesmas').insert(payload)).error;
    pesan = p ? 'Data puskesmas diperbarui.' : 'Puskesmas ditambahkan.';
  }

  else if (kind === 'pus-del') {
    const p = pus.find(x => String(x.id) === String(id));
    if (!p) return;
    if (!(await askConfirm('Hapus puskesmas', `Hapus "${p.nama}"? Tindakan ini tidak dapat dibatalkan.`))) return;
    const dipakai = 'Puskesmas ini masih dipakai oleh kasus atau akun pengguna sehingga tidak dapat dihapus.';
    if (demo) {
      if (demoData.kasus.some(k => String(k.puskesmas_id) === String(id)) || demoUsersInit().some(u => String(u.puskesmas_id) === String(id))) return notify(dipakai);
      demoData.puskesmas.splice(demoData.puskesmas.indexOf(p), 1);
    } else {
      const r = await supabaseClient.from('puskesmas').delete().eq('id', id);
      if (r.error) return notify(dbMessage(r.error, dipakai));
    }
    pesan = 'Puskesmas dihapus.';
  }

  else if (kind === 'wil-add' || kind === 'wil-edit') {
    const w = kind === 'wil-edit' ? wil.find(x => String(x.id) === String(id)) : null;
    const v = await askForm({
      title: w ? 'Ubah wilayah' : 'Tambah wilayah',
      fields: [
        { name: 'nama', label: 'Nama wilayah', required: true },
        { name: 'latitude', label: 'Latitude wilayah (opsional)', type: 'number', step: 'any', placeholder: '-10.1718' },
        { name: 'longitude', label: 'Longitude wilayah (opsional)', type: 'number', step: 'any', placeholder: '123.6075' }
      ],
      values: w ? { nama: w.nama, latitude: w.latitude ?? '', longitude: w.longitude ?? '' } : {},
      validate: (o) => {
        if (wil.some(x => sama(x.nama, o.nama) && (!w || String(x.id) !== String(w.id)))) return 'Nama wilayah tersebut sudah ada.';
        return validateLatLngPair(o.latitude, o.longitude, 'Koordinat wilayah');
      }
    });
    if (!v) return;
    const latNum = v.latitude === '' ? null : Number(v.latitude);
    const lngNum = v.longitude === '' ? null : Number(v.longitude);
    const wilPayload = (latNum != null || (w && (w.latitude != null || w.longitude != null)))
      ? { nama: v.nama, latitude: latNum, longitude: lngNum }
      : { nama: v.nama };
    if (demo) {
      if (w) Object.assign(w, wilPayload);
      else demoData.wilayah.push({ id: crypto.randomUUID(), ...wilPayload });
    } else {
      let res = w ? await supabaseClient.from('wilayah').update(wilPayload).eq('id', id) : await supabaseClient.from('wilayah').insert(wilPayload);
      if (res.error && ('latitude' in wilPayload || 'longitude' in wilPayload) && isMissingColError(res.error)) {
        res = w ? await supabaseClient.from('wilayah').update({ nama: v.nama }).eq('id', id) : await supabaseClient.from('wilayah').insert({ nama: v.nama });
      }
      error = res.error;
    }
    pesan = w ? 'Data wilayah diperbarui.' : 'Wilayah ditambahkan.';
  }

  else if (kind === 'wil-del') {
    const w = wil.find(x => String(x.id) === String(id));
    if (!w) return;
    if (!(await askConfirm('Hapus wilayah', `Hapus "${w.nama}"? Tindakan ini tidak dapat dibatalkan.`))) return;
    const dipakai = 'Wilayah ini masih dipakai oleh puskesmas, kasus, atau akun pengguna sehingga tidak dapat dihapus.';
    if (demo) {
      if (demoData.puskesmas.some(p => String(p.wilayah_id) === String(id)) || demoData.kasus.some(k => String(k.wilayah_id) === String(id)) || demoUsersInit().some(u => String(u.wilayah_id) === String(id))) return notify(dipakai);
      demoData.wilayah.splice(demoData.wilayah.indexOf(w), 1);
    } else {
      const r = await supabaseClient.from('wilayah').delete().eq('id', id);
      if (r.error) return notify(dbMessage(r.error, dipakai));
    }
    pesan = 'Wilayah dihapus.';
  }

  if (error) return notify(dbMessage(error));
  invalidateAppCache('users');
  invalidateAppCache('ref');
  invalidateAppCache('userNames');
  notify(pesan);
  renderApp();
}

/* ---- Pengaturan: jarak hari antar suntikan & batas peringatan klaster ---- */
function demoSettingsInit() {
  demoData.pengaturan.forEach(r => {
    if (r.nilai_angka !== undefined) return;
    const m = String(r.nilai == null ? '' : r.nilai).match(/^\s*(\d+)\s*(.*)$/);
    r.nilai_angka = m ? Number(m[1]) : null;
    r.satuan = m ? m[2] : '';
    r.nilai_text = m ? null : (r.nilai || '');
  });
  return demoData.pengaturan;
}

function paintSettings(view, rows) {
  const isAdmin = state.role === 'administrator';
  state.settingsCache = rows;
  const nilai = (r) => r.nilai_angka != null ? `${r.nilai_angka} ${r.satuan || ''}`.trim() : (r.nilai_text || '-');
  view.innerHTML = `
    <div class="page-head"><div><div class="eyebrow">Administrasi</div><h1>Pengaturan</h1>
      <p>Ketentuan yang dipakai sistem untuk menyusun jadwal VAR dan memberi peringatan klaster.${CONFIG.DEMO_MODE ? ' Mode demo: perubahan hanya tersimpan sementara.' : ''}</p></div></div>
    <div class="card pad section-gap">
      <div class="table-wrap"><table><thead><tr><th>Ketentuan</th><th>Nilai</th><th>Catatan</th><th></th></tr></thead><tbody>
        ${rows.map(r => {
          const audit = (r.updated_at || r.updated_by) ? `Diperbarui: ${fmtDateTime(r.updated_at)}${r.updated_by ? ' oleh ' + resolveUserName(r.updated_by) : ''}` : '';
          return `<tr><td>${escapeHtml(r.nama || r.kode)}</td><td><strong>${escapeHtml(nilai(r))}</strong></td><td>${escapeHtml(r.catatan || '-')}${audit ? `<div class="help">${escapeHtml(audit)}</div>` : ''}</td><td>${isAdmin ? `<button class="btn small" data-set="${escapeHtml(r.kode)}">Ubah</button>` : ''}</td></tr>`;
        }).join('') || '<tr><td colspan="4">Belum ada pengaturan.</td></tr>'}
      </tbody></table></div>
      <p class="help" style="margin-top:10px">Perubahan hanya berlaku untuk jadwal dan peringatan yang dihitung sesudahnya; jadwal yang sudah ada tidak berubah.</p>
    </div>`;
  view.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => editSetting(b.dataset.set)));
}

async function renderSettings(view) {
  await runSwrView(
    ['settings'],
    ({ settings }) => paintSettings(view, settings),
    (err) => {
      view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Administrasi</div><h1>Pengaturan</h1></div></div><div class="card pad"><div class="notice">Data belum dapat dimuat: ${escapeHtml(err.message)}</div></div>`;
    }
  );
  ensureUserNamesLoaded(() => {
    const latest = getMemCache().entries.settings;
    if (state.page === 'pengaturan' && latest && !hasOpenInputUi()) { paintSettings(view, latest); bindNav(); }
  });
}

async function editSetting(kode) {
  if (state.role !== 'administrator') return notify('Hanya Administrator yang dapat mengubah pengaturan.');
  const rows = state.settingsCache || [];
  const r = rows.find(x => x.kode === kode);
  if (!r) return;
  const angka = r.nilai_angka != null;
  const jadwal = rows.filter(x => /^jadwal/.test(x.kode) && x.nilai_angka != null).sort((a, b) => a.kode.localeCompare(b.kode));
  const v = await askForm({
    title: 'Ubah ketentuan', intro: r.nama || r.kode,
    fields: [angka
      ? { name: 'nilai', label: `Nilai${r.satuan ? ' (' + r.satuan + ')' : ''}`, type: 'number', required: true, min: /^ambang/.test(kode) ? 1 : 0, step: 1, hint: r.catatan || '' }
      : { name: 'nilai', label: 'Nilai', required: true, hint: r.catatan || '' }],
    values: { nilai: angka ? r.nilai_angka : r.nilai_text },
    validate: (o) => {
      if (!angka) return '';
      const n = Number(o.nilai);
      if (!Number.isInteger(n)) return 'Isi dengan bilangan bulat.';
      if (n < (/^ambang/.test(kode) ? 1 : 0)) return /^ambang/.test(kode) ? 'Batas minimal 1.' : 'Nilai tidak boleh negatif.';
      if (n > 3650) return 'Nilai terlalu besar.';
      const i = jadwal.findIndex(x => x.kode === kode);
      if (i > 0 && n < jadwal[i - 1].nilai_angka) return `Jarak hari harus sama atau lebih besar dari ${jadwal[i - 1].nama || jadwal[i - 1].kode} (${jadwal[i - 1].nilai_angka}).`;
      if (i >= 0 && i < jadwal.length - 1 && n > jadwal[i + 1].nilai_angka) return `Jarak hari harus sama atau lebih kecil dari ${jadwal[i + 1].nama || jadwal[i + 1].kode} (${jadwal[i + 1].nilai_angka}).`;
      return '';
    }
  });
  if (!v) return;
  if (CONFIG.DEMO_MODE) {
    if (angka) { r.nilai_angka = Number(v.nilai); r.nilai = `${r.nilai_angka} ${r.satuan || ''}`.trim(); }
    else { r.nilai_text = v.nilai; r.nilai = v.nilai; }
  } else {
    const changes = { updated_by: (state.user || {}).id || null, updated_at: new Date().toISOString() };
    if (angka) changes.nilai_angka = Number(v.nilai); else changes.nilai_text = v.nilai;
    const res = await supabaseClient.from('pengaturan').update(changes).eq('kode', kode);
    if (res.error) return notify(dbMessage(res.error));
  }
  notify('Ketentuan diperbarui. Berlaku untuk jadwal dan peringatan yang dihitung sesudahnya.');
  invalidateAppCache('settings');
  invalidateAppCache('ambang');
  renderApp();
}


let _publicWilayahPromise = null;

function wilayahOptionsHtml(list) {
  return list.map(w => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.nama)}</option>`).join('');
}

async function loadPublicWilayah() {
  if (CONFIG.DEMO_MODE || !supabaseClient) return state.wilayah;
  if (state.wilayah.length) return state.wilayah;
  if (!_publicWilayahPromise) {
    _publicWilayahPromise = (async () => {
      try {
        let { data, error } = await supabaseClient.from('wilayah').select('id,nama,latitude,longitude').order('nama');
        if (error && isMissingColError(error)) {
          ({ data, error } = await supabaseClient.from('wilayah').select('id,nama').order('nama'));
        }
        if (error) throw error;
        state.wilayah = data || [];
        return state.wilayah;
      } finally {
        _publicWilayahPromise = null;
      }
    })();
  }
  return _publicWilayahPromise;
}

function renderReportPublic() {
  destroyCoordPicker();
  const readyWilayah = CONFIG.DEMO_MODE ? (state.wilayah.length ? state.wilayah : demoData.wilayah) : state.wilayah;
  const loadingWilayah = !CONFIG.DEMO_MODE && !readyWilayah.length;
  const wilayahHtml = loadingWilayah
    ? '<option value="">Memuat wilayah…</option>'
    : (readyWilayah.length ? wilayahOptionsHtml(readyWilayah) : '<option value="">Belum ada data wilayah</option>');
  app.innerHTML = `<div class="public-wrap"><div class="public-main">${publicHeader()}<div class="page-head"><div><div class="eyebrow">Layanan warga</div><h1>Form Lapor Gigitan</h1><p>Formulir publik tanpa login. Laporan akan masuk sebagai data yang perlu diverifikasi petugas.</p></div><div class="btn-row"><button class="btn" type="button" data-action="public-home">← Kembali ke Beranda</button></div></div>${bannerDarurat()}<div class="card pad"><form id="publicReportForm" class="form-grid">
    <div class="field"><label>Nama pelapor</label><input id="r_nama" maxlength="100" required /></div>
    <div class="field"><label>Nama korban (opsional, bila berbeda)</label><input id="r_korban" maxlength="100" placeholder="Isi bila pelapor bukan korban" /></div>
    <div class="field"><label>Kontak pelapor</label><input id="r_kontak" maxlength="30" required placeholder="Nomor telepon" /></div>
    <div class="field"><label>Lokasi kejadian</label><input id="r_lokasi" maxlength="200" required /></div>
    <div class="field"><label>Wilayah</label><select id="r_wilayah" required${loadingWilayah ? ' disabled' : ''}>${wilayahHtml}</select></div>
    <div class="field"><label>Tanggal kejadian</label><input id="r_tgl" type="date" required /></div>
    <div class="field"><label>Jenis hewan</label><select id="r_hewan" required><option>Anjing</option><option>Kucing</option><option>Hewan lain</option><option>Tidak diketahui</option></select></div>
    <div class="field"><label>Latitude (opsional)</label><input id="r_lat" type="number" step="any" placeholder="-10.1718" /></div>
    <div class="field"><label>Longitude (opsional)</label><input id="r_lng" type="number" step="any" placeholder="123.6075" /></div>
    ${coordPickerHtml('r_coord')}
    <div class="field full"><label>Informasi tambahan</label><textarea id="r_catatan" maxlength="1000" placeholder="Tuliskan informasi yang membantu petugas."></textarea></div>
    <div class="field full"><div class="btn-row"><button class="btn primary" type="submit">Kirim Laporan</button><button class="btn" type="button" data-action="public-home">Batal</button></div></div>
  </form><p class="help" style="margin-top:12px">${CONFIG.DEMO_MODE ? 'Mode demo: laporan ini hanya contoh dan tidak dikirim ke petugas.' : 'Data yang Anda isi hanya dapat dilihat petugas kesehatan yang berwenang.'}</p></div></div></div>`;
  document.getElementById('r_tgl').max = todayISO();
  document.getElementById('publicReportForm').addEventListener('submit', submitPublicReport);
  bindCoordPicker({ prefix: 'r_coord', latId: 'r_lat', lngId: 'r_lng', wilayahId: 'r_wilayah' });
  app.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', handleAction));

  if (loadingWilayah) {
    loadPublicWilayah().then((list) => {
      if (state.page !== 'report-public' || state.user) return;
      const sel = document.getElementById('r_wilayah');
      if (!sel) return;
      sel.innerHTML = list.length ? wilayahOptionsHtml(list) : '<option value="">Belum ada data wilayah</option>';
      sel.disabled = false;
    }).catch((err) => {
      if (state.page !== 'report-public' || state.user) return;
      notify(err.message || 'Wilayah gagal dimuat.');
      const sel = document.getElementById('r_wilayah');
      if (sel) {
        sel.innerHTML = '<option value="">Wilayah gagal dimuat</option>';
        sel.disabled = false;
      }
    });
  }
}

/* ===== v8: Lapor Gigitan — kode dari server, layar kode yang menetap ===== */
function demoKodeKasus() {
  const hex = () => Math.floor(Math.random() * 16).toString(16).toUpperCase();
  let kode;
  do { kode = `KAS-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${hex()}${hex()}${hex()}${hex()}${hex()}`; }
  while (demoData.kasus.some(k => k.kode_kasus === kode));
  return kode;
}

async function submitPublicReport(event) {
  event.preventDefault();
  const btn = event.currentTarget.querySelector('button[type="submit"]');
  if (btn && btn.disabled) return;                       // cegah kirim ganda saat permintaan berjalan
  const val = (id) => (document.getElementById(id)?.value || '').trim();
  const nama = val('r_nama'), korban = val('r_korban'), kontak = val('r_kontak'), lokasi = val('r_lokasi'), wilayahId = document.getElementById('r_wilayah').value;
  const tgl = val('r_tgl'), hewan = document.getElementById('r_hewan').value, lat = val('r_lat'), lng = val('r_lng'), catatanRaw = val('r_catatan');
  const namaPasien = korban || nama;
  const catatan = korban ? [`Pelapor: ${nama}`, catatanRaw].filter(Boolean).join(' · ') : catatanRaw;

  if (!nama || !kontak || !lokasi) return notify('Nama, kontak, dan lokasi kejadian wajib diisi.');
  if (!wilayahId) return notify(_publicWilayahPromise ? 'Daftar wilayah masih dimuat, tunggu sebentar lalu coba lagi.' : 'Wilayah kejadian wajib dipilih.');
  if (kontak.replace(/[^0-9A-Za-z]/g, '').length < 5) return notify('Kontak pelapor tidak valid. Isi nomor telepon yang dapat dihubungi.');
  if (catatan.length > 1000) return notify('Informasi tambahan terlalu panjang (maksimal 1000 karakter termasuk nama pelapor).');
  if (!tgl) return notify('Tanggal kejadian wajib diisi.');
  if (tgl > todayISO()) return notify('Tanggal kejadian tidak boleh melewati hari ini.');
  const coordErr = validateLatLngPair(lat, lng);
  if (coordErr) return notify(coordErr);

  if (btn) { btn.disabled = true; btn.textContent = 'Mengirim…'; }
  const pulihkan = () => { if (btn) { btn.disabled = false; btn.textContent = 'Kirim Laporan'; } };

  let kode;
  if (CONFIG.DEMO_MODE) {
    kode = demoKodeKasus();
    demoData.kasus.unshift({
      id: crypto.randomUUID(), kode_kasus: kode, nama_pasien: namaPasien, kontak, lokasi_kejadian: lokasi, catatan,
      wilayah_id: wilayahId, wilayah: [...state.wilayah, ...demoData.wilayah].find(w => w.id === wilayahId)?.nama,
      tanggal_gigitan: tgl, jenis_hewan: hewan, status: 'menunggu_verifikasi', status_laporan: 'menunggu_verifikasi', sumber_laporan: 'warga',
      lat: lat === '' ? null : Number(lat), lng: lng === '' ? null : Number(lng)
    });
  } else {
    try {
      const { data, error } = await supabaseClient.rpc('lapor_gigitan_public', {
        p_nama: namaPasien, p_kontak: kontak, p_lokasi: lokasi, p_wilayah_id: wilayahId, p_tanggal: tgl, p_hewan: hewan,
        p_latitude: lat === '' ? null : Number(lat), p_longitude: lng === '' ? null : Number(lng), p_catatan: catatan || null
      });
      if (error) { pulihkan(); return notify(error.message || 'Laporan belum dapat dikirim. Coba lagi.'); }
      kode = data;
    } catch (err) {
      pulihkan();
      return notify('Laporan belum dapat dikirim. Periksa koneksi internet lalu coba lagi.');
    }
    if (!kode) { pulihkan(); return notify('Laporan belum dapat dikirim. Coba lagi.'); }
  }
  invalidateAppCache('cases');
  state.reportCode = kode;
  state.page = 'report-done';
  render();
}

function renderReportDone() {
  const kode = state.reportCode || '';
  app.innerHTML = `<div class="public-wrap"><div class="public-main">${publicHeader()}
    <div class="page-head"><div><div class="eyebrow">Layanan warga</div><h1>Laporan terkirim</h1><p>Terima kasih. Laporan Anda akan diperiksa petugas puskesmas.</p></div></div>
    <div class="card pad">
      <p class="help" style="margin-top:0">Kode kasus Anda</p>
      <div id="kodeKasus" class="kode-box">${escapeHtml(kode)}</div>
      <div class="notice" style="margin-top:14px"><b>Simpan kode ini</b> (catat atau tangkap layar). Kode dipakai di menu Cek Jadwal untuk melihat jadwal suntikan. Jadwal tersedia setelah laporan diperiksa petugas.</div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn primary" type="button" id="copyKode">Salin kode</button>
        <button class="btn" type="button" id="goCheck">Cek Jadwal Suntikan</button>
        <button class="btn" type="button" data-action="public-home">Kembali ke beranda</button>
      </div>
    </div>
    <div style="margin-top:18px">${bannerDarurat()}</div></div></div>`;
  document.getElementById('copyKode').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(kode); notify('Kode disalin.'); }
    catch (err) {
      const r = document.createRange(); r.selectNodeContents(document.getElementById('kodeKasus'));
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      notify('Kode ditandai. Tekan Ctrl+C untuk menyalin.');
    }
  });
  document.getElementById('goCheck').addEventListener('click', () => { state.prefillKode = kode; setPage('check-public'); });
  app.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', handleAction));
}

/* ===== v6: Cek Jadwal — pesan berbeda untuk "tidak ditemukan" vs "belum tersusun", dan penanda suntikan terlewat ===== */
function renderScheduleResult(target, { found, rows, header = '', ditolak = false }) {
  if (found && ditolak) {
    target.innerHTML = `<div class="card pad" style="box-shadow:none;background:var(--surface-soft)">${header}<div class="notice danger"><b>Laporan ini tidak dapat diproses.</b><br>Laporan dengan kode ini ditolak oleh petugas. Jika Anda merasa ini keliru, atau korban gigitan masih membutuhkan penanganan, segera datang ke puskesmas terdekat.</div></div>`;
    return;
  }
  if (!found) {
    target.innerHTML = '<div class="empty"><b>Kode kasus tidak ditemukan.</b><br>Periksa kembali penulisan kode, lalu coba lagi.</div>';
    return;
  }
  if (!rows.length) {
    target.innerHTML = `<div class="card pad" style="box-shadow:none;background:var(--surface-soft)">${header}<div class="empty"><b>Jadwal suntikan belum tersusun.</b><br>Kode kasus ditemukan, tetapi jadwal belum tersedia karena belum disusun oleh puskesmas. Silakan datang ke puskesmas.</div></div>`;
    return;
  }
  const hariIni = todayISO();
  // terlewat: dari server bila tersedia (zona WITA); bila tidak ada, hitung dari tanggal.
  const list = rows.map(r => ({ ...r, terlewat: typeof r.terlewat === 'boolean' ? r.terlewat : (r.status !== 'diberikan' && r.tanggal < hariIni) }));
  const adaTerlewat = list.some(r => r.terlewat);
  const berikutnya = list.find(r => r.status !== 'diberikan');
  const ringkas = berikutnya
    ? `<p class="help" style="margin:10px 0 0">Suntikan berikutnya: <b>${escapeHtml(berikutnya.nama)}</b>, ${fmtDate(berikutnya.tanggal)}${berikutnya.terlewat ? ' (sudah terlewat)' : ''}.</p>`
    : (list.length === 1
      ? '<p class="help" style="margin:10px 0 0">Suntikan pertama sudah diberikan. Jadwal suntikan lanjutan belum tersusun — hubungi puskesmas untuk jadwal berikutnya.</p>'
      : '<p class="help" style="margin:10px 0 0">Semua suntikan pada jadwal sudah diberikan.</p>');
  const peringatan = adaTerlewat
    ? '<div class="notice danger" style="margin-top:12px"><b>Ada suntikan yang sudah melewati tanggalnya.</b> Segera datang ke puskesmas.</div>'
    : '';
  const baris = list.map(r => `<tr${r.terlewat ? ' class="row-late"' : ''}><td>${escapeHtml(r.nama)}</td><td>${fmtDate(r.tanggal)}</td><td>${badgeStatus(r.terlewat ? 'terlambat' : r.status)}</td></tr>`).join('');
  target.innerHTML = `<div class="card pad" style="box-shadow:none;background:var(--surface-soft)">${header}${peringatan}<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Tahap</th><th>Tanggal</th><th>Status</th></tr></thead><tbody>${baris}</tbody></table></div>${ringkas}</div>`;
}

function renderCheckPublic() {
  const prefill = state.prefillKode || '';
  app.innerHTML = `<div class="public-wrap"><div class="public-main">${publicHeader()}<div class="page-head"><div><div class="eyebrow">Layanan warga</div><h1>Cek Jadwal Suntikan</h1><p>Masukkan kode kasus untuk melihat jadwal yang tersedia.</p></div><div class="btn-row"><button class="btn" type="button" data-action="public-home">← Kembali ke Beranda</button></div></div><div class="card pad"><form id="checkForm" class="check-form"><div class="field"><label>Kode kasus</label><input id="c_kode" placeholder="Contoh: KAS-260930-A1" value="${escapeHtml(prefill)}" required /></div><button class="btn primary" type="submit">Cek Jadwal</button></form><p class="help" style="margin:10px 0 0">${CONFIG.DEMO_MODE ? 'Kode kasus diberikan saat mengirim laporan. Contoh mode demo: <b>KAS-260930-A1</b>.' : 'Kode kasus diberikan saat mengirim laporan di menu Lapor Gigitan atau oleh petugas puskesmas.'}</p><div id="scheduleResult" class="section-gap"></div></div></div></div>`;
  state.prefillKode = '';
  document.getElementById('checkForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('c_kode').value.trim();
    const resTarget = document.getElementById('scheduleResult');
    if (!code) { resTarget.innerHTML = ''; return; }
    if (CONFIG.DEMO_MODE) {
      const row = demoData.kasus.find(k => k.kode_kasus.toLowerCase() === code.toLowerCase());
      if (!row) return renderScheduleResult(resTarget, { found: false, rows: [] });
      const rows = demoData.jadwal.filter(j => j.kode_kasus.toLowerCase() === code.toLowerCase())
        .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
        .map(j => ({ nama: j.tahap, tanggal: j.tanggal, status: j.status }));
      const header = `<div class="kpi-row"><div><b>${escapeHtml(row.nama_pasien)}</b><div class="help">${escapeHtml(row.kode_kasus)} · ${escapeHtml(row.wilayah || '')}</div></div>${badgeStatus(row.status)}</div>`;
      return renderScheduleResult(resTarget, { found: true, rows, header, ditolak: row.status === 'ditolak' });
    }
    const btn = e.currentTarget.querySelector('button[type="submit"]');
    if (btn && btn.disabled) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Memeriksa…'; }
    try {
      const { data, error } = await supabaseClient.rpc('cek_jadwal_public', { p_kode_kasus: code });
      if (error) { resTarget.innerHTML = ''; return notify(error.message); }
      // Hasil fungsi: 0 baris = kode tidak ada; 1 baris dengan tahap null = kode ada, jadwal belum tersusun.
      const found = (data || []).length > 0;
      const rows = (data || []).filter(r => r.tahap !== null && r.tahap !== undefined)
        .map(r => ({ nama: r.nama_tahap || ('Tahap ' + r.tahap), tanggal: r.tanggal_jadwal, status: r.status_suntikan, terlewat: r.terlewat }));
      renderScheduleResult(resTarget, { found, rows, ditolak: (data || []).some(r => r.ditolak === true) });
    } catch (err) {
      resTarget.innerHTML = '';
      notify('Jadwal belum dapat diperiksa. Periksa koneksi internet lalu coba lagi.');
    } finally {
      if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = 'Cek Jadwal'; }
    }
  });
  app.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', handleAction));
}

async function hydrateUser(authUser) {
  if (CONFIG.DEMO_MODE) return;
  const { data, error } = await supabaseClient.from('profil_pengguna').select('nama, role, puskesmas_id, wilayah_id, wilayah:wilayah_id(nama), puskesmas:puskesmas_id(nama)').eq('id', authUser.id).single();
  if (error) throw error;
  state.user = { id:authUser.id, email:authUser.email, ...data, name:data.nama, wilayah: typeof data.wilayah === 'object' ? data.wilayah?.nama : data.wilayah, puskesmas: typeof data.puskesmas === 'object' ? data.puskesmas?.nama : data.puskesmas }; 
  state.role = data.role;
}

/* ===== v11: pengaman konfigurasi — tolak kunci rahasia yang terpasang di browser ===== */
function kunciBerbahaya(key) {
  const k = String(key || '').trim();
  if (/^sb_secret_/.test(k)) return true;                       // secret key format baru
  const bagian = k.split('.');
  if (bagian.length !== 3) return false;
  try {                                                         // JWT lama: role "service_role"
    const b64 = bagian[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='));
    return JSON.parse(json).role === 'service_role';
  } catch (err) { return false; }
}

function renderFatal() {
  app.innerHTML = `<div class="public-wrap"><div class="public-main"><div class="card pad" style="margin-top:40px">
    <div class="eyebrow">Konfigurasi</div><h1 style="margin-top:6px">${escapeHtml(state.fatal.judul)}</h1>
    <div class="notice danger" style="margin-top:12px">${escapeHtml(state.fatal.pesan)}</div></div></div></div>`;
}

async function initSupabase() {
  if (CONFIG.DEMO_MODE) return;
  if (!window.supabase?.createClient) {
    state.fatal = { judul: 'Library Supabase gagal dimuat', pesan: 'Periksa koneksi internet lalu muat ulang halaman.' };
    return;
  }
  if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY || CONFIG.SUPABASE_URL.includes('YOUR_PROJECT') || CONFIG.SUPABASE_KEY.includes('YOUR_PUBLISHABLE_KEY')) {
    state.fatal = { judul: 'Konfigurasi belum lengkap', pesan: 'Isi SUPABASE_URL dan SUPABASE_KEY di config.js, atau aktifkan DEMO_MODE.' };
    return;
  }
  if (kunciBerbahaya(CONFIG.SUPABASE_KEY)) {
    state.fatal = { judul: 'Kunci tidak aman di config.js', pesan: 'Kunci yang dipasang adalah kunci rahasia (service_role atau secret). Kunci ini memberi akses penuh ke seluruh data dan tidak boleh ada di file browser. Ganti dengan publishable key (atau anon key), dan buat ulang kunci rahasia di Supabase bila file ini pernah dipublikasikan.' };
    return;
  }
  supabaseClient = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, { auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true} });
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    notify(error.message);
  } else if (data?.session) {
    try { await hydrateUser(data.session.user); state.page = 'dashboard'; }
    catch (err) { notify(err.message || 'Profil pengguna belum siap.'); }
  }
  supabaseClient.auth.onAuthStateChange(async (_event, session) => {
    if (!session && state.user) { resetUserSessionState(); render(); }
  });
}

function render() {
  if (state.fatal) return renderFatal();
  if (state.user) return renderApp();
  if (state.page === 'login') return renderLogin();
  if (state.page === 'report-public') return renderReportPublic();
  if (state.page === 'report-done') return renderReportDone();
  if (state.page === 'check-public') return renderCheckPublic();
  return renderPublicHome();
}

(async function boot(){
  await initSupabase();
  updateConnectionStatus();
  render();
  if (!CONFIG.DEMO_MODE && !state.fatal && !state.user) loadPublicWilayah().catch(() => {});
})();
