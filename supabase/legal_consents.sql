-- Explicit, versioned records for each user's acceptance. No client-provided time.
create table if not exists public.esc_legal_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  document text not null check (document in ('terms','privacy')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, document, version)
);
alter table public.esc_legal_consents enable row level security;
revoke all on public.esc_legal_consents from anon, authenticated;
grant select on public.esc_legal_consents to authenticated;
drop policy if exists "Users read own legal consents" on public.esc_legal_consents;
create policy "Users read own legal consents" on public.esc_legal_consents for select to authenticated using (user_id = auth.uid());
create or replace function public.esc_accept_legal_documents() returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  insert into public.esc_legal_consents (user_id, document, version)
  values (auth.uid(), 'terms', '2026-11-03'), (auth.uid(), 'privacy', '2026-11-03')
  on conflict (user_id, document, version) do nothing;
end; $$;
revoke all on function public.esc_accept_legal_documents() from public, anon;
grant execute on function public.esc_accept_legal_documents() to authenticated;
