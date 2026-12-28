create type public.app_role as enum ('owner','admin','designer','sales','production','viewer');

create or replace function public.update_updated_at_column() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  country text not null default 'BE',
  currency text not null default 'EUR',
  units text not null default 'metric',
  default_language text not null default 'nl' check (default_language in ('en','nl','fr')),
  document_language text not null default 'nl' check (document_language in ('en','nl','fr')),
  vat_standard_rate numeric(6,4) not null default 21,
  vat_reduced_rate numeric(6,4) not null default 6,
  rounding_mode text not null default 'per_line' check (rounding_mode in ('per_line','per_total')),
  logo_path text,
  created_by uuid not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_path text,
  locale text not null default 'en' check (locale in ('en','nl','fr')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  role public.app_role not null,
  token_hash text not null unique,
  invited_by uuid not null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.permission_matrix (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role public.app_role not null,
  permission text not null,
  allowed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, role, permission)
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  actor_id uuid,
  action text not null,
  entity text,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.contact_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 255 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  company text check (char_length(company) <= 160),
  message text not null check (char_length(message) between 5 and 4000),
  notified_at timestamptz,
  created_at timestamptz not null default now()
);

grant select, update on public.organizations to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.memberships, public.user_roles to authenticated;
grant select on public.invitations to authenticated;
grant select, update on public.permission_matrix to authenticated;
grant select on public.audit_log to authenticated;
grant insert on public.contact_submissions to anon, authenticated;
grant all on public.organizations, public.profiles, public.memberships, public.user_roles, public.invitations, public.permission_matrix, public.audit_log, public.contact_submissions to service_role;

create index on public.memberships (user_id);
create index on public.memberships (organization_id);
create index on public.user_roles (user_id);
create index on public.user_roles (organization_id);
create index on public.invitations (organization_id);
create index on public.invitations (lower(email));
create index on public.permission_matrix (organization_id);
create index on public.audit_log (organization_id, created_at desc);
create index on public.contact_submissions (lower(email), created_at desc);
create index on public.organizations (created_by);

create trigger t_org_upd before update on public.organizations for each row execute function public.update_updated_at_column();
create trigger t_prof_upd before update on public.profiles for each row execute function public.update_updated_at_column();
create trigger t_mem_upd before update on public.memberships for each row execute function public.update_updated_at_column();
create trigger t_inv_upd before update on public.invitations for each row execute function public.update_updated_at_column();
create trigger t_pm_upd before update on public.permission_matrix for each row execute function public.update_updated_at_column();

-- helpers
create or replace function public.is_org_member(_org uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m join public.organizations o on o.id = m.organization_id
    where m.organization_id = _org and m.user_id = auth.uid() and o.deleted_at is null)
$$;
create or replace function public.org_role(_org uuid) returns public.app_role language sql stable security definer set search_path = public as $$
  select role from public.user_roles where organization_id = _org and user_id = auth.uid()
$$;
create or replace function public.has_permission(_org uuid, _perm text) returns boolean language sql stable security definer set search_path = public as $$
  select public.is_org_member(_org) and (
    public.org_role(_org) = 'owner' or exists (
      select 1 from public.permission_matrix p where p.organization_id = _org and p.permission = _perm
        and p.role = public.org_role(_org) and p.allowed))
$$;
create or replace function public.shares_org_with(_user uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships a join public.memberships b on a.organization_id = b.organization_id
    where a.user_id = auth.uid() and b.user_id = _user)
$$;
create or replace function public.write_audit(_org uuid, _action text, _entity text, _entity_id uuid, _details jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.audit_log (organization_id, actor_id, action, entity, entity_id, details) values (_org, auth.uid(), _action, _entity, _entity_id, coalesce(_details,'{}'::jsonb))
$$;
revoke execute on function public.write_audit(uuid,text,text,uuid,jsonb) from public, anon, authenticated;

-- profile on signup
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, nullif(new.raw_user_meta_data->>'full_name','')) on conflict (id) do nothing;
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
insert into public.profiles (id) select id from auth.users on conflict do nothing;

-- create organization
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
    else false end
  from unnest(array['admin','designer','sales','production','viewer']::public.app_role[]) as r(role)
  cross join unnest(array['organization.manage','members.manage','costs.view','audit.view']) as p(perm);
  perform public.write_audit(_org, 'organization.created', 'organization', _org, jsonb_build_object('name', _name));
  return _org;
end; $$;

-- invitations
create or replace function public.create_invitation(_org uuid, _email text, _role public.app_role) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare _token text;
begin
  if not public.has_permission(_org, 'members.manage') then raise exception 'Not allowed'; end if;
  if _role = 'owner' and public.org_role(_org) <> 'owner' then raise exception 'Only owners can invite owners'; end if;
  if _email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Invalid email'; end if;
  _token := encode(extensions.gen_random_bytes(32), 'hex');
  update public.invitations set revoked_at = now() where organization_id = _org and lower(email) = lower(_email) and accepted_at is null and revoked_at is null;
  insert into public.invitations (organization_id, email, role, token_hash, invited_by)
    values (_org, lower(trim(_email)), _role, encode(extensions.digest(_token, 'sha256'), 'hex'), auth.uid());
  perform public.write_audit(_org, 'invitation.created', 'invitation', null, jsonb_build_object('email', lower(_email), 'role', _role));
  return _token;
end; $$;

create or replace function public.revoke_invitation(_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare _org uuid;
begin
  select organization_id into _org from public.invitations where id = _id;
  if _org is null or not public.has_permission(_org, 'members.manage') then raise exception 'Not allowed'; end if;
  update public.invitations set revoked_at = now() where id = _id and accepted_at is null;
  perform public.write_audit(_org, 'invitation.revoked', 'invitation', _id, '{}');
end; $$;

create or replace function public.accept_invitation(_token text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare _inv public.invitations; _email text; _confirmed timestamptz;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select email, email_confirmed_at into _email, _confirmed from auth.users where id = auth.uid();
  select * into _inv from public.invitations where token_hash = encode(extensions.digest(_token, 'sha256'), 'hex');
  if _inv.id is null or _inv.accepted_at is not null or _inv.revoked_at is not null or _inv.expires_at < now() then raise exception 'Invitation is invalid or expired'; end if;
  if _confirmed is null or lower(_email) <> lower(_inv.email) then raise exception 'This invitation belongs to a different email address'; end if;
  insert into public.profiles (id) values (auth.uid()) on conflict do nothing;
  insert into public.memberships (organization_id, user_id) values (_inv.organization_id, auth.uid()) on conflict do nothing;
  insert into public.user_roles (organization_id, user_id, role) values (_inv.organization_id, auth.uid(), _inv.role) on conflict (organization_id, user_id) do nothing;
  update public.invitations set accepted_at = now() where id = _inv.id;
  perform public.write_audit(_inv.organization_id, 'invitation.accepted', 'invitation', _inv.id, jsonb_build_object('role', _inv.role));
  return _inv.organization_id;
end; $$;

-- role management
create or replace function public.set_member_role(_org uuid, _user uuid, _role public.app_role) returns void
language plpgsql security definer set search_path = public as $$
declare _current public.app_role; _mine public.app_role := public.org_role(_org);
begin
  if not public.has_permission(_org, 'members.manage') then raise exception 'Not allowed'; end if;
  if _user = auth.uid() then raise exception 'You cannot change your own role'; end if;
  select role into _current from public.user_roles where organization_id = _org and user_id = _user;
  if _current is null then raise exception 'Not a member'; end if;
  if (_current = 'owner' or _role = 'owner') and _mine <> 'owner' then raise exception 'Only owners can grant or change owner roles'; end if;
  update public.user_roles set role = _role where organization_id = _org and user_id = _user;
  perform public.write_audit(_org, 'member.role_changed', 'user', _user, jsonb_build_object('from', _current, 'to', _role));
end; $$;

create or replace function public.remove_member(_org uuid, _user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _current public.app_role;
begin
  select role into _current from public.user_roles where organization_id = _org and user_id = _user;
  if _user = auth.uid() then
    if _current = 'owner' and (select count(*) from public.user_roles where organization_id = _org and role = 'owner') < 2 then raise exception 'The last owner cannot leave'; end if;
  else
    if not public.has_permission(_org, 'members.manage') then raise exception 'Not allowed'; end if;
    if _current = 'owner' and public.org_role(_org) <> 'owner' then raise exception 'Only owners can remove owners'; end if;
  end if;
  delete from public.user_roles where organization_id = _org and user_id = _user;
  delete from public.memberships where organization_id = _org and user_id = _user;
  perform public.write_audit(_org, 'member.removed', 'user', _user, '{}');
end; $$;

-- audit sensitive updates
create or replace function public.audit_permission_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.allowed is distinct from old.allowed then
    perform public.write_audit(new.organization_id, 'permission.changed', 'permission_matrix', new.id, jsonb_build_object('role', new.role, 'permission', new.permission, 'allowed', new.allowed));
  end if; return new;
end; $$;
create trigger t_pm_audit after update on public.permission_matrix for each row execute function public.audit_permission_change();

create or replace function public.guard_permission_update() returns trigger language plpgsql set search_path = public as $$
begin
  if new.organization_id <> old.organization_id or new.role <> old.role or new.permission <> old.permission then raise exception 'Only the allowed flag can change'; end if;
  return new;
end; $$;
create trigger t_pm_guard before update on public.permission_matrix for each row execute function public.guard_permission_update();

create or replace function public.guard_org_update() returns trigger language plpgsql set search_path = public as $$
begin
  if new.created_by <> old.created_by then raise exception 'created_by is immutable'; end if;
  if new.deleted_at is distinct from old.deleted_at and public.org_role(old.id) <> 'owner' then raise exception 'Only owners can delete'; end if;
  return new;
end; $$;
create trigger t_org_guard before update on public.organizations for each row execute function public.guard_org_update();

create or replace function public.contact_rate_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.contact_submissions where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 3
     or (select count(*) from public.contact_submissions where created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Too many messages, please try again later';
  end if;
  new.notified_at := null; new.created_at := now();
  return new;
end; $$;
create trigger t_contact_rl before insert on public.contact_submissions for each row execute function public.contact_rate_limit();

revoke execute on function public.create_organization(text,text), public.create_invitation(uuid,text,public.app_role), public.revoke_invitation(uuid), public.accept_invitation(text), public.set_member_role(uuid,uuid,public.app_role), public.remove_member(uuid,uuid) from public, anon;
grant execute on function public.create_organization(text,text), public.create_invitation(uuid,text,public.app_role), public.revoke_invitation(uuid), public.accept_invitation(text), public.set_member_role(uuid,uuid,public.app_role), public.remove_member(uuid,uuid), public.is_org_member(uuid), public.org_role(uuid), public.has_permission(uuid,text) to authenticated;

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.user_roles enable row level security;
alter table public.invitations enable row level security;
alter table public.permission_matrix enable row level security;
alter table public.audit_log enable row level security;
alter table public.contact_submissions enable row level security;

create policy "Members view organization" on public.organizations for select to authenticated using (public.is_org_member(id));
create policy "Managers update organization" on public.organizations for update to authenticated using (public.has_permission(id, 'organization.manage')) with check (public.has_permission(id, 'organization.manage'));
create policy "View own or teammate profiles" on public.profiles for select to authenticated using (id = auth.uid() or public.shares_org_with(id));
create policy "Insert own profile" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "Update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "Members view memberships" on public.memberships for select to authenticated using (public.is_org_member(organization_id));
create policy "Members view roles" on public.user_roles for select to authenticated using (public.is_org_member(organization_id));
create policy "Managers view invitations" on public.invitations for select to authenticated using (public.has_permission(organization_id, 'members.manage'));
create policy "Members view permissions" on public.permission_matrix for select to authenticated using (public.is_org_member(organization_id));
create policy "Owners and admins edit permissions" on public.permission_matrix for update to authenticated
  using (public.org_role(organization_id) in ('owner','admin') and role <> 'admin' or public.org_role(organization_id) = 'owner')
  with check (public.org_role(organization_id) in ('owner','admin') and role <> 'admin' or public.org_role(organization_id) = 'owner');
create policy "Auditors view audit log" on public.audit_log for select to authenticated using (organization_id is not null and public.has_permission(organization_id, 'audit.view'));
create policy "Anyone can send a contact message" on public.contact_submissions for insert to anon, authenticated with check (notified_at is null);