-- Atmos: stalls. Neighbors can buy what you put up for sale. Adds tables and functions only.
create table if not exists public.market_listings (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null,
  item text not null check (char_length(item) between 1 and 24),
  qty int not null default 1 check (qty between 1 and 20),
  price int not null check (price between 1 and 999),
  created_at timestamptz not null default now(),
  sold_to uuid, sold_at timestamptz
);
create index if not exists market_listings_dev on public.market_listings(device_id) where sold_to is null;
create table if not exists public.market_income (
  device_id uuid not null, amount int not null, listing_id uuid, created_at timestamptz not null default now()
);
alter table public.market_listings enable row level security;
alter table public.market_income  enable row level security;

create or replace function public.market_list(p_device uuid, p_secret text, p_item text, p_qty int, p_price int)
returns uuid language plpgsql security definer set search_path to '' as $f$
declare v_id uuid; v_n int;
begin
  if not public._auth(p_device, p_secret) then raise exception 'not_authorized'; end if;
  select count(*) into v_n from public.market_listings where device_id = p_device and sold_to is null;
  if v_n >= 12 then raise exception 'stall_full'; end if;
  insert into public.market_listings(device_id, item, qty, price) values (p_device, left(p_item, 24), greatest(1, least(p_qty, 20)), greatest(1, least(p_price, 999)))
  returning id into v_id; return v_id;
end $f$;

create or replace function public.market_cancel(p_device uuid, p_secret text, p_id uuid)
returns boolean language plpgsql security definer set search_path to '' as $f$
begin
  if not public._auth(p_device, p_secret) then raise exception 'not_authorized'; end if;
  delete from public.market_listings where id = p_id and device_id = p_device and sold_to is null;
  return found;
end $f$;

create or replace function public.market_mine(p_device uuid, p_secret text)
returns table(id uuid, item text, qty int, price int, created_at timestamptz, sold_at timestamptz)
language sql stable security definer set search_path to '' as $f$
  select l.id, l.item, l.qty, l.price, l.created_at, l.sold_at from public.market_listings l
  where l.device_id = p_device and public._auth(p_device, p_secret)
  order by (l.sold_to is null) desc, l.created_at desc limit 40
$f$;

-- What the writer of a given post has on sale (the stall you see when visiting).
create or replace function public.market_of_post(p_post uuid)
returns table(id uuid, item text, qty int, price int, created_at timestamptz)
language sql stable security definer set search_path to '' as $f$
  select l.id, l.item, l.qty, l.price, l.created_at from public.market_listings l
  where l.sold_to is null and l.device_id = (select p.device_id from public.posts p where p.id = p_post)
  order by l.created_at desc limit 12
$f$;

create or replace function public.market_buy(p_device uuid, p_secret text, p_id uuid)
returns table(item text, qty int, price int) language plpgsql security definer set search_path to '' as $f$
declare r public.market_listings%rowtype;
begin
  if not public._auth(p_device, p_secret) then raise exception 'not_authorized'; end if;
  select * into r from public.market_listings l where l.id = p_id for update;
  if not found or r.sold_to is not null then raise exception 'sold_out'; end if;
  if r.device_id = p_device then raise exception 'own_item'; end if;
  update public.market_listings set sold_to = p_device, sold_at = now() where id = p_id;
  insert into public.market_income(device_id, amount, listing_id) values (r.device_id, r.price, r.id);
  return query select r.item, r.qty, r.price;
end $f$;

create or replace function public.market_income_total(p_device uuid, p_secret text)
returns int language sql stable security definer set search_path to '' as $f$
  select coalesce(sum(amount), 0)::int from public.market_income where device_id = p_device and public._auth(p_device, p_secret)
$f$;

grant execute on function public.market_list(uuid,text,text,int,int), public.market_cancel(uuid,text,uuid), public.market_mine(uuid,text),
  public.market_of_post(uuid), public.market_buy(uuid,text,uuid), public.market_income_total(uuid,text) to anon, authenticated;
