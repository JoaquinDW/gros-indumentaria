-- Optional, time-limited percentage discount per product. The storefront
-- shows the original price struck through next to the discounted one.

alter table public.products
  add column if not exists discount_percent numeric(5, 2),
  add column if not exists discount_ends_at timestamptz;

alter table public.products
  drop constraint if exists products_discount_percent_range;

alter table public.products
  add constraint products_discount_percent_range
  check (discount_percent is null or (discount_percent > 0 and discount_percent < 100));

comment on column public.products.discount_percent is
  'Optional discount in percent (e.g. 20 = 20% off). NULL means no discount.';
comment on column public.products.discount_ends_at is
  'When the discount stops applying. NULL means it lasts until removed.';
