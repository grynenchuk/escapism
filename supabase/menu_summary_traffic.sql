-- Small menu counters: only totals are returned, not messages, images or poems.
create or replace function public.esc_menu_summary() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'contests',(select count(*) from public.esc_contest_search_v2(null,null,null,null,null,'newest',true)),
 'duels',(select count(*) from public.esc_duels_list() d where auth.uid() in (d.challenger,d.opponent) and d.status='active' and d.ends_at>now()),
 'direct_unread',(select count(*) from public.esc_visible_messages(null,null,500) m where m.recipient=auth.uid() and m.read_at is null),
 'group_unread',(select coalesce(sum(g.unread),0) from public.esc_group_chat_list_v2() g)
 ) where auth.uid() is not null
$$;
revoke all on function public.esc_menu_summary() from public,anon;
grant execute on function public.esc_menu_summary() to authenticated;
