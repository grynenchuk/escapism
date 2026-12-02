begin;

create table public.esc_book_reading_progress (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 book_id uuid not null references public.esc_author_books(id) on delete cascade,
 position jsonb not null check (jsonb_typeof(position)='object' and octet_length(position::text)<=2048),
 updated_at timestamptz not null,
 primary key (user_id, book_id)
);
alter table public.esc_book_reading_progress enable row level security;
revoke all on public.esc_book_reading_progress from public,anon,authenticated;
grant select on public.esc_book_reading_progress to authenticated;
create policy reading_progress_owner on public.esc_book_reading_progress for select to authenticated using ((select auth.uid())=user_id);

create function public.esc_book_save_reading_progress(p_book uuid,p_position jsonb,p_updated timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or p_updated is null or p_updated>now()+interval '5 minutes' then raise exception 'invalid reading progress'; end if;
 if not exists(select 1 from public.esc_author_books where id=p_book and status='published') then raise exception 'book unavailable'; end if;
 insert into public.esc_book_reading_progress(user_id,book_id,position,updated_at)
 values (u,p_book,p_position,p_updated)
 on conflict(user_id,book_id) do update set position=excluded.position,updated_at=excluded.updated_at
 where esc_book_reading_progress.updated_at<=excluded.updated_at;
 return found;
end $$;
revoke all on function public.esc_book_save_reading_progress(uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.esc_book_save_reading_progress(uuid,jsonb,timestamptz) to authenticated;

alter table public.esc_promotion_credits add column premium_order_id uuid unique;
create function public.esc_credit_from_premium_order()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.esc_promotion_credits(user_id,purchase_request,premium_order_id)
 values(new.user_id,gen_random_uuid(),new.order_id)
 on conflict(premium_order_id) do nothing;
 return new;
end $$;
revoke all on function public.esc_credit_from_premium_order() from public,anon,authenticated;
create trigger esc_credit_from_premium_order after insert on public.esc_premium_orders
 for each row execute function public.esc_credit_from_premium_order();

commit;
