-- Trigger-only helper; clients must not invoke this SECURITY DEFINER function as RPC.
revoke all on function public.esc_writing_capture_content() from public, anon, authenticated;
