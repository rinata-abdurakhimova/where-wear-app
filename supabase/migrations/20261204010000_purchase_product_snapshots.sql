alter table public.budget_frog_purchases
  add column product_snapshot jsonb
  check (product_snapshot is null or jsonb_typeof(product_snapshot) = 'object');

grant update (product_snapshot) on public.budget_frog_purchases to authenticated;
