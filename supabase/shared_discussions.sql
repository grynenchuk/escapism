begin;

create schema if not exists esc_discussion_private;
revoke all on schema esc_discussion_private from public;
grant usage on schema esc_discussion_private to anon, authenticated;

create function esc_discussion_private.author_label() returns text
language sql stable set search_path = '' as $$
  select coalesce(
    (select left(coalesce(nullif(btrim(p.alias), ''), nullif(btrim(p.name), '')), 80)
       from public.esc_public_profiles p where p.user_id = auth.uid() and p.is_public),
    'Учасник ' || left(md5(auth.uid()::text), 8)
  )
$$;
revoke all on function esc_discussion_private.author_label() from public;
grant execute on function esc_discussion_private.author_label() to authenticated;

create table public.esc_forum_topics (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_label text not null default esc_discussion_private.author_label(),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 6000),
  category text not null check (category in ('general','writing','reading','feedback','ideas')),
  created_at timestamptz not null default now()
);

create table public.esc_forum_replies (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.esc_forum_topics(id) on delete cascade,
  parent_id uuid,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_label text not null default esc_discussion_private.author_label(),
  body text not null check (char_length(btrim(body)) between 1 and 3000),
  created_at timestamptz not null default now(),
  unique (topic_id,id),
  foreign key (topic_id,parent_id) references public.esc_forum_replies(topic_id,id) on delete cascade
);

create table public.esc_forum_votes (
  topic_id uuid not null references public.esc_forum_topics(id) on delete cascade,
  voter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  value smallint not null check (value in (-1,1)),
  primary key(topic_id,voter_id)
);

create table public.esc_shared_chat (
  id uuid primary key default gen_random_uuid(),
  reply_to uuid references public.esc_shared_chat(id) on delete set null,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_label text not null default esc_discussion_private.author_label(),
  body text not null check (char_length(btrim(body)) between 1 and 1500),
  created_at timestamptz not null default now()
);

create index esc_forum_topics_recent on public.esc_forum_topics (created_at desc,id desc);
create index esc_forum_topics_category_recent on public.esc_forum_topics (category,created_at desc,id desc);
create index esc_forum_replies_thread on public.esc_forum_replies (topic_id,created_at,id);
create index esc_forum_replies_parent on public.esc_forum_replies (topic_id,parent_id);
create index esc_shared_chat_recent on public.esc_shared_chat (created_at desc,id desc);
create index esc_shared_chat_parent on public.esc_shared_chat (reply_to);
create index esc_forum_topics_author on public.esc_forum_topics (author_id);
create index esc_forum_replies_author on public.esc_forum_replies (author_id);
create index esc_forum_votes_voter on public.esc_forum_votes (voter_id);
create index esc_shared_chat_author on public.esc_shared_chat (author_id);

alter table public.esc_forum_topics enable row level security;
alter table public.esc_forum_replies enable row level security;
alter table public.esc_forum_votes enable row level security;
alter table public.esc_shared_chat enable row level security;

revoke all on public.esc_forum_topics, public.esc_forum_replies, public.esc_forum_votes, public.esc_shared_chat from public, anon, authenticated;
grant select on public.esc_forum_topics, public.esc_forum_replies, public.esc_shared_chat to anon, authenticated;
grant insert (title,body,category) on public.esc_forum_topics to authenticated;
grant insert (topic_id,parent_id,body) on public.esc_forum_replies to authenticated;
grant insert (reply_to,body) on public.esc_shared_chat to authenticated;
grant select, delete on public.esc_forum_votes to authenticated;
grant insert (topic_id,value), update (value) on public.esc_forum_votes to authenticated;

create policy forum_topics_read on public.esc_forum_topics for select to anon,authenticated using (true);
create policy forum_replies_read on public.esc_forum_replies for select to anon,authenticated using (true);
create policy shared_chat_read on public.esc_shared_chat for select to anon,authenticated using (true);
create policy forum_topics_write on public.esc_forum_topics for insert to authenticated with check (author_id=(select auth.uid()));
create policy forum_replies_write on public.esc_forum_replies for insert to authenticated with check (author_id=(select auth.uid()));
create policy shared_chat_write on public.esc_shared_chat for insert to authenticated with check (author_id=(select auth.uid()));
create policy forum_votes_read on public.esc_forum_votes for select to authenticated using (voter_id=(select auth.uid()));
create policy forum_votes_write on public.esc_forum_votes for insert to authenticated with check (voter_id=(select auth.uid()));
create policy forum_votes_update on public.esc_forum_votes for update to authenticated using (voter_id=(select auth.uid())) with check (voter_id=(select auth.uid()));
create policy forum_votes_delete on public.esc_forum_votes for delete to authenticated using (voter_id=(select auth.uid()));

-- Return aggregate scores and the caller's vote without revealing other voters.
create function esc_discussion_private.forum_topics(p_sort text,p_category text,p_offset integer)
returns table(id uuid,title text,body text,category text,author_label text,created_at timestamptz,score bigint,replies bigint,my_vote integer)
language sql stable security definer set search_path = '' as $$
  select t.id,t.title,t.body,t.category,t.author_label,t.created_at,v.score,
    (select count(*) from public.esc_forum_replies r where r.topic_id=t.id),
    v.my_vote
  from public.esc_forum_topics t
  cross join lateral (
    select coalesce(sum(value),0) score,
      coalesce(max(value) filter (where voter_id=auth.uid()),0)::integer my_vote
    from public.esc_forum_votes where topic_id=t.id
  ) v
  where p_category is null or t.category=p_category
  order by case when p_sort='popular' then v.score end desc,t.created_at desc,t.id desc
  limit 25 offset least(greatest(coalesce(p_offset,0),0),10000)
$$;

create function public.esc_forum_list(p_sort text,p_category text,p_offset integer)
returns table(id uuid,title text,body text,category text,author_label text,created_at timestamptz,score bigint,replies bigint,my_vote integer)
language sql stable security invoker set search_path = '' as $$
  select * from esc_discussion_private.forum_topics(p_sort,p_category,p_offset)
$$;

-- Idempotent desired vote, so a retry does not toggle the previous result.
create function public.esc_forum_set_vote(p_topic uuid,p_value integer)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or p_value is null or p_value not in (-1,0,1) then
    raise exception 'Invalid vote';
  end if;
  if p_value=0 then
    delete from public.esc_forum_votes where topic_id=p_topic and voter_id=auth.uid();
  else
    insert into public.esc_forum_votes(topic_id,value) values(p_topic,p_value)
    on conflict(topic_id,voter_id) do update set value=excluded.value;
  end if;
end
$$;
revoke all on function esc_discussion_private.forum_topics(text,text,integer), public.esc_forum_list(text,text,integer), public.esc_forum_set_vote(uuid,integer) from public,anon,authenticated;
grant execute on function esc_discussion_private.forum_topics(text,text,integer),public.esc_forum_list(text,text,integer) to anon,authenticated;
grant execute on function public.esc_forum_set_vote(uuid,integer) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.esc_shared_chat;
  end if;
end
$$;
commit;
