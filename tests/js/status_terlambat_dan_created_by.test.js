// Status "terlambat" dihitung dari jadwal; petugas dapat menambah kasus (created_by); pesan galat RLS.
const { ok, tick, iso, boot, selesai } = require('./helpers');

(async () => {
  console.log('== DEMO: status terlambat dari jadwal');
  const d = await boot({ demo: true });
  d.run(`
    const _t = todayISO();
    demoData.kasus.push(
      {id:'x1',kode_kasus:'KAS-X-LEWAT2',nama_pasien:'Dua Lewat',wilayah:'Kota Kupang',status:'aktif',kontak:'0812'},
      {id:'x2',kode_kasus:'KAS-X-AMAN',nama_pasien:'Masih Aman',wilayah:'Kota Kupang',status:'aktif',kontak:'0812'},
      {id:'x3',kode_kasus:'KAS-X-SELESAI',nama_pasien:'Sudah Selesai',wilayah:'Kota Kupang',status:'selesai',kontak:'0812'},
      {id:'x4',kode_kasus:'KAS-X-MENUNGGU',nama_pasien:'Belum Diverifikasi',wilayah:'Kota Kupang',status:'menunggu_verifikasi',kontak:'0812'},
      {id:'x5',kode_kasus:'KAS-X-BASI',nama_pasien:'Status Basi',wilayah:'Kota Kupang',status:'terlambat',kontak:'0812'});
    demoData.jadwal.push(
      {kode_kasus:'KAS-X-LEWAT2',tahap:'Suntikan pertama',tanggal:addDaysISO(_t,-9),status:'diberikan'},
      {kode_kasus:'KAS-X-LEWAT2',tahap:'Suntikan berikutnya 1',tanggal:addDaysISO(_t,-4),status:'belum'},
      {kode_kasus:'KAS-X-LEWAT2',tahap:'Suntikan berikutnya 2',tanggal:addDaysISO(_t,-1),status:'belum'},
      {kode_kasus:'KAS-X-AMAN',tahap:'Suntikan pertama',tanggal:addDaysISO(_t,-1),status:'diberikan'},
      {kode_kasus:'KAS-X-AMAN',tahap:'Suntikan berikutnya 1',tanggal:addDaysISO(_t,3),status:'belum'},
      {kode_kasus:'KAS-X-SELESAI',tahap:'Suntikan pertama',tanggal:addDaysISO(_t,-9),status:'diberikan'},
      {kode_kasus:'KAS-X-MENUNGGU',tahap:'Suntikan pertama',tanggal:addDaysISO(_t,-9),status:'belum'},
      {kode_kasus:'KAS-X-BASI',tahap:'Suntikan pertama',tanggal:addDaysISO(_t,-2),status:'diberikan'},
      {kode_kasus:'KAS-X-BASI',tahap:'Suntikan berikutnya 1',tanggal:addDaysISO(_t,5),status:'belum'});`);
  await d.go('administrator', { id: 'demo-user', name: 'Admin', nama: 'Admin', role: 'administrator' }, 'terlambat');
  const view = d.w.document.getElementById('view');
  const rows = [...view.querySelectorAll('tbody tr')].map(r => r.textContent);
  const count = (k) => rows.filter(r => r.includes(k)).length;
  ok(count('KAS-X-LEWAT2') === 1, 'pasien dengan 2 suntikan terlewat tampil SATU kali');
  ok(/\+1 lainnya/.test(rows.find(r => r.includes('KAS-X-LEWAT2')) || '') && /berikutnya 1/.test(rows.find(r => r.includes('KAS-X-LEWAT2')) || ''), 'menampilkan suntikan terlewat paling awal + "(+1 lainnya)"');
  ok(count('KAS-X-AMAN') === 0 && count('KAS-X-SELESAI') === 0 && count('KAS-X-MENUNGGU') === 0, 'aman / selesai / belum diverifikasi tidak masuk daftar');
  ok(count('KAS-X-BASI') === 0, 'status tersimpan "terlambat" yang sudah basi tidak ikut');
  d.run(`(async()=>{ window.__c=(await getCases()).map(c=>[c.kode_kasus,c.status]); })()`); await tick();
  const st = Object.fromEntries(d.w.__c);
  ok(st['KAS-X-LEWAT2'] === 'terlambat' && st['KAS-X-AMAN'] === 'aktif' && st['KAS-X-SELESAI'] === 'selesai' && st['KAS-X-MENUNGGU'] === 'menunggu_verifikasi' && st['KAS-X-BASI'] === 'aktif', 'status efektif per kasus benar');
  d.run(`(async()=>{ window.__late=(await getLateCases()).length; window.__lateStat=(await getCases()).filter(c=>c.status==='terlambat').length; })()`); await tick();
  ok(d.w.__late === d.w.__lateStat, 'jumlah Pasien Terlambat = jumlah status "terlambat" (Dashboard/Laporan) -> konsisten');
  await d.go('administrator', { id: 'demo-user', name: 'Admin', nama: 'Admin', role: 'administrator' }, 'dashboard');
  const dash = d.w.document.getElementById('view').textContent;
  ok(new RegExp('Pasien terlambat\\W*' + d.w.__late + '(?!\\d)').test(dash), 'kartu Dashboard "Pasien terlambat" menampilkan ' + d.w.__late);
  ok(d.errors.length === 0, 'tanpa error JS (' + d.errors.join('|') + ')');

  console.log('== SUPABASE (klien tiruan): status, created_by, galat RLS');
  const db = {
    wilayah: [{ id: 'w1', nama: 'Kota Kupang' }],
    puskesmas: [{ id: 'p1', nama: 'Puskesmas Oesapa', wilayah_id: 'w1' }, { id: 'p2', nama: 'Puskesmas Lain', wilayah_id: 'w1' }],
    kasus_gigitan: [
      { id: 'a', kode_kasus: 'KAS-A', nama_pasien: 'A', kontak_pasien: '1', status: 'aktif', wilayah: { id: 'w1', nama: 'Kota Kupang' }, puskesmas: { id: 'p1', nama: 'Puskesmas Oesapa' }, tanggal_gigitan: iso(-12), jadwal: [
        { tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: iso(-9), status_suntikan: 'diberikan' },
        { tahap: 2, nama_tahap: 'Suntikan berikutnya 1', tanggal_jadwal: iso(-4), status_suntikan: 'belum' },
        { tahap: 3, nama_tahap: 'Suntikan berikutnya 2', tanggal_jadwal: iso(-1), status_suntikan: 'belum' }] },
      { id: 'b', kode_kasus: 'KAS-B', nama_pasien: 'B', kontak_pasien: '2', status: 'aktif', wilayah: { id: 'w1', nama: 'Kota Kupang' }, jadwal: [
        { tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: iso(0), status_suntikan: 'belum' }] },
      { id: 'c', kode_kasus: 'KAS-C', nama_pasien: 'C', kontak_pasien: '3', status: 'selesai', wilayah: { id: 'w1', nama: 'Kota Kupang' }, jadwal: [] },
      { id: 'd', kode_kasus: 'KAS-D', nama_pasien: 'D', kontak_pasien: '4', status: 'terlambat', wilayah: { id: 'w1', nama: 'Kota Kupang' }, jadwal: [
        { tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: iso(-5), status_suntikan: 'diberikan' },
        { tahap: 2, nama_tahap: 'Suntikan berikutnya 1', tanggal_jadwal: iso(2), status_suntikan: 'belum' }] },
      { id: 'e', kode_kasus: 'KAS-E', nama_pasien: 'E', kontak_pasien: '5', status: 'menunggu_verifikasi', wilayah: { id: 'w1', nama: 'Kota Kupang' }, jadwal: [
        { tahap: 1, nama_tahap: 'Suntikan pertama', tanggal_jadwal: iso(-8), status_suntikan: 'belum' }] }
    ],
    jadwal_var: []
  };
  const log = [];
  const s = await boot({ demo: false, db, log });
  const petugas = { id: 'u-petugas', nama: 'Petugas', name: 'Petugas', role: 'petugas', puskesmas_id: 'p1' };
  await s.go('petugas', petugas, 'terlambat');
  const trows = [...s.w.document.getElementById('view').querySelectorAll('tbody tr')].map(r => r.textContent);
  ok(trows.length === 1 && trows[0].includes('KAS-A') && /\+1 lainnya/.test(trows[0]), 'Pasien Terlambat: hanya KAS-A, satu baris (tidak dobel)');
  s.run(`(async()=>{ window.__c=(await getCases()).map(c=>[c.kode_kasus,c.status,c.status_tersimpan]); })()`); await tick();
  const m = Object.fromEntries(s.w.__c.map(x => [x[0], x.slice(1)]));
  ok(m['KAS-A'][0] === 'terlambat' && m['KAS-A'][1] === 'aktif', 'KAS-A: tersimpan "aktif" tetapi efektif "terlambat"');
  ok(m['KAS-D'][0] === 'aktif' && m['KAS-D'][1] === 'terlambat', 'KAS-D: tersimpan "terlambat" yang basi -> efektif "aktif"');
  ok(m['KAS-B'][0] === 'aktif' && m['KAS-C'][0] === 'selesai' && m['KAS-E'][0] === 'menunggu_verifikasi', 'KAS-B (jatuh tempo hari ini) aktif, selesai & menunggu tidak berubah');
  ok(log.some(l => l.table === 'kasus_gigitan' && l.op === 'select'), 'query kasus berjalan');

  // tambah kasus oleh petugas
  await s.go('petugas', petugas, 'kasus');
  const $ = (id) => s.w.document.getElementById(id);
  const opts = [...$('f_puskesmas').options].map(o => o.value);
  ok(opts.length === 1 && opts[0] === 'p1', 'form petugas hanya menawarkan puskesmasnya sendiri');
  const fill = () => { $('f_nama').value = 'Pasien Baru'; $('f_kontak').value = '0812'; $('f_lokasi').value = 'Oesapa'; $('f_tgl').value = iso(-2); $('f_tgl1').value = iso(-1); };
  s.run(`document.getElementById('toggleCaseForm').click();`); fill();
  log.length = 0;
  $('caseForm').dispatchEvent(new s.w.Event('submit', { cancelable: true, bubbles: true })); await tick(60);
  const ins = log.find(l => l.table === 'kasus_gigitan' && l.op === 'insert');
  ok(ins && ins.payload.created_by === 'u-petugas' && ins.payload.puskesmas_id === 'p1', 'insert kasus membawa created_by = id petugas dan puskesmas_id miliknya');
  ok(log.some(l => l.rpc === 'generate_jadwal_var' && l.args.p_kasus_id === 'new-id'), 'jadwal VAR dibuat otomatis setelah kasus tersimpan');
  ok(/jadwal VAR dibuat/i.test(s.toast()), 'notifikasi: kasus disimpan dan jadwal dibuat');

  // galat RLS -> pesan ramah
  db.insertError = { code: '42501', message: 'new row violates row-level security policy for table "kasus_gigitan"' };
  await s.go('petugas', petugas, 'kasus'); s.run(`document.getElementById('toggleCaseForm').click();`); fill();
  $('caseForm').dispatchEvent(new s.w.Event('submit', { cancelable: true, bubbles: true })); await tick(60);
  ok(/Akses ditolak/.test(s.toast()) && !/row-level security/.test(s.toast()), 'galat RLS ditampilkan sebagai pesan ramah, bukan teks database');
  delete db.insertError;

  // catat suntikan: tetap berfungsi
  await s.go('petugas', petugas, 'kasus');
  db.jadwal_var = [
    { id: 'j2', kasus_id: 'a', tahap: 2, nama_tahap: 'Suntikan berikutnya 1', tanggal_jadwal: iso(-4), status_suntikan: 'belum' },
    { id: 'j3', kasus_id: 'a', tahap: 3, nama_tahap: 'Suntikan berikutnya 2', tanggal_jadwal: iso(-1), status_suntikan: 'belum' }];
  log.length = 0;
  s.run(`document.querySelector('[data-action="mark-injection"][data-id="a"]').click();`); await tick(60);
  s.run(`document.getElementById('m_ok').click();`); await tick(80);
  const up = log.find(l => l.table === 'jadwal_var' && l.op === 'update');
  ok(up && up.payload.status_suntikan === 'diberikan' && up.filters.some(f => f[1] === 'j2'), 'catat suntikan: tahap berikutnya (j2) ditandai diberikan');
  const st2 = log.find(l => l.table === 'kasus_gigitan' && l.op === 'update');
  ok(st2 && st2.payload.status === 'terlambat', 'status tersimpan disinkronkan: tersimpan "aktif" -> "terlambat" karena tahap 3 masih terlewat');
  ok(s.errors.length === 0, 'tanpa error JS (' + s.errors.join('|') + ')');
  selesai();
})();
