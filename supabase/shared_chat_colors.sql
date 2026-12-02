-- Persist each shared-chat message's author's selected bubble color.
begin;
alter table public.esc_shared_chat add column if not exists message_color text not null default 'burgundy';
grant insert (message_color) on public.esc_shared_chat to authenticated;
alter table public.esc_shared_chat drop constraint if exists esc_shared_chat_message_color_check;
alter table public.esc_shared_chat add constraint esc_shared_chat_message_color_check check(message_color in ('burgundy','olive','blue','violet','amber'));
commit;
