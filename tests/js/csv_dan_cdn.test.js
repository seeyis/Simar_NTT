// Ekspor CSV tidak boleh menjadi rumus (formula injection) dan skrip CDN harus terkunci versi + SRI.
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
let lulus = 0, gagal = 0;
const ok = (c, n) => { if (c) lulus++; else { gagal++; console.log('        GAGAL ' + n); } };

const m = src.match(/function csvCell\(value\) \{[\s\S]*?\n\}/);
const csvCell = new Function(m[0] + '; return csvCell;')();
ok(csvCell('=HYPERLINK("x")') === `"'=HYPERLINK(""x"")"`, 'rumus = dinetralkan dan tetap di-quote');
ok(csvCell('+62812') === "'+62812", 'awalan + dinetralkan');
ok(csvCell('-1+2') === "'-1+2", 'awalan - dinetralkan');
ok(csvCell('@SUM(A1)') === "'@SUM(A1)", 'awalan @ dinetralkan');
ok(csvCell('\tabc') === "'\tabc", 'awalan tab dinetralkan');
ok(csvCell(-5) === '-5' && csvCell(12) === '12', 'angka sungguhan tidak diubah');
ok(csvCell('Kota Kupang') === 'Kota Kupang' && csvCell('2026-12-01') === '2026-12-01', 'teks biasa dan tanggal tidak diubah');
ok(csvCell('a,b') === '"a,b"' && csvCell(null) === '', 'quote koma dan nilai kosong tetap benar');

const tags = html.match(/<(script|link)[^>]+(?:src|href)="https?:\/\/[^"]+"[^>]*>/g) || [];
ok(tags.length === 3, 'ada 3 sumber eksternal (supabase-js, leaflet js/css)');
tags.forEach(t => {
  ok(/integrity="sha384-[A-Za-z0-9+/=]+"/.test(t), 'SRI sha384 ada: ' + t.slice(0, 90));
  ok(/crossorigin="anonymous"/.test(t), 'crossorigin anonymous: ' + t.slice(0, 90));
  ok(/@\d+\.\d+\.\d+\//.test(t), 'versi dikunci penuh: ' + t.slice(0, 90));
});
console.log(`Lulus ${lulus}, gagal ${gagal}`);
process.exit(gagal ? 1 : 0);
