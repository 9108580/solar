-- Apply price_password.sql to enable guarded settings saves.
create table if not exists public.admin_settings (
  id int primary key default 1,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint admin_settings_single_row check (id = 1)
);

alter table public.admin_settings enable row level security;

drop policy if exists "admin_settings_select_anon" on public.admin_settings;
drop policy if exists "admin_settings_insert_anon" on public.admin_settings;
drop policy if exists "admin_settings_update_anon" on public.admin_settings;
drop policy if exists "admin_settings_select_all" on public.admin_settings;
drop policy if exists "admin_settings_select_authenticated" on public.admin_settings;
drop policy if exists "admin_settings_insert_authenticated" on public.admin_settings;
drop policy if exists "admin_settings_update_authenticated" on public.admin_settings;

create policy "admin_settings_select_anon"
  on public.admin_settings for select
  to anon, authenticated
  using (true);

revoke all on public.admin_settings from public, anon, authenticated;
grant select on public.admin_settings to anon, authenticated;
