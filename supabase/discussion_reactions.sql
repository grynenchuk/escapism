begin;

create table public.esc_chat_reactions (
 message_id uuid not null references public.esc_shared_chat(id) on delete cascade,
 voter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 liked boolean not null default true check (liked),
 primary key (message_id,voter_id)
);
create index esc_chat_reactions_voter on public.esc_chat_reactions(voter_id);
alter table public.esc_chat_reactions enable row level security;
revoke all on public.esc_chat_reactions from public,anon,authenticated;
grant select,delete on public.esc_chat_reactions to authenticated;
grant insert (message_id) on public.esc_chat_reactions to authenticated;

create policy own_select on public.esc_chat_reactions for select to authenticated using (voter_id=(select auth.uid()));
create policy own_insert on public.esc_chat_reactions for insert to authenticated with check (voter_id=(select auth.uid()));
create policy own_delete on public.esc_chat_reactions for delete to authenticated using (voter_id=(select auth.uid()));

-- Share aggregates, while individual reactions remain visible only to their owner.
create function esc_discussion_private.chat_reactions_stats(p_ids uuid[])
returns table(id uuid,score bigint,my_vote integer)
language sql stable security definer set search_path='' as $$
 select message_id,count(*),coalesce(max(1) filter (where voter_id=auth.uid()),0)
 from public.esc_chat_reactions
 where message_id=any(p_ids[1:100])
 group by message_id
$$;
create function public.esc_chat_reactions_stats(p_ids uuid[])
returns table(id uuid,score bigint,my_vote integer)
language sql stable security invoker set search_path='' as $$
 select * from esc_discussion_private.chat_reactions_stats(p_ids)
$$;
create function public.esc_chat_reactions_set(p_id uuid,p_value integer)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or p_value is null or p_value not in (0,1) then
  raise exception 'Invalid reaction';
 end if;
 if p_value=0 then
  delete from public.esc_chat_reactions where message_id=p_id and voter_id=auth.uid();
 else
  insert into public.esc_chat_reactions (message_id) values (p_id)
  on conflict (message_id,voter_id) do nothing;
 end if;
end
$$;
revoke all on function esc_discussion_private.chat_reactions_stats(uuid[]),public.esc_chat_reactions_stats(uuid[]),public.esc_chat_reactions_set(uuid,integer) from public,anon,authenticated;
grant execute on function esc_discussion_private.chat_reactions_stats(uuid[]),public.esc_chat_reactions_stats(uuid[]) to anon,authenticated;
grant execute on function public.esc_chat_reactions_set(uuid,integer) to authenticated;

create table public.esc_forum_reply_votes (
 reply_id uuid not null references public.esc_forum_replies(id) on delete cascade,
 voter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 value smallint not null check (value in (-1,1)),
 primary key (reply_id,voter_id)
);
create index esc_forum_reply_votes_voter on public.esc_forum_reply_votes(voter_id);
alter table public.esc_forum_reply_votes enable row level security;
revoke all on public.esc_forum_reply_votes from public,anon,authenticated;
grant select,delete on public.esc_forum_reply_votes to authenticated;
grant insert (reply_id,value) on public.esc_forum_reply_votes to authenticated;
grant update (value) on public.esc_forum_reply_votes to authenticated;
create policy own_select on public.esc_forum_reply_votes for select to authenticated using (voter_id=(select auth.uid()));
create policy own_insert on public.esc_forum_reply_votes for insert to authenticated with check (voter_id=(select auth.uid()));
create policy own_delete on public.esc_forum_reply_votes for delete to authenticated using (voter_id=(select auth.uid()));
create policy own_update on public.esc_forum_reply_votes for update to authenticated using (voter_id=(select auth.uid())) with check (voter_id=(select auth.uid()));
-- Share aggregates, while individual reactions remain visible only to their owner.
create function esc_discussion_private.forum_reply_votes_stats(p_ids uuid[])
returns table(id uuid,score bigint,my_vote integer)
language sql stable security definer set search_path='' as $$
 select reply_id,sum(value),coalesce(max(value::integer) filter (where voter_id=auth.uid()),0)
 from public.esc_forum_reply_votes
 where reply_id=any(p_ids[1:100])
 group by reply_id
$$;
create function public.esc_forum_reply_votes_stats(p_ids uuid[])
returns table(id uuid,score bigint,my_vote integer)
language sql stable security invoker set search_path='' as $$
 select * from esc_discussion_private.forum_reply_votes_stats(p_ids)
$$;
create function public.esc_forum_reply_votes_set(p_id uuid,p_value integer)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or p_value is null or p_value not in (-1,0,1) then
  raise exception 'Invalid reaction';
 end if;
 if p_value=0 then
  delete from public.esc_forum_reply_votes where reply_id=p_id and voter_id=auth.uid();
 else
  insert into public.esc_forum_reply_votes (reply_id,value) values (p_id,p_value)
  on conflict (reply_id,voter_id) do update set value=excluded.value;
 end if;
end
$$;
revoke all on function esc_discussion_private.forum_reply_votes_stats(uuid[]),public.esc_forum_reply_votes_stats(uuid[]),public.esc_forum_reply_votes_set(uuid,integer) from public,anon,authenticated;
grant execute on function esc_discussion_private.forum_reply_votes_stats(uuid[]),public.esc_forum_reply_votes_stats(uuid[]) to anon,authenticated;
grant execute on function public.esc_forum_reply_votes_set(uuid,integer) to authenticated;
commit;
