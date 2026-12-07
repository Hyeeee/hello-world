-- Atmos: friends. Profiles for signed-in people, friend codes, and requests.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text unique not null,
  name text, avatar text, email text,
  updated_at timestamptz not null default now()
);
create table if not exists public.friendships (
  a uuid not null references auth.users(id) on delete cascade,  -- who asked
  b uuid not null references auth.users(id) on delete cascade,  -- who was asked
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (a, b), check (a <> b)
);
alter table public.profiles    enable row level security;
alter table public.friendships enable row level security;

-- Create or refresh my profile from my Google / email account. Returns my friend code.
create or replace function public.ensure_profile()
returns text language plpgsql security definer set search_path to '' as $f$
declare v_uid uuid := auth.uid(); v_code text; u record;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  select email, raw_user_meta_data into u from auth.users where id = v_uid;
  select code into v_code from public.profiles where user_id = v_uid;
  if v_code is null then
    loop
      v_code := upper(substr(md5(random()::text || v_uid::text), 1, 6));
      exit when not exists (select 1 from public.profiles where code = v_code);
    end loop;
    insert into public.profiles(user_id, code, name, avatar, email)
    values (v_uid, v_code, coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
            u.raw_user_meta_data->>'avatar_url', lower(u.email));
  else
    update public.profiles set email = lower(u.email),
      avatar = coalesce(u.raw_user_meta_data->>'avatar_url', avatar), updated_at = now() where user_id = v_uid;
  end if;
  return v_code;
end $f$;

create or replace function public.set_profile_name(p_name text)
returns void language sql security definer set search_path to '' as $f$
  update public.profiles set name = left(btrim(p_name), 24), updated_at = now() where user_id = auth.uid() and coalesce(btrim(p_name), '') <> ''
$f$;

-- Find someone by exact email or friend code. Never returns their email.
create or replace function public.find_person(p_query text)
returns table(user_id uuid, name text, avatar text, code text)
language sql stable security definer set search_path to '' as $f$
  select p.user_id, p.name, p.avatar, p.code from public.profiles p
  where auth.uid() is not null and p.user_id <> auth.uid()
    and (p.email = lower(btrim(p_query)) or p.code = upper(btrim(p_query)))
  limit 1
$f$;

-- Ask to be friends. If they already asked me, we become friends.
create or replace function public.add_friend(p_user uuid)
returns text language plpgsql security definer set search_path to '' as $f$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if p_user = v_uid then raise exception 'self'; end if;
  if exists (select 1 from public.friendships where a = p_user and b = v_uid) then
    update public.friendships set accepted = true where a = p_user and b = v_uid; return 'friends';
  end if;
  insert into public.friendships(a, b) values (v_uid, p_user) on conflict do nothing;
  return 'requested';
end $f$;

create or replace function public.answer_friend(p_user uuid, p_accept boolean)
returns void language plpgsql security definer set search_path to '' as $f$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if p_accept then update public.friendships set accepted = true where a = p_user and b = auth.uid();
  else delete from public.friendships where (a = p_user and b = auth.uid()) or (a = auth.uid() and b = p_user); end if;
end $f$;

-- My friends and pending requests, with the latest public post of each friend (to visit their garden).
create or replace function public.my_friends()
returns table(user_id uuid, name text, avatar text, code text, status text, last_post uuid)
language sql stable security definer set search_path to '' as $f$
  with me as (select auth.uid() as id),
  rel as (
    select f.b as other, case when f.accepted then 'friend' else 'outgoing' end as status from public.friendships f, me where f.a = me.id
    union all
    select f.a, case when f.accepted then 'friend' else 'incoming' end from public.friendships f, me where f.b = me.id
  )
  select p.user_id, p.name, p.avatar, p.code, r.status,
    (select po.id from public.posts po
       join public.account_links l on l.device_id = po.device_id
      where l.user_id = p.user_id and not po.is_private order by po.created_at desc limit 1)
  from rel r join public.profiles p on p.user_id = r.other
  order by (r.status = 'incoming') desc, p.name
$f$;

revoke all on function public.ensure_profile(), public.set_profile_name(text), public.find_person(text),
  public.add_friend(uuid), public.answer_friend(uuid, boolean), public.my_friends() from public, anon;
grant execute on function public.ensure_profile(), public.set_profile_name(text), public.find_person(text),
  public.add_friend(uuid), public.answer_friend(uuid, boolean), public.my_friends() to authenticated;
