-- =====================================================================
-- SIMAR-NTT v4 — jalankan SEKALI di Supabase > SQL Editor (setelah supabase.sql)
-- Tujuan: laporan dari warga otomatis diarahkan ke puskesmas di wilayahnya,
-- supaya petugas puskesmas bisa melihat dan memeriksanya (verifikasi).
-- Tanpa ini, laporan warga tidak punya puskesmas sehingga hanya terlihat
-- oleh Administrator dan Dinas, tidak oleh petugas.
-- =====================================================================

create or replace function public.assign_puskesmas_laporan()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.puskesmas_id is null and new.wilayah_id is not null then
    select p.id into new.puskesmas_id
    from public.puskesmas p
    where p.wilayah_id = new.wilayah_id
    order by p.nama
    limit 1;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_puskesmas_laporan on public.kasus_gigitan;
create trigger trg_assign_puskesmas_laporan
before insert on public.kasus_gigitan
for each row execute function public.assign_puskesmas_laporan();

-- Laporan lama yang belum punya puskesmas ikut dirapikan.
update public.kasus_gigitan k
set puskesmas_id = (
  select p.id from public.puskesmas p
  where p.wilayah_id = k.wilayah_id
  order by p.nama
  limit 1
)
where k.puskesmas_id is null and k.wilayah_id is not null;

-- Catatan: bila satu wilayah punya beberapa puskesmas, laporan diarahkan ke
-- puskesmas pertama (urut nama). Petugas/Administrator dapat mengubahnya
-- lewat tombol "Periksa laporan".
