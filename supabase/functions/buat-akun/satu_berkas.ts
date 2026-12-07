// BERKAS GABUNGAN - dibuat otomatis oleh tools/susun_fungsi.sh. Jangan diedit; ubah index.ts / logika.ts lalu susun ulang.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

// Logika Edge Function "buat-akun" (SIMAR-NTT).
// Dipisah dari index.ts supaya bisa diuji tanpa Deno dan tanpa Supabase (lihat tests/js/buat_akun.test.js).
// Aturan: hanya Administrator yang boleh membuat akun. Kunci service_role hanya ada di sisi server.

const PERAN = ['administrator', 'petugas', 'dinas'] as const;
const SANDI_MINIMAL = 8;

interface Dependensi {
  /** Memverifikasi token milik pemanggil; mengembalikan id pengguna atau null bila tidak sah. */
  ambilIdPemanggil(token: string): Promise<string | null>;
  /** Peran pemanggil dari tabel profil_pengguna (null bila profil tidak ada). */
  ambilPeran(id: string): Promise<string | null>;
  /** True bila puskesmas dengan id tersebut ada. */
  puskesmasAda(id: string): Promise<boolean>;
  /** True bila wilayah dengan id tersebut ada. */
  wilayahAda(id: string): Promise<boolean>;
  /** Membuat akun di Supabase Auth (email langsung terkonfirmasi). */
  buatAkunAuth(email: string, sandi: string, nama: string): Promise<{ id?: string; galat?: string; sudahAda?: boolean }>;
  /** Mengisi peran dan penempatan pada profil_pengguna. Mengembalikan pesan galat atau null. */
  simpanProfil(p: { id: string; nama: string; email: string; role: string; puskesmas_id: string | null; wilayah_id: string | null }): Promise<string | null>;
  /** Menghapus akun Auth (dipakai untuk membatalkan bila profil gagal disimpan). */
  hapusAkunAuth(id: string): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const balas = (status: number, isi: Record<string, unknown>) => ({ status, isi });

async function proses(
  metode: string,
  headerAuth: string | null,
  badan: unknown,
  dep: Dependensi
): Promise<{ status: number; isi: Record<string, unknown> }> {
  if (metode !== 'POST') return balas(405, { error: 'Gunakan metode POST.' });

  const token = (headerAuth || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return balas(401, { error: 'Anda belum masuk. Silakan masuk kembali.' });

  const idPemanggil = await dep.ambilIdPemanggil(token);
  if (!idPemanggil) return balas(401, { error: 'Sesi tidak sah atau sudah berakhir. Silakan masuk kembali.' });

  const peran = await dep.ambilPeran(idPemanggil);
  if (peran !== 'administrator') return balas(403, { error: 'Hanya Administrator yang dapat menambah akun.' });

  const b = (badan && typeof badan === 'object' ? badan : {}) as Record<string, unknown>;
  const nama = String(b.nama ?? '').trim();
  const email = String(b.email ?? '').trim().toLowerCase();
  const sandi = String(b.password ?? '');
  const role = String(b.role ?? '');
  const puskesmasId = b.puskesmas_id ? String(b.puskesmas_id) : null;
  const wilayahInput = b.wilayah_id ? String(b.wilayah_id) : null;

  if (!nama || nama.length > 120) return balas(400, { error: 'Nama wajib diisi (maksimal 120 karakter).' });
  if (!EMAIL.test(email) || email.length > 254) return balas(400, { error: 'Format email tidak valid.' });
  if (sandi.length < SANDI_MINIMAL) return balas(400, { error: `Kata sandi minimal ${SANDI_MINIMAL} karakter.` });
  if (sandi.length > 72) return balas(400, { error: 'Kata sandi maksimal 72 karakter.' });
  if (!(PERAN as readonly string[]).includes(role)) return balas(400, { error: 'Peran tidak dikenal.' });
  if (role === 'petugas' && !puskesmasId) return balas(400, { error: 'Petugas Puskesmas harus memiliki puskesmas tempat bertugas.' });
  if (puskesmasId && !UUID.test(puskesmasId)) return balas(400, { error: 'Puskesmas tidak valid.' });
  if (wilayahInput && !UUID.test(wilayahInput)) return balas(400, { error: 'Wilayah tidak valid.' });

  // Hanya petugas yang punya puskesmas; peran lain selalu tanpa puskesmas (sama seperti aturan di aplikasi).
  const puskesmasFinal = role === 'petugas' ? puskesmasId : null;
  if (puskesmasFinal && !(await dep.puskesmasAda(puskesmasFinal))) return balas(400, { error: 'Puskesmas tidak ditemukan.' });
  if (wilayahInput && !(await dep.wilayahAda(wilayahInput))) return balas(400, { error: 'Wilayah tidak ditemukan.' });

  const akun = await dep.buatAkunAuth(email, sandi, nama);
  if (akun.sudahAda) return balas(409, { error: 'Alamat email tersebut sudah terdaftar di Supabase Authentication.' });
  if (!akun.id) return balas(400, { error: akun.galat || 'Akun belum dapat dibuat.' });

  const galatProfil = await dep.simpanProfil({
    id: akun.id, nama, email, role,
    puskesmas_id: puskesmasFinal,
    wilayah_id: wilayahInput
  });
  if (galatProfil) {
    // Batalkan akun yang setengah jadi supaya tidak ada akun tanpa peran yang benar.
    await dep.hapusAkunAuth(akun.id).catch(() => {});
    return balas(500, { error: 'Akun dibatalkan karena profil tidak dapat disimpan. Coba lagi.' });
  }
  return balas(200, { ok: true, id: akun.id });
}

// Edge Function "buat-akun": membuat akun pengguna SIMAR-NTT dari aplikasi tanpa membuka pendaftaran publik.
// Berjalan di server Supabase. SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY
// disediakan otomatis oleh Supabase; tidak perlu diisi manual dan tidak pernah dikirim ke browser.
//
// Deploy:  supabase functions deploy buat-akun
// (lihat PENGATURAN_AKUN.md untuk langkah lengkap, termasuk lewat dashboard)


const CORS = {
  'Access-Control-Allow-Origin': '*',   // opsional: ganti dengan alamat situsmu agar lebih ketat
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const url = Deno.env.get('SUPABASE_URL')!;
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const opsi = { auth: { persistSession: false, autoRefreshToken: false } };

const admin = createClient(url, service, opsi);

const dep: Dependensi = {
  async ambilIdPemanggil(token) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data?.user ? null : data.user.id;
  },
  async ambilPeran(id) {
    const { data, error } = await admin.from('profil_pengguna').select('role').eq('id', id).maybeSingle();
    if (error) throw new Error('Gagal membaca peran pengguna: ' + error.message);
    return data?.role ?? null;
  },
  async puskesmasAda(id) {
    const { data, error } = await admin.from('puskesmas').select('id').eq('id', id).maybeSingle();
    if (error) throw new Error('Gagal memeriksa puskesmas: ' + error.message);
    return Boolean(data);
  },
  async wilayahAda(id) {
    const { data, error } = await admin.from('wilayah').select('id').eq('id', id).maybeSingle();
    if (error) throw new Error('Gagal memeriksa wilayah: ' + error.message);
    return Boolean(data);
  },
  async buatAkunAuth(email, sandi, nama) {
    const { data, error } = await admin.auth.admin.createUser({
      email, password: sandi, email_confirm: true, user_metadata: { nama }
    });
    if (error) {
      if (/already|registered|exists/i.test(error.message || '')) return { sudahAda: true };
      return { galat: error.message };
    }
    return { id: data.user?.id };
  },
  async simpanProfil(p) {
    const { error } = await admin.from('profil_pengguna').upsert(p);
    return error ? error.message : null;
  },
  async hapusAkunAuth(id) {
    await admin.auth.admin.deleteUser(id);
  }
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let badan: unknown = null;
  try { badan = await req.json(); } catch { /* badan kosong ditolak oleh validasi */ }
  try {
    const hasil = await proses(req.method, req.headers.get('Authorization'), badan, dep);
    return new Response(JSON.stringify(hasil.isi), {
      status: hasil.status,
      headers: { ...CORS, 'Content-Type': 'application/json' }
    });
  } catch (err) {
    console.error('[buat-akun] galat tak terduga:', err);
    return new Response(JSON.stringify({ error: 'Terjadi kesalahan pada server saat memproses akun. Coba lagi.' }), {
      status: 500,
      headers: { ...CORS, 'Content-Type': 'application/json' }
    });
  }
});
