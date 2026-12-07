// Teks antarmuka untuk pengguna akhir: tanpa jargon dokumen (SKPL, UIxxx, "prototipe"), catatan sesuai mode demo/nyata,
// dan keterangan kartu Dashboard yang benar.
const fs = require('fs');
const path = require('path');
const { ok, tick, iso, boot, selesai, appDir } = require('./helpers');

const indexHtml = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
const admin = { id: 'u-admin', nama: 'Admin', name: 'Admin', role: 'administrator' };
const petugas = { id: 'u-p', nama: 'Petugas', name: 'Petugas', role: 'petugas', puskesmas_id: 'p1' };
const dinas = { id: 'u-d', nama: 'Dinas', name: 'Dinas', role: 'dinas' };

(async () => {
  console.log('== BERANDA DAN CATATAN (mode demo)');
  const t = await boot({ demo: true });
  const doc = t.w.document;
  const publik = async (h) => { t.run(`state.user=null; state.role=null; state.page='${h}'; render();`); await tick(100); };
  await publik('home');
  const teks = doc.getElementById('app').textContent;
  ok(!/SKPL/i.test(teks) && !/prototipe/i.test(teks), 'beranda tidak memuat "SKPL" atau "prototipe"');
  ok(/Warga dapat melaporkan gigitan dan mengecek jadwal suntikan dengan kode kasus/.test(teks), 'hero memakai bahasa awam');
  ok(/Mode demo: semua data di sini hanyalah contoh/.test(teks), 'mode demo: catatan menyebut data hanyalah contoh');
  await publik('report-public');
  ok(/Mode demo: laporan ini hanya contoh dan tidak dikirim ke petugas/.test(doc.getElementById('app').textContent), 'mode demo: catatan kaki form lapor menyebut laporan tidak dikirim ke petugas');

  console.log('== BERANDA TANPA DUPLIKASI');
  await publik('home');
  const hitung = (aksi) => doc.querySelectorAll(`[data-action="${aksi}"]`).length;
  ok(hitung('public-check') === 2 && hitung('public-report') === 2 && hitung('login') === 1, `tujuan hanya tampil di dua tempat (header + tombol utama), login satu kali: cek=${hitung('public-check')}, lapor=${hitung('public-report')}, login=${hitung('login')}`);
  ok(!doc.querySelector('.action-card') && !doc.querySelector('.public-actions'), 'kartu aksi yang menggandakan tombol sudah tidak ada');
  const langkah = [...doc.querySelectorAll('ol.langkah-warga li')];
  ok(langkah.length === 3 && /Laporkan gigitan/.test(langkah[0].textContent) && /Petugas memeriksa/.test(langkah[1].textContent) && /Cek jadwal/.test(langkah[2].textContent), 'kolom kanan menjelaskan tiga langkah untuk warga: lapor, diperiksa petugas, cek jadwal');
  ok(!langkah.some(l => l.querySelector('button, a')), 'langkah hanya informasi (tanpa tombol tambahan)');
  const labelCek = [...doc.querySelectorAll('[data-action="public-check"]')].map(b => b.textContent.trim());
  ok(labelCek.every(x => x === 'Cek Jadwal Suntikan') && !/Cek Jadwal VAR/.test(doc.getElementById('app').textContent), 'semua tombol ke halaman cek jadwal bernama "Cek Jadwal Suntikan" (tidak ada "Cek Jadwal VAR")');
  const labelLapor = [...doc.querySelectorAll('[data-action="public-report"]')].map(b => b.textContent.trim());
  ok(labelLapor.every(x => x === 'Lapor Gigitan') && !/Buat Laporan Gigitan/.test(doc.getElementById('app').textContent), 'semua tombol ke form lapor bernama "Lapor Gigitan"');
  await publik('check-public');
  ok(doc.querySelector('.public-nav [data-action="public-check"]') && doc.querySelector('.public-nav [data-action="public-report"]'), 'header publik juga memuat kedua layanan di halaman lain');
  await t.go('administrator', admin, 'dashboard');
  const sidebarWarga = doc.querySelectorAll('#sidebarNav [data-action="public-check"], #sidebarNav [data-action="public-report"]');
  ok(sidebarWarga.length === 0, 'menu sidebar staf tidak lagi mencampurkan Layanan warga (khusus halaman warga tanpa login)');
  ok(!/action-card/.test(fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8')), 'CSS kartu aksi yang tidak terpakai sudah dihapus');
  const cssTeks = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
  ok(/\.public-nav \{ flex-wrap:wrap; \}\s*\.public-nav \.btn-row \{ width:100%; \}/.test(cssTeks.slice(cssTeks.indexOf('@media (max-width: 700px)'))), 'di ponsel header publik membungkus: tombol pindah ke baris sendiri');

  console.log('== LABEL BAGIAN (tanpa kode UIxxx)');
  const eyebrows = async (h, peran, user) => { if (user) await t.go(peran, user, h); else await publik(h); return [...doc.querySelectorAll('.eyebrow')].map(e => e.textContent.trim()); };
  const halamanPublik = ['home', 'report-public', 'check-public', 'login'];
  const halamanStaf = [['administrator', admin, ['dashboard', 'kasus', 'terlambat', 'peta', 'laporan', 'pengguna', 'pengaturan']], ['dinas', dinas, ['klaster']], ['petugas', petugas, ['terlambat']]];
  const semua = [];
  for (const h of halamanPublik) semua.push(...await eyebrows(h));
  for (const [peran, user, daftar] of halamanStaf) for (const h of daftar) semua.push(...await eyebrows(h, peran, user));
  ok(semua.length >= 12 && semua.every(x => !/^UI\d+$/i.test(x)), `tidak ada label kode "UIxxx" di ${semua.length} judul bagian: ${[...new Set(semua)].join(', ')}`);
  await publik('report-public');
  ok(doc.querySelector('.eyebrow').textContent === 'Layanan warga', 'form Lapor Gigitan berlabel "Layanan warga"');
  await t.go('administrator', admin, 'kasus');
  ok(doc.querySelector('.eyebrow').textContent === 'Data kasus' && /Pemantauan vaksinasi anti rabies/.test(doc.querySelector('.sidebar-footer').textContent) && !/SKPL/.test(doc.querySelector('.sidebar-footer').textContent), 'daftar kasus berlabel "Data kasus"; footer sidebar tanpa "SKPL"');

  console.log('== KARTU "SELESAI" DI DASHBOARD');
  t.run(`demoData.kasus.length = 0; demoData.jadwal.length = 0;
    const _t = todayISO();
    demoData.kasus.push({ id: '1', kode_kasus: 'KAS-T-1', nama_pasien: 'A', kontak: '0', wilayah: 'Kota Kupang', tanggal_gigitan: addDaysISO(_t, -3), status: 'selesai' },
                        { id: '2', kode_kasus: 'KAS-T-2', nama_pasien: 'B', kontak: '0', wilayah: 'Kota Kupang', tanggal_gigitan: addDaysISO(_t, -3), status: 'menunggu_verifikasi', sumber_laporan: 'warga' },
                        { id: '3', kode_kasus: 'KAS-T-3', nama_pasien: 'C', kontak: '0', wilayah: 'Kota Kupang', tanggal_gigitan: addDaysISO(_t, -3), status: 'menunggu_verifikasi', sumber_laporan: 'warga' });`);
  await t.go('administrator', admin, 'dashboard');
  const kartu = [...doc.querySelectorAll('.stat')].find(k => /selesai/i.test(k.querySelector('.stat-label').textContent));
  ok(kartu && kartu.querySelector('.stat-hint').textContent === 'Seluruh suntikan sudah diberikan', 'kartu Selesai: keterangan "Seluruh suntikan sudah diberikan"');
  ok(!/menunggu/i.test(kartu.textContent), 'kartu Selesai tidak lagi memuat keterangan tentang laporan menunggu verifikasi');
  ok(/Laporan warga menunggu verifikasi: 2/.test(doc.getElementById('view').textContent), 'jumlah laporan menunggu verifikasi tetap tampil di "Peringatan cepat" (2)');

  console.log('== MODE NYATA (Supabase tiruan)');
  const s = await boot({ demo: false, db: { wilayah: [{ id: 'w1', nama: 'Kota Kupang' }] } });
  const dok = s.w.document;
  s.run("state.user=null; state.page='home'; render();"); await tick(100);
  ok(/Data pasien bersifat pribadi dan hanya dapat dilihat petugas kesehatan yang berwenang/.test(dok.getElementById('app').textContent) && !/demo/i.test(dok.querySelector('.public-hero').textContent), 'mode nyata: catatan privasi, tanpa kata "demo"');
  s.run("state.page='report-public'; render();"); await tick(100);
  ok(/Data yang Anda isi hanya dapat dilihat petugas kesehatan yang berwenang/.test(dok.getElementById('app').textContent) && !/contoh/i.test(dok.getElementById('publicReportForm').parentElement.textContent), 'mode nyata: catatan kaki form lapor soal privasi, tanpa kata "contoh"');

  console.log('== STATIS');
  ok(!/SKPL/i.test(indexHtml), 'index.html (title dan meta description) tidak memuat "SKPL"');
  ok(t.errors.length === 0 && s.errors.length === 0, 'tanpa error JS');
  selesai();
})();
