CREATE UNIQUE INDEX hardware_org_sku_key ON public.hardware (organization_id, lower(btrim(sku))) WHERE deleted_at IS NULL AND sku IS NOT NULL AND btrim(sku) <> '';
CREATE UNIQUE INDEX materials_org_code_key ON public.materials (organization_id, lower(btrim(code))) WHERE deleted_at IS NULL AND code IS NOT NULL AND btrim(code) <> '';

CREATE OR REPLACE FUNCTION public.import_hardware_csv(_org uuid, _rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r jsonb; hid uuid; created integer := 0; updated integer := 0; k text;
BEGIN
IF auth.uid() IS NULL OR NOT public.has_permission(_org, 'library.manage') OR NOT public.has_permission(_org, 'costs.view') THEN RAISE EXCEPTION 'Not allowed'; END IF;
IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) < 1 OR jsonb_array_length(_rows) > 2000 THEN RAISE EXCEPTION 'Import requires 1–2000 rows'; END IF;
FOR r IN SELECT value FROM jsonb_array_elements(_rows) LOOP
  k := btrim(coalesce(r->>'sku',''));
  IF k = '' THEN RAISE EXCEPTION 'SKU is required on every row'; END IF;
  IF r->>'unit_price' IS NOT NULL AND ((r->>'unit_price')::numeric < 0 OR (r->>'unit_price')::numeric >= 10000000000) THEN RAISE EXCEPTION 'Invalid price for SKU %', k; END IF;
  SELECT id INTO hid FROM public.hardware WHERE organization_id = _org AND deleted_at IS NULL AND lower(btrim(sku)) = lower(k);
  IF hid IS NOT NULL THEN
    IF r->>'unit_price' IS NOT NULL THEN UPDATE public.hardware SET unit_price = (r->>'unit_price')::numeric WHERE id = hid; END IF;
    updated := updated + 1;
  ELSE
    IF coalesce(btrim(r->>'name'),'') = '' THEN RAISE EXCEPTION 'Name is required for new SKU %', k; END IF;
    IF r->>'supplier_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.suppliers WHERE id = (r->>'supplier_id')::uuid AND deleted_at IS NULL AND (organization_id IS NULL OR organization_id = _org)) THEN RAISE EXCEPTION 'Supplier not available'; END IF;
    INSERT INTO public.hardware (organization_id, name, sku, category, supplier_id, unit_price, unit)
    VALUES (_org, btrim(r->>'name'), k, coalesce(nullif(r->>'category',''),'other'), (r->>'supplier_id')::uuid, coalesce((r->>'unit_price')::numeric, 0), coalesce(nullif(r->>'unit',''),'piece'));
    created := created + 1;
  END IF;
END LOOP;
RETURN jsonb_build_object('created', created, 'updated', updated);
END; $$;
REVOKE ALL ON FUNCTION public.import_hardware_csv(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_hardware_csv(uuid, jsonb) TO authenticated;

DROP FUNCTION public.import_materials_csv(uuid, jsonb);
CREATE FUNCTION public.import_materials_csv(_org uuid, _rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r jsonb; mid uuid; created integer := 0; updated integer := 0; k text;
BEGIN
IF auth.uid() IS NULL OR NOT public.has_permission(_org, 'library.manage') THEN RAISE EXCEPTION 'Not allowed'; END IF;
IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) < 1 OR jsonb_array_length(_rows) > 1000 THEN RAISE EXCEPTION 'Import requires 1–1000 rows'; END IF;
FOR r IN SELECT value FROM jsonb_array_elements(_rows) LOOP
  k := btrim(coalesce(r->>'code',''));
  IF k = '' THEN RAISE EXCEPTION 'Code is required on every row'; END IF;
  IF r->>'price' IS NOT NULL THEN
    IF NOT public.has_permission(_org,'costs.view') THEN RAISE EXCEPTION 'Cost access required to import prices'; END IF;
    IF (r->>'price')::numeric < 0 OR (r->>'waste_pct')::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Invalid price or waste for code %', k; END IF;
  END IF;
  SELECT id INTO mid FROM public.materials WHERE organization_id = _org AND deleted_at IS NULL AND lower(btrim(code)) = lower(k);
  IF mid IS NOT NULL THEN
    updated := updated + 1;
  ELSE
    IF coalesce(btrim(r->>'name'),'') = '' THEN RAISE EXCEPTION 'Name is required for new code %', k; END IF;
    IF r->>'supplier_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.suppliers WHERE id = (r->>'supplier_id')::uuid AND deleted_at IS NULL AND (organization_id IS NULL OR organization_id = _org)) THEN RAISE EXCEPTION 'Supplier not available'; END IF;
    IF (r->>'roughness')::numeric NOT BETWEEN 0 AND 1 OR (r->>'metalness')::numeric NOT BETWEEN 0 AND 1 OR (r->>'texture_scale_mm')::numeric <= 0 OR (r->>'thickness_mm')::numeric < 0 OR (r->>'sheet_length_mm')::numeric < 0 OR (r->>'sheet_width_mm')::numeric < 0 THEN RAISE EXCEPTION 'Invalid material dimensions or finish'; END IF;
    INSERT INTO public.materials (organization_id,name,code,kind,supplier_id,thickness_mm,sheet_length_mm,sheet_width_mm,has_grain,color,roughness,metalness,texture_scale_mm,albedo_path,normal_path,roughness_path)
    VALUES (_org,btrim(r->>'name'),k,coalesce(r->>'kind','board'),(r->>'supplier_id')::uuid,(r->>'thickness_mm')::numeric,(r->>'sheet_length_mm')::integer,(r->>'sheet_width_mm')::integer,coalesce((r->>'has_grain')::boolean,false),coalesce(r->>'color','#c8b8a2'),coalesce((r->>'roughness')::numeric,0.6),coalesce((r->>'metalness')::numeric,0),coalesce((r->>'texture_scale_mm')::integer,1000),r->>'albedo_path',r->>'normal_path',r->>'roughness_path') RETURNING id INTO mid;
    created := created + 1;
  END IF;
  IF r->>'price' IS NOT NULL THEN
    INSERT INTO public.material_prices (organization_id,material_id,price,unit,waste_pct,valid_from)
    VALUES (_org,mid,(r->>'price')::numeric,coalesce(r->>'unit','m2'),coalesce((r->>'waste_pct')::numeric,0),coalesce((r->>'valid_from')::date,current_date))
    ON CONFLICT (material_id) DO UPDATE SET price = EXCLUDED.price, valid_from = EXCLUDED.valid_from,
      unit = CASE WHEN r ? 'unit_given' THEN EXCLUDED.unit ELSE public.material_prices.unit END,
      waste_pct = CASE WHEN r ? 'waste_given' THEN EXCLUDED.waste_pct ELSE public.material_prices.waste_pct END;
  END IF;
END LOOP;
RETURN jsonb_build_object('created', created, 'updated', updated);
END; $$;
REVOKE ALL ON FUNCTION public.import_materials_csv(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_materials_csv(uuid, jsonb) TO authenticated;