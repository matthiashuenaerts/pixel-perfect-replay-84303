CREATE OR REPLACE FUNCTION public.import_materials_csv(_org uuid, _rows jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; mid uuid; total integer := 0;
BEGIN
IF auth.uid() IS NULL OR NOT public.has_permission(_org, 'library.manage') THEN RAISE EXCEPTION 'Not allowed'; END IF;
IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) < 1 OR jsonb_array_length(_rows) > 1000 THEN RAISE EXCEPTION 'Import requires 1–1000 rows'; END IF;
FOR r IN SELECT value FROM jsonb_array_elements(_rows) LOOP
IF coalesce(trim(r->>'name'),'') = '' THEN RAISE EXCEPTION 'Material name is required'; END IF;
IF r->>'supplier_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.suppliers WHERE id = (r->>'supplier_id')::uuid AND deleted_at IS NULL AND (organization_id IS NULL OR organization_id = _org)) THEN RAISE EXCEPTION 'Supplier not available'; END IF;
IF (r->>'roughness')::numeric NOT BETWEEN 0 AND 1 OR (r->>'metalness')::numeric NOT BETWEEN 0 AND 1 OR (r->>'texture_scale_mm')::numeric <= 0 OR (r->>'thickness_mm')::numeric < 0 OR (r->>'sheet_length_mm')::numeric < 0 OR (r->>'sheet_width_mm')::numeric < 0 THEN RAISE EXCEPTION 'Invalid material dimensions or finish'; END IF;
INSERT INTO public.materials (organization_id,name,code,kind,supplier_id,thickness_mm,sheet_length_mm,sheet_width_mm,has_grain,color,roughness,metalness,texture_scale_mm,albedo_path,normal_path,roughness_path)
VALUES (_org,trim(r->>'name'),r->>'code',coalesce(r->>'kind','board'),(r->>'supplier_id')::uuid,(r->>'thickness_mm')::numeric,(r->>'sheet_length_mm')::integer,(r->>'sheet_width_mm')::integer,coalesce((r->>'has_grain')::boolean,false),coalesce(r->>'color','#c8b8a2'),coalesce((r->>'roughness')::numeric,0.6),coalesce((r->>'metalness')::numeric,0),coalesce((r->>'texture_scale_mm')::integer,1000),r->>'albedo_path',r->>'normal_path',r->>'roughness_path') RETURNING id INTO mid;
IF r->>'price' IS NOT NULL THEN
IF NOT public.has_permission(_org,'costs.view') THEN RAISE EXCEPTION 'Cost access required to import prices'; END IF;
IF (r->>'price')::numeric < 0 OR (r->>'waste_pct')::numeric NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'Invalid price or waste'; END IF;
INSERT INTO public.material_prices (organization_id,material_id,price,unit,waste_pct,valid_from) VALUES (_org,mid,(r->>'price')::numeric,coalesce(r->>'unit','m2'),coalesce((r->>'waste_pct')::numeric,0),coalesce((r->>'valid_from')::date,current_date));
END IF;
total := total + 1;
END LOOP;
RETURN total;
END; $$;
REVOKE ALL ON FUNCTION public.import_materials_csv(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_materials_csv(uuid,jsonb) TO authenticated;