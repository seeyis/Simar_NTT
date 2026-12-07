// Tolak/Buka kembali laporan warga, Cek Jadwal untuk laporan ditolak, pesan batas spam.
const { ok, tick, iso, boot, selesai } = require('./helpers');

const $ = (w, id) => w.document.getElementById(id);
const view = (t) => t.w.document.getElementById('view');
const petugas = { id: 'u-petugas', nama: 'Petugas', name: 'Petugas', role: 'petugas', puskesmas_id: 'p1' };
const dinas = { id: 'u-dinas', nama: 'Dinas', name: 'Dinas', role: 'dinas' };
const btnTexts = (t, kode) => { const tr = [...view(t).querySelectorAll('tbody tr')].find(r => r.textContent.includes(kode)); return tr ? [...tr.querySelectorAll('button')].map(b => b.textContent.trim()) : null; };
const clickBtn = async (t, kode, label, ms = 80) => { const tr = [...view(t).querySelectorAll('tbody tr')].find(r => r.textContent.includes(kode)); [...tr.querySelectorAll('button')].find(b => b.textContent.trim() === label).click(); await tick(ms); };

const SEED = `
  demoData.kasus.length = 0; demoData.jadwal.length = 0;
  const _t = todayISO();
  const mk = (id, kode, status, extra = {}) => Object.assign({ id, kode_kasus: kode, nama_pasien: 'P ' + kode, kontak: '0', wilayah: 'Kota Kupang', tanggal_gigitan: addDaysISO(_t, -3), status, status_laporan: status === 'menunggu_verifikasi' ? 'menunggu_verifikasi' : (status === 'ditolak' ? 'ditolak' : 'terverifikasi') }, extra);
  demoData.kasus.push(mk('1', 'KAS-W-MENUNGGU', 'menunggu_verifikasi', { sumber_laporan: 'warga' }),
                      mk('2', 'KAS-A-AKTIF', 'aktif'),
                      mk('3', 'KAS-R-DITOLAK', 'ditolak', { sumber_laporan: 'warga', alasan_penolakan: 'Laporan palsu / uji coba' }));`;

(async () => {
  console.log('== TOLAK LAPORAN (demo)');
  const t = await boot({ demo: true });
  t.run(SEED);
  await t.go('petugas', petugas, 'kasus');
  ok(btnTexts(t, 'KAS-W-MENUNGGU').join() === 'Periksa laporan,Tolak', 'laporan menunggu: tombol "Periksa laporan" dan "Tolak"');
  ok(btnTexts(t, 'KAS-A-AKTIF').join() === 'Ubah,Catat suntikan', 'kasus aktif: tanpa tombol Tolak');
  ok(btnTexts(t, 'KAS-R-DITOLAK') === null, 'laporan ditolak disembunyikan secara bawaan');
  ok(/Tampilkan laporan yang ditolak \(1\)/.test(view(t).textContent), 'ada pilihan "Tampilkan laporan yang ditolak (1)"');
  await clickBtn(t, 'KAS-W-MENUNGGU', 'Tolak');
  ok($(t.w, 'm_alasan') && [...$(t.w, 'm_alasan').options].length === 5, 'jendela alasan muncul dengan 5 pilihan');
  $(t.w, 'm_alasan').value = 'Lainnya'; $(t.w, 'm_ok').click(); await tick(30);
  ok(/Tulis keterangan alasan/.test(t.toast()) && $(t.w, 'm_ok'), '"Lainnya" tanpa keterangan ditolak, jendela tetap terbuka');
  $(t.w, 'm_catatan').value = 'Nomor kontak salah semua'; $(t.w, 'm_ok').click(); await tick(120);
  ok(!$(t.w, 'm_ok') && /Laporan ditolak/.test(t.toast()), 'dengan keterangan: laporan ditolak, jendela tertutup');
  t.run("window.__s = demoData.kasus.find(k => k.id === '1');");
  ok(t.w.__s.status === 'ditolak' && t.w.__s.status_laporan === 'ditolak' && t.w.__s.alasan_penolakan === 'Lainnya: Nomor kontak salah semua', 'alasan tersimpan: "Lainnya: Nomor kontak salah semua"');
  ok(btnTexts(t, 'KAS-W-MENUNGGU') === null && /Tampilkan laporan yang ditolak \(2\)/.test(view(t).textContent), 'laporan hilang dari daftar; hitungan ditolak menjadi 2');
  $(t.w, 'toggleDitolak').click(); await tick(80);
  ok(btnTexts(t, 'KAS-W-MENUNGGU').join() === 'Buka kembali' && btnTexts(t, 'KAS-R-DITOLAK').join() === 'Buka kembali', 'dengan pilihan dicentang: kedua laporan ditolak tampil, hanya tombol "Buka kembali"');
  ok(/Nomor kontak salah semua/.test(view(t).textContent) && /Laporan palsu/.test(view(t).textContent), 'alasan penolakan tampil di kolom status');
  t.run("(async()=>{ window.__n=(await getCases()).length; window.__semua=(await getCases({denganDitolak:true})).length; window.__lap=(await getLateCases()).length; })()"); await tick();
  ok(t.w.__n === 1 && t.w.__semua === 3, 'getCases() bawaan hanya 1 kasus (ditolak tidak dihitung); dengan opsi: 3');
  await t.go('administrator', { id: 'a', nama: 'A', name: 'A', role: 'administrator' }, 'dashboard');
  ok(/Total kasus\W*1(?!\d)/.test(view(t).textContent) && /Laporan warga menunggu verifikasi: 0/.test(view(t).textContent), 'Dashboard: total kasus 1, laporan menunggu 0');
  await t.go('administrator', { id: 'a', nama: 'A', name: 'A', role: 'administrator' }, 'laporan');
  ok(/Total kasus\W*1(?!\d)/.test(view(t).textContent), 'Laporan: total kasus 1 (ditolak tidak dihitung)');

  await t.go('petugas', petugas, 'kasus');   // pilihan "tampilkan ditolak" bertahan antarhalaman
  ok(!!$(t.w, 'toggleDitolak').checked, 'pilihan "tampilkan ditolak" bertahan saat pindah halaman');
  await clickBtn(t, 'KAS-W-MENUNGGU', 'Buka kembali');
  $(t.w, 'mc_ok').click(); await tick(80);
  t.run("window.__s = demoData.kasus.find(k => k.id === '1');");
  ok(t.w.__s.status === 'menunggu_verifikasi' && t.w.__s.alasan_penolakan === null && /dibuka kembali/.test(t.toast()), 'Buka kembali: status menunggu, alasan dikosongkan');
  ok(btnTexts(t, 'KAS-W-MENUNGGU').join() === 'Periksa laporan,Tolak', 'tombol Periksa laporan dan Tolak kembali');
  await t.go('dinas', dinas, 'kasus');
  ok((btnTexts(t, 'KAS-W-MENUNGGU') || []).length === 0, 'Dinas tidak mendapat tombol aksi');

  console.log('== CEK JADWAL WARGA untuk laporan ditolak (demo)');
  t.run("state.user=null; state.role=null; state.page='check-public'; render();"); await tick(60);
  $(t.w, 'c_kode').value = 'KAS-R-DITOLAK';
  $(t.w, 'checkForm').dispatchEvent(new t.w.Event('submit', { cancelable: true, bubbles: true })); await tick(40);
  const h = $(t.w, 'scheduleResult').textContent;
  ok(/tidak dapat diproses/.test(h) && /puskesmas terdekat/.test(h) && !/belum tersusun/.test(h) && !/Laporan palsu/.test(h), 'pesan "tidak dapat diproses" + arahan ke puskesmas; alasan internal tidak ditampilkan');
  t.run("state.page='report-public'; render();"); await tick(80);
  const f = (id, v) => { $(t.w, id).value = v; };
  f('r_nama', 'A'); f('r_kontak', '12-3'); f('r_lokasi', 'L'); f('r_tgl', iso(-1));
  $(t.w, 'publicReportForm').dispatchEvent(new t.w.Event('submit', { cancelable: true, bubbles: true })); await tick(60);
  ok(/Kontak pelapor tidak valid/.test(t.toast()) && $(t.w, 'publicReportForm'), 'form warga menolak kontak kurang dari 5 karakter');
  ok(t.errors.length === 0, 'tanpa error JS demo (' + t.errors.join('|') + ')');

  console.log('== SUPABASE (klien tiruan)');
  const row = (id, kode, o = {}) => ({ id, kode_kasus: kode, nama_pasien: kode, kontak_pasien: '0', status: 'menunggu_verifikasi', status_laporan: 'menunggu_verifikasi', wilayah: { id: 'w1', nama: 'Kota Kupang' }, tanggal_gigitan: iso(-2), jadwal: [], ...o });
  const db = { wilayah: [{ id: 'w1', nama: 'Kota Kupang' }], puskesmas: [{ id: 'p1', nama: 'PKM', wilayah_id: 'w1' }], jadwal_var: [], kasus_gigitan: [
    row('1', 'KAS-S-MENUNGGU'), row('2', 'KAS-S-AKTIF', { status: 'aktif', status_laporan: 'terverifikasi' }),
    row('3', 'KAS-S-DITOLAK', { status_laporan: 'ditolak', alasan_penolakan: 'Duplikat laporan' })] };
  const log = [];
  const s = await boot({ demo: false, db, log });
  await s.go('petugas', petugas, 'kasus');
  ok(btnTexts(s, 'KAS-S-DITOLAK') === null && btnTexts(s, 'KAS-S-MENUNGGU').join() === 'Periksa laporan,Tolak', 'status_laporan "ditolak" (status tersimpan menunggu) dikenali sebagai ditolak dan disembunyikan');
  s.run("(async()=>{ window.__c=(await getCases()).map(c=>c.kode_kasus); })()"); await tick();
  ok(s.w.__c.join() === 'KAS-S-MENUNGGU,KAS-S-AKTIF', 'getCases() tidak memuat yang ditolak');
  log.length = 0;
  await clickBtn(s, 'KAS-S-MENUNGGU', 'Tolak');
  $(s.w, 'm_alasan').value = 'Duplikat laporan'; $(s.w, 'm_ok').click(); await tick(120);
  const up = log.find(l => l.table === 'kasus_gigitan' && l.op === 'update');
  ok(up && up.payload.status_laporan === 'ditolak' && up.payload.alasan_penolakan === 'Duplikat laporan' && up.payload.verified_by === 'u-petugas' && up.filters.some(x => x[0] === 'id' && x[1] === '1'), 'update: status_laporan=ditolak, alasan, verified_by=petugas, untuk id yang benar');
  ok(!('status' in up.payload), 'kolom status (enum) tidak diubah');
  db.kasus_gigitan[0].status_laporan = 'ditolak'; db.kasus_gigitan[0].alasan_penolakan = 'Duplikat laporan';
  await s.go('petugas', petugas, 'kasus'); $(s.w, 'toggleDitolak').click(); await tick(80);
  log.length = 0;
  await clickBtn(s, 'KAS-S-MENUNGGU', 'Buka kembali');
  $(s.w, 'mc_ok').click(); await tick(80);
  const up2 = log.find(l => l.table === 'kasus_gigitan' && l.op === 'update');
  ok(up2 && up2.payload.status_laporan === 'menunggu_verifikasi' && up2.payload.alasan_penolakan === null && up2.payload.verified_by === null, 'Buka kembali: status menunggu, alasan dan verified_by dikosongkan');
  // galat RLS: kembalikan data awal agar tombol Tolak tersedia
  db.kasus_gigitan[0].status_laporan = 'menunggu_verifikasi'; db.kasus_gigitan[0].alasan_penolakan = null;
  s.run("window.__orig = supabaseClient.from.bind(supabaseClient); supabaseClient.from = (t) => { const b = window.__orig(t); const u = b.update.bind(b); b.update = (p) => { const x = u(p); x.eq = () => ({ then: (res) => res({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } }) }); return x; }; return b; };");
  await s.go('petugas', petugas, 'kasus');
  await clickBtn(s, 'KAS-S-MENUNGGU', 'Tolak'); $(s.w, 'm_ok').click(); await tick(120);
  ok(/Akses ditolak/.test(s.toast()) && !/row-level/.test(s.toast()), 'galat RLS saat menolak -> pesan ramah');

  console.log('== CEK JADWAL & LAPOR (Supabase tiruan)');
  const rpcCek = (rows) => async (name) => name === 'cek_jadwal_public' ? { data: rows, error: null } : { data: null, error: null };
  const dbx = {}; 
  const s3 = await boot({ demo: false, db: dbx });
  const submitKode = async (kode) => { s3.run("state.user=null; state.role=null; state.page='check-public'; render();"); await tick(40); $(s3.w, 'c_kode').value = kode; $(s3.w, 'checkForm').dispatchEvent(new s3.w.Event('submit', { cancelable: true, bubbles: true })); await tick(60); return $(s3.w, 'scheduleResult').textContent; };
  dbx.rpc = rpcCek([{ tahap: null, nama_tahap: null, tanggal_jadwal: null, status_suntikan: null, terlewat: false, ditolak: true }]);
  let hasil = await submitKode('X1');
  ok(/tidak dapat diproses/.test(hasil) && !/belum tersusun/.test(hasil), 'RPC ditolak=true -> "tidak dapat diproses"');
  dbx.rpc = rpcCek([{ tahap: null, nama_tahap: null, tanggal_jadwal: null, status_suntikan: null, terlewat: false, ditolak: false }]);
  hasil = await submitKode('X2');
  ok(/belum tersusun/.test(hasil) && !/tidak dapat diproses/.test(hasil), 'RPC ditolak=false, tanpa jadwal -> "belum tersusun"');
  dbx.rpc = rpcCek([{ tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: iso(1), status_suntikan: 'belum', terlewat: false }]);
  hasil = await submitKode('X3');
  ok(/Suntikan pertama/.test(hasil) && !/tidak dapat diproses/.test(hasil), 'RPC lama tanpa kolom ditolak tetap bekerja (jadwal tampil)');
  dbx.rpc = async () => ({ data: null, error: { message: 'Terlalu banyak laporan dari nomor kontak ini dalam 24 jam. Hubungi puskesmas terdekat.' } });
  dbx.wilayah = [{ id: 'w1', nama: 'Kota Kupang' }];
  s3.run("state.user=null; state.role=null; state.page='report-public'; render();"); await tick(80);
  const fill = (id, v) => { $(s3.w, id).value = v; };
  fill('r_nama', 'Budi'); fill('r_kontak', '0812345678'); fill('r_lokasi', 'Jl'); fill('r_tgl', iso(-1));
  $(s3.w, 'publicReportForm').dispatchEvent(new s3.w.Event('submit', { cancelable: true, bubbles: true })); await tick(80);
  ok(/Terlalu banyak laporan/.test(s3.toast()) && $(s3.w, 'publicReportForm') && !$(s3.w, 'publicReportForm').querySelector('button[type=submit]').disabled, 'batas spam dari server tampil apa adanya; tombol kirim aktif lagi');
  ok(s.errors.length === 0 && s3.errors.length === 0, 'tanpa error JS (' + s.errors.concat(s3.errors).join('|') + ')');
  selesai();
})();
