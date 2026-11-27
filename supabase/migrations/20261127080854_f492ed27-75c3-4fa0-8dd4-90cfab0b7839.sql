create policy "library read" on storage.objects for select to authenticated
  using (bucket_id = 'library' and public.is_org_member(((storage.foldername(name))[1])::uuid));
create policy "library insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'library' and public.has_permission(((storage.foldername(name))[1])::uuid, 'library.manage'));
create policy "library update" on storage.objects for update to authenticated
  using (bucket_id = 'library' and public.has_permission(((storage.foldername(name))[1])::uuid, 'library.manage'));
create policy "library delete" on storage.objects for delete to authenticated
  using (bucket_id = 'library' and public.has_permission(((storage.foldername(name))[1])::uuid, 'library.manage'));