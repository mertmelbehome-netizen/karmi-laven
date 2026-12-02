-- ROLLBACK for 20261202010000_karmi_caps_15_per_subcategory.sql: max_products back to the live values of
-- 2 Dec 2026 00:39 UK (stretch_bracelet 7, bangle 10, diamond 10, necklace_lux 4). ONE transaction.
-- Refuses while a family has more listed cards than its old cap (over_variety would then hide the WHOLE family):
-- unlist cards first (O&W), then run this.
-- set_by / updated_at are not restored to their old text (old set_by: 'manual open B+C+A 2026-11-23 13:00').

do $$
declare v_bad text;
begin
  select string_agg(format('%s listed %s > %s', v.family, n.n, v.old_max), ', ') into v_bad
    from (values ('stretch_bracelet', 7), ('bangle', 10), ('diamond', 10), ('necklace_lux', 4)) v(family, old_max)
    join (select family, count(*) n from karmi_online_products where listed group by 1) n on n.family = v.family
   where n.n > v.old_max;
  if v_bad is not null then
    raise exception 'karmi caps 15 ROLLBACK refused: %; unlist cards first', v_bad;
  end if;
end $$;

update karmi_online_caps c
   set max_products = v.old_max,
       set_by       = 'rollback caps 15/sub-category',
       updated_at   = now()
  from (values ('stretch_bracelet', 7), ('bangle', 10), ('diamond', 10), ('necklace_lux', 4)) v(family, old_max)
 where c.family = v.family;
