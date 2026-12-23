-- Admins may remove the files of a deleted account (profile photo, product photos, college ID), and only those.
-- Payment screenshots and complaint photos are kept: they are part of the payment and complaint records.
create policy "admins delete deleted accounts' files" on storage.objects for delete to authenticated
  using (bucket_id in ('avatars', 'product-images', 'seller-documents')
         and private.has_role('admin')
         and private.is_deleted_account((storage.foldername(name))[1]));
