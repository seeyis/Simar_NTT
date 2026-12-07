// Menjalankan seluruh uji jsdom (tanpa database, tanpa jaringan) dan merangkum hasilnya.
// Pemakaian:  node tests/run.js          -> uji jsdom
//             node tests/run.js --sql    -> uji jsdom + uji SQL (butuh PostgreSQL; lihat tests/README.md)
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const raiz = path.resolve(__dirname, '..');
const dir = path.join(__dirname, 'js');
const berkas = fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort();
let totalLulus = 0, totalGagal = 0, adaKegagalan = false;

console.log(`Menjalankan ${berkas.length} berkas uji jsdom\n`);
for (const f of berkas) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { env: { ...process.env, SIMAR_DIR: process.env.SIMAR_DIR || raiz }, encoding: 'utf8' });
  const keluaran = (r.stdout || '') + (r.stderr || '');
  const m = keluaran.match(/Lulus (\d+), gagal (\d+)/);
  const lulus = m ? Number(m[1]) : 0, gagal = m ? Number(m[2]) : 0;
  const rusak = r.status !== 0 || !m;
  totalLulus += lulus; totalGagal += gagal; if (rusak) adaKegagalan = true;
  console.log(`${rusak ? 'GAGAL' : 'ok   '}  ${f.padEnd(48)} lulus ${lulus}, gagal ${gagal}`);
  if (rusak) console.log(keluaran.split('\n').filter(l => /GAGAL|Error|error/.test(l)).slice(0, 12).map(l => '      ' + l).join('\n') || '      (berkas uji berhenti sebelum selesai)');
}
console.log(`\nJSDOM: lulus ${totalLulus}, gagal ${totalGagal}`);

if (process.argv.includes('--sql')) {
  console.log('\nMenjalankan uji SQL...\n');
  const r = spawnSync('bash', [path.join(__dirname, 'sql', 'jalankan.sh')], { stdio: 'inherit' });
  if (r.status !== 0) adaKegagalan = true;
}
process.exit(adaKegagalan || totalGagal > 0 ? 1 : 0);
