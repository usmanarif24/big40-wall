-- Adds "memories" (gallery photos for the slideshow) next to mosaic selfies.
alter table public.photos
  add column kind text not null default 'selfie' check (kind in ('selfie','memory')),
  add column caption text not null default '' check (length(caption) <= 60);

alter table public.settings
  add column accepting_memories boolean not null default true,
  add column moderation_memories boolean not null default true,
  add column slide_seconds int not null default 6 check (slide_seconds between 3 and 30),
  add column slide_order text not null default 'random' check (slide_order in ('random','upload')),
  add column slide_selfies boolean not null default false;

create or replace function public.is_open(k text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case k
    when 'selfie' then s.accepting and (select count(*) from public.photos where kind = 'selfie') < 1500
    when 'memory' then s.accepting_memories and (select count(*) from public.photos where kind = 'memory') < 1800
    else false end
  from public.settings s where s.id = 1
$$;

create or replace function public.photo_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.settings;
begin
  if not public.is_open(new.kind) then raise exception 'closed'; end if;
  select * into s from public.settings where id = 1;
  new.created_at := now();
  new.status := case when (new.kind = 'memory' and s.moderation_memories) or (new.kind = 'selfie' and s.moderation)
                     then 'pending' else 'visible' end;
  return new;
end $$;

drop policy "party guest upload" on storage.objects;
create policy "party guest upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'party' and (
    (name ~ '^guest/[0-9a-f-]{36}\.jpg$' and public.is_open('selfie')) or
    (name ~ '^memory/(thumb/)?[0-9a-f-]{36}\.jpg$' and public.is_open('memory'))));
drop function public.is_open();

grant insert (id, name, kind, caption) on public.photos to anon, authenticated;
revoke execute on function public.photo_before_insert() from public, anon, authenticated;
