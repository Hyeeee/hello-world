-- Atmos: accounts. Lets a signed-in person use the same garden on every device.
-- Adds two tables and one function; changes nothing that already exists.
-- Run once in Supabase → SQL Editor.

create table if not exists public.account_links (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  device_id     uuid not null,
  device_secret text not null,
  created_at    timestamptz not null default now()
);
create table if not exists public.account_devices (
  device_id uuid primary key,
  user_id   uuid not null references auth.users(id) on delete cascade,
  linked_at timestamptz not null default now()
);
-- No policies on purpose: only the function below can read or write these tables.
alter table public.account_links   enable row level security;
alter table public.account_devices enable row level security;

-- Called right after sign-in with this browser's device key.
-- First sign-in: this device becomes the account's garden.
-- Later sign-ins on other devices: their entries and waterings move into that garden,
-- and the browser switches to the account's device key.
create or replace function public.claim_account(p_device uuid, p_secret text)
returns table(acct_device uuid, acct_secret text, is_new boolean)
language plpgsql security definer set search_path to '' as $function$
declare
  v_uid  uuid := auth.uid();
  v_dev  uuid;
  v_sec  text;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if not public._auth(p_device, p_secret) then raise exception 'not_authorized'; end if;

  select l.device_id, l.device_secret into v_dev, v_sec from public.account_links l where l.user_id = v_uid;

  if v_dev is null then
    insert into public.account_links(user_id, device_id, device_secret) values (v_uid, p_device, p_secret);
    insert into public.account_devices(device_id, user_id) values (p_device, v_uid) on conflict do nothing;
    return query select p_device, p_secret, true;
    return;
  end if;

  if v_dev <> p_device then
    update public.posts p set device_id = v_dev where p.device_id = p_device;
    delete from public.metoo m
      where m.device_id = p_device
        and exists (select 1 from public.metoo k where k.post_id = m.post_id and k.device_id = v_dev);
    update public.metoo m set device_id = v_dev where m.device_id = p_device;
    insert into public.account_devices(device_id, user_id) values (p_device, v_uid) on conflict do nothing;
  end if;

  return query select v_dev, v_sec, false;
end $function$;

revoke all on function public.claim_account(uuid, text) from public, anon;
grant execute on function public.claim_account(uuid, text) to authenticated;
