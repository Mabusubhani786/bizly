-- Apply only to the dedicated Supabase Realtime project.
-- Disable public channel access in the project's Realtime settings.
drop policy if exists bizly_receipt_broadcast_read on realtime.messages;
create policy bizly_receipt_broadcast_read
on realtime.messages
for select
to authenticated
using (
  extension = 'broadcast'
  and (select auth.jwt() -> 'bizly_topics') ? (select realtime.topic())
);
