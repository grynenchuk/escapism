-- Optional location supplied by an author; governed by existing profile visibility rules.
alter table public.esc_public_profiles add column if not exists city text;
