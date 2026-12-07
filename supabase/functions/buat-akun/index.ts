// Edge Function "buat-akun": membuat akun pengguna SIMAR-NTT dari aplikasi tanpa membuka pendaftaran publik.
// Berjalan di server Supabase. SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY
// disediakan otomatis oleh Supabase; tidak perlu diisi manual dan tidak pernah dikirim ke browser.
//
// Deploy:  supabase functions deploy buat-akun
// (lihat PENGATURAN_AKUN.md untuk langkah lengkap, termasuk lewat dashboard)

import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { proses, type Dependensi } from './logika.ts';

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
