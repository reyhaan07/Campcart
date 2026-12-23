-- Phone push notifications: every in-app notification (the bell) is also sent to the user's phones by the
-- API's push sender, which marks each one here once handled. Not destructive.
alter table public.notifications add column if not exists push_sent_at timestamptz;
-- Notifications from before push existed are never pushed.
update public.notifications set push_sent_at = created_at where push_sent_at is null;
create index if not exists notifications_push_pending_idx on public.notifications (created_at) where push_sent_at is null;
