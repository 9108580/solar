begin;

alter table public.admin_settings add column if not exists revision bigint not null default 0;

create schema if not exists pricing_private;
revoke all on schema pricing_private from public, anon, authenticated;
create table if not exists pricing_private.password_guard (
  id boolean primary key check (id),
  verifier text not null,
  failures integer not null default 0,
  window_start timestamptz not null default now()
);
revoke all on pricing_private.password_guard from public, anon, authenticated;
-- Provision a bcrypt verifier separately, never a plaintext password.
create or replace function pricing_private.price_values(settings jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog as $$
declare
  result jsonb;
  catalog text;
  price_key text;
  entries jsonb;
begin
  -- New scalar settings are protected by default. These exceptions are metadata
  -- or non-price operating parameters. Catalog prices are projected separately.
  result := settings - array['agents','companyPhone','panelLogo','panelDatasheet',
    'constructionLogo','constructionDatasheet','optimizerLogos','optimizerDatasheets',
    'panelPowerWatts','productionHours','urbanPremiumValidUntilYear',
    'panels','inverters','invertersHybrid','batteries','storageElectricalBoards'];
  foreach catalog in array array['panels','inverters','invertersHybrid','batteries','storageElectricalBoards'] loop
    price_key := case when catalog = 'panels' then 'pricePerWattUsd' else 'cost' end;
    select coalesce(jsonb_agg(jsonb_build_array(item->'id',item->price_key)
      order by item->>'id', position), '[]'::jsonb) into entries
    from jsonb_array_elements(coalesce(settings->catalog,'[]'::jsonb)) with ordinality as catalog_entry(item, position)
    where item->>price_key is not null and item->>price_key <> '';
    result := result || jsonb_build_object(catalog,entries);
  end loop;
  return result;
end $$;

create or replace function public.save_admin_settings(
  changes jsonb, expected_revision bigint, price_password text default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  current_settings public.admin_settings%rowtype;
  proposed jsonb;
  guard pricing_private.password_guard%rowtype;
begin
  if jsonb_typeof(changes) is distinct from 'object' then
    raise exception 'Invalid settings patch';
  end if;
  select * into strict current_settings from public.admin_settings where id=1 for update;
  if expected_revision is distinct from current_settings.revision then
    return jsonb_build_object('status','conflict');
  end if;
  proposed := current_settings.payload || changes;
  if proposed = current_settings.payload then
    return jsonb_build_object('status','saved','revision',current_settings.revision);
  end if;
  if pricing_private.price_values(current_settings.payload) is distinct from pricing_private.price_values(proposed) then
    if price_password is null or price_password='' then
      return jsonb_build_object('status','password_required');
    end if;
    select * into strict guard from pricing_private.password_guard where id for update;
    if guard.window_start <= now()-interval '5 minutes' then
      update pricing_private.password_guard set failures=0, window_start=now() where id;
      guard.failures := 0;
    end if;
    if guard.failures >= 8 then return jsonb_build_object('status','rate_limited'); end if;
    if octet_length(price_password)>72 or extensions.crypt(price_password,guard.verifier) is distinct from guard.verifier then
      update pricing_private.password_guard set failures=failures+1 where id;
      return jsonb_build_object('status','wrong_password');
    end if;
    update pricing_private.password_guard set failures=0, window_start=now() where id;
  end if;
  update public.admin_settings set payload=proposed, updated_at=clock_timestamp(), revision=revision+1 where id=1
    returning revision into current_settings.revision;
  return jsonb_build_object('status','saved','revision',current_settings.revision);
end $$;

revoke all on function public.save_admin_settings(jsonb,bigint,text) from public;
grant execute on function public.save_admin_settings(jsonb,bigint,text) to anon,authenticated;
drop policy if exists "admin_settings_insert_anon" on public.admin_settings;
drop policy if exists "admin_settings_update_anon" on public.admin_settings;
revoke all on public.admin_settings from public,anon,authenticated;
grant select on public.admin_settings to anon,authenticated;
commit;
