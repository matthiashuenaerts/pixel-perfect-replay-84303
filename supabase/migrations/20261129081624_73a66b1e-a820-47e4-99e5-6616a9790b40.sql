CREATE OR REPLACE FUNCTION public.save_project_scene(_project uuid,_expected_version integer,_scene jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.projects; v integer; item jsonb; model jsonb; resolved jsonb := '[]'::jsonb; slot record;
BEGIN
SELECT * INTO p FROM public.projects WHERE id=_project AND deleted_at IS NULL FOR UPDATE;
IF p.id IS NULL OR NOT public.has_permission(p.organization_id,'projects.manage') THEN RAISE EXCEPTION 'Not allowed to edit this project'; END IF;
IF p.version <> _expected_version THEN RAISE EXCEPTION 'Project changed in another session. Reload before saving.'; END IF;
IF jsonb_typeof(_scene->'rooms') IS DISTINCT FROM 'array' OR jsonb_typeof(_scene->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(_scene->'rooms')=0 OR jsonb_array_length(_scene->'rooms')>50 OR jsonb_array_length(_scene->'items')>2000 OR pg_column_size(_scene)>5000000 THEN RAISE EXCEPTION 'Invalid or oversized project plan'; END IF;
IF _scene ? 'models' AND (jsonb_typeof(_scene->'models') IS DISTINCT FROM 'array' OR jsonb_array_length(_scene->'models') > 100) THEN RAISE EXCEPTION 'Invalid cabinet models'; END IF;
FOR model IN SELECT * FROM jsonb_array_elements(coalesce(_scene->'models','[]'::jsonb)) LOOP
IF jsonb_typeof(model->'slots') IS DISTINCT FROM 'object' OR length(trim(model->>'name'))=0 THEN RAISE EXCEPTION 'Invalid cabinet model'; END IF;
FOR slot IN SELECT * FROM jsonb_each_text(model->'slots') LOOP
IF NOT EXISTS(SELECT 1 FROM public.materials m WHERE m.id=slot.value::uuid AND (m.organization_id IS NULL OR m.organization_id=p.organization_id) AND m.deleted_at IS NULL) THEN RAISE EXCEPTION 'Model material is unavailable in this organization'; END IF;
END LOOP;
END LOOP;
FOR item IN SELECT * FROM jsonb_array_elements(_scene->'items') LOOP
IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_scene->'rooms') room WHERE room->>'id'=item->>'roomId') THEN RAISE EXCEPTION 'Cabinet room is missing'; END IF;
IF (item->>'w')::integer <= 0 OR (item->>'h')::integer <= 0 OR (item->>'d')::integer <= 0 OR (item->>'quantity')::integer < 1 THEN RAISE EXCEPTION 'Invalid cabinet dimensions or quantity'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.library_items l WHERE l.id=(item->'snapshot'->>'id')::uuid AND (l.organization_id IS NULL OR l.organization_id=p.organization_id)) THEN RAISE EXCEPTION 'Cabinet is not in this organization library'; END IF;
IF item->>'modelId' IS NOT NULL THEN
SELECT m INTO model FROM jsonb_array_elements(coalesce(_scene->'models','[]'::jsonb)) m WHERE m->>'id'=item->>'modelId';
IF model IS NULL THEN RAISE EXCEPTION 'Linked cabinet model is missing'; END IF;
item := jsonb_set(item,'{slots}',coalesce(item->'slots','{}'::jsonb) || (model->'slots'));
END IF;
resolved := resolved || jsonb_build_array(item);
END LOOP;
_scene := jsonb_set(_scene,'{items}',resolved);
v:=p.version+1;
UPDATE public.projects SET scene=_scene,version=v WHERE id=p.id;
INSERT INTO public.project_versions(organization_id,project_id,version,scene,created_by) VALUES(p.organization_id,p.id,v,_scene,auth.uid());
DELETE FROM public.placed_items WHERE project_id=p.id;
FOR item IN SELECT * FROM jsonb_array_elements(_scene->'items') LOOP
INSERT INTO public.placed_items(id,organization_id,project_id,library_item_id,room_id,run_name,x_mm,y_mm,z_mm,rotation,width_mm,height_mm,depth_mm,quantity,material_slots,snapshot,notes) VALUES((item->>'id')::uuid,p.organization_id,p.id,(item->'snapshot'->>'id')::uuid,(item->>'roomId')::uuid,coalesce(item->>'run',''),(item->>'x')::numeric,(item->>'y')::numeric,coalesce((item->>'z')::numeric,0),coalesce((item->>'rotation')::numeric,0),(item->>'w')::integer,(item->>'h')::integer,(item->>'d')::integer,(item->>'quantity')::integer,coalesce(item->'slots','{}'::jsonb),item->'snapshot',coalesce(item->>'notes',''));
END LOOP;
RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.save_project_scene(uuid,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_project_scene(uuid,integer,jsonb) TO authenticated;