-- Karmi online caps: raise max_products (variety cap) toward 15 per sub-category (2 Dec 2026).
-- Source: Mert 30 Nov "Sub category basina 15 urun hedefi", Komuta reading 2 Dec, relayed by O&W.
-- Lives in the OPS Supabase (shared with ops-v2), like the other db/ files. ONE transaction; idempotent.
-- Rollback: db/20261202010000_karmi_caps_15_per_subcategory_ROLLBACK.sql
--
-- ONLY karmi_online_caps.max_products changes, for 4 families:
--   stretch_bracelet 7 -> 15, bangle 10 -> 15, diamond 10 -> 15, necklace_lux 4 -> 8.
-- Not touched: max_units, enabled, period, stock_buffer, price_max_age, prices, groups, tiers, deals, schema,
-- every other family (stretch_double 14, hair 16, stretch_charm 30, necklace_lux_stone 20 stay).
-- Raising the cap opens no card by itself (cards are listed separately by O&W); it only stops over_variety
-- hiding a family once more cards than the old cap are listed.
-- Guard: each row must be at its old value (live 2 Dec 00:39 UK) or already at the new one, else the whole file
-- is refused (someone changed it in between -> re-read before applying).

do $$
declare v_bad text;
begin
  select string_agg(format('%s=%s', c.family, coalesce(c.max_products::text, 'missing')), ', ' order by v.family)
    into v_bad
    from (values ('stretch_bracelet', 7, 15), ('bangle', 10, 15), ('diamond', 10, 15), ('necklace_lux', 4, 8))
         v(family, old_max, new_max)
    left join karmi_online_caps c on c.family = v.family
   where c.family is null or c.max_products not in (v.old_max, v.new_max);
  if v_bad is not null then
    raise exception 'karmi caps 15: unexpected live max_products (%); re-read karmi_online_caps before applying', v_bad;
  end if;
end $$;

update karmi_online_caps c
   set max_products = v.new_max,
       set_by       = 'caps 15/sub-category 2026-12-02 (Mert 30 Nov, Komuta)',
       updated_at   = now()
  from (values ('stretch_bracelet', 15), ('bangle', 15), ('diamond', 15), ('necklace_lux', 8)) v(family, new_max)
 where c.family = v.family
   and c.max_products <> v.new_max;

do $$
declare v_bad text;
begin
  select string_agg(family || '=' || max_products, ', ') into v_bad
    from karmi_online_caps
   where (family in ('stretch_bracelet', 'bangle', 'diamond') and max_products <> 15)
      or (family = 'necklace_lux' and max_products <> 8);
  if v_bad is not null then
    raise exception 'karmi caps 15: post-check failed (%)', v_bad;
  end if;
end $$;
