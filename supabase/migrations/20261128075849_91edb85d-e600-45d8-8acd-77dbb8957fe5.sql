CREATE FUNCTION public.audit_project_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.projects; action_name text;
BEGIN
IF TG_OP='DELETE' THEN p:=OLD; action_name:='project.deleted';
ELSIF TG_OP='INSERT' THEN p:=NEW; action_name:='project.created';
ELSE p:=NEW; action_name:=CASE WHEN NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN 'project.archived' WHEN NEW.version IS DISTINCT FROM OLD.version THEN 'project.plan_saved' ELSE 'project.updated' END;
END IF;
PERFORM public.write_audit(p.organization_id,action_name,'projects',p.id,jsonb_build_object('version',p.version,'status',p.status));
RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
REVOKE ALL ON FUNCTION public.audit_project_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER projects_audit AFTER INSERT OR UPDATE OR DELETE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.audit_project_change();