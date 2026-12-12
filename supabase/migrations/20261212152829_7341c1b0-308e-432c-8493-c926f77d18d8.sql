create table public.hardware_parts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  hardware_id uuid not null references public.hardware(id) on delete cascade,
  part_id uuid not null references public.hardware(id) on delete cascade,
  quantity numeric(14,4) not null default 1 check (quantity > 0),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hardware_id, part_id),
  check (hardware_id <> part_id)
);
grant select, insert, update, delete on public.hardware_parts to authenticated;
grant all on public.hardware_parts to service_role;
alter table public.hardware_parts enable row level security;
create policy "read costs" on public.hardware_parts for select to authenticated using (public.can_read_costs(organization_id));
create policy "insert own" on public.hardware_parts for insert to authenticated with check (organization_id is not null and public.has_permission(organization_id, 'library.manage'));
create policy "update own" on public.hardware_parts for update to authenticated using (organization_id is not null and public.has_permission(organization_id, 'library.manage')) with check (organization_id is not null and public.has_permission(organization_id, 'library.manage'));
create policy "delete own" on public.hardware_parts for delete to authenticated using (organization_id is not null and public.has_permission(organization_id, 'library.manage'));
create index on public.hardware_parts (organization_id);
create index on public.hardware_parts (hardware_id);
create index on public.hardware_parts (part_id);
create trigger t_upd before update on public.hardware_parts for each row execute function public.update_updated_at_column();

create or replace function public.guard_hardware_part() returns trigger language plpgsql security definer set search_path = public as $$
declare _parent uuid; _part uuid; _found boolean;
begin
  select organization_id into _parent from public.hardware where id = new.hardware_id and deleted_at is null;
  if not found or _parent is distinct from new.organization_id then raise exception 'The set must belong to your organisation'; end if;
  select organization_id, true into _part, _found from public.hardware where id = new.part_id and deleted_at is null;
  if _found is not true or (_part is not null and _part is distinct from new.organization_id) then raise exception 'The sub-article is not available to your organisation'; end if;
  if exists (select 1 from public.hardware_parts where hardware_id = new.part_id and part_id = new.hardware_id) then raise exception 'These two articles already contain each other'; end if;
  return new;
end $$;
revoke execute on function public.guard_hardware_part() from public, anon, authenticated;
create trigger t_guard before insert or update on public.hardware_parts for each row execute function public.guard_hardware_part();

update public.hardware set category = case sku
  when 'HW-HINGE' then 'hinge' when 'HW-RUNNER' then 'drawer' when 'HW-LEGS' then 'leg' when 'HW-HANGER' then 'hanger'
  when 'HW-LIFT' then 'flap' when 'HW-SUPPORT' then 'shelf' when 'HW-CAROUSEL' then 'interior' else category end
where organization_id is null and category = 'fitting';