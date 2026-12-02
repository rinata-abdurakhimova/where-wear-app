create table public.account_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  profile jsonb,
  store_ids text[] not null default '{}',
  websites text[] not null default '{}'
);

create table public.saved_items (
  user_id uuid references auth.users(id) on delete cascade default auth.uid(),
  item_key text not null,
  snapshot jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (user_id, item_key)
);

create index saved_items_recent on public.saved_items (user_id, saved_at desc, item_key);

create table public.wardrobe_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  category text not null,
  name text not null default '',
  color text not null default '',
  cut text not null default '',
  pattern text not null default '',
  size_on_label text not null default '',
  measurements jsonb not null default '{}',
  photo bytea not null check (octet_length(photo) between 1 and 524288),
  created_at timestamptz not null default now()
);

create index wardrobe_items_recent on public.wardrobe_items (user_id, created_at desc, id);

alter table public.account_settings enable row level security;
alter table public.saved_items enable row level security;
alter table public.wardrobe_items enable row level security;

revoke all on public.account_settings, public.saved_items, public.wardrobe_items from public, anon, authenticated;
grant select, insert, update, delete on public.account_settings, public.saved_items, public.wardrobe_items to authenticated;

create policy owner_settings on public.account_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy owner_saved_items on public.saved_items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy owner_wardrobe_items on public.wardrobe_items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.import_local_account(
  local_profile jsonb, local_store_ids text[], local_websites text[], local_items jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  account_id uuid := auth.uid();
begin
  if account_id is null then
    raise exception 'Sign in to import an account';
  end if;

  insert into public.account_settings (user_id, profile, store_ids, websites)
  values (account_id, local_profile, local_store_ids, local_websites)
  on conflict (user_id) do update
  set profile = coalesce(public.account_settings.profile, excluded.profile),
      store_ids = array(select distinct unnest(public.account_settings.store_ids || excluded.store_ids)),
      websites = array(
        select distinct on (domain) url
        from unnest(public.account_settings.websites || excluded.websites) with ordinality as sources(url, position)
        cross join lateral (select regexp_replace(url, '^https?://(www[.])?([^/?#]+).*$', '\2', 'i') as domain) parsed
        order by domain, position
      );

  insert into public.saved_items (user_id, item_key, snapshot)
  select account_id, item->>'key', item
  from jsonb_array_elements(local_items) as items(item)
  on conflict (user_id, item_key) do nothing;
end
$$;

revoke all on function public.import_local_account(jsonb, text[], text[], jsonb) from public, anon;
grant execute on function public.import_local_account(jsonb, text[], text[], jsonb) to authenticated;
