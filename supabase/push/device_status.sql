begin;

create function public.esc_push_device_registered(p_endpoint text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.esc_push_devices
  where user_id=auth.uid() and endpoint=p_endpoint
 )
$$;
revoke all on function public.esc_push_device_registered(text) from public,anon,authenticated;
grant execute on function public.esc_push_device_registered(text) to authenticated;

commit;
