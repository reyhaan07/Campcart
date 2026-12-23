-- Account deletion (Privacy Policy, "Delete your account" page): an admin removes a person's account on request.
-- Their personal data is deleted or anonymised; order, payment, settlement and complaint records stay for
-- accounts and disputes, with their name and contact details removed. Not destructive: adds one nullable column.
alter table public.profiles add column if not exists deleted_at timestamptz;

-- True when the account owning this storage folder (first path segment = user id) has been deleted.
-- Used by the storage policy that lets admins remove those files.
create or replace function private.is_deleted_account(folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id::text = folder and p.deleted_at is not null)
$$;
revoke all on function private.is_deleted_account(text) from public;
grant execute on function private.is_deleted_account(text) to authenticated, service_role;
