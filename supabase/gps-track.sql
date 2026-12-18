-- GPS の道筋を地図に出すための関数（カラスの追跡のデモ）
-- 実行場所：Supabase の SQL Editor（gps.sql を実行したあと）
-- 直近 p_hours 時間の位置を、機器ごと・p_step_minutes 分ごとに1点ずつ返す
-- （24時間・10分ごとなら、1台あたり最大145点）
-- security invoker なので、gps_points の「ログインした人だけ読める」ルールがそのまま効く

create or replace function public.get_gps_track(
  p_hours        integer default 24,
  p_step_minutes integer default 10
)
returns table (
  device_id   text,
  bucket      timestamptz,  -- 区切りの開始時刻（10分ごと）
  recorded_at timestamptz,  -- その区切りの中で最初に測位した時刻
  lat         double precision,
  lng         double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (point.device_id, slot.bucket)
         point.device_id,
         slot.bucket,
         point.recorded_at,
         point.lat,
         point.lng
  from public.gps_points as point
  cross join lateral (
    select date_bin(
      make_interval(mins => least(greatest(p_step_minutes, 1), 60)),
      point.recorded_at,
      timestamptz '2000-01-01 00:00:00+00'
    ) as bucket
  ) as slot
  where point.recorded_at >= now() - make_interval(hours => least(greatest(p_hours, 1), 48))
    and point.recorded_at <= now() + interval '5 minutes'
  order by point.device_id, slot.bucket, point.recorded_at;
$$;

revoke all on function public.get_gps_track(integer, integer) from public, anon;
grant execute on function public.get_gps_track(integer, integer) to authenticated;

-- API に、新しい関数を読み直させる
notify pgrst, 'reload schema';
