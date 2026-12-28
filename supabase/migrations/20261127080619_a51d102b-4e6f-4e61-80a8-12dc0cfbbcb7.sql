-- permission helper for global-or-org rows
create or replace function public.can_read_scope(_org uuid) returns boolean language sql stable security definer set search_path = public as $$
  select case when _org is null then exists (select 1 from public.memberships where user_id = auth.uid()) else public.is_org_member(_org) end
$$;
create or replace function public.can_read_costs(_org uuid) returns boolean language sql stable security definer set search_path = public as $$
  select case when _org is null then exists (
      select 1 from public.memberships m where m.user_id = auth.uid() and public.has_permission(m.organization_id, 'costs.view'))
    else public.has_permission(_org, 'costs.view') end
$$;
revoke execute on function public.can_read_scope(uuid), public.can_read_costs(uuid) from public, anon;
grant execute on function public.can_read_scope(uuid), public.can_read_costs(uuid) to authenticated;

insert into public.permission_matrix (organization_id, role, permission, allowed)
select o.id, r.role, 'library.manage', r.role in ('admin','designer')
from public.organizations o cross join unnest(array['admin','designer','sales','production','viewer']::public.app_role[]) r(role)
on conflict do nothing;

create or replace function public.create_organization(_name text, _language text default 'nl') returns uuid
language plpgsql security definer set search_path = public as $$
declare _org uuid; _uid uuid := auth.uid();
begin
  if _uid is null then raise exception 'Not authenticated'; end if;
  if _language not in ('en','nl','fr') then _language := 'nl'; end if;
  insert into public.profiles (id) values (_uid) on conflict do nothing;
  insert into public.organizations (name, created_by, default_language, document_language) values (trim(_name), _uid, _language, _language) returning id into _org;
  insert into public.memberships (organization_id, user_id) values (_org, _uid);
  insert into public.user_roles (organization_id, user_id, role) values (_org, _uid, 'owner');
  insert into public.permission_matrix (organization_id, role, permission, allowed)
  select _org, r.role, p.perm, case
    when r.role = 'admin' then true
    when p.perm = 'costs.view' and r.role in ('designer','production') then true
    when p.perm = 'library.manage' and r.role = 'designer' then true
    else false end
  from unnest(array['admin','designer','sales','production','viewer']::public.app_role[]) as r(role)
  cross join unnest(array['organization.manage','members.manage','costs.view','audit.view','library.manage']) as p(perm);
  insert into public.margin_rules (organization_id, scope, markup_pct) values (_org, 'global', 60);
  perform public.write_audit(_org, 'organization.created', 'organization', _org, jsonb_build_object('name', _name));
  return _org;
end; $$;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null, email text, phone text, notes text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.library_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null, slug text not null, sort int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.library_collections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null, description text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.materials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null, code text,
  kind text not null default 'board' check (kind in ('board','front','worktop','edge','glass','metal','other')),
  supplier_id uuid references public.suppliers(id) on delete set null,
  thickness_mm numeric(8,2), sheet_length_mm int, sheet_width_mm int,
  has_grain boolean not null default false,
  color text not null default '#c8b8a2',
  roughness numeric(4,3) not null default 0.6, metalness numeric(4,3) not null default 0,
  texture_scale_mm int not null default 1000,
  albedo_path text, normal_path text, roughness_path text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.material_prices (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null unique references public.materials(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  price numeric(14,4) not null default 0,
  unit text not null default 'm2' check (unit in ('m2','m','piece','sheet')),
  waste_pct numeric(6,3) not null default 0,
  valid_from date not null default current_date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.hardware (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null, sku text, category text not null default 'fitting',
  supplier_id uuid references public.suppliers(id) on delete set null,
  unit_price numeric(14,4) not null default 0, unit text not null default 'piece',
  deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.labor_operations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null, hourly_rate numeric(14,4) not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.library_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  category_id uuid references public.library_categories(id) on delete set null,
  collection_id uuid references public.library_collections(id) on delete set null,
  source_item_id uuid references public.library_items(id) on delete set null,
  name text not null, sku text, description text, tags text[] not null default '{}',
  width_mm int not null default 600, width_min int not null default 300, width_max int not null default 1200, width_step int not null default 50,
  height_mm int not null default 720, height_min int not null default 300, height_max int not null default 2400, height_step int not null default 10,
  depth_mm int not null default 560, depth_min int not null default 200, depth_max int not null default 700, depth_step int not null default 10,
  door_count int not null default 1, drawer_count int not null default 0, shelf_count int not null default 1,
  mount text not null default 'floor' check (mount in ('floor','wall','tall','worktop','free')),
  material_slots jsonb not null default '{}'::jsonb,
  glb_path text, image_path text,
  version int not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.library_item_components (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.library_items(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('material','hardware','labor','other')),
  label text not null,
  material_slot text, material_id uuid references public.materials(id) on delete set null,
  hardware_id uuid references public.hardware(id) on delete set null,
  labor_operation_id uuid references public.labor_operations(id) on delete set null,
  quantity_formula text not null default '1',
  unit_cost numeric(14,4),
  sort int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.margin_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  scope text not null check (scope in ('global','category','item')),
  category_id uuid references public.library_categories(id) on delete cascade,
  item_id uuid references public.library_items(id) on delete cascade,
  markup_pct numeric(8,3) not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
insert into public.margin_rules (organization_id, scope, markup_pct) select id, 'global', 60 from public.organizations;

do $$ declare t text; begin
  foreach t in array array['suppliers','library_categories','library_collections','materials','material_prices','hardware','labor_operations','library_items','library_item_components','margin_rules'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated; grant all on public.%I to service_role;', t, t);
    execute format('create index on public.%I (organization_id);', t);
    execute format('create trigger t_upd before update on public.%I for each row execute function public.update_updated_at_column();', t);
    execute format('alter table public.%I enable row level security;', t);
  end loop;
end $$;
create index on public.library_items (category_id);
create index on public.library_items (collection_id);
create index on public.library_item_components (item_id);
create index on public.material_prices (material_id);
create index on public.materials (supplier_id);
create index on public.hardware (supplier_id);
create index on public.margin_rules (category_id);
create index on public.margin_rules (item_id);

-- readable by all members (catalog)
do $$ declare t text; begin
  foreach t in array array['library_categories','library_collections','materials','library_items','suppliers'] loop
    execute format('create policy "read catalog" on public.%I for select to authenticated using (public.can_read_scope(organization_id));', t);
  end loop;
  -- cost tables
  foreach t in array array['material_prices','hardware','labor_operations','library_item_components'] loop
    execute format('create policy "read costs" on public.%I for select to authenticated using (public.can_read_costs(organization_id));', t);
  end loop;
  foreach t in array array['suppliers','library_categories','library_collections','materials','material_prices','hardware','labor_operations','library_items','library_item_components'] loop
    execute format('create policy "insert own" on public.%I for insert to authenticated with check (organization_id is not null and public.has_permission(organization_id, ''library.manage''));', t);
    execute format('create policy "update own" on public.%I for update to authenticated using (organization_id is not null and public.has_permission(organization_id, ''library.manage'')) with check (organization_id is not null and public.has_permission(organization_id, ''library.manage''));', t);
    execute format('create policy "delete own" on public.%I for delete to authenticated using (organization_id is not null and public.has_permission(organization_id, ''library.manage''));', t);
  end loop;
end $$;
create policy "read margins" on public.margin_rules for select to authenticated using (public.has_permission(organization_id, 'costs.view'));
create policy "manage margins" on public.margin_rules for all to authenticated using (public.has_permission(organization_id, 'organization.manage')) with check (public.has_permission(organization_id, 'organization.manage'));

-- components/prices must belong to same org as parent
create or replace function public.guard_component_org() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'library_item_components' then
    if (select organization_id from public.library_items where id = new.item_id) is distinct from new.organization_id then raise exception 'Component organization mismatch'; end if;
  else
    if (select organization_id from public.materials where id = new.material_id) is distinct from new.organization_id then raise exception 'Price organization mismatch'; end if;
  end if;
  return new;
end; $$;
create trigger t_comp_guard before insert or update on public.library_item_components for each row execute function public.guard_component_org();
create trigger t_price_guard before insert or update on public.material_prices for each row execute function public.guard_component_org();
revoke execute on function public.guard_component_org() from public, anon, authenticated;

-- duplicate item into an org library
create or replace function public.duplicate_library_item(_item uuid, _org uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare _new uuid; _src public.library_items;
begin
  if not public.has_permission(_org, 'library.manage') then raise exception 'Not allowed'; end if;
  select * into _src from public.library_items where id = _item and deleted_at is null;
  if _src.id is null or not public.can_read_scope(_src.organization_id) then raise exception 'Item not found'; end if;
  insert into public.library_items (organization_id, category_id, collection_id, source_item_id, name, sku, description, tags,
    width_mm, width_min, width_max, width_step, height_mm, height_min, height_max, height_step, depth_mm, depth_min, depth_max, depth_step,
    door_count, drawer_count, shelf_count, mount, material_slots, glb_path, image_path)
  values (_org, _src.category_id, _src.collection_id, _src.id, _src.name || case when _src.organization_id = _org then ' (copy)' else '' end, _src.sku, _src.description, _src.tags,
    _src.width_mm, _src.width_min, _src.width_max, _src.width_step, _src.height_mm, _src.height_min, _src.height_max, _src.height_step,
    _src.depth_mm, _src.depth_min, _src.depth_max, _src.depth_step, _src.door_count, _src.drawer_count, _src.shelf_count, _src.mount,
    _src.material_slots, case when _src.organization_id = _org then _src.glb_path end, case when _src.organization_id = _org then _src.image_path end)
  returning id into _new;
  insert into public.library_item_components (item_id, organization_id, kind, label, material_slot, material_id, hardware_id, labor_operation_id, quantity_formula, unit_cost, sort)
  select _new, _org, kind, label, material_slot, material_id, hardware_id, labor_operation_id, quantity_formula, unit_cost, sort
  from public.library_item_components where item_id = _item;
  perform public.write_audit(_org, 'library.item_duplicated', 'library_item', _new, jsonb_build_object('source', _item));
  return _new;
end; $$;
revoke execute on function public.duplicate_library_item(uuid,uuid) from public, anon;
grant execute on function public.duplicate_library_item(uuid,uuid) to authenticated;