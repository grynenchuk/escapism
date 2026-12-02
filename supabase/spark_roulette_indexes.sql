begin;
create index if not exists esc_random_badge_orders_user_badge_idx
 on public.esc_random_badge_orders(user_id,badge_id);
create index if not exists esc_roulette_spins_user_badge_idx
 on public.esc_spark_roulette_spins(user_id,badge_id) where badge_id is not null;
create index if not exists esc_roulette_spins_promotion_idx
 on public.esc_spark_roulette_spins(promotion_id) where promotion_id is not null;
create index if not exists esc_roulette_spins_premium_order_idx
 on public.esc_spark_roulette_spins(premium_order_id) where premium_order_id is not null;
drop index if exists public.esc_spark_roulette_spins_user_time;
commit;
