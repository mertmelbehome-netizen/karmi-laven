-- Karmi gift boxes: the DB rows behind the dark S / L flat groups (K-179 small £2 / large £4, K-180 not counted
-- toward free shipping, K-181 add-on only - all three in ladders.json since #190/#191). 6 Dec 2026, Komuta decision (b).
-- Lives in the OPS Supabase. ONE transaction (no BEGIN / COMMIT here); idempotent. Does NOT call
-- fn_karmi_online_reselect. Apply only AFTER ops-v2 20261206020000 / 021000 / 022000 are live (box sale and refund
-- from the WAT stockroom, no unplaced card, no first_trial task), shops closed, fresh backup.
-- Rollback: db/20261206030000_karmi_giftbox_rows_ROLLBACK.sql (unlists, disables, deactivates; product rows kept).
--
-- What it does
--   * karmi_online_groups S (200 / 200) and L (400 / 400): single = tier_each, active. Needed by the
--     karmi_online_products.online_group FK and by fn_karmi__state (price = group single_pence; no till price).
--   * karmi_online_caps 'gift_box': category ['KL Gift Box'] (a NEW category, Komuta 6 Dec: never 'Jewellery Box',
--     because cap_left counts sales per category), 2 products, 2000 units, stock_buffer 3 (as every family),
--     price_max_age 72 h, period_start 2026-12-06, enabled FALSE. Switching it on is the switch-on PR's job.
--   * 2 products (category_name 'KL Gift Box', price NULL + price_exempt (online price comes from the group),
--     trial_status STABLE, target_display 0 / min_display 0: a box has no shelf (K&D condition 4)).
--     trg_product_stock_init gives them stock_levels rows (0 / 0); stock enters ONLY via goods_receipt_manual.py.
--   * 2 karmi_online_products rows (family gift_box, groups S / L, unit_cap 1000, listed).
-- BLOCKED until Mert answers (Komuta 6 Dec: supplier and unit cost unknown, no guessing): the barcodes / SKUs
--   (TT-GG-NNNN needs the supplier code), the ops category code and supplier_id. Every such value below is a
--   TODO_ placeholder and the first guard refuses the whole file while any is left.
-- Not touched: other groups, families, products, prices, stock.

do $$
declare v_bad text; v_n int;
begin
  create temp table _box (size text, grp text, pence int, barcode text, sku text, category text, name text)
    on commit drop;
  insert into _box values
    ('small', 'S', 200, 'TODO_BARCODE_S', 'TODO_SKU_S', 'TODO_CATEGORY', 'KL gift box small (empty)'),
    ('large', 'L', 400, 'TODO_BARCODE_L', 'TODO_SKU_L', 'TODO_CATEGORY', 'KL gift box large (empty)');

  -- 0) nothing left to guess
  if exists (select 1 from _box where barcode like 'TODO%' or sku like 'TODO%' or category like 'TODO%') then
    raise exception 'karmi gift box rows: barcode / sku / category still TODO (waits on supplier answer)';
  end if;

  -- 1) the ops side is live: the sale function has the gift_box stockroom branch, first_trial skips boxes
  if (select md5(replace(prosrc, chr(13), '')) from pg_proc
       where oid = to_regprocedure('public.fn_online_sale_event(text,text,text,integer,numeric,text,date,text)'))
     is distinct from '64fe517f53c5c144e46927d1a05d6937'
     or (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.fn_emit_first_trial()'))
     is distinct from 'cfa9e622bc08d5b5839181f12c7e82ed' then
    raise exception 'karmi gift box rows: ops-v2 20261206020000 / 022000 are not live';
  end if;

  -- 2) the barcodes / SKUs are new, or already these boxes (re-run); the category is new or only these boxes
  select string_agg(b.barcode, ',') into v_bad from _box b
    join products p on p.barcode = b.barcode or p.sku = b.sku
   where p.category_name <> 'KL Gift Box';
  if v_bad is not null then raise exception 'karmi gift box rows: barcode / sku used by another product: %', v_bad; end if;
  select string_agg(pb.barcode, ',') into v_bad from _box b
    join product_barcodes pb on pb.barcode = b.barcode
    join products p on p.id = pb.product_id
   where p.category_name <> 'KL Gift Box';
  if v_bad is not null then raise exception 'karmi gift box rows: barcode is an alias of another product: %', v_bad; end if;
  if exists (select 1 from products p where p.category_name = 'KL Gift Box'
              and p.barcode not in (select barcode from _box)) then
    raise exception 'karmi gift box rows: category KL Gift Box holds another product';
  end if;
  if exists (select 1 from karmi_online_groups where online_group in ('S', 'L')
              and (single_pence, tier_each_pence) not in ((200, 200), (400, 400))) then
    raise exception 'karmi gift box rows: group S or L exists with other prices';
  end if;

  -- 3) groups
  insert into karmi_online_groups (online_group, label, single_pence, tier_each_pence, active, ladders_version, set_by)
  select grp, 'Gift box ' || size, pence, pence, true, 'M1-2026-11-25', 'app-dev 2026-12-06 (K-179, Komuta (b))'
    from _box
  on conflict (online_group) do update
     set active = true, label = excluded.label, set_by = excluded.set_by, updated_at = now();

  -- 4) family, dark
  insert into karmi_online_caps (family, category_names, display_label, max_products, max_units, enabled,
                                 period_start, stock_buffer, price_max_age, note, set_by)
  values ('gift_box', array['KL Gift Box'], 'Gift boxes', 2, 2000, false, '2026-12-06 00:00+00', 3, '72 hours',
          'Add-on only (K-181); not counted toward free shipping (K-180). Sold from the WAT stockroom.',
          'app-dev 2026-12-06 (Komuta (b))')
  on conflict (family) do nothing;
  if (select category_names from karmi_online_caps where family = 'gift_box') <> array['KL Gift Box'] then
    raise exception 'karmi gift box rows: family gift_box exists with other categories';
  end if;

  -- 5) products (no shelf, no till price)
  insert into products (sku, barcode, model_id, category, category_name, price, price_exempt, trial_status,
                        target_display, min_display)
  select b.sku, b.barcode, b.sku, b.category, 'KL Gift Box', null, true, 'STABLE', 0, 0
    from _box b
   where not exists (select 1 from products p where p.barcode = b.barcode);

  -- 6) Karmi rows
  insert into karmi_online_products (product_id, family, unit_cap, listed, display_name, online_group, source, set_by)
  select p.id, 'gift_box', 1000, true, b.name, b.grp, 'Komuta decision (b) 2026-12-06, K-179',
         'app-dev 2026-12-06 gift box rows'
    from _box b join products p on p.barcode = b.barcode
  on conflict (product_id) do update
     set listed = true, online_group = excluded.online_group, display_name = excluded.display_name,
         unit_cap = excluded.unit_cap, set_by = excluded.set_by, updated_at = now()
   where karmi_online_products.family = 'gift_box';

  -- post-checks
  select count(*) into v_n from karmi_online_products k join products p on p.id = k.product_id
   where k.family = 'gift_box' and k.listed and p.category_name = 'KL Gift Box' and p.barcode in (select barcode from _box);
  if v_n <> 2 then raise exception 'karmi gift box rows post-check: % listed box rows, want 2', v_n; end if;
  if exists (select 1 from stock_levels s join products p on p.id = s.product_id
              where p.barcode in (select barcode from _box) and s.stand is not null) then
    raise exception 'karmi gift box rows post-check: a box has a stand';
  end if;
  if (select enabled from karmi_online_caps where family = 'gift_box') then
    raise exception 'karmi gift box rows post-check: family is enabled (switch-on is a separate PR)';
  end if;
  raise notice 'karmi gift box rows post-check ok';
end
$$;
