-- Final decks: presentation scripts shared across devices.
-- The phone remote and the Atmos script page read and save here, so an edit on the laptop shows on the phone.
-- Adds one table and two functions; changes nothing that already exists. Run once in Supabase → SQL Editor.
create table if not exists public.deck_scripts (
  project    text primary key check (project in ('atmos', 'atmos_text', 'pottery', 'stille', 'aw')),
  slides     jsonb not null,
  updated_at timestamptz not null default now()
);
-- No policies on purpose: only the functions below can read or write it.
alter table public.deck_scripts enable row level security;

create or replace function public.get_deck_scripts()
returns table(project text, slides jsonb, updated_at timestamptz)
language sql stable security definer set search_path to '' as $f$
  select d.project, d.slides, d.updated_at from public.deck_scripts d
$f$;

create or replace function public.save_deck_script(p_project text, p_slides jsonb)
returns timestamptz language plpgsql security definer set search_path to '' as $f$
declare t timestamptz := now();
begin
  if p_project not in ('atmos', 'atmos_text', 'pottery', 'stille', 'aw') then raise exception 'unknown_project'; end if;
  if jsonb_typeof(p_slides) <> 'array' or octet_length(p_slides::text) > 200000 then raise exception 'bad_script'; end if;
  insert into public.deck_scripts(project, slides, updated_at) values (p_project, p_slides, t)
  on conflict (project) do update set slides = excluded.slides, updated_at = t;
  return t;
end $f$;

revoke all on function public.get_deck_scripts(), public.save_deck_script(text, jsonb) from public;
grant execute on function public.get_deck_scripts(), public.save_deck_script(text, jsonb) to anon, authenticated;
