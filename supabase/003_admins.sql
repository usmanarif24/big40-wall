-- Lets a signed-in admin give or remove admin access by email, from admin.html.
-- The person first needs a login: Supabase > Authentication > Users > Add user.
create function public.admin_list() returns table (email text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select u.email::text, u.id = (select auth.uid()) from public.admins a join auth.users u on u.id = a.user_id
  where public.is_admin() order by u.email
$$;

create function public.admin_add(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then return 'no_account'; end if;
  insert into public.admins values (uid) on conflict do nothing;
  return 'ok';
end $$;

create function public.admin_remove(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid = (select auth.uid()) then return 'self'; end if;
  delete from public.admins where user_id = uid;
  return 'ok';
end $$;

revoke execute on function public.admin_list(), public.admin_add(text), public.admin_remove(text) from public, anon;
grant execute on function public.admin_list(), public.admin_add(text), public.admin_remove(text) to authenticated;
