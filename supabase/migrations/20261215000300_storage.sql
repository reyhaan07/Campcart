-- Storage buckets and policies. Files live under "<user-id>/<file>" so ownership is checked
-- from the path. Clients upload directly with their own session; the backend then verifies the
-- object exists in storage.objects with owner = caller before linking it to a record.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-images',     'product-images',     true,  5242880, array['image/jpeg','image/png','image/webp']),
  ('avatars',            'avatars',            true,  2097152, array['image/jpeg','image/png','image/webp']),
  ('category-images',    'category-images',    true,  2097152, array['image/jpeg','image/png','image/webp']),
  ('seller-documents',   'seller-documents',   false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf']),
  ('complaint-evidence', 'complaint-evidence', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

-- Uploads: only into your own folder. Product images only for approved sellers;
-- category images only for admins.
create policy "upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "approved sellers upload product images" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text
              and public.has_role('seller'));

create policy "admins upload category images" on storage.objects for insert to authenticated
  with check (bucket_id = 'category-images' and public.has_role('admin'));

create policy "upload own seller documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'seller-documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "upload own complaint evidence" on storage.objects for insert to authenticated
  with check (bucket_id = 'complaint-evidence' and (storage.foldername(name))[1] = auth.uid()::text);

-- Private buckets: owner or admin can read (admin portal creates short-lived signed URLs).
create policy "read own or admin private files" on storage.objects for select to authenticated
  using (bucket_id in ('seller-documents', 'complaint-evidence')
         and ((storage.foldername(name))[1] = auth.uid()::text or public.has_role('admin')));

-- Owners may replace/delete their own files in their folder.
create policy "delete own files" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'product-images', 'seller-documents', 'complaint-evidence')
         and (storage.foldername(name))[1] = auth.uid()::text);

create policy "admins delete category images" on storage.objects for delete to authenticated
  using (bucket_id = 'category-images' and public.has_role('admin'));
