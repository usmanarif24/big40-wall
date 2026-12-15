-- Big 40 wall: run once in the Supabase SQL editor.
-- Guests can only ADD photos. Only people in `admins` can see or manage them.

create table public.admins (user_id uuid primary key references auth.users on delete cascade);

create table public.settings (
  id int primary key default 1 check (id = 1),
  accepting boolean not null default true,
  moderation boolean not null default false,
  paused boolean not null default false,
  finale boolean not null default false,
  expected_guests int not null default 100 check (expected_guests between 1 and 2000),
  blend int not null default 55 check (blend between 0 and 90),
  headline text not null default 'Tala & Toulin' check (length(headline) <= 24),
  portrait_path text
);
insert into public.settings default values;

create table public.photos (
  id uuid primary key,
  seq bigint generated always as identity,
  created_at timestamptz not null default now(),
  name text not null default '' check (length(name) <= 24),
  status text not null default 'visible' check (status in ('visible','pending','hidden'))
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;

create function public.is_open() returns boolean
language sql stable security definer set search_path = '' as
$$ select accepting and (select count(*) from public.photos) < 3000 from public.settings where id = 1 $$;

-- The server, not the phone, decides whether a photo needs approval.
create function public.photo_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_open() then raise exception 'closed'; end if;
  new.created_at := now();
  new.status := case when (select moderation from public.settings where id = 1) then 'pending' else 'visible' end;
  return new;
end $$;
create trigger photo_before_insert before insert on public.photos
  for each row execute function public.photo_before_insert();

alter table public.admins   enable row level security;
alter table public.settings enable row level security;
alter table public.photos   enable row level security;

revoke all on public.admins, public.settings, public.photos from anon, authenticated;
grant select on public.settings to anon, authenticated;
grant update on public.settings to authenticated;
grant insert (id, name) on public.photos to anon, authenticated;
grant select, delete on public.photos to authenticated;
grant update (status) on public.photos to authenticated;

create policy "read settings"  on public.settings for select using (true);
create policy "admin settings" on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "guest add"      on public.photos for insert to anon, authenticated with check (true);
create policy "admin read"     on public.photos for select to authenticated using (public.is_admin());
create policy "admin update"   on public.photos for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete"   on public.photos for delete to authenticated using (public.is_admin());

-- Private photo storage: 1 MB JPEGs only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('party', 'party', false, 1048576, array['image/jpeg']);

create policy "party guest upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'party' and name ~ '^guest/[0-9a-f-]{36}\.jpg$' and public.is_open());
create policy "party admin" on storage.objects for all to authenticated
  using (bucket_id = 'party' and public.is_admin()) with check (bucket_id = 'party' and public.is_admin());

alter publication supabase_realtime add table public.photos, public.settings;

-- AFTER creating your login (Authentication > Users > Add user), run:
--   insert into public.admins select id from auth.users where email = 'YOUR-EMAIL';
