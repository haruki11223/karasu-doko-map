"use client";

// GPS でカラスを追跡する表示（GPS ボタン・再生パネル・目印・軌跡）
// page.tsx の <APIProvider> の中に <GpsLayer /> を1つ置くだけで動く

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Link from "next/link";
import { useMap } from "@vis.gl/react-google-maps";
import {
  getGpsTracks,
  positionAt,
  trailUntil,
  HISTORY_MS,
  STEP_MS,
  type CrowTrack,
} from "@/lib/gps";

const TOTAL_STEPS = HISTORY_MS / STEP_MS; // 144（24時間 ÷ 10分）
const PLAY_INTERVAL_MS = 120; // 0.12秒ごとに10分進む
const REFRESH_MS = 60_000; // 1分ごとに読み直す

type Status = "loading" | "ready" | "loggedOut" | "error";

// カラスの形を入れた丸い目印（丸の中心が位置）
function crowIcon(color: string, selected: boolean): google.maps.Icon {
  const size = selected ? 48 : 40;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48">
  <circle cx="24" cy="24" r="21" fill="${color}" stroke="#ffffff" stroke-width="3"/>
  ${selected ? '<circle cx="24" cy="24" r="23" fill="none" stroke="' + color + '" stroke-width="2"/>' : ""}
  <path fill="#ffffff" d="M11 27c3-1.5 6-1.6 8.6-.4l3.2-4.6c1.6-2.6 4.2-4 7-4 1.6 0 3 .7 3.8 2l3.4.4-3.3 1.6c.1 4.4-2.6 7.6-6.8 8.8l-1.3 4.4h-2l.7-4.2c-1.5.1-3-.1-4.4-.7l-4 4.9H13l3-4.8c-2.1-.9-3.7-2-5-3.4z"/>
</svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(size, size),
    anchor: new google.maps.Point(size / 2, size / 2),
    labelOrigin: new google.maps.Point(size / 2, size + 12),
  };
}

// 日本時間の「12/18 13:20」の形
function formatTime(time: number, withDate: boolean): string {
  const options: Intl.DateTimeFormatOptions = {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  };
  if (withDate) {
    options.month = "numeric";
    options.day = "numeric";
  }
  return new Intl.DateTimeFormat("ja-JP", options).format(new Date(time));
}

export default function GpsLayer() {
  const map = useMap();

  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>("loading");
  const [crows, setCrows] = useState<CrowTrack[]>([]);
  const [nowBucket, setNowBucket] = useState(0);
  const [step, setStep] = useState(TOTAL_STEPS); // 0 = 24時間前、144 = いま
  const [playing, setPlaying] = useState(false);
  const [followId, setFollowId] = useState<string | null>(null);

  const nowBucketRef = useRef(0);

  // 地図に置いた目印と軌跡（カラスごと）
  const objects = useRef(
    new Map<string, { marker: google.maps.Marker; line: google.maps.Polyline }>()
  );

  const selectedTime = nowBucket - (TOTAL_STEPS - step) * STEP_MS;

  // ========================================
  // 読み込み（ボタンを押したとき＋1分ごと）
  // ========================================
  const load = useCallback(async () => {
    try {
      const result = await getGpsTracks();
      if (!result.loggedIn) {
        setStatus("loggedOut");
        return;
      }
      // 「いま」が進んだら、選んでいる時刻がずれないようにつまみも動かす
      const previous = nowBucketRef.current;
      if (previous !== 0 && result.nowBucket !== previous) {
        const moved = Math.round((result.nowBucket - previous) / STEP_MS);
        setStep((current) =>
          current >= TOTAL_STEPS ? TOTAL_STEPS : Math.max(0, current - moved)
        );
      }
      nowBucketRef.current = result.nowBucket;
      setNowBucket(result.nowBucket);
      setCrows(result.crows);
      setStatus("ready");
    } catch (error) {
      console.error("GPS の位置の取得に失敗しました", error);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    const first = window.setTimeout(() => void load(), 0);

    function refreshWhenVisible() {
      if (document.visibilityState === "visible") void load();
    }
    const timer = window.setInterval(refreshWhenVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [open, load]);

  // ========================================
  // 再生（0.12秒ごとに10分進む。最後まで行くと最初に戻る）
  // ========================================
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStep((current) => (current >= TOTAL_STEPS ? 0 : current + 1));
    }, PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [playing]);

  // ========================================
  // 地図の目印と軌跡を作る・消す
  // ========================================
  useEffect(() => {
    const placed = objects.current;
    if (!map || !open || status !== "ready") return;

    for (const crow of crows) {
      if (placed.has(crow.id) || crow.points.length === 0) continue;
      const line = new google.maps.Polyline({
        map,
        clickable: false,
        strokeOpacity: 0,
        icons: [
          {
            icon: {
              path: "M 0,-1 0,1",
              strokeOpacity: 0.9,
              strokeColor: crow.color,
              strokeWeight: 3,
              scale: 2,
            },
            offset: "0",
            repeat: "10px",
          },
        ],
      });
      const marker = new google.maps.Marker({
        map,
        title: crow.isDemo ? `${crow.name}（デモ）` : crow.name,
        zIndex: 1000,
      });
      marker.addListener("click", () =>
        setFollowId((current) => (current === crow.id ? null : crow.id))
      );
      placed.set(crow.id, { marker, line });
    }

    return () => {
      for (const { marker, line } of placed.values()) {
        marker.setMap(null);
        line.setMap(null);
      }
      placed.clear();
    };
  }, [map, open, status, crows]);

  // ========================================
  // 選んだ時刻に合わせて、位置・軌跡・名前の札を動かす
  // ========================================
  useEffect(() => {
    if (!map || !open || status !== "ready") return;

    for (const crow of crows) {
      const placed = objects.current.get(crow.id);
      if (!placed) continue;
      const position = positionAt(crow.points, selectedTime);
      if (!position) continue;

      const selected = crow.id === followId;
      placed.line.setPath(trailUntil(crow.points, selectedTime));
      placed.marker.setPosition(position);
      placed.marker.setIcon(crowIcon(crow.color, selected));
      placed.marker.setZIndex(selected ? 2000 : 1000);
      placed.marker.setLabel(
        selected
          ? {
              text: crow.isDemo ? `${crow.name}（デモ）` : crow.name,
              className: "gps-crow-tag",
              color: "#222222",
              fontSize: "13px",
              fontWeight: "700",
            }
          : null
      );

      // 選んだカラスに地図の中心を合わせ続ける
      if (selected) map.panTo(position);
    }
  }, [map, open, status, crows, selectedTime, followId]);

  function handleToggle() {
    if (open) {
      setOpen(false);
      setPlaying(false);
      setFollowId(null);
      return;
    }
    setStatus("loading");
    setOpen(true);
  }

  const buttonStyle: CSSProperties = {
    position: "absolute",
    right: "16px",
    top: "calc(42% + 108px)",
    zIndex: 10,
    width: "48px",
    height: "48px",
    borderRadius: "50%",
    border: "none",
    background: open ? "#1f4e5f" : "#ffffff",
    color: open ? "#ffffff" : "#333333",
    boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
    fontSize: "13px",
    fontWeight: 700,
    cursor: "pointer",
    padding: 0,
  };

  // 画面の下に小さく出す（地図の軌跡を見やすくするため）。
  // 下部ナビゲーションバー（高さ約74px、page.tsx）に隠れないよう、その少し上に置く
  const panelStyle: CSSProperties = {
    position: "absolute",
    left: "12px",
    right: "12px",
    bottom: "calc(86px + env(safe-area-inset-bottom))",
    zIndex: 25,
    maxWidth: "720px",
    margin: "0 auto",
    padding: "8px 10px",
    background: "#ffffff",
    borderRadius: "12px",
    boxShadow: "0 2px 12px rgba(0,0,0,0.2)",
    color: "#333333",
    fontSize: "13px",
  };

  const atNow = step >= TOTAL_STEPS;
  const realWithoutData = crows.filter((crow) => !crow.isDemo && crow.points.length === 0);

  return (
    <>
      <style>{`
        .gps-crow-tag {
          background: #ffffff;
          padding: 2px 8px;
          border-radius: 10px;
          box-shadow: 0 1px 4px rgba(0,0,0,0.3);
        }
      `}</style>

      <button
        type="button"
        aria-label={open ? "GPS の表示を閉じる" : "GPS でカラスを表示"}
        aria-pressed={open}
        onClick={handleToggle}
        style={buttonStyle}
      >
        GPS
      </button>

      {open && (
        <div style={panelStyle}>
          {status === "loading" && <div>読み込み中…</div>}

          {status === "error" && <div>GPS の位置を読み込めませんでした。</div>}

          {status === "loggedOut" && (
            <div>
              ログインすると表示できます。{" "}
              <Link href="/login" style={{ color: "#1677e8" }}>
                ログイン
              </Link>
            </div>
          )}

          {status === "ready" && (
            <>
              {/* 再生ボタンと時刻のつまみ */}
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  aria-label={playing ? "一時停止" : "再生"}
                  onClick={() => setPlaying((current) => !current)}
                  style={{
                    width: "32px",
                    height: "32px",
                    flexShrink: 0,
                    borderRadius: "8px",
                    border: "1px solid #cccccc",
                    background: "#ffffff",
                    fontSize: "13px",
                    padding: 0,
                    cursor: "pointer",
                  }}
                >
                  {playing ? "❚❚" : "▶"}
                </button>
                <div style={{ flexShrink: 0, minWidth: "78px", fontWeight: 700 }}>
                  {atNow
                    ? `いま ${formatTime(selectedTime, false)}`
                    : formatTime(selectedTime, true)}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <input
                    type="range"
                    min={0}
                    max={TOTAL_STEPS}
                    step={1}
                    value={step}
                    onChange={(event) => setStep(Number(event.target.value))}
                    aria-label="表示する時刻"
                    style={{ width: "100%", margin: 0, display: "block" }}
                  />
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "10px",
                      lineHeight: 1.2,
                      color: "#888888",
                    }}
                  >
                    <span>24時間前</span>
                    <span>いま</span>
                  </div>
                </div>
              </div>

              {/* カラスの名前（押すとそのカラスを追いかける） */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
                {crows.map((crow) => {
                  const selected = crow.id === followId;
                  const empty = crow.points.length === 0;
                  return (
                    <button
                      key={crow.id}
                      type="button"
                      disabled={empty}
                      aria-pressed={selected}
                      onClick={() => setFollowId(selected ? null : crow.id)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "3px 8px",
                        borderRadius: "999px",
                        border: selected ? `2px solid ${crow.color}` : "1px solid #cccccc",
                        background: selected ? "#f3f6f7" : "#ffffff",
                        color: empty ? "#aaaaaa" : "#333333",
                        fontSize: "12px",
                        cursor: empty ? "default" : "pointer",
                      }}
                    >
                      <span
                        style={{
                          width: "8px",
                          height: "8px",
                          borderRadius: "50%",
                          background: crow.color,
                        }}
                      />
                      {crow.name}
                      {crow.isDemo ? "（デモ）" : ""}
                      {empty ? "（データなし）" : ""}
                    </button>
                  );
                })}
              </div>

              <div style={{ marginTop: "4px", fontSize: "11px", lineHeight: 1.3, color: "#777777" }}>
                ブト・ボソは計算で作ったデモの動きです（本物ではありません）。
                {realWithoutData.length > 0 &&
                  " クロは、直近24時間の位置データがありません。"}
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}