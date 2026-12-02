create or replace function public.esc_registered_user_count() returns bigint language plpgsql stable security definer set search_path='' as $$ begin if auth.uid() is distinct from '5cbbb5f9-52b7-45fc-997e-7579d2270c60'::uuid then raise exception 'Access denied' using errcode='42501'; end if; return (select count(*) from auth.users); end $$;
revoke all on function public.esc_registered_user_count() from public,anon;
grant execute on function public.esc_registered_user_count() to authenticated;
