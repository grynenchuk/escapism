-- Include writing-related earnings lifetime total in a user's private progress response.
create or replace function public.esc_writing_progress()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid:=auth.uid(); today date:=(now() at time zone 'Europe/Kyiv')::date; goal integer; chars integer; earned integer; streak integer; month_total bigint; writing_total bigint;
begin
  if u is null then raise exception 'sign in required'; end if;
  select coalesce((select daily_goal from public.esc_writing_goals where user_id=u),500) into goal;
  select coalesce(chars_added,0),coalesce(sparks_awarded,0) into chars,earned from public.esc_writing_activity_days where author_id=u and activity_date=today;
  chars:=coalesce(chars,0); earned:=coalesce(earned,0);
  with days as (select activity_date,row_number() over(order by activity_date desc) rn from public.esc_writing_activity_days where author_id=u and chars_added>0 and activity_date<=today)
  select count(*) into streak from days where activity_date=today-(rn::integer-1);
  select coalesce(sum(chars_added),0) into month_total from public.esc_writing_activity_days where activity_date>=date_trunc('month',today)::date and activity_date<(date_trunc('month',today)+interval '1 month')::date;
  select coalesce(sum(amount),0) into writing_total from public.esc_spark_ledger where user_id=u and reason in ('writing_daily','writing_monthly') and amount>0;
  return jsonb_build_object('daily_goal',goal,'today_chars',chars,'today_sparks',earned,'writing_earned_total',writing_total,'streak',coalesce(streak,0),'monthly_chars',month_total,'monthly_goal',100000,'balance',public.esc_my_spark_balance());
end $$;
revoke all on function public.esc_writing_progress() from public,anon;
grant execute on function public.esc_writing_progress() to authenticated;
