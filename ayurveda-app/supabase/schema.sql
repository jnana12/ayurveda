-- Execute this schema in Supabase SQL Editor.
-- Confidential data (PRIVATE_* columns) is stripped in-browser and NEVER stored in this public table.

create table if not exists public.medicines (
  sku_id text primary key,
  medicine_name text not null,
  sanskrit_name text,
  category text not null,
  what_it_fixes text not null,
  ingredients text,
  specifications text,
  dosage text,
  contraindications text,
  image_url text,
  updated_at timestamptz not null default now()
);

create or replace function public.update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_medicines_updated_at on public.medicines;
create trigger set_medicines_updated_at
before update on public.medicines
for each row execute function public.update_updated_at_column();

alter table public.medicines enable row level security;

drop policy if exists "Public read access" on public.medicines;
create policy "Public read access"
on public.medicines for select
to anon, authenticated
using (true);

drop policy if exists "Admin write access" on public.medicines;
create policy "Admin write access"
on public.medicines for all
to authenticated
using (true)
with check (true);

-- Storage Bucket: medicine-images
insert into storage.buckets (id, name, public)
values ('medicine-images', 'medicine-images', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read access for medicine images" on storage.objects;
create policy "Public read access for medicine images"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'medicine-images');

drop policy if exists "Authenticated upload medicine images" on storage.objects;
create policy "Authenticated upload medicine images"
on storage.objects for insert
to authenticated
with check (bucket_id = 'medicine-images');

drop policy if exists "Authenticated update medicine images" on storage.objects;
create policy "Authenticated update medicine images"
on storage.objects for update
to authenticated
using (bucket_id = 'medicine-images')
with check (bucket_id = 'medicine-images');

-- Enable Realtime so mobile/web clients auto-sync immediately after Excel changes
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'medicines'
  ) then
    alter publication supabase_realtime add table public.medicines;
  end if;
end $$;
