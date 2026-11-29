-- ==============================================================================
-- 20261129000002_inventory_starter_seed.sql
-- Idempotent starter seed from Cleanroom Inventory.csv, Wafer Inventory.csv,
-- plus representative Common chemicals & Special chemicals examples.
-- ==============================================================================

DO $$
DECLARE
  v_item_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM public.inventory_items) THEN
    RETURN;
  END IF;

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Chromium Etchant', 'cleanroom_inventory', 'Acid', NULL, 'mL', 500,
    100, NULL, ARRAY['corrosive']::text[], 'acid_cabinet', NULL,
    NULL, 'Sigma-Aldrich', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    500, 500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{"bottle_volume_ml":500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Hydrofluoric Acid (HF) 5%', 'cleanroom_inventory', 'Acid', NULL, 'mL', 5000,
    1000, '7664-39-3', ARRAY['corrosive', 'toxic', 'health_hazard']::text[], 'acid_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    5000, 5000, 0,
    'Cleanroom', 'Usman Post-doc', NULL,
    '2025-01-07', NULL, '2025-12-01', '{"bottle_volume_ml":5000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Hydrochloric acid 35-38%', 'cleanroom_inventory', 'Acid', NULL, 'mL', 1000,
    200, '7647-01-0', ARRAY['corrosive', 'irritant']::text[], 'acid_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2000, 2000, 4000,
    'Cleanroom', NULL, NULL,
    '2025-10-01', NULL, '2029-04-01', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Potassium Hydroxide (KOH) 45%', 'cleanroom_inventory', 'Base', NULL, 'mL', 5000,
    1000, '1310-58-3', ARRAY['corrosive']::text[], 'base_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    5000, 5000, 0,
    'Cleanroom', 'Usman Post-doc', NULL,
    '2025-01-07', NULL, '2025-12-01', '{"bottle_volume_ml":5000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Ammonium hydroxide solution 25%', 'cleanroom_inventory', 'Base', NULL, 'mL', 1000,
    200, '1336-21-6', ARRAY['corrosive', 'environmental']::text[], 'base_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2000, 2000, 4000,
    'Cleanroom', 'Husman postdoc', NULL,
    '2025-10-01', NULL, '2029-07-01', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Megaposit MF-26 A (TMAH based, 0.26N)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 5000,
    1000, NULL, ARRAY['corrosive', 'toxic']::text[], 'base_cabinet', NULL,
    NULL, 'DuPont', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    5000, 5000, 0,
    'Cleanroom', NULL, NULL,
    '2020-09-07', NULL, '2021-09-07', '{"bottle_volume_ml":5000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'ma-D 533 S (aqueous-alkaline & TMAH based, 0.36N)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 2500,
    500, NULL, ARRAY['corrosive', 'toxic']::text[], 'base_cabinet', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    2500, 2500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2014-11-01', '{"bottle_volume_ml":2500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'MIBK/IPA 1:3 (developer for PMMA)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 4000,
    4000, NULL, ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    NULL, 'Micro Chem', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    4000, 4000, 0,
    'Cleanroom', NULL, NULL,
    '2013-10-01', NULL, '2014-11-01', '{"bottle_volume_ml":4000}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'mr-Dev 600 (developer for mr-EBL 6000)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 2500,
    500, NULL, ARRAY['irritant']::text[], 'room_temp', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    2500, 2500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2022-01-01', '{"bottle_volume_ml":2500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'ma-D 525 (aqueous-alkaline TMAH based, 0.26N)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 2500,
    500, NULL, ARRAY['corrosive', 'toxic']::text[], 'base_cabinet', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    2500, 2500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2011-08-01', '{"bottle_volume_ml":2500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'n-Amyl-Acetate (Developer for AR-P 6200)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 1000,
    200, NULL, ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4000, 4000, 0,
    'Cleanroom', 'Usman postdoc', NULL,
    '2025-01-07', NULL, '2028-12-01', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'ma-D 331 (aqueous-alkaline NaOH based)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 2500,
    2500, NULL, ARRAY['irritant']::text[], 'room_temp', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    2500, 2500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2019-04-01', '{"bottle_volume_ml":2500}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR 300-47 (aqueous-alkaline developer for AR-P 3540,  main component TMAH, 0.2N)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 2500,
    500, NULL, ARRAY['corrosive', 'toxic']::text[], 'base_cabinet', NULL,
    'https://www.allresist.com/portfolio-item/developer-ar-300-47/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2500, 2500, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2027-05-01', '{"bottle_volume_ml":2500}'::jsonb, 'Legacy status: Out of Stock | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR 300-46 (developer for AR-N 7520.17 new, main component TMAH 0.24N)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 2500,
    500, NULL, ARRAY['corrosive', 'toxic']::text[], 'base_cabinet', NULL,
    'https://www.allresist.com/portfolio-item/developer-ar-300-46/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2500, 2500, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2027-08-01', '{"bottle_volume_ml":2500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR 300-475 (developer for AR-N 4340, main component TMAH 0.17N)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 2500,
    500, NULL, ARRAY['corrosive', 'toxic']::text[], 'base_cabinet', NULL,
    'https://www.allresist.com/portfolio-item/developer-ar-300-475/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2500, 2500, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2027-10-01', '{"bottle_volume_ml":2500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'mr-D 526/S (aqueous-alkaline & surfactant containing TMAH based developer)', 'cleanroom_inventory', 'Developer', NULL, 'mL', 1000,
    200, NULL, ARRAY['corrosive', 'toxic']::text[], 'base_cabinet', NULL,
    'https://microresist.de/en/produkt/mr-d-526-s/', 'Microresist technoogy', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'depleted',
    0, 1000, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Coverall XXXL', 'cleanroom_inventory', 'Disposable Coveralls', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Avantor (vwr)', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'sealed',
    0, 0, 36,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Coverall XL', 'cleanroom_inventory', 'Disposable Coveralls', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Bioclean-D (Nitritex)', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    16, 16, 80,
    'Cleanroom', NULL, NULL,
    '2013-05-31', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Coverall M', 'cleanroom_inventory', 'Disposable Coveralls', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Bioclean-D (Nitritex)', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    10, 10, 0,
    'Cleanroom', NULL, NULL,
    '2013-05-31', NULL, NULL, '{}'::jsonb, 'Legacy status: Out of Stock | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Coverall XXL', 'cleanroom_inventory', 'Disposable Coveralls', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Bioclean-D (Nitritex)', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'depleted',
    0, 0, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Out of Stock | Created by: Guest Contributor'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Coverall L', 'cleanroom_inventory', 'Disposable Coveralls', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Bioclean D', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    9, 9, 100,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Cleanroom Boot Cover with Antislip', 'cleanroom_inventory', 'Disposable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Dupont Tyvek', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4500, 4500, 0,
    'Cleanroom', NULL, NULL,
    '2020-11-01', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Beard Covers', 'cleanroom_inventory', 'Disposable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Inospektra', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    500, 500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Cleanroom Face Mask with Earloops 18 cm and BICOSOF Fabric', 'cleanroom_inventory', 'Disposable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Kimtech (Kimberly-Clark)', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    100, 100, 150,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Shoecovers (blue & white)', 'cleanroom_inventory', 'Disposable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'depleted',
    0, 0, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Out of Stock | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Shoecovers (blue)', 'cleanroom_inventory', 'Disposable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    400, 400, 2500,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Hair Nets', 'cleanroom_inventory', 'Disposable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'celos pure11', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    100, 100, 3700,
    'Cleanroom', NULL, NULL,
    '2025-03-05', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Cleanroom Wipes 9"x9"', 'cleanroom_inventory', 'General Supplies', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'fisher scientific', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'depleted',
    0, 0, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2022-05-01', '{}'::jsonb, 'Legacy status: Out of Stock | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Sticky mat', 'cleanroom_inventory', 'General Supplies', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    1, 1, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'SATWipes 6"x9"', 'cleanroom_inventory', 'General Supplies', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Contec, Inc.', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'depleted',
    0, 0, 0,
    'Cleanroom', NULL, NULL,
    '2020-09-23', NULL, '2022-09-01', '{}'::jsonb, 'Legacy status: Out of Stock | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Cleanroom Wipes 12"x12"', 'cleanroom_inventory', 'General Supplies', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'fisher scientific', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    150, 150, 900,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2022-05-27', '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Sticky mat (large)', 'cleanroom_inventory', 'General Supplies', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    1, 1, 2,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'CleanTips Swabs TX 743B Alpha Series', 'cleanroom_inventory', 'General Supplies', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    800, 800, 0,
    'Cleanroom', 'Cleanroom Investment 2024', NULL,
    '2024-12-17', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Cleanroom Gloves M (Latex)', 'cleanroom_inventory', 'Gloves', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'BioClean Legacy (Nitritex)', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'sealed',
    0, 0, 400,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2018-01-27', '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Cleanroom Gloves L (Nitrile)', 'cleanroom_inventory', 'Gloves', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Celos (pure11)', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    100, 100, 900,
    'Cleanroom', NULL, NULL,
    '2025-03-16', NULL, '2028-10-04', '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Cleanroom Gloves XL (Nitrile)', 'cleanroom_inventory', 'Gloves', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'VWR International', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    100, 100, 900,
    'Cleanroom', NULL, NULL,
    '2024-04-15', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Cleanroom Gloves M (Nitrile)', 'cleanroom_inventory', 'Gloves', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Celos (pure11)', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    100, 100, 700,
    'Cleanroom', NULL, NULL,
    '2026-09-14', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Chemical Resistant Gloves (MAPA Professional ADVANTECH 517)', 'cleanroom_inventory', 'Gloves', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, false, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    10, 10, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Remover PG', 'cleanroom_inventory', 'Remover', NULL, 'mL', 4000,
    800, NULL, ARRAY['irritant', 'health_hazard']::text[], 'flammables_cabinet', NULL,
    NULL, 'Micro Chem', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    4000, 4000, 0,
    'Cleanroom', NULL, NULL,
    '2013-08-01', NULL, '2014-09-01', '{"bottle_volume_ml":4000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'mr-Rem 700', 'cleanroom_inventory', 'Remover', NULL, 'mL', 1000,
    200, NULL, ARRAY['irritant', 'health_hazard']::text[], 'flammables_cabinet', NULL,
    NULL, 'micro resist technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'depleted',
    0, 1000, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2016-05-01', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Out of Stock | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'PMMA 950 A4', 'cleanroom_inventory', 'Resist', NULL, 'mL', 500,
    100, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Chem', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    500, 500, 0,
    'Cleanroom', NULL, NULL,
    '2013-10-01', NULL, '2014-11-01', '{"bottle_volume_ml":500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    500, 500, 0,
    'Cleanroom', NULL, NULL,
    '2018-09-01', NULL, '2019-10-01', '{"bottle_volume_ml":500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'PMMA 950 A11', 'cleanroom_inventory', 'Resist', NULL, 'mL', 500,
    100, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Chem', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    500, 500, 0,
    'Cleanroom', NULL, NULL,
    '2013-12-01', NULL, '2015-01-01', '{"bottle_volume_ml":500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'ma-N 2403', 'cleanroom_inventory', 'Resist', NULL, 'mL', 100,
    20, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    100, 100, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2014-04-01', '{"bottle_volume_ml":100}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'mr-EBL 6000.1', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    250, 250, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2022-02-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'mr-UVCur06', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    250, 250, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2014-09-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'mr-UVCur21-300nm', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    250, 250, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2015-04-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'ma-P 1205', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    250, 250, 0,
    'Cleanroom', NULL, NULL,
    '2017-02-01', NULL, '2018-02-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR-N 4340', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    'https://www.allresist.com/portfolio-item/photoresist-ar-n-4340-car/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    250, 250, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2026-11-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR-P 6200.13', 'cleanroom_inventory', 'Resist', NULL, 'mL', 100,
    20, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    'https://www.allresist.com/portfolio-item/e-beam-resist-ar-p-6200-series-csar-62/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    100, 100, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2027-08-01', '{"bottle_volume_ml":100}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR-BR 5460', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    'https://www.allresist.com/portfolio-item/bottom-resist-ar-br-5460/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    250, 250, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2027-07-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR-P 3540', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    'https://www.allresist.com/portfolio-item/photoresist-ar-p-3510/#tab-id-3', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    250, 250, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2027-10-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR-N 7520.17 new', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    'https://www.allresist.com/portfolio-item/e-beam-resist-ar-n-7520-new-series/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    250, 250, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2027-08-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR 300-80 new (Adhesion Promoter)', 'cleanroom_inventory', 'Resist', NULL, 'mL', 1000,
    200, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    'https://www.allresist.com/portfolio-item/adhesion-promoter-ar-300-80-new/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    1000, 1000, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2028-07-01', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Primer mr-APS1 (adhesion for NIL)', 'cleanroom_inventory', 'Resist', NULL, 'mL', 500,
    100, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'MicroResist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    500, 500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2014-10-01', '{"bottle_volume_ml":500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'mr-NIL200-200nm', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    250, 250, 0,
    'Cleanroom', NULL, NULL,
    '2026-07-21', NULL, '2026-12-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Erika Jonaitytė'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'ADPROM-1a_XP', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    250, 250, 0,
    'Cleanroom', NULL, NULL,
    '2026-07-21', NULL, '2026-12-01', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Erika Jonaitytė'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'mr-NIL212FC-200nm', 'cleanroom_inventory', 'Resist', NULL, 'mL', 250,
    50, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Micro Resist Technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    250, 250, 0,
    'Cleanroom', NULL, NULL,
    '2026-07-21', NULL, '2026-12-31', '{"bottle_volume_ml":250}'::jsonb, 'Legacy status: Available | Created by: Erika Jonaitytė'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'ma-P 1240', 'cleanroom_inventory', 'Resist', NULL, 'mL', 500,
    100, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    'https://microresist.de/en/produkt/ma-p-1200-series-ma-p-1275-hv/', 'Microresist technology', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'depleted',
    0, 500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{"bottle_volume_ml":500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR-PC 5092.02 (Conductive protective coating Electra 92)', 'cleanroom_inventory', 'Resist', NULL, 'mL', 30,
    6, NULL, ARRAY['flammable', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Allresist GmbH', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    30, 30, 0,
    'Cleanroom', NULL, NULL,
    '2026-10-20', NULL, '2028-10-20', '{"bottle_volume_ml":30}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Hood XL (Quantus Standard)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    4, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Avantor VWR', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Coverall L (Quantus Standard)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    8, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Avantor VWR', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    8, 8, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Hood L (Quantus Standard)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    8, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Avantor VWR', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    8, 8, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Hood M (Quantus Standard)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    4, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Avantor VWR', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Coverall M (Quantus Standard)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    4, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Avantor VWR', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Coverall XL (Quantus Standard)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    4, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Avantor VWR', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Overshoes 38-39', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pairs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    'https://www.cleantex.cz/cleanroom-overshoes/', 'Cleantex', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom', 'Cleanroom Investments 2024', NULL,
    '2024-09-26', '2024-09-26', NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Overshoes 40-41', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pairs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    'https://www.cleantex.cz/cleanroom-overshoes/', 'Cleantex', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', 'Cleanroom Investments 2024', NULL,
    '2024-09-26', '2024-09-26', NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Overshoes 42-43', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pairs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    'https://www.cleantex.cz/cleanroom-overshoes/', 'Cleantex', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', 'Cleanroom Investments 2024', NULL,
    '2024-09-26', '2024-09-26', NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Overshoes 44-45', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pairs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    'https://www.cleantex.cz/cleanroom-overshoes/', 'Cleantex', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', 'Cleanroom Investments 2024', NULL,
    '2024-09-26', '2024-09-26', NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Overshoes 46-47', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pairs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    'https://www.cleantex.cz/cleanroom-overshoes/', 'Cleantex', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom', 'Cleanroom Investments 2024', NULL,
    '2024-09-26', '2024-09-26', NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Coverall 3XL (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    2, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom', 'Cleanroom Investments 2024', NULL,
    '2024-11-22', '2024-12-09', NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Hood 3XL (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    4, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', 'Cleanroom Investments 2024', NULL,
    '2024-11-22', '2024-12-09', NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Coverall M (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom', NULL, NULL,
    '2024-11-25', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Coverall L (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', NULL, NULL,
    '2024-11-25', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Coverall XL (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom', 'Cleanroom Investment 2024', NULL,
    '2024-11-25', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Coverall 4XL (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom', 'Cleanroom Investment 2024', NULL,
    '2024-11-25', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Hood M (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom', 'Cleanroom Investment 2024', NULL,
    '2024-11-25', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Hood L (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom', 'Cleanroom Investment 2024', NULL,
    '2024-11-25', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Reusable Hood XL (Alsico)', 'cleanroom_inventory', 'Reusable Garments', NULL, 'pcs', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'LS Consult', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom', 'Cleanroom Investment 2024', NULL,
    '2024-11-25', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Dimethylsulfoxide (DMSO)', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 1000,
    200, '67-68-5', ARRAY['irritant']::text[], 'room_temp', NULL,
    NULL, 'Supelco (Merck, Sigma-Aldrich)', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    1000, 1000, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2023-05-31', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'N,N-dimethylformamide (DMF)', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 1000,
    200, '68-12-2', ARRAY['flammable', 'irritant', 'health_hazard']::text[], 'flammables_cabinet', NULL,
    NULL, NULL, false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    1000, 1000, 0,
    'Cleanroom', NULL, NULL,
    '2014-12-01', NULL, '2017-12-01', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '2-Propanol (IPA)', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 5000,
    1000, '67-63-0', ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    5000, 5000, 0,
    'Cleanroom', 'Usman Post-doc', NULL,
    '2025-05-01', NULL, '2027-05-01', '{"bottle_volume_ml":5000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Acetone', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 5000,
    1000, '67-64-1', ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    5000, 5000, 10000,
    'Cleanroom', 'Usman Post-doc', NULL,
    '2025-05-01', NULL, '2027-05-01', '{"bottle_volume_ml":5000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    1000, 1000, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2027-10-01', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'MIBK', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 1000,
    200, '108-10-1', ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'sealed',
    0, 0, 1000,
    'Cleanroom', 'Usman Post-doc', NULL,
    '2024-11-14', NULL, NULL, '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR 600-02 (Anisole thinner for AR-P 6200.13)', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 1000,
    200, NULL, ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    'https://www.allresist.com/portfolio-item/thinner-ar-600-02/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    1000, 1000, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2030-07-01', '{"bottle_volume_ml":1000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'AR 300-12 (PGMEA thinner for AR-N 7520.17 new, AR-P 3540, AR-N 4340, AR-BR 5460)', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 2500,
    500, NULL, ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    'https://www.allresist.com/portfolio-item/thinner-ar-300-12/', 'Allresist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2500, 2500, 0,
    'Cleanroom', 'Husman postdoc', NULL,
    '2024-11-22', NULL, '2030-11-01', '{"bottle_volume_ml":2500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'IPA 70%', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 5000,
    1000, '67-63-0', ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    NULL, 'contec', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    5000, 5000, 15000,
    'Cleanroom', NULL, NULL,
    '2025-03-05', NULL, '2027-12-31', '{"bottle_volume_ml":5000}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Thinner mr-T 1070 (thinner for NIL)', 'cleanroom_inventory', 'Solvent', NULL, 'mL', 500,
    100, NULL, ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    NULL, 'MicroResist', false, true, '{}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'expired',
    500, 500, 0,
    'Cleanroom', NULL, NULL,
    NULL, NULL, '2015-01-01', '{"bottle_volume_ml":500}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Silicon (unknown type) SSP 4"', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    3, 3, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Sapphire DSP 6"', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    2, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    2, 2, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Silicon + SiO2  6" (unknown type and polish)', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    4, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Silicon DSP N-type (As) 6"', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'SEH Europe Ltd.', false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    25, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Silicon DSP 6" (unknown type)', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    4, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Low Quantity | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Photomask blanks (5" x 5" x 0.09" Soda Lime, Low Refl Cr)', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'G-Materials', false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    20, 20, 0,
    'Cleanroom Wafer Cabinet', 'Usman postdoc', NULL,
    '2025-09-01', NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Si Wafer (Prime Si + SiO2 (dry/wet/dry), 4", 525+-25 um, (100), SSP, p-type (B), TTV<10, 1-10 Ohmcm, 1000 nm SiO2)', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'sealed',
    0, 0, 20,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    '2026-01-01', '2026-03-04', NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Prime CZ-Si wafer 4", 525+-25 um, <100>, SSP, p-type (B) TTV<10 um, 1-10 Ohm cm', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, NULL, false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    16, 16, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Prime Si + dry/wet/dry SiO2 wafer 4 inch, thickness = 525+-25 um, (100), 1-side polished, p-type (Boron) TTV<10um, 1-10 Ohm-cm, 500 nm SiO2', 'wafer_inventory', 'Legacy / General Wafers', 'Imported from Cleanroom Inventory legacy wafer list.', 'wafers', NULL,
    1, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'Microchemicals', false, true, '{"source":"Cleanroom Inventory CSV"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, NULL, NULL, NULL, 'open',
    4, 4, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, 'Legacy status: Available | Created by: Mindaugas Juodėnas'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch CZ-Si — DSP (p-type (Boron))', 'wafer_inventory', 'Silicon', 'Prime CZ-Si wafer, (100), 525 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"CZ-Si","dopant":"p-type (Boron)","orientation":"(100)","polish":"DSP","grade":"Prime","thickness_um":525,"coating":null,"coating_thickness_nm":null,"resistivity_ohm_cm":"1 - 10","ttv_um":5,"part_number":"WSA4 0525 155B 1314 SNN1"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '25819', 'QA1 / 740', 'WSA4 0525 155B 1314 SNN1', 'open',
    18, 25, 0,
    'Cleanroom Wafer Cabinet', 'B.A.', 'B.A.',
    NULL, NULL, NULL, '{"source_title":"4 inch - CZ-Si - Lot 25819"}'::jsonb, 'Handwritten Box #4; Owner/Initials: B.A.; Thickness tolerance: +/-15 um; TTV < 5 um; Source: 20261120_131401.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch CZ-Si — SSP (p-type (Boron))', 'wafer_inventory', 'Silicon', 'Prime CZ-Si wafer, (100), 525 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"CZ-Si","dopant":"p-type (Boron)","orientation":"(100)","polish":"SSP","grade":"Prime","thickness_um":525,"coating":null,"coating_thickness_nm":null,"resistivity_ohm_cm":"1 - 10","ttv_um":10,"part_number":"WSD4 0525 250B 1314 SNN2"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '26612', 'IEC / OCT', 'WSD4 0525 250B 1314 SNN2', 'open',
    25, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"4 inch - CZ-Si - Lot 26612 (Box 1)"}'::jsonb, 'Handwritten Box #2; Thickness tolerance: +/-25 um; TTV < 10 um; Sister box to 20261120_131445.jpg (same lot 26612); Source: 20261120_131405.jpg'
  );
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '26612', 'IEC / OCT', 'WSD4 0525 250B 1314 SNN2', 'open',
    25, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"4 inch - CZ-Si - Lot 26612 (Bag 2)"}'::jsonb, 'Handwritten Box #2; Sealed foil bag; Thickness tolerance: +/-25 um; TTV < 10 um; Sister bag to 20261120_131405.jpg (same lot 26612); Source: 20261120_131445.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch Si (SiO2 1500 nm) — SSP (p-type (Boron))', 'wafer_inventory', 'Coated Silicon', 'Prime Si wafer, (100), 525 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"Si","dopant":"p-type (Boron)","orientation":"(100)","polish":"SSP","grade":"Prime","thickness_um":525,"coating":"SiO2","coating_thickness_nm":1500,"resistivity_ohm_cm":"1 - 10","ttv_um":0,"part_number":"WWD4 0525 250B 1314 SXX3"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '25196', '7XE / OC2', 'WWD4 0525 250B 1314 SXX3', 'open',
    18, 25, 0,
    'Cleanroom Wafer Cabinet', 'B.A.', 'B.A.',
    NULL, NULL, NULL, '{"source_title":"4 inch - Si (1500 nm wet SiO2) - Lot 25196"}'::jsonb, 'Handwritten Box #1; Owner/Initials: B.A.; Thickness tolerance: +/-25 um; TTV not listed on label; Source: 20261120_131411.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch Si (SiO2 1000 nm) — SSP (p-type (Boron))', 'wafer_inventory', 'Coated Silicon', 'Prime Si wafer, (100), 525 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"Si","dopant":"p-type (Boron)","orientation":"(100)","polish":"SSP","grade":"Prime","thickness_um":525,"coating":"SiO2","coating_thickness_nm":1000,"resistivity_ohm_cm":"1 - 10","ttv_um":10,"part_number":"WWD4 0525 250B 1314 SXX1"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '26329', 'MMK / YSN', 'WWD4 0525 250B 1314 SXX1', 'open',
    18, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"4 inch - Si (1000 nm SiO2) - Lot 26329"}'::jsonb, 'Handwritten Box #5; Opened box: label marked Wafers 25 - 5 (20 remaining); Thickness tolerance: +/-25 um; TTV < 10 um; Source: 20261120_131418.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch CZ-Si — DSP (n-type (Phosphor))', 'wafer_inventory', 'Silicon', 'Prime CZ-Si wafer, (100), 300 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"CZ-Si","dopant":"n-type (Phosphor)","orientation":"(100)","polish":"DSP","grade":"Prime","thickness_um":300,"coating":null,"coating_thickness_nm":null,"resistivity_ohm_cm":"0.02 - 0.05","ttv_um":10,"part_number":"WSA4 0300 250P 2151 SNN1"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '26934', 'Q8S / S2J', 'WSA4 0300 250P 2151 SNN1', 'open',
    25, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"4 inch - CZ-Si - Lot 26934"}'::jsonb, 'Handwritten Box #3; Sealed in plastic wrap; Thickness tolerance: +/-25 um; TTV < 10 um; Source: 20261120_131422.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch Si (SiNx 400 nm) — DSP (p-type (Boron))', 'wafer_inventory', 'Coated Silicon', 'Prime Si wafer, (100), 380 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"Si","dopant":"p-type (Boron)","orientation":"(100)","polish":"DSP","grade":"Prime","thickness_um":380,"coating":"SiNx","coating_thickness_nm":400,"resistivity_ohm_cm":"1 - 10","ttv_um":5,"part_number":"WNA4 0380 155B 1314 S401"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '26188-B', 'VMD / KL6', 'WNA4 0380 155B 1314 S401', 'open',
    15, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"4 inch - Si (400 nm Si3N4) - Lot 26188-B"}'::jsonb, 'Handwritten Box #6; Thickness tolerance: +/-15 um; TTV < 5 um; OC: 289000; Source: 20261120_131427.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch Si (SiO2 500 nm) — SSP (p-type (Boron))', 'wafer_inventory', 'Coated Silicon', 'Prime Si wafer, (100), 525 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"Si","dopant":"p-type (Boron)","orientation":"(100)","polish":"SSP","grade":"Prime","thickness_um":525,"coating":"SiO2","coating_thickness_nm":500,"resistivity_ohm_cm":"1 - 10","ttv_um":10,"part_number":"WWD4 0525 250B 1314 S501"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '26917', 'GMX / 509', 'WWD4 0525 250B 1314 S501', 'open',
    19, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"4 inch - Si (500 nm SiO2) - Lot 26917"}'::jsonb, 'Handwritten Box #7; Sealed in plastic wrap; Thickness tolerance: +/-25 um; TTV < 10 um; Source: 20261120_131437.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch Fused Silica (JGS2) — DSP (Undoped)', 'wafer_inventory', 'Fused Silica', 'Fused Silica (JGS2) wafer, 1000 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"Fused Silica (JGS2)","dopant":"Undoped","orientation":null,"polish":"DSP","grade":null,"thickness_um":1000,"coating":null,"coating_thickness_nm":null,"resistivity_ohm_cm":null,"ttv_um":10,"part_number":"WUS4 1000 250X 0000 SNN2"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '24912', 'H5G / QW2', 'WUS4 1000 250X 0000 SNN2', 'open',
    25, 25, 0,
    'Cleanroom Wafer Cabinet', 'Tomas T.', 'Tomas T.',
    NULL, NULL, NULL, '{"source_title":"4 inch - Fused Silica (JGS2) - Lot 24912"}'::jsonb, 'Handwritten Box #5; Owner: Tomas T.; Diameter tolerance: +/-0.2 mm; Thickness tolerance: +/-25 um; TTV < 10 um; Primary flat 32.50 +/- 2.50 mm; OH content < 300 ppm; Source: 20261120_131451.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch Fused Silica (JGS2) — DSP (Undoped)', 'wafer_inventory', 'Fused Silica', 'Fused Silica (JGS2) wafer, 500 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"Fused Silica (JGS2)","dopant":"Undoped","orientation":null,"polish":"DSP","grade":null,"thickness_um":500,"coating":null,"coating_thickness_nm":null,"resistivity_ohm_cm":null,"ttv_um":10,"part_number":"WUS4 0500 250X 0000 SNN2"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '27701', '96P / O6N', 'WUS4 0500 250X 0000 SNN2', 'open',
    25, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"4 inch - Fused Silica (JGS2) - Lot 27701"}'::jsonb, 'Handwritten Box #4; Thickness tolerance: +/-25 um; TTV < 10 um; 1 SEMI Flat; Source: 20261120_131454.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '4 inch Fused Silica (JGS1) — DSP (Undoped)', 'wafer_inventory', 'Fused Silica', 'Fused Silica (JGS1) wafer, 1000 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"4 inch","material":"Fused Silica (JGS1)","dopant":"Undoped","orientation":null,"polish":"DSP","grade":null,"thickness_um":1000,"coating":null,"coating_thickness_nm":null,"resistivity_ohm_cm":null,"ttv_um":10,"part_number":"WUS4 1000 250X 0000 SNN1"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '24651', 'G2U / WD4', 'WUS4 1000 250X 0000 SNN1', 'open',
    10, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"4 inch - Fused Silica (JGS1) - Lot 24651"}'::jsonb, 'Handwritten Box #9; Diameter tolerance: +/-0.3 mm; Thickness tolerance: +/-25 um; TTV < 10 um; Primary flat 32.50 mm; Bow/Warp < 40 um; S/D 40/20; OC: 252811; Source: 20261120_131457.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '2 inch Fused Silica (JGS1) — DSP (Undoped)', 'wafer_inventory', 'Fused Silica', 'Fused Silica (JGS1) wafer, 500 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"2 inch","material":"Fused Silica (JGS1)","dopant":"Undoped","orientation":null,"polish":"DSP","grade":null,"thickness_um":500,"coating":null,"coating_thickness_nm":null,"resistivity_ohm_cm":null,"ttv_um":10,"part_number":"WUS2 0500 250X XXXX SNN1"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '24927', '3QP / CPG', 'WUS2 0500 250X XXXX SNN1', 'open',
    25, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"2 inch - Fused Silica (JGS1) - Lot 24927"}'::jsonb, 'Handwritten Box #8; Thickness tolerance: +/-25 um; TTV < 10 um; 1 SEMI Flat; Source: 20261120_131500.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '2 inch Fused Silica (JGS2) — DSP (Undoped)', 'wafer_inventory', 'Fused Silica', 'Fused Silica (JGS2) wafer, 500 um', 'wafers', 25,
    5, NULL, '{}'::text[], 'cleanroom_shelf', NULL,
    NULL, 'MicroChemicals', false, true, '{"diameter":"2 inch","material":"Fused Silica (JGS2)","dopant":"Undoped","orientation":null,"polish":"DSP","grade":null,"thickness_um":500,"coating":null,"coating_thickness_nm":null,"resistivity_ohm_cm":null,"ttv_um":0,"part_number":"WUS2 0500 250X 0000 XNN1"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, '25056', 'UVX / GZY', 'WUS2 0500 250X 0000 XNN1', 'open',
    25, 25, 0,
    'Cleanroom Wafer Cabinet', NULL, NULL,
    NULL, NULL, NULL, '{"source_title":"2 inch - Fused Silica (JGS2) - Lot 25056"}'::jsonb, 'Handwritten Box #6; Thickness tolerance: +/-25 um; TTV not listed on label; No flat; Source: 20261120_131503.jpg'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Ethanol 96% (Technical / Lab Grade)', 'common_chemicals', 'Solvent', 'General laboratory cleaning and rinsing solvent.', 'mL', 1000,
    500, '64-17-5', ARRAY['flammable', 'irritant']::text[], 'flammables_cabinet', NULL,
    NULL, 'Eurochemicals', false, true, '{"grade":"96%"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'ETH-2026-01', NULL, NULL, 'open',
    800, 1000, 2000,
    'Wet Lab Flammables Cabinet', NULL, NULL,
    NULL, NULL, '2028-06-01', '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Deionized Water (Type I Ultrapure)', 'common_chemicals', 'Aqueous', 'Ultrapure 18.2 MOhm·cm laboratory water in carboy.', 'mL', 5000,
    2000, '7732-18-5', '{}'::text[], 'room_temp', NULL,
    NULL, 'In-house Milli-Q', false, true, '{"resistivity":"18.2 MOhm·cm"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'DIW-2026-11', NULL, NULL, 'open',
    4500, 5000, 5000,
    'Wet Lab Bench', NULL, NULL,
    NULL, NULL, NULL, '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Sodium Chloride (NaCl) >=99.5%', 'common_chemicals', 'Salt / Buffer', 'Analytical reagent grade crystalline sodium chloride.', 'g', 500,
    100, '7647-14-5', '{}'::text[], 'room_temp', NULL,
    NULL, 'Sigma-Aldrich', false, true, '{"purity":"99.5%"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'NACL-500G', NULL, NULL, 'open',
    420, 500, 0,
    'Wet Lab Shelf A2', NULL, NULL,
    NULL, NULL, '2030-01-01', '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Citric Acid Monohydrate', 'common_chemicals', 'Organic Acid', 'General buffer and mild etching/cleaning reagent.', 'g', 500,
    100, '5949-29-1', ARRAY['irritant']::text[], 'room_temp', NULL,
    NULL, 'Carl Roth', false, true, '{"purity":"99.5%"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'CIT-2026-03', NULL, NULL, 'sealed',
    500, 500, 0,
    'Wet Lab Shelf A3', NULL, NULL,
    NULL, NULL, '2029-03-01', '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Methanol (HPLC Grade)', 'common_chemicals', 'Solvent', 'High-purity methanol for analytical prep and rinsing.', 'mL', 2500,
    500, '67-56-1', ARRAY['flammable', 'toxic', 'health_hazard']::text[], 'flammables_cabinet', NULL,
    NULL, 'Fisher Scientific', false, true, '{"grade":"HPLC"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'MEOH-2025-09', NULL, NULL, 'open',
    1800, 2500, 0,
    'Wet Lab Flammables Cabinet', NULL, NULL,
    NULL, NULL, '2028-09-01', '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Hydrogen Peroxide 30% (H2O2)', 'common_chemicals', 'Oxidizer', 'Piranha & RCA cleaning oxidizer; store vented in cold cabinet.', 'mL', 1000,
    300, '7722-84-1', ARRAY['oxidizer', 'corrosive', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Eurochemicals', false, true, '{"concentration":"30% w/w"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'H2O2-2026-08', NULL, NULL, 'open',
    650, 1000, 1000,
    'Wet Lab Acid/Oxidizer Fridge', NULL, NULL,
    NULL, NULL, '2027-08-01', '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Gold(III) Chloride Trihydrate (HAuCl4·3H2O)', 'special_chemicals', 'Precursor', 'Precious-metal precursor for gold nanoparticle synthesis.', 'g', 5,
    1, '16961-25-4', ARRAY['corrosive', 'irritant', 'environmental']::text[], 'desiccator', NULL,
    NULL, 'Sigma-Aldrich', true, true, '{"purity":"99.9% trace metals"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'HAUCL4-01', NULL, NULL, 'open',
    3.5, 5, 0,
    'Wet Lab Desiccator', NULL, NULL,
    NULL, NULL, '2029-01-01', '{}'::jsonb, 'High-value precious metal precursor'
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'SYLGARD 184 Silicone Elastomer Kit (PDMS)', 'special_chemicals', 'Polymer / Elastomer', 'Two-part PDMS base and curing agent (10:1 mix ratio) for soft lithography.', 'g', 500,
    150, '68988-89-6', ARRAY['irritant']::text[], 'room_temp', NULL,
    NULL, 'Dow Corning', false, true, '{"mix_ratio":"10:1"}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'PDMS-2026-04', NULL, NULL, 'open',
    400, 500, 500,
    'Soft Lithography Bench', NULL, NULL,
    NULL, NULL, '2027-10-01', '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    '(3-Aminopropyl)triethoxysilane (APTES) 99%', 'special_chemicals', 'Silane / Surface Functionalization', 'Aminosilane coupling agent for glass/SiO2 surface silanization.', 'mL', 100,
    25, '919-30-2', ARRAY['corrosive', 'irritant']::text[], 'fridge_4c', NULL,
    NULL, 'Sigma-Aldrich', false, true, '{"moisture_sensitive":true}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'APTES-2026-02', NULL, NULL, 'open',
    75, 100, 0,
    'Wet Lab Fridge (Seal under N2)', NULL, NULL,
    NULL, NULL, '2027-06-01', '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Gold Nanoparticles 20 nm (Citrate Stabilized)', 'special_chemicals', 'Nanomaterial', 'Monodisperse 20 nm AuNPs in 0.1 mM PBS / citrate buffer.', 'mL', 50,
    15, '7440-57-5', '{}'::text[], 'fridge_4c', NULL,
    NULL, 'nanoComposix', true, true, '{"particle_size_nm":20}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'AUNP20-07', NULL, NULL, 'sealed',
    50, 50, 0,
    'Analysis Lab Fridge 4C', NULL, NULL,
    NULL, NULL, '2027-04-01', '{}'::jsonb, NULL
  );

  INSERT INTO public.inventory_items (
    name, major_category, subcategory, description, unit, default_container_size,
    min_stock_threshold, cas_number, ghs_hazards, storage_condition, sds_url,
    product_url, supplier, requires_approval, is_returnable, specs
  ) VALUES (
    'Silver Nitrate (AgNO3) >=99.9%', 'special_chemicals', 'Precursor', 'Light-sensitive analytical precursor for plasmonic nanostructures.', 'g', 25,
    5, '7761-88-8', ARRAY['oxidizer', 'corrosive', 'environmental']::text[], 'room_temp', NULL,
    NULL, 'Sigma-Aldrich', false, true, '{"light_sensitive":true}'::jsonb
  ) RETURNING id INTO v_item_id;
  INSERT INTO public.inventory_lots (
    item_id, lot_number, box_code, part_number, status,
    quantity_remaining, quantity_initial, reserve_quantity,
    storage_location, funding_project, owner_label,
    purchased_at, opened_at, expires_at, lot_specs, notes
  ) VALUES (
    v_item_id, 'AGNO3-25G', NULL, NULL, 'open',
    18, 25, 0,
    'Dark Cabinet B1', NULL, NULL,
    NULL, NULL, '2029-12-01', '{}'::jsonb, NULL
  );

END $$;
