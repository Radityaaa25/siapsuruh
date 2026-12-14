-- Reviews were stored but never aggregated into user_profiles, so rating/review
-- counters stayed at 0 and reviews only appeared after the 72h reveal cron.
create or replace function public._recompute_profile_rating(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.user_profiles p
  set avg_rating = agg.avg,
      rating_count = agg.cnt
  from (
    select round(avg(rating)::numeric, 2) as avg, count(*)::int as cnt
    from public.job_reviews
    where reviewee_id = p_user_id
      and revealed_at is not null
  ) agg
  where p.id = p_user_id;
$$;

-- Double-blind: reveal both reviews as soon as both parties have reviewed.
create or replace function public._review_reveal_if_pair()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.revealed_at is null
     and exists (
       select 1 from public.job_reviews
       where job_id = new.job_id and reviewer_id <> new.reviewer_id
     ) then
    new.revealed_at := now();
  end if;
  return new;
end;
$$;

create or replace function public._review_reveal_counterpart()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.revealed_at is not null then
    update public.job_reviews
    set revealed_at = now()
    where job_id = new.job_id
      and reviewer_id <> new.reviewer_id
      and revealed_at is null;
  end if;
  return new;
end;
$$;

create or replace function public._review_rating_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public._recompute_profile_rating(old.reviewee_id);
    return old;
  end if;
  if tg_op = 'UPDATE' and old.reviewee_id is distinct from new.reviewee_id then
    perform public._recompute_profile_rating(old.reviewee_id);
  end if;
  perform public._recompute_profile_rating(new.reviewee_id);
  return new;
end;
$$;

drop trigger if exists trg_review_reveal_pair on public.job_reviews;
create trigger trg_review_reveal_pair
  before insert on public.job_reviews
  for each row execute function public._review_reveal_if_pair();

drop trigger if exists trg_review_reveal_counterpart on public.job_reviews;
create trigger trg_review_reveal_counterpart
  after insert on public.job_reviews
  for each row execute function public._review_reveal_counterpart();

drop trigger if exists trg_review_rating_sync on public.job_reviews;
create trigger trg_review_rating_sync
  after insert or update or delete on public.job_reviews
  for each row execute function public._review_rating_sync();

revoke all on function public._recompute_profile_rating(uuid) from public, anon, authenticated;
revoke all on function public._review_reveal_if_pair() from public, anon, authenticated;
revoke all on function public._review_reveal_counterpart() from public, anon, authenticated;
revoke all on function public._review_rating_sync() from public, anon, authenticated;
