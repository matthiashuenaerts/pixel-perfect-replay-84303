alter table public.library_items add column if not exists config jsonb;

create or replace function public.duplicate_library_item(_item uuid, _org uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare _new uuid; _src public.library_items;
begin
  if not public.has_permission(_org, 'library.manage') then raise exception 'Not allowed'; end if;
  select * into _src from public.library_items where id = _item and deleted_at is null;
  if _src.id is null or not public.can_read_scope(_src.organization_id) then raise exception 'Item not found'; end if;
  insert into public.library_items (organization_id, category_id, collection_id, source_item_id, name, sku, description, tags,
    width_mm, width_min, width_max, width_step, height_mm, height_min, height_max, height_step, depth_mm, depth_min, depth_max, depth_step,
    door_count, drawer_count, shelf_count, mount, material_slots, glb_path, image_path, config)
  values (_org, _src.category_id, _src.collection_id, _src.id, _src.name || case when _src.organization_id = _org then ' (copy)' else '' end, _src.sku, _src.description, _src.tags,
    _src.width_mm, _src.width_min, _src.width_max, _src.width_step, _src.height_mm, _src.height_min, _src.height_max, _src.height_step,
    _src.depth_mm, _src.depth_min, _src.depth_max, _src.depth_step, _src.door_count, _src.drawer_count, _src.shelf_count, _src.mount,
    _src.material_slots, case when _src.organization_id = _org then _src.glb_path end,
    case when _src.organization_id = _org or _src.image_path ~* '^https?://' then _src.image_path end, _src.config)
  returning id into _new;
  insert into public.library_item_components (item_id, organization_id, kind, label, material_slot, material_id, hardware_id, labor_operation_id, quantity_formula, unit_cost, sort)
  select _new, _org, kind, label, material_slot, material_id, hardware_id, labor_operation_id, quantity_formula, unit_cost, sort
  from public.library_item_components where item_id = _item;
  perform public.write_audit(_org, 'library.item_duplicated', 'library_item', _new, jsonb_build_object('source', _item));
  return _new;
end; $$;
revoke execute on function public.duplicate_library_item(uuid,uuid) from public, anon;
grant execute on function public.duplicate_library_item(uuid,uuid) to authenticated;