-- Account deletion removes the user's own contributions and user-owned spaces.
-- Ownership links use CASCADE so an account deletion cannot strand owned spaces.
alter table public.esc_community_contests drop constraint esc_community_contests_owner_id_fkey;
alter table public.esc_community_contests add constraint esc_community_contests_owner_id_fkey foreign key (owner_id) references public.esc_public_profiles(user_id) on delete cascade;

alter table public.esc_contest_entries drop constraint esc_contest_entries_user_id_fkey;
alter table public.esc_contest_entries add constraint esc_contest_entries_user_id_fkey foreign key (user_id) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_contest_judges drop constraint esc_contest_judges_judge_id_fkey;
alter table public.esc_contest_judges add constraint esc_contest_judges_judge_id_fkey foreign key (judge_id) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_contest_scorecards drop constraint esc_contest_scorecards_judge_id_fkey;
alter table public.esc_contest_scorecards add constraint esc_contest_scorecards_judge_id_fkey foreign key (judge_id) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_contest_scores drop constraint esc_contest_scores_judge_id_fkey;
alter table public.esc_contest_scores add constraint esc_contest_scores_judge_id_fkey foreign key (judge_id) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_contest_submissions drop constraint esc_contest_submissions_author_id_fkey;
alter table public.esc_contest_submissions add constraint esc_contest_submissions_author_id_fkey foreign key (author_id) references public.esc_public_profiles(user_id) on delete cascade;

alter table public.esc_duel_vote_credits drop constraint esc_duel_vote_credits_choice_fkey;
alter table public.esc_duel_vote_credits add constraint esc_duel_vote_credits_choice_fkey foreign key (choice) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_duel_votes drop constraint esc_duel_votes_choice_fkey;
alter table public.esc_duel_votes add constraint esc_duel_votes_choice_fkey foreign key (choice) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_duel_votes drop constraint esc_duel_votes_voter_fkey;
alter table public.esc_duel_votes add constraint esc_duel_votes_voter_fkey foreign key (voter) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_duels drop constraint esc_duels_challenger_fkey;
alter table public.esc_duels add constraint esc_duels_challenger_fkey foreign key (challenger) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_duels drop constraint esc_duels_opponent_fkey;
alter table public.esc_duels add constraint esc_duels_opponent_fkey foreign key (opponent) references public.esc_public_profiles(user_id) on delete cascade;

alter table public.esc_lit_group_events drop constraint esc_lit_group_events_creator_id_fkey;
alter table public.esc_lit_group_events add constraint esc_lit_group_events_creator_id_fkey foreign key (creator_id) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_lit_group_posts drop constraint esc_lit_group_posts_author_id_fkey;
alter table public.esc_lit_group_posts add constraint esc_lit_group_posts_author_id_fkey foreign key (author_id) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_literary_communities drop constraint esc_literary_communities_owner_id_fkey;
alter table public.esc_literary_communities add constraint esc_literary_communities_owner_id_fkey foreign key (owner_id) references public.esc_public_profiles(user_id) on delete cascade;
alter table public.esc_public_events drop constraint esc_public_events_creator_id_fkey;
alter table public.esc_public_events add constraint esc_public_events_creator_id_fkey foreign key (creator_id) references public.esc_public_profiles(user_id) on delete cascade;

-- Internal financial and security audit records tied to the deleting account go too.
alter table public.esc_admin_spark_audit drop constraint esc_admin_spark_audit_admin_id_fkey;
alter table public.esc_admin_spark_audit add constraint esc_admin_spark_audit_admin_id_fkey foreign key (admin_id) references auth.users(id) on delete cascade;
alter table public.esc_admin_spark_audit drop constraint esc_admin_spark_audit_user_id_fkey;
alter table public.esc_admin_spark_audit add constraint esc_admin_spark_audit_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.esc_spark_contest_funds drop constraint esc_spark_contest_funds_organizer_fkey;
alter table public.esc_spark_contest_funds add constraint esc_spark_contest_funds_organizer_fkey foreign key (organizer) references auth.users(id) on delete cascade;
alter table public.esc_spark_contest_funds drop constraint esc_spark_contest_funds_winner_fkey;
alter table public.esc_spark_contest_funds add constraint esc_spark_contest_funds_winner_fkey foreign key (winner) references auth.users(id) on delete cascade;
alter table public.esc_spark_contest_payments drop constraint esc_spark_contest_payments_user_id_fkey;
alter table public.esc_spark_contest_payments add constraint esc_spark_contest_payments_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
