-- =========================================================
-- 20261204_margin_35_per_product.sql
-- DYE CUT LAB — Gilbert's answer on Dec 4, 2026: margin is 35%, set per product
-- =========================================================
-- DATA, not a table change. Paste into the LIVE Supabase SQL Editor and Run (you run it, not Claude).
--
-- It adds one margin rule of 35% for every ACTIVE product in the price list, and skips any product that
-- already has a margin rule of its own, so running it twice adds nothing and it never overwrites a rule you
-- set by hand. Change a product's number later on /admin/pricing (Margins).
--
-- IMPORTANT, check with Gilbert before running: the estimate works out price = cost / (1 - margin), so
-- "35%" means 35% of the SELLING price (a cost of 1.00 sells for 1.54). If he meant 35% ADDED on top of the
-- cost (a cost of 1.00 sells for 1.35), the number to enter is about 26% (0.2593), not 35%.

insert into public.pricing_margins (name, applies_to, margin, notes)
select 'Margin 35%', p.product, 0.35, 'Gilbert, Dec 4 2026: 35% per product'
from (select distinct btrim(product) as product from public.pricing_products where active) p
where not exists (
  select 1 from public.pricing_margins m
  where m.active and lower(btrim(coalesce(m.applies_to, ''))) = lower(p.product)
);

-- Check afterwards (read-only):
--   select name, applies_to, margin, active from public.pricing_margins order by applies_to;
