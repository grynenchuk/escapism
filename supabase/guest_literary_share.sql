-- A single public item by stable UUID. Drafts and private profiles never leave this function.
create or replace function public.esc_guest_literary(p_kind text,p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select case
 when p_kind='book' then (select jsonb_build_object('id',b.id,'title',b.title,'description',b.description,'cover',b.cover,'publication_mode',b.publication_mode,'publisher',b.publisher,'reading_url',b.reading_url,'purchase_url',b.purchase_url,'author_alias',p.alias,'author_id',p.user_id,'chapters',(select coalesce(jsonb_agg(jsonb_build_object('title',c.title,'body',c.body) order by c.sort_order,c.created_at),'[]'::jsonb) from public.esc_book_chapters c where c.book_id=b.id and c.status='published')) from public.esc_author_books b join public.esc_public_profiles p on p.user_id=b.author_id and p.is_public where b.id=p_id and b.status='published')
 when p_kind='article' then (select jsonb_build_object('id',a.id,'title',a.title,'excerpt',a.excerpt,'body',a.body,'cover',a.cover,'author_alias',p.alias,'author_id',p.user_id,'published_at',a.published_at) from public.esc_literary_articles a join public.esc_public_profiles p on p.user_id=a.author_id and p.is_public where a.id=p_id and a.status='published')
 else null end
$$;
revoke all on function public.esc_guest_literary(text,uuid) from public;
grant execute on function public.esc_guest_literary(text,uuid) to anon,authenticated;
