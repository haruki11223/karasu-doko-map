-- GPS の位置データ（試作検証 No.5、カラスの追跡のデモ）
-- 実行場所：Supabase の SQL Editor
-- 前提：admin-delete.sql を実行済み（pgcrypto が extensions スキーマに入っている）

create extension if not exists pgcrypto with schema extensions;

-- 1. 機器（GPS）の一覧。合言葉（トークン）はハッシュにして保存する
create table if not exists public.gps_devices (
  device_id   text primary key check (char_length(device_id) between 1 and 32),
  token_hash  text not null,
  created_at  timestamptz not null default now()
);

alter table public.gps_devices enable row level security;
revoke all on table public.gps_devices from public, anon, authenticated;

-- 2. 位置データ
create table if not exists public.gps_points (
  id            bigint generated always as identity primary key,
  device_id     text not null references public.gps_devices (device_id),
  recorded_at   timestamptz not null,               -- 測位した日時（GPS の UTC）
  received_at   timestamptz not null default now(), -- Supabase が受け取った時刻
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  sats_used     smallint check (sats_used between 0 and 50),
  sats_in_view  smallint check (sats_in_view between 0 and 50),
  hdop          real check (hdop between 0 and 99.99)
);

create index if not exists gps_points_device_time_idx
  on public.gps_points (device_id, recorded_at desc);

alter table public.gps_points enable row level security;

-- 直接の書き込みは誰にも許さない（書き込みは下の関数だけ）
revoke insert, update, delete on table public.gps_points from public, anon, authenticated;

-- 読めるのはログインした人だけ
grant select on table public.gps_points to authenticated;
drop policy if exists "ログインした人は位置を読める" on public.gps_points;
create policy "ログインした人は位置を読める"
  on public.gps_points for select
  to authenticated
  using (true);

-- 3. Arduino から呼ぶ関数：合言葉を確かめてから、まとめて保存する
--    p_points の例：[{"recorded_at":"2026-12-11T05:00:00Z","lat":36.5,"lng":136.6,
--                    "sats_used":4,"sats_in_view":12,"hdop":4.3}, ...]
create or replace function public.insert_gps_points(
  p_device_id text,
  p_token     text,
  p_points    jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token_hash text;
  v_count integer;
begin
  -- 合言葉の確認
  select device.token_hash into v_token_hash
  from public.gps_devices as device
  where device.device_id = p_device_id;

  if v_token_hash is null
     or extensions.crypt(p_token, v_token_hash) <> v_token_hash then
    raise exception 'invalid device or token' using errcode = '42501';
  end if;

  -- 1回に送れるのは1〜10件
  if jsonb_typeof(p_points) <> 'array'
     or jsonb_array_length(p_points) not between 1 and 10 then
    raise exception 'p_points must be an array of 1 to 10 points' using errcode = '22023';
  end if;

  insert into public.gps_points
    (device_id, recorded_at, lat, lng, sats_used, sats_in_view, hdop)
  select p_device_id, point.recorded_at, point.lat, point.lng,
         point.sats_used, point.sats_in_view, point.hdop
  from jsonb_to_recordset(p_points) as point(
    recorded_at  timestamptz,
    lat          double precision,
    lng          double precision,
    sats_used    smallint,
    sats_in_view smallint,
    hdop         real
  )
  -- 未来の日時は受け付けない（時計のずれを考えて5分は許す）
  where point.recorded_at <= now() + interval '5 minutes';

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.insert_gps_points(text, text, jsonb) from public;
grant execute on function public.insert_gps_points(text, text, jsonb) to anon, authenticated;

-- 4. 生存確認（ハートビート）
--    GPS が測位できていないときも、機器が動いていて Wi-Fi で届いているかを確かめるため、
--    位置データが送られない状態が続いたら、60秒ごとに状態だけを送る
create table if not exists public.gps_heartbeats (
  id            bigint generated always as identity primary key,
  device_id     text not null references public.gps_devices (device_id),
  received_at   timestamptz not null default now(), -- Supabase が受け取った時刻
  uptime_s      integer check (uptime_s >= 0),      -- Arduino が起動してからの秒数
  gps_chars     bigint check (gps_chars >= 0),      -- GPS から受け取った文字数（増えていれば配線は正常）
  sats_in_view  smallint check (sats_in_view between 0 and 50),
  has_fix       boolean not null default false,     -- 測位できているか
  wifi_rssi     smallint check (wifi_rssi between -127 and 0) -- Wi-Fi の電波の強さ（dBm）
);

create index if not exists gps_heartbeats_device_time_idx
  on public.gps_heartbeats (device_id, received_at desc);

alter table public.gps_heartbeats enable row level security;
revoke insert, update, delete on table public.gps_heartbeats from public, anon, authenticated;

grant select on table public.gps_heartbeats to authenticated;
drop policy if exists "ログインした人は生存確認を読める" on public.gps_heartbeats;
create policy "ログインした人は生存確認を読める"
  on public.gps_heartbeats for select
  to authenticated
  using (true);

create or replace function public.insert_gps_heartbeat(
  p_device_id    text,
  p_token        text,
  p_uptime_s     integer,
  p_gps_chars    bigint,
  p_sats_in_view smallint,
  p_has_fix      boolean,
  p_wifi_rssi    smallint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token_hash text;
begin
  select device.token_hash into v_token_hash
  from public.gps_devices as device
  where device.device_id = p_device_id;

  if v_token_hash is null
     or extensions.crypt(p_token, v_token_hash) <> v_token_hash then
    raise exception 'invalid device or token' using errcode = '42501';
  end if;

  insert into public.gps_heartbeats
    (device_id, uptime_s, gps_chars, sats_in_view, has_fix, wifi_rssi)
  values
    (p_device_id, p_uptime_s, p_gps_chars, p_sats_in_view, coalesce(p_has_fix, false), p_wifi_rssi);

  return true;
end;
$$;

revoke all on function public.insert_gps_heartbeat(text, text, integer, bigint, smallint, boolean, smallint) from public;
grant execute on function public.insert_gps_heartbeat(text, text, integer, bigint, smallint, boolean, smallint) to anon, authenticated;

-- API に、新しい表と関数を読み直させる
notify pgrst, 'reload schema';