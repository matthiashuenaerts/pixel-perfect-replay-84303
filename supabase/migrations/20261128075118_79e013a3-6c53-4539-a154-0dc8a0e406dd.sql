REVOKE ALL ON FUNCTION public.add_project_permissions() FROM PUBLIC,anon,authenticated;
DROP POLICY clients_write ON public.clients;
CREATE POLICY clients_insert ON public.clients FOR INSERT TO authenticated WITH CHECK(public.has_permission(organization_id,'projects.manage'));
CREATE POLICY clients_update ON public.clients FOR UPDATE TO authenticated USING(public.has_permission(organization_id,'projects.manage')) WITH CHECK(public.has_permission(organization_id,'projects.manage'));
CREATE POLICY clients_delete ON public.clients FOR DELETE TO authenticated USING(public.has_permission(organization_id,'projects.manage'));