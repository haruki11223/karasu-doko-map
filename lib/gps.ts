// GPS の道筋（カラスの追跡）を読み込む
// - クロ：実機（gps-01）の位置を Supabase から読む（ログインした人だけ読める）
// - ブト・ボソ：計算で作ったデモの動き（実際のカラスの位置ではない）

import { createClient } from "@/lib/supabase/client";

export const STEP_MS = 10 * 60 * 1000; // 10分
export const HISTORY_MS = 24 * 60 * 60 * 1000; // 24時間
export const TRAIL_MS = 8 * 60 * 60 * 1000; // 軌跡は8時間分

export type TrackPoint = {
  time: number; // ミリ秒（UTC）
  lat: number;
  lng: number;
};

export type CrowTrack = {
  id: string;
  name: string;
  color: string;
  isDemo: boolean;
  points: TrackPoint[]; // 時刻の古い順
};

// 実機と、画面に出す名前・色の対応
const REAL_CROWS = [{ deviceId: "gps-01", name: "クロ", color: "#1f4e5f" }];

export type GpsTrackResult =
  | { loggedIn: false }
  | { loggedIn: true; nowBucket: number; crows: CrowTrack[] };

// 現在時刻を10分単位で切り捨てる
export function floorToStep(time: number): number {
  return Math.floor(time / STEP_MS) * STEP_MS;
}

// 直近24時間の道筋を読む（ログインしていなければ loggedIn: false）
export async function getGpsTracks(): Promise<GpsTrackResult> {
  const supabase = createClient();

  // GPS の位置は、ログインした人だけが読める（Supabase の RLS）
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { loggedIn: false };

  const { data, error } = await supabase.rpc("get_gps_track", {
    p_hours: 24,
    p_step_minutes: 10,
  });
  if (error) throw error;

  const rows = (data ?? []) as {
    device_id: string;
    recorded_at: string;
    lat: number;
    lng: number;
  }[];

  const nowBucket = floorToStep(Date.now());

  const realCrows: CrowTrack[] = REAL_CROWS.map((crow) => ({
    id: crow.deviceId,
    name: crow.name,
    color: crow.color,
    isDemo: false,
    points: rows
      .filter((row) => row.device_id === crow.deviceId)
      .map((row) => ({
        time: new Date(row.recorded_at).getTime(),
        lat: row.lat,
        lng: row.lng,
      }))
      .sort((a, b) => a.time - b.time),
  }));

  return {
    loggedIn: true,
    nowBucket,
    crows: [...realCrows, ...makeDemoCrows(nowBucket)],
  };
}

// ========================================
// デモのカラス（ブト・ボソ）
// 時刻だけから位置を決める式なので、何度読み込んでも同じ動きになる
// ========================================
type DemoSetting = {
  id: string;
  name: string;
  color: string;
  roost: { lat: number; lng: number }; // ねぐら（夜にいる場所）
  feeding: { lat: number; lng: number }; // 昼に主にいる場所
  seed: number;
};

const DEMO_CROWS: DemoSetting[] = [
  {
    id: "demo-buto",
    name: "ブト",
    color: "#5b2a86",
    roost: { lat: 36.5728, lng: 136.6748 }, // 卯辰山のあたり
    feeding: { lat: 36.5612, lng: 136.6563 }, // 香林坊・金沢城のあたり
    seed: 11,
  },
  {
    id: "demo-boso",
    name: "ボソ",
    color: "#4f7d39",
    roost: { lat: 36.5585, lng: 136.6655 }, // 兼六園の南東のあたり
    feeding: { lat: 36.5781, lng: 136.6479 }, // 金沢駅のあたり
    seed: 29,
  },
];

// 決まった値を返す乱数（同じ入力なら同じ値。-1〜1）
function noise(seed: number, n: number): number {
  const x = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

// 昼間ほど1に近づく（日本時間 6時〜18時がおもな活動時間）
function activity(time: number): number {
  const hour = ((time / 3600000 + 9) % 24 + 24) % 24; // 日本時間の時
  const value = Math.sin(((hour - 6) / 12) * Math.PI);
  return Math.max(0, value);
}

function demoPosition(setting: DemoSetting, time: number): { lat: number; lng: number } {
  const a = activity(time);
  const t = time / 3600000; // 時間単位
  const s = setting.seed;

  // ねぐらとえさ場の間を行き来する
  const lat = setting.roost.lat + (setting.feeding.lat - setting.roost.lat) * a;
  const lng = setting.roost.lng + (setting.feeding.lng - setting.roost.lng) * a;

  // えさ場のまわりをうろうろする（昼ほど大きく動く）
  const wander = 0.002 + 0.004 * a;
  const step = Math.floor(time / STEP_MS);
  return {
    lat:
      lat +
      wander * (Math.sin(t * 1.7 + s) + 0.5 * Math.sin(t * 4.3 + s * 2)) +
      0.0004 * noise(s, step),
    lng:
      lng +
      wander * (Math.cos(t * 1.3 + s) + 0.5 * Math.sin(t * 3.1 + s * 3)) +
      0.0005 * noise(s + 1, step),
  };
}

function makeDemoCrows(nowBucket: number): CrowTrack[] {
  const start = nowBucket - HISTORY_MS;
  return DEMO_CROWS.map((setting) => {
    const points: TrackPoint[] = [];
    for (let time = start; time <= nowBucket; time += STEP_MS) {
      points.push({ time, ...demoPosition(setting, time) });
    }
    return {
      id: setting.id,
      name: setting.name,
      color: setting.color,
      isDemo: true,
      points,
    };
  });
}

// ========================================
// 選んだ時刻の位置（前後の点から直線で補う）
// 最初の点より前は最初の点、最後の点より後は最後の点
// ========================================
export function positionAt(points: TrackPoint[], time: number): { lat: number; lng: number } | null {
  if (points.length === 0) return null;
  if (time <= points[0].time) return { lat: points[0].lat, lng: points[0].lng };
  const last = points[points.length - 1];
  if (time >= last.time) return { lat: last.lat, lng: last.lng };

  // time をはさむ2点を探す
  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (points[mid].time <= time) low = mid;
    else high = mid;
  }
  const a = points[low];
  const b = points[high];
  const ratio = (time - a.time) / (b.time - a.time);
  return {
    lat: a.lat + (b.lat - a.lat) * ratio,
    lng: a.lng + (b.lng - a.lng) * ratio,
  };
}

// 選んだ時刻からさかのぼって8時間分の道筋（最後は選んだ時刻の位置）
export function trailUntil(points: TrackPoint[], time: number): { lat: number; lng: number }[] {
  const from = time - TRAIL_MS;
  const path = points
    .filter((point) => point.time >= from && point.time <= time)
    .map((point) => ({ lat: point.lat, lng: point.lng }));
  const current = positionAt(points, time);
  if (current) path.push(current);
  return path;
}
