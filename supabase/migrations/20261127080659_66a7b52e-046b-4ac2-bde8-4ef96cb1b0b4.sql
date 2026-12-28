create index on public.library_item_components (hardware_id);
create index on public.library_item_components (labor_operation_id);
create index on public.library_item_components (material_id);
create index on public.library_items (source_item_id);
drop policy "manage margins" on public.margin_rules;
create policy "insert margins" on public.margin_rules for insert to authenticated with check (public.has_permission(organization_id, 'organization.manage'));
create policy "update margins" on public.margin_rules for update to authenticated using (public.has_permission(organization_id, 'organization.manage')) with check (public.has_permission(organization_id, 'organization.manage'));
create policy "delete margins" on public.margin_rules for delete to authenticated using (public.has_permission(organization_id, 'organization.manage'));