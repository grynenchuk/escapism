alter table public.esc_public_profiles drop constraint esc_public_profiles_alias_check;
alter table public.esc_public_profiles add constraint esc_public_profiles_alias_check check (char_length(alias) between 1 and 70);
