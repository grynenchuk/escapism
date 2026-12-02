begin;
create or replace function public.esc_contest_edit_publication(p_id uuid,p_anchor uuid,p_original uuid[],p_selected uuid[],p_mode text) returns void language plpgsql security definer set search_path='' as $$
declare grp uuid; newgrp uuid; roundno int; actual uuid[]; original_ids uuid[]; chosen uuid[]; membership_changed boolean;
begin
 perform 1 from public.esc_community_contests c where c.id=p_id and c.owner_id=auth.uid() and c.workflow_stage<>'completed' for update;
 if not found or p_mode not in ('anonymous','named') then raise exception 'publication unavailable'; end if;
 select s.publication_group,s.round_no into grp,roundno from public.esc_contest_submissions s where s.id=p_anchor and s.contest_id=p_id and s.publication_mode<>'private';
 if not found then raise exception 'publication unavailable'; end if;
 select coalesce(array_agg(s.id order by s.id),'{}'::uuid[]) into actual from public.esc_contest_submissions s where s.contest_id=p_id and s.publication_mode<>'private' and ((grp is null and s.id=p_anchor) or (grp is not null and s.publication_group=grp));
 select coalesce(array_agg(x order by x),'{}'::uuid[]) into original_ids from unnest(coalesce(p_original,'{}'::uuid[])) x;
 select coalesce(array_agg(x order by x),'{}'::uuid[]) into chosen from unnest(coalesce(p_selected,'{}'::uuid[])) x;
 if actual<>original_ids or cardinality(chosen)>100 or cardinality(chosen)<>(select count(distinct x) from unnest(chosen) x) then raise exception 'publication changed'; end if;
 if (select count(*) from public.esc_contest_submissions s where s.contest_id=p_id and s.id=any(chosen) and s.round_no=roundno and (s.id=any(actual) or s.publication_mode='private'))<>cardinality(chosen) then raise exception 'invalid selection'; end if;
 membership_changed:=actual<>chosen;
 if membership_changed and grp is not null and exists(select 1 from public.esc_contest_match_winners w join public.esc_contest_submissions prior on prior.id=w.submission_id join public.esc_contest_submissions later on later.contest_id=prior.contest_id and later.author_id=prior.author_id and later.round_no=prior.round_no+1 join public.esc_community_contests c on c.id=prior.contest_id where w.group_id=grp and c.round_format='knockout') then raise exception 'advanced round locked'; end if;
 if membership_changed and grp is not null then delete from public.esc_contest_match_winners where group_id=grp and contest_id=p_id; end if;
 update public.esc_contest_submissions set publication_mode='private',publication_group=null where id=any(actual) and contest_id=p_id;
 newgrp:=case when cardinality(chosen)>1 then coalesce(grp,gen_random_uuid()) else null end;
 update public.esc_contest_submissions set publication_mode=p_mode,publication_group=newgrp where id=any(chosen) and contest_id=p_id;
end$$;
revoke all on function public.esc_contest_edit_publication(uuid,uuid,uuid[],uuid[],text) from public,anon;
grant execute on function public.esc_contest_edit_publication(uuid,uuid,uuid[],uuid[],text) to authenticated;
commit;
