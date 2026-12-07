// Filter periode dan wilayah pada Laporan, Peta, dan Klaster (Leaflet tiruan).
const { ok, tick, iso, boot, selesai } = require('./helpers');

const $ = (w, id) => w.document.getElementById(id);
const view = (t) => t.w.document.getElementById('view');
const rowsOf = (t, nth = 0) => [...view(t).querySelectorAll('table')][nth] ? [...[...view(t).querySelectorAll('table')][nth].querySelectorAll('tbody tr')].map(r => [...r.querySelectorAll('td')].map(td => td.textContent.trim())) : [];
const admin = { id: 'u-admin', nama: 'Admin', name: 'Admin', role: 'administrator' };
const click = async (t, sel, ms = 80) => { t.w.document.querySelector(sel).click(); await tick(ms); };
const setFilter = async (t, { dari, sampai, wilayah }) => {
  if (dari !== undefined) $(t.w, 'flt_dari').value = dari;
  if (sampai !== undefined) $(t.w, 'flt_sampai').value = sampai;
  if (wilayah !== undefined) $(t.w, 'flt_wilayah').value = wilayah;
  $(t.w, 'filterForm').dispatchEvent(new t.w.Event('submit', { cancelable: true, bubbles: true })); await tick(80);
};

const SEED = `
  demoData.kasus.length = 0; demoData.jadwal.length = 0;
  const _t = todayISO();
  const mk = (id, kode, w, hari, status, lat, lng) => ({ id, kode_kasus: kode, nama_pasien: kode, kontak: '0', wilayah: w, tanggal_gigitan: addDaysISO(_t, hari), status, lat, lng });
  demoData.kasus.push(
    mk('1','KAS-KK-AKTIF','Kota Kupang',-10,'aktif',-10.16,123.6),
    mk('2','KAS-KK-LEWAT','Kota Kupang',-20,'aktif',-10.17,123.61),
    mk('3','KAS-KK-SELESAI','Kota Kupang',-40,'selesai',0,0),
    mk('4','KAS-KK-MENUNGGU','Kota Kupang',-5,'menunggu_verifikasi',-10.18,123.62),
    mk('5','KAS-SK-1','Sikka',-100,'selesai',-8.6,122.2),
    mk('6','KAS-FT-1','Flores Timur',-5,'aktif',-8.3,122.9),
    mk('7','KAS-FT-2','Flores Timur',-6,'aktif',0,0));
  demoData.jadwal.push({ kode_kasus: 'KAS-KK-LEWAT', tahap: 'Suntikan pertama', tanggal: addDaysISO(_t,-15), status: 'belum' });
  demoSettingsInit().find(r => r.kode === 'ambang_klaster').nilai_angka = 2;`;

(async () => {
  console.log('== LAPORAN (demo)');
  const t = await boot({ demo: true });
  t.run(SEED);
  await t.go('administrator', admin, 'laporan');
  let tx = view(t).textContent;
  let r = rowsOf(t);
  const kk = r.find(x => x[0] === 'Kota Kupang');
  ok(kk && kk.slice(1).join(',') === '3,1,1,1', 'Kota Kupang: total 3, aktif 1, terlambat 1, selesai 1 (laporan menunggu tidak dihitung)');
  ok(/Total\s*6/.test(view(t).querySelector('tfoot').textContent) && /tidak termasuk 1 laporan warga/.test(tx), 'baris Total = 6 dan catatan 1 laporan menunggu verifikasi');
  ok(/semua periode/.test(tx) && /semua wilayah/.test(tx), 'label filter menyebut semua periode dan semua wilayah');
  await setFilter(t, { dari: iso(-30) });
  r = rowsOf(t);
  ok(r.length === 2 && r.find(x => x[0] === 'Kota Kupang')[1] === '2' && !r.find(x => x[0] === 'Sikka'), 'periode 30 hari terakhir: Kota Kupang 2 (yang -40 hari keluar), Sikka keluar');
  ok(/Periode \(tanggal kejadian\): /.test(view(t).textContent) && !/semua periode/.test(view(t).textContent), 'label periode menampilkan rentang tanggal');
  await setFilter(t, { dari: '', wilayah: 'Sikka' });
  r = rowsOf(t);
  ok(r.length === 1 && r[0][0] === 'Sikka' && r[0][1] === '1', 'filter wilayah Sikka: hanya Sikka');
  await setFilter(t, { dari: iso(0), sampai: iso(-3) });
  ok(/Tanggal awal tidak boleh setelah tanggal akhir/.test(t.toast()) && $(t.w, 'flt_wilayah').value === 'Sikka', 'tanggal awal > akhir ditolak, filter lama dipertahankan');
  await click(t, '#flt_reset');
  ok(rowsOf(t).length === 3, 'Reset mengembalikan ke semua wilayah');
  await click(t, '[data-preset="7"]');
  r = rowsOf(t);
  ok(r.length === 1 && r[0][0] === 'Flores Timur' && r[0][1] === '2', 'preset 7 hari: hanya Flores Timur (2 kasus)');
  await click(t, '[data-preset="0"]');
  ok(rowsOf(t).length === 3, 'preset Semua menghapus batas periode');
  await setFilter(t, { dari: iso(-1), sampai: iso(-1) });
  ok(/Tidak ada kasus pada periode atau wilayah ini/.test(view(t).textContent) && !view(t).querySelector('tfoot'), 'filter tanpa hasil -> pesan kosong, tanpa baris Total');

  console.log('== PETA (demo, Leaflet tiruan)');
  await t.go('administrator', admin, 'peta');
  ok(t.lf.markers.length === 4, 'marker: 4 kasus terverifikasi berkoordinat (laporan menunggu & tanpa koordinat tidak ikut), ada ' + t.lf.markers.length);
  ok(/menunggu verifikasi tidak ditampilkan/.test(view(t).textContent), 'catatan laporan menunggu verifikasi tidak ditampilkan');
  r = rowsOf(t);
  ok(r.find(x => x[0] === 'Kota Kupang')[1] === '3' && r.find(x => x[0] === 'Flores Timur')[1] === '2' && r.find(x => x[0] === 'Sikka')[1] === '1', 'jumlah kasus per wilayah benar');
  await click(t, '[data-wilayah="Kota Kupang"]');
  ok(t.lf.markers.length === 2 && t.lf.fit.length >= 1, 'memilih wilayah: marker tinggal 2 dan peta menyesuaikan batas');
  ok(/Kasus terbaru di Kota Kupang/.test(view(t).textContent), 'muncul daftar "Kasus terbaru di Kota Kupang"');
  const terbaru = rowsOf(t, 1).map(x => x[0]);
  ok(terbaru.join() === 'KAS-KK-AKTIF,KAS-KK-LEWAT,KAS-KK-SELESAI', 'daftar terbaru terurut dari tanggal kejadian terbaru: ' + terbaru.join());
  ok(t.lf.removed >= 1, 'peta lama dibersihkan sebelum digambar ulang');
  await click(t, '#flt_reset');
  await setFilter(t, { dari: iso(-30) });
  ok(t.lf.markers.length === 3, 'periode 30 hari: 3 marker (Kota Kupang 2 + Flores Timur 1)');

  const t2 = await boot({ demo: true, leaflet: false });
  t2.run(SEED); await t2.go('administrator', admin, 'peta');
  ok(/Peta belum dapat ditampilkan/.test(view(t2).textContent) && rowsOf(t2).length === 3, 'tanpa Leaflet: pesan peta gagal, tabel wilayah tetap tampil');
  ok(t2.errors.length === 0, 'tanpa error JS saat Leaflet tidak ada');

  console.log('== KLASTER (demo)');
  await t.go('administrator', admin, 'klaster');
  ok(!$(t.w, 'flt_wilayah'), 'filter klaster tidak punya pilihan wilayah');
  r = rowsOf(t);
  ok(r.length === 2 && r.find(x => x[0] === 'Kota Kupang')[1] === '3' && !r.find(x => x[0] === 'Sikka'), 'bawaan 90 hari: Kota Kupang 3 (tanpa laporan menunggu), Sikka (-100 hari) tidak masuk');
  ok(/2 wilayah melewati ambang/.test(view(t).textContent) && r.every(x => /Melewati ambang/.test(x[3])), 'ambang 2 dari pengaturan: dua wilayah melewati ambang');
  ok(/1 laporan warga menunggu verifikasi tidak dihitung/.test(view(t).textContent), 'catatan laporan menunggu tidak dihitung');
  await click(t, '[data-preset="7"]');
  r = rowsOf(t);
  ok(r.length === 1 && r[0][0] === 'Flores Timur' && /1 wilayah melewati ambang/.test(view(t).textContent), 'preset 7 hari: hanya Flores Timur melewati ambang');
  await click(t, '[data-preset="0"]');
  r = rowsOf(t);
  ok(r.find(x => x[0] === 'Sikka') && /Di bawah ambang/.test(r.find(x => x[0] === 'Sikka')[3]), 'Semua periode: Sikka muncul "Di bawah ambang"');
  await click(t, '#flt_reset');
  ok(rowsOf(t).length === 2, 'Reset kembali ke bawaan 90 hari');
  ok(t.errors.length === 0, 'tanpa error JS (' + t.errors.join('|') + ')');

  console.log('== KLASTER (Supabase tiruan): ambang dari tabel pengaturan');
  const mkRow = (id, kode, w, hari, status) => ({ id, kode_kasus: kode, nama_pasien: kode, kontak_pasien: '0', status, wilayah: { id: 'w' + w, nama: w }, tanggal_gigitan: iso(hari), jadwal: [] });
  const db = { pengaturan: [{ kode: 'ambang_klaster', nilai_angka: 4 }], kasus_gigitan: [
    mkRow(1, 'A', 'Kota Kupang', -3, 'aktif'), mkRow(2, 'B', 'Kota Kupang', -4, 'aktif'), mkRow(3, 'C', 'Kota Kupang', -5, 'selesai'),
    mkRow(4, 'D', 'Kota Kupang', -6, 'aktif'), mkRow(5, 'E', 'Kota Kupang', -2, 'menunggu_verifikasi'), mkRow(6, 'F', 'Sikka', -2, 'aktif')], jadwal_var: [], wilayah: [], puskesmas: [] };
  const s = await boot({ demo: false, db });
  await s.go('administrator', admin, 'klaster');
  r = rowsOf(s);
  ok(r.find(x => x[0] === 'Kota Kupang')[1] === '4' && r.find(x => x[0] === 'Kota Kupang')[2] === '4' && /Melewati ambang/.test(r.find(x => x[0] === 'Kota Kupang')[3]), 'ambang 4 dari DB: Kota Kupang 4 kasus (tanpa laporan menunggu) melewati ambang');
  ok(/Di bawah ambang/.test(r.find(x => x[0] === 'Sikka')[3]), 'Sikka 1 kasus di bawah ambang');
  db.pengaturan = [];
  await s.go('administrator', admin, 'klaster');
  ok(rowsOf(s).find(x => x[0] === 'Kota Kupang')[2] === '3', 'baris ambang tidak ada -> memakai 3');
  await s.go('administrator', admin, 'laporan');
  ok(rowsOf(s).find(x => x[0] === 'Kota Kupang')[1] === '4', 'Laporan (Supabase): Kota Kupang 4 kasus terverifikasi');
  ok(s.errors.length === 0, 'tanpa error JS Supabase (' + s.errors.join('|') + ')');
  selesai();
})();
