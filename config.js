// ============================================================
// KONFIGURASI SIMAR-NTT
// Isi 2 nilai ini dari Project Settings > API di Supabase.
// Gunakan Publishable key (atau anon key pada project lama).
// JANGAN masukkan service_role key ke file browser.
// ============================================================
window.SIMAR_CONFIG = {
  DEMO_MODE: false,
  SUPABASE_URL: 'https://gvkodprcxykuonjnxjcm.supabase.co',
  SUPABASE_KEY: 'sb_publishable_hun1RNWtXVBfxo4KK9UdWQ_mnV6pCl2'

  // OPSIONAL: banner pertolongan pertama di halaman publik. Hapus tanda // untuk mengganti teks bawaan.
  // PASTIKAN isinya sesuai pedoman Dinas Kesehatan setempat sebelum dipakai nyata.
  // PESAN_DARURAT: { judul: 'Digigit hewan? Jangan tunggu.', langkah: ['Langkah 1 ...', 'Langkah 2 ...'] },
  // KONTAK_DARURAT: { label: 'Puskesmas terdekat', telepon: '0380-000000' },   // tampil sebagai tautan panggilan
};
