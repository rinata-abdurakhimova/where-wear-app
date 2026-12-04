create table public.budget_frog_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  currency text not null check (currency in ('UAH', 'EUR', 'PLN', 'GBP', 'USD')),
  limit_minor bigint check (limit_minor between 0 and 999999999999)
);

create table public.budget_frog_purchases (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 400),
  currency text not null check (currency in ('UAH', 'EUR', 'PLN', 'GBP', 'USD')),
  amount_minor bigint not null check (amount_minor between 0 and 999999999999),
  purchased_on date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index budget_frog_purchases_by_month on public.budget_frog_purchases
  (user_id, purchased_on desc, created_at desc, id);

alter table public.budget_frog_settings enable row level security;
alter table public.budget_frog_purchases enable row level security;

revoke all on public.budget_frog_settings, public.budget_frog_purchases from public, anon, authenticated;
grant select, insert, update on public.budget_frog_settings to authenticated;
grant select, insert, delete on public.budget_frog_purchases to authenticated;

create policy owner_budget_frog_settings on public.budget_frog_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy owner_budget_frog_purchases on public.budget_frog_purchases for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
