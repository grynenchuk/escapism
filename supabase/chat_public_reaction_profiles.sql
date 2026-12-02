begin;

create function esc_discussion_private.chat_reaction_profiles(p_id uuid,p_offset integer)
returns table(alias text,photo text)
language sql stable security definer set search_path='' as $$
 select p.alias::text,p.photo::text
 from public.esc_chat_reactions r
 join public.esc_public_profiles p on p.user_id=r.voter_id
 where r.message_id=p_id and p.is_public and auth.uid() is not null
 order by r.voter_id
 limit 30 offset greatest(coalesce(p_offset,0),0)
$$;

create function public.esc_chat_reaction_profiles(p_id uuid,p_offset integer)
returns table(alias text,photo text)
language sql stable security invoker set search_path='' as $$
 select * from esc_discussion_private.chat_reaction_profiles(p_id,p_offset)
$$;

revoke all on function esc_discussion_private.chat_reaction_profiles(uuid,integer),public.esc_chat_reaction_profiles(uuid,integer) from public,anon,authenticated;
grant execute on function esc_discussion_private.chat_reaction_profiles(uuid,integer),public.esc_chat_reaction_profiles(uuid,integer) to authenticated;
commit;
