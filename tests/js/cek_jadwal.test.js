// Cek Jadwal warga: pesan "tidak ditemukan" vs "belum tersusun", penanda suntikan terlewat, XSS, galat RPC.
const { boot: bootDasar, ok, tick, selesai } = require('./helpers');

async function boot({ demo, rpc }) {
  const t = await bootDasar({ demo, db: { rpc } });
  const w = t.w;
  t.run("state.page='check-public'; render();"); await tick();
  t.cek = async (kode) => {
    w.document.getElementById('c_kode').value = kode;
    w.document.getElementById('checkForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
    await tick(15);
    return w.document.getElementById('scheduleResult');
  };
  t.toast = () => w.document.getElementById('toast');   // elemen, bukan teks
  return t;
}

(async () => {
  console.log('== MODE DEMO');
  const d = await boot({ demo: true });
  d.run(`
    const _t = todayISO();
    demoData.kasus.push({id:'t1',kode_kasus:'KAS-T-LEWAT',nama_pasien:'Uji Lewat',wilayah:'Kota Kupang',status:'aktif'},
                        {id:'t2',kode_kasus:'KAS-T-AMAN',nama_pasien:'Uji Aman',wilayah:'Kota Kupang',status:'aktif'},
                        {id:'t3',kode_kasus:'KAS-T-SELESAI',nama_pasien:'Uji Selesai',wilayah:'Kota Kupang',status:'selesai'},
                        {id:'t4',kode_kasus:'KAS-T-HARIINI',nama_pasien:'Uji Hari Ini',wilayah:'Kota Kupang',status:'aktif'});
    demoData.jadwal.push(
      {kode_kasus:'KAS-T-LEWAT',tahap:'Suntikan pertama',tanggal:addDaysISO(_t,-10),status:'diberikan'},
      {kode_kasus:'KAS-T-LEWAT',tahap:'Suntikan berikutnya 1',tanggal:addDaysISO(_t,-3),status:'belum'},
      {kode_kasus:'KAS-T-LEWAT',tahap:'Suntikan berikutnya 2',tanggal:addDaysISO(_t,4),status:'belum'},
      {kode_kasus:'KAS-T-AMAN',tahap:'Suntikan pertama',tanggal:addDaysISO(_t,-1),status:'diberikan'},
      {kode_kasus:'KAS-T-AMAN',tahap:'Suntikan berikutnya 1',tanggal:addDaysISO(_t,2),status:'belum'},
      {kode_kasus:'KAS-T-SELESAI',tahap:'Suntikan pertama',tanggal:addDaysISO(_t,-9),status:'diberikan'},
      {kode_kasus:'KAS-T-SELESAI',tahap:'Suntikan berikutnya 1',tanggal:addDaysISO(_t,-5),status:'diberikan'},
      {kode_kasus:'KAS-T-HARIINI',tahap:'Hari ini',tanggal:_t,status:'belum'});`);
  let r = await d.cek('KAS-TIDAK-ADA');
  ok(/tidak ditemukan/i.test(r.textContent) && !/belum tersusun/i.test(r.textContent), 'kode tak ada -> "tidak ditemukan" (bukan "belum tersusun")');
  r = await d.cek('KAS-261022-W5');
  ok(/belum tersusun/i.test(r.textContent) && !/tidak ditemukan/i.test(r.textContent), 'kode ada tanpa jadwal -> "belum tersusun" (bukan "tidak ditemukan")');
  r = await d.cek('  kas-t-lewat ');
  ok(r.querySelectorAll('tr.row-late').length === 1 && r.querySelector('tr.row-late').textContent.includes('berikutnya 1'), 'hanya 1 baris ditandai terlewat (tahap 2), huruf kecil+spasi tetap cocok');
  ok(r.querySelector('.notice.danger') && /segera datang ke puskesmas/i.test(r.textContent), 'ada peringatan "segera datang ke puskesmas"');
  ok(/Suntikan berikutnya: .*berikutnya 1.*sudah terlewat/s.test(r.textContent), 'ringkasan: suntikan berikutnya = yang terlewat');
  ok(r.querySelectorAll('tbody tr').length === 3 && r.querySelectorAll('.badge.danger').length === 1, '3 baris, tepat 1 lencana merah');
  r = await d.cek('KAS-T-AMAN');
  ok(!r.querySelector('.row-late') && !r.querySelector('.notice'), 'jadwal aman -> tanpa tanda terlewat/peringatan');
  ok(/Suntikan berikutnya: .*berikutnya 1/s.test(r.textContent) && !/sudah terlewat/.test(r.textContent), 'ringkasan suntikan berikutnya tanpa "terlewat"');
  r = await d.cek('KAS-T-SELESAI');
  ok(/Semua suntikan pada jadwal sudah diberikan/.test(r.textContent) && !r.querySelector('.row-late'), 'semua diberikan -> pesan selesai, tidak ada yang terlewat');
  r = await d.cek('KAS-T-HARIINI');
  ok(!r.querySelector('.row-late'), 'jadwal bertanggal hari ini belum dianggap terlewat');
  r = await d.cek('KAS-260930-A1');
  ok(r.querySelectorAll('tr.row-late').length === 1, 'data demo bawaan (jadwal Okt lalu, belum diberikan) ditandai terlewat');
  r = await d.cek('   ');
  ok(r.innerHTML === '', 'input kosong -> hasil dikosongkan, tanpa error');
  ok(d.errors.length === 0, 'tidak ada error JS (' + d.errors.join('|') + ')');

  console.log('== MODE SUPABASE (rpc tiruan)');
  let called = null, mode = 'normal';
  const rpc = async (name, args) => {
    called = { name, args };
    const k = args.p_kode_kasus;
    if (mode === 'error') return { data: null, error: { message: 'RPC gagal: koneksi' } };
    if (k === 'NOPE') return { data: [], error: null };
    if (k === 'KOSONG') return { data: [{ tahap: null, nama_tahap: null, tanggal_jadwal: null, status_suntikan: null, terlewat: false }], error: null };
    if (k === 'LEWAT') return { data: [
      { tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: '2026-01-01', status_suntikan: 'diberikan', terlewat: false },
      { tahap: 2, nama_tahap: 'Suntikan berikutnya 1', tanggal_jadwal: '2026-01-04', status_suntikan: 'belum', terlewat: true },
      { tahap: 3, nama_tahap: 'Suntikan berikutnya 2', tanggal_jadwal: '2099-01-08', status_suntikan: 'belum', terlewat: false }], error: null };
    if (k === 'LAMA') return { data: [ // format fungsi SQL lama (tanpa kolom terlewat)
      { tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: '2020-01-01', status_suntikan: 'belum' }], error: null };
    if (k === 'XSS') return { data: [{ tahap: 1, nama_tahap: '<img src=x onerror=alert(1)>', tanggal_jadwal: '2099-01-01', status_suntikan: 'belum', terlewat: false }], error: null };
  };
  const s = await boot({ demo: false, rpc });
  r = await s.cek('NOPE');
  ok(called.name === 'cek_jadwal_public' && called.args.p_kode_kasus === 'NOPE', 'memanggil rpc cek_jadwal_public dengan p_kode_kasus');
  ok(/tidak ditemukan/i.test(r.textContent) && !/belum tersusun/i.test(r.textContent), '0 baris -> "tidak ditemukan"');
  r = await s.cek('KOSONG');
  ok(/belum tersusun/i.test(r.textContent) && !/tidak ditemukan/i.test(r.textContent) && !r.querySelector('table'), '1 baris tahap NULL -> "belum tersusun", tanpa tabel');
  r = await s.cek('LEWAT');
  ok(r.querySelectorAll('tr.row-late').length === 1 && r.querySelector('.notice.danger'), 'terlewat dari server -> 1 baris + peringatan');
  ok(r.textContent.includes('Suntikan berikutnya 1') && !/>\s*2\s*</.test(r.innerHTML.replace(/<[^>]*>/g, m => m)), 'menampilkan nama tahap (bukan angka)');
  r = await s.cek('LAMA');
  ok(r.querySelectorAll('tr.row-late').length === 1, 'fallback: tanpa kolom terlewat, dihitung dari tanggal');
  r = await s.cek('XSS');
  ok(!r.querySelector('img') && r.textContent.includes('<img'), 'nama tahap di-escape (tidak ada elemen <img>)');
  mode = 'error'; r = await s.cek('LEWAT');
  ok(s.toast().textContent.includes('RPC gagal') && r.innerHTML === '', 'error rpc -> toast + hasil lama dibersihkan');
  ok(s.errors.length === 0, 'tidak ada error JS');
  selesai();
})();
