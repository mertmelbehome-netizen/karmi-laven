-- Karmi: list 7 new cards (2 Stretch Bracelet, 5 Bangle), 2 Dec 2026. O&W card batch
-- (orchestrator/outputs/2026-12-02_karmi_new_cards/report.md, cards_patch.json); caps raised by #156.
-- Lives in the OPS Supabase. ONE transaction; idempotent. Does NOT call fn_karmi_online_reselect (K&D N1).
-- Rollback: db/20261202013000_karmi_cards_sb_bangle_7_ROLLBACK.sql (unlists the 7; rows kept).
--
-- What it does
--   * a karmi_online_products row per barcode (none exists today): family, online_group (A = 500p Stretch
--     Bracelet, C = 1300p Bangle), unit_cap = WAT display + stockroom now (same rule as karmi_family_golive.py),
--     display_name = "<O&W name> · <line>", listed = true.
-- Guards (whole file refused otherwise): each barcode maps to exactly one product in the right category; no row
--   of these products in another family; online groups A and C active; after the insert, listed per family
--   <= karmi_online_caps.max_products; every card listed before this file is still listed.
-- Not touched: prices, groups, caps, other rows, other families.

do $$
declare v_bad text; v_before text[]; v_after text[];
begin
  create temp table _pick (bc text, family text, category text, grp text, name text) on commit drop;
  insert into _pick values
    ('1372',  'stretch_bracelet', 'Stretch Bracelet', 'A', 'Clear Gold Heart · Stretch Bracelet'),
    ('1371',  'stretch_bracelet', 'Stretch Bracelet', 'A', 'Pink Heart · Stretch Bracelet'),
    ('80041', 'bangle',           'Bangle Bracelet',  'C', 'Cream & Pink Blossom · Bangle'),
    ('80029', 'bangle',           'Bangle Bracelet',  'C', 'Cream & Black Leaf · Bangle'),
    ('80042', 'bangle',           'Bangle Bracelet',  'C', 'Pink & Cream Blossom · Bangle'),
    ('80033', 'bangle',           'Bangle Bracelet',  'C', 'Turquoise & Pink Floral · Bangle'),
    ('80031', 'bangle',           'Bangle Bracelet',  'C', 'Pink & Lilac Floral · Bangle');

  select string_agg(p.bc, ',') into v_bad from _pick p
   where (select count(*) from product_barcodes pb join products pr on pr.id = pb.product_id
           where pb.barcode = p.bc and pr.category_name = p.category) <> 1;
  if v_bad is not null then raise exception 'karmi cards 7: barcode not found once in its category: %', v_bad; end if;

  select string_agg(p.bc, ',') into v_bad from _pick p
    join product_barcodes pb on pb.barcode = p.bc
    join karmi_online_products k on k.product_id = pb.product_id
   where k.family <> p.family;
  if v_bad is not null then raise exception 'karmi cards 7: row already in another family: %', v_bad; end if;

  if (select count(*) from karmi_online_groups where online_group in ('A', 'C') and active) <> 2 then
    raise exception 'karmi cards 7: online group A or C missing / inactive';
  end if;

  select array_agg(product_id::text order by product_id) into v_before
    from karmi_online_products where listed and family in ('stretch_bracelet', 'bangle');

  insert into karmi_online_products (product_id, family, unit_cap, listed, display_name, online_group, source, set_by)
  select pb.product_id, p.family, greatest(0, coalesce(s.display_count, 0) + coalesce(s.stockroom_count, 0)), true,
         p.name, p.grp, 'O&W new cards 2026-12-02 (report.md)', 'cards sb+bangle 7 2026-12-02 (O&W, Komuta)'
    from _pick p join product_barcodes pb on pb.barcode = p.bc
    left join stock_levels s on s.product_id = pb.product_id and s.store_id = 'WAT'
  on conflict (product_id) do update
     set listed = true, online_group = excluded.online_group, display_name = excluded.display_name,
         set_by = excluded.set_by, updated_at = now()
   where karmi_online_products.family = excluded.family;

  select string_agg(format('%s listed %s > cap %s', c.family, n.n, c.max_products), ', ') into v_bad
    from karmi_online_caps c
    join (select family, count(*) n from karmi_online_products where listed group by 1) n on n.family = c.family
   where c.family in ('stretch_bracelet', 'bangle') and n.n > c.max_products;
  if v_bad is not null then raise exception 'karmi cards 7: over cap (over_variety would hide the family): %', v_bad; end if;

  select array_agg(product_id::text order by product_id) into v_after
    from karmi_online_products where listed and family in ('stretch_bracelet', 'bangle');
  if not (v_after @> coalesce(v_before, '{}')) then
    raise exception 'karmi cards 7: a card that was listed before is no longer listed';
  end if;
  if (select count(*) from _pick p join product_barcodes pb on pb.barcode = p.bc
        join karmi_online_products k on k.product_id = pb.product_id
       where k.listed and k.family = p.family and k.online_group = p.grp) <> 7 then
    raise exception 'karmi cards 7: post-check: not all 7 listed with their group';
  end if;
end $$;
