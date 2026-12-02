begin;

alter table public.esc_contest_submissions
  add column if not exists duel_published_at timestamptz;

update public.esc_contest_submissions
set duel_published_at = updated_at
where publication_pair is not null
  and publication_group is not null
  and duel_published_at is null;

create table if not exists public.esc_contest_duel_votes (
  publication_group uuid not null,
  submission_id uuid not null references public.esc_contest_submissions(id) on delete cascade,
  voter_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (publication_group, voter_id)
);
alter table public.esc_contest_duel_votes enable row level security;
revoke all on public.esc_contest_duel_votes from public, anon, authenticated;

drop function if exists public.esc_contest_duels_list();
create function public.esc_contest_duels_list()
returns table(id uuid, contest_id uuid, contest_title text, pair_no integer,
  round_no integer, topic text, starts_at timestamptz, ends_at timestamptz,
  works jsonb, my_choice uuid, can_vote boolean)
language sql stable security definer set search_path = '' as $$
  with ranked as (
    select s.*, p.alias, p.is_public,
      row_number() over (partition by s.publication_group order by s.id) as entry_no
    from public.esc_contest_submissions s
    join public.esc_public_profiles p on p.user_id = s.author_id
    where auth.uid() is not null
      and s.publication_mode <> 'private'
      and s.publication_group is not null
      and s.publication_pair is not null
  )
  select r.publication_group, c.id, c.title, min(r.publication_pair),
    min(r.round_no), coalesce(nullif(min(r.topic_snapshot), ''), c.topic),
    max(r.duel_published_at), max(r.duel_published_at) + interval '24 hours',
    jsonb_agg(jsonb_build_object(
      'id', r.id, 'title', r.title, 'body', r.body,
      'author_id', case when r.publication_mode = 'named' and r.is_public then r.author_id else null end,
      'author_label', case when r.publication_mode = 'named' and r.is_public then r.alias else 'Учасник ' || r.entry_no::text end,
      'votes', (select count(*) from public.esc_contest_duel_votes v
        where v.publication_group = r.publication_group and v.submission_id = r.id)
    ) order by r.id),
    (select v.submission_id from public.esc_contest_duel_votes v
      where v.publication_group = r.publication_group and v.voter_id = auth.uid()),
    bool_and(r.author_id <> auth.uid())
  from ranked r
  join public.esc_community_contests c on c.id = r.contest_id
  group by r.publication_group, c.id, c.title, c.topic
  having count(*) = 2 and max(r.duel_published_at) > now() - interval '24 hours'
  order by max(r.duel_published_at) desc
  limit 200
$$;

create or replace function public.esc_contest_duel_vote(p_group uuid, p_submission uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare valid_pair boolean; current_choice uuid;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  perform 1 from public.esc_contest_submissions s
    where s.publication_group = p_group order by s.id for update;
  select count(*) = 2
      and bool_and(s.publication_mode <> 'private' and s.publication_pair is not null)
      and max(s.duel_published_at) > now() - interval '24 hours'
      and bool_and(s.author_id <> auth.uid())
      and bool_or(s.id = p_submission)
    into valid_pair
    from public.esc_contest_submissions s where s.publication_group = p_group;
  if not coalesce(valid_pair, false) then raise exception 'contest duel unavailable'; end if;
  select v.submission_id into current_choice from public.esc_contest_duel_votes v
    where v.publication_group = p_group and v.voter_id = auth.uid();
  if current_choice = p_submission then
    delete from public.esc_contest_duel_votes
      where publication_group = p_group and voter_id = auth.uid();
  else
    insert into public.esc_contest_duel_votes(publication_group, submission_id, voter_id)
      values (p_group, p_submission, auth.uid())
      on conflict (publication_group, voter_id)
      do update set submission_id = excluded.submission_id, created_at = now();
  end if;
end
$$;

-- Pair publication stamps a fresh 24-hour voting window.
create or replace function public.esc_contest_publish_pair(
  p_id uuid, p_ids uuid[], p_round integer, p_pair integer, p_mode text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  round_format text;
  match_left uuid;
  match_right uuid;
  selected_count integer;
  selected_author_count integer;
  selected_authors uuid[];
begin
  select c.round_format into round_format from public.esc_community_contests c
    where c.id = p_id and c.owner_id = auth.uid() and c.workflow_stage <> 'completed' for update;
  if not found or p_round is null or (p_pair is not null and p_pair not between 1 and 9999)
    or p_mode not in ('anonymous', 'named') then raise exception 'publication unavailable'; end if;
  if coalesce(cardinality(p_ids), 0) <> 2 then raise exception 'select exactly two works'; end if;
  select count(*), count(distinct s.author_id), array_agg(s.author_id order by s.author_id)
    into selected_count, selected_author_count, selected_authors
    from public.esc_contest_submissions s
    where s.id = any(p_ids) and s.contest_id = p_id and s.round_no = p_round and s.publication_mode = 'private';
  if selected_count <> 2 or selected_author_count <> 2 then
    raise exception 'select two unpublished works from different participants in the chosen round'; end if;
  if round_format = 'knockout' then
    if p_pair is null then raise exception 'a bracket match is required'; end if;
    select m.left_id, m.right_id into match_left, match_right from public.esc_knockout_matches m
      where m.contest_id = p_id and m.round_no = p_round and m.slot = p_pair for update;
    if not found or match_left is null or match_right is null then raise exception 'bracket match is not ready'; end if;
    if not (match_left = any(selected_authors)) or not (match_right = any(selected_authors)) then
      raise exception 'selected works do not belong to this bracket match'; end if;
  end if;
  if p_pair is not null and exists (
    select 1 from public.esc_contest_submissions s where s.contest_id = p_id
      and s.round_no = p_round and s.publication_mode <> 'private'
      and s.publication_pair = p_pair and not (s.id = any(p_ids))
  ) then raise exception 'pair number already used'; end if;
  perform public.esc_contest_publish_works(p_id, p_ids, p_mode);
  update public.esc_contest_submissions
    set publication_pair = p_pair,
        duel_published_at = case when p_pair is null then null else now() end
    where contest_id = p_id and id = any(p_ids);
end
$$;

-- Re-publication updates the voting window and invalidates old group links if membership changes.
create or replace function public.esc_contest_edit_publication(
  p_id uuid, p_anchor uuid, p_original uuid[], p_selected uuid[], p_mode text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  grp uuid; newgrp uuid; roundno integer; pairno integer;
  actual uuid[]; original_ids uuid[]; chosen uuid[]; membership_changed boolean;
begin
  perform 1 from public.esc_community_contests c
    where c.id = p_id and c.owner_id = auth.uid() and c.workflow_stage <> 'completed' for update;
  if not found or p_mode not in ('anonymous', 'named') then raise exception 'publication unavailable'; end if;
  select s.publication_group, s.round_no, s.publication_pair into grp, roundno, pairno
    from public.esc_contest_submissions s where s.id = p_anchor and s.contest_id = p_id and s.publication_mode <> 'private';
  if not found then raise exception 'publication unavailable'; end if;
  select coalesce(array_agg(s.id order by s.id), '{}'::uuid[]) into actual
    from public.esc_contest_submissions s where s.contest_id = p_id and s.publication_mode <> 'private'
      and ((grp is null and s.id = p_anchor) or (grp is not null and s.publication_group = grp));
  select coalesce(array_agg(x order by x), '{}'::uuid[]) into original_ids from unnest(coalesce(p_original, '{}'::uuid[])) x;
  select coalesce(array_agg(x order by x), '{}'::uuid[]) into chosen from unnest(coalesce(p_selected, '{}'::uuid[])) x;
  if actual <> original_ids or cardinality(chosen) > 100
    or cardinality(chosen) <> (select count(distinct x) from unnest(chosen) x) then raise exception 'publication changed'; end if;
  if (select count(*) from public.esc_contest_submissions s where s.contest_id = p_id and s.id = any(chosen)
      and s.round_no = roundno and (s.id = any(actual) or s.publication_mode = 'private')) <> cardinality(chosen) then
    raise exception 'invalid selection'; end if;
  membership_changed := actual <> chosen;
  if membership_changed and grp is not null and exists (
    select 1 from public.esc_contest_match_winners w
    join public.esc_contest_submissions prior on prior.id = w.submission_id
    join public.esc_contest_submissions later on later.contest_id = prior.contest_id
      and later.author_id = prior.author_id and later.round_no = prior.round_no + 1
    join public.esc_community_contests c on c.id = prior.contest_id
    where w.group_id = grp and c.round_format = 'knockout'
  ) then raise exception 'advanced round locked'; end if;
  if membership_changed and grp is not null then
    delete from public.esc_contest_match_winners where group_id = grp and contest_id = p_id;
  end if;
  update public.esc_contest_submissions set publication_mode = 'private', publication_group = null,
    publication_pair = null, duel_published_at = null where id = any(actual) and contest_id = p_id;
  newgrp := case when cardinality(chosen) > 1 then coalesce(grp, gen_random_uuid()) else null end;
  update public.esc_contest_submissions set publication_mode = p_mode, publication_group = newgrp,
    publication_pair = pairno,
    duel_published_at = case when pairno is not null and cardinality(chosen) = 2 then now() else null end
    where id = any(chosen) and contest_id = p_id;
end
$$;

revoke all on function public.esc_contest_duels_list(),
  public.esc_contest_duel_vote(uuid, uuid) from public, anon;
grant execute on function public.esc_contest_duels_list(),
  public.esc_contest_duel_vote(uuid, uuid) to authenticated;

commit;
