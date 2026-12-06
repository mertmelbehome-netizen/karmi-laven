-- ROLLBACK of 20261206030000_karmi_giftbox_rows: the boxes leave Karmi again. Unlists the 2 box rows, keeps family
-- gift_box disabled, deactivates groups S / L. Product rows, stock and movements are KEPT (stock may already have been
-- received; deleting it is never part of a rollback). One transaction, no BEGIN / COMMIT. Does NOT call reselect.

do $$
begin
  update karmi_online_products set listed = false, set_by = 'app-dev rollback 20261206030000', updated_at = now()
   where family = 'gift_box' and listed;
  update karmi_online_caps set enabled = false, set_by = 'app-dev rollback 20261206030000', updated_at = now()
   where family = 'gift_box' and enabled;
  update karmi_online_groups set active = false, set_by = 'app-dev rollback 20261206030000', updated_at = now()
   where online_group in ('S', 'L') and active
     and not exists (select 1 from karmi_online_products k
                      where k.online_group = karmi_online_groups.online_group and k.listed);
  if exists (select 1 from karmi_online_products where family = 'gift_box' and listed)
     or exists (select 1 from karmi_online_caps where family = 'gift_box' and enabled)
     or exists (select 1 from karmi_online_groups where online_group in ('S', 'L') and active) then
    raise exception 'karmi gift box rows rollback post-check failed';
  end if;
  raise notice 'karmi gift box rows rollback ok';
end
$$;
