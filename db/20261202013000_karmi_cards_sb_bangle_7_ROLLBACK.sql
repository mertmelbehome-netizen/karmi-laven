-- ROLLBACK for 20261202013000_karmi_cards_sb_bangle_7.sql: unlists the 7 cards (listed = false). Rows are kept
-- (an order or hold may already point at them); with listed = false they are not sold (reason not_listed).
-- Remove the 7 cards from data/cards.json in the same step (O&W), else the site shows cards it cannot sell.
update karmi_online_products k
   set listed = false, set_by = 'rollback cards sb+bangle 7', updated_at = now()
  from product_barcodes pb
 where pb.product_id = k.product_id
   and pb.barcode in ('1372', '1371', '80041', '80029', '80042', '80033', '80031')
   and k.family in ('stretch_bracelet', 'bangle');
