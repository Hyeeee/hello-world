-- Atmos: letters left when visiting someone's garden.
create table if not exists public.letters (
  id uuid primary key default gen_random_uuid(),
  to_device uuid not null, from_device uuid not null,
  from_name text, body text not null check (char_length(body) between 1 and 400),
  paper text default 'cream', created_at timestamptz not null default now(), read_at timestamptz
);
create index if not exists letters_to on public.letters(to_device, created_at desc);
alter table public.letters enable row level security;

create or replace function public.send_letter(p_device uuid, p_secret text, p_post uuid, p_user uuid, p_from text, p_body text, p_paper text)
returns uuid language plpgsql security definer set search_path to '' as $f$
declare v_to uuid; v_id uuid; v_n int;
begin
  if not public._auth(p_device, p_secret) then raise exception 'not_authorized'; end if;
  if p_post is not null then select device_id into v_to from public.posts where id = p_post; end if;
  if v_to is null and p_user is not null then select device_id into v_to from public.account_links where user_id = p_user; end if;
  if v_to is null then raise exception 'no_recipient'; end if;
  if v_to = p_device then raise exception 'self'; end if;
  select count(*) into v_n from public.letters where from_device = p_device and created_at > now() - interval '1 day';
  if v_n >= 30 then raise exception 'rate_limited'; end if;
  insert into public.letters(to_device, from_device, from_name, body, paper)
  values (v_to, p_device, left(btrim(coalesce(p_from, '')), 24), left(btrim(p_body), 400), left(coalesce(p_paper, 'cream'), 12))
  returning id into v_id; return v_id;
end $f$;

create or replace function public.my_letters(p_device uuid, p_secret text)
returns table(id uuid, from_name text, body text, paper text, created_at timestamptz, read_at timestamptz)
language sql stable security definer set search_path to '' as $f$
  select l.id, l.from_name, l.body, l.paper, l.created_at, l.read_at from public.letters l
  where l.to_device = p_device and public._auth(p_device, p_secret) order by l.created_at desc limit 60
$f$;

create or replace function public.read_letters(p_device uuid, p_secret text)
returns void language sql security definer set search_path to '' as $f$
  update public.letters set read_at = now() where to_device = p_device and read_at is null and public._auth(p_device, p_secret)
$f$;

grant execute on function public.send_letter(uuid,text,uuid,uuid,text,text,text), public.my_letters(uuid,text), public.read_letters(uuid,text) to anon, authenticated;
