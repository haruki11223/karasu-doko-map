
"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  Suspense,
} from "react";

import type { CSSProperties } from "react";
import Link from "next/link";

import {
  APIProvider,
  Map,
  Marker,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";

import { getPosts, type PostSummary } from "@/lib/posts";
import GpsLayer from "@/app/components/GpsLayer";

import {
  unlockAdminDelete,
  verifyAdminDeletePin,
} from "@/lib/admin-delete";

// ========================================
// 投稿日時を表示する関数
// ========================================
function formatObservedAt(dateString: string | null): string {
  if (!dateString) return "不明";

  const targetDate = new Date(dateString);

  if (Number.isNaN(targetDate.getTime())) {
    return "不明";
  }

  const now = new Date();

  const targetDay = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate()
  );

  const today = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const diffDays = Math.round(
    (today.getTime() - targetDay.getTime()) /
      (1000 * 60 * 60 * 24)
  );

  let dayLabel: string;

  if (diffDays === 0) {
    dayLabel = "今日";
  } else if (diffDays === 1) {
    dayLabel = "昨日";
  } else if (diffDays > 1) {
    dayLabel = `${diffDays}日前`;
  } else {
    dayLabel = `${targetDate.getMonth() + 1}月${targetDate.getDate()}日`;
  }

  const hour = targetDate.getHours();

  let timeLabel: string;

  if (hour >= 4 && hour < 10) {
    timeLabel = "朝";
  } else if (hour >= 10 && hour < 16) {
    timeLabel = "昼";
  } else if (hour >= 16 && hour < 19) {
    timeLabel = "夕方";
  } else {
    timeLabel = "夜";
  }

  return `${dayLabel} (${timeLabel})`;
}

// ========================================
// 投稿グループの型
// ========================================
type PostGroup = {
  id: string;
  representative: PostSummary;
  items: PostSummary[];
};

// ========================================
// 緯度・経度を画面上の座標に変換
// ========================================
function getPixelPosition(
  lat: number,
  lng: number,
  zoom: number
) {
  const worldSize = 256 * Math.pow(2, zoom);

  const limitedLat = Math.max(
    -85.05112878,
    Math.min(85.05112878, lat)
  );

  const sinLat = Math.sin(
    (limitedLat * Math.PI) / 180
  );

  const x = ((lng + 180) / 360) * worldSize;

  const y =
    (0.5 -
      Math.log((1 + sinLat) / (1 - sinLat)) /
        (4 * Math.PI)) *
    worldSize;

  return { x, y };
}

// ========================================
// 画面上で近い投稿をまとめる関数
// ========================================
function groupNearbyPosts(
  posts: PostSummary[],
  zoom: number,
  distance = 50
): PostGroup[] {
  const groups: PostGroup[] = [];

  const positions = posts.map((post) => ({
    post,
    position: getPixelPosition(
      post.lat,
      post.lng,
      zoom
    ),
  }));

  for (const current of positions) {
    const matchedGroups = groups.filter((group) =>
      group.items.some((item) => {
        const itemPosition = getPixelPosition(
          item.lat,
          item.lng,
          zoom
        );

        const dx =
          current.position.x - itemPosition.x;

        const dy =
          current.position.y - itemPosition.y;

        const pixelDistance = Math.sqrt(
          dx * dx + dy * dy
        );

        return pixelDistance <= distance;
      })
    );

    if (matchedGroups.length === 0) {
      groups.push({
        id: String(current.post.id),
        representative: current.post,
        items: [current.post],
      });

      continue;
    }

    const mainGroup = matchedGroups[0];

    mainGroup.items.push(current.post);

    // 複数のグループに接続している場合は統合
    for (const otherGroup of matchedGroups.slice(1)) {
      mainGroup.items.push(...otherGroup.items);

      const index = groups.indexOf(otherGroup);

      if (index !== -1) {
        groups.splice(index, 1);
      }
    }
  }

  return groups;
}

// ========================================
// グループ内のカラスの羽数を合計
// ========================================
function getGroupCrowCount(group: PostGroup): number {
  return group.items.reduce((total, post) => {
    if (post.crow_count == null) return total;

    const count = Number(post.crow_count);

    if (!Number.isFinite(count) || count < 0) {
      return total;
    }

    return total + count;
  }, 0);
}

// ========================================
// 羽数に応じて白～黒の色を計算
// ========================================
function getCrowCountColor(
  count: number,
  minCount: number,
  maxCount: number
): string {
  // 最小値と最大値が同じ場合
  if (maxCount === minCount) {
    return "rgb(128, 128, 128)";
  }

  // 最小値を0、最大値を1とする
  const ratio = Math.max(
    0,
    Math.min(
      1,
      (count - minCount) / (maxCount - minCount)
    )
  );

  // 白から黒へ変化
  const brightness = Math.round(
    255 * (1 - ratio)
  );

  return `rgb(${brightness}, ${brightness}, ${brightness})`;
}

// ========================================
// ズーム倍率を監視するコンポーネント
// ========================================
function ZoomTracker({
  onZoomChange,
}: {
  onZoomChange: (zoom: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    onZoomChange(map.getZoom() ?? 13);

    const listener = map.addListener(
      "zoom_changed",
      () => {
        onZoomChange(map.getZoom() ?? 13);
      }
    );

    return () => {
      listener.remove();
    };
  }, [map, onZoomChange]);

  return null;
}

// ========================================
// 地図操作ボタン
// ========================================
function MapControls() {
  const map = useMap();
  const [currentZoom, setCurrentZoom] = useState(13);

useEffect(() => {
  if (!map) return;

  const updateZoom = () => {
    setCurrentZoom(map.getZoom() ?? 13);
  };

  updateZoom();

  const listener = map.addListener("zoom_changed", updateZoom);

  return () => listener.remove();
}, [map]);
  const [isLocating, setIsLocating] = useState(false);

  // 現在地
  function handleCurrentLocation() {
    if (!map) return;

    if (!navigator.geolocation) {
      window.alert(
        "このブラウザでは現在地を取得できません。"
      );
      return;
    }

    setIsLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        map.panTo({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });

        map.setZoom(16);
        setIsLocating(false);
      },
      (error) => {
        console.error(
          "現在地の取得に失敗しました",
          error
        );

        setIsLocating(false);

        if (error.code === error.PERMISSION_DENIED) {
          window.alert(
            "位置情報の使用が許可されていません。"
          );
        } else {
          window.alert(
            "現在地を取得できませんでした。"
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  }

  const buttonStyle: CSSProperties = {
    width: "48px",
    height: "48px",
    borderRadius: "50%",
    border: "none",
    background: "#ffffff",
    color: "#333333",
    boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "26px",
    cursor: "pointer",
    padding: 0,
  };

  return (
    <div
      style={{
        position: "absolute",
        right: "16px",
        top: "78%",
        transform: "translateY(-50%)",
        zIndex: 10,
        display: "flex",
        flexDirection: "column",
        gap: "10px",
      }}
    >

      <button
        type="button"
        aria-label="現在地を表示"
        onClick={handleCurrentLocation}
        disabled={isLocating}
        style={{
          ...buttonStyle,
          color: "#1677e8",
          fontSize: "23px",
          opacity: isLocating ? 0.6 : 1,
        }}
      >
        {isLocating ? "…" : "➤"}
      </button>
    </div>
  );
}

// ========================================
// 施設検索
// ========================================
function PlaceSearch() {
  const map = useMap();
  const places = useMapsLibrary("places");

  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  // 入力内容から検索候補を取得
  useEffect(() => {
    if (!places || !query.trim()) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setIsSearching(true);

      try {
        const { suggestions: results = [] } =
          await places.AutocompleteSuggestion
            .fetchAutocompleteSuggestions({
              input: query,
              locationBias: {
                north: 36.75,
                south: 36.34,
                east: 136.85,
                west: 136.45,
              },
            });

        if (!cancelled) {
          setSuggestions(
            results.filter((item: any) => item.placePrediction)
          );
        }
      } catch (error) {
        console.error("施設検索に失敗しました", error);
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [places, query]);

  // 検索結果を選択
  async function handleSelect(suggestion: any) {
    if (!map) return;

    try {
      const place = suggestion.placePrediction.toPlace();

      await place.fetchFields({
        fields: ["displayName", "formattedAddress", "location"],
      });

      if (place.location) {
        map.panTo(place.location);
        map.setZoom(16);
      }

      setQuery(place.displayName?.toString() || query);
      setSuggestions([]);
      setIsOpen(false);
    } catch (error) {
      console.error("施設情報の取得に失敗しました", error);
      window.alert("施設情報を取得できませんでした。");
    }
  }

  return (
    <div
      style={{
        position: "absolute",
        top: "16px",
        left: "68px",
        right: "76px",
        zIndex: 40,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          background: "#ffffff",
          borderRadius: "12px",
          boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
          padding: "0 12px",
          minHeight: "46px",
        }}
      >

        <input
          type="text"
          value={query}
          placeholder="施設名・住所を検索"
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
          }}
          style={{
            flex: 1,
            minWidth: 0,
            height: "46px",
            border: "none",
            outline: "none",
            padding: "0 10px",
            fontSize: "14px",
            background: "transparent",
            color: "#333333",
          }}
        />

        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSuggestions([]);
              setIsOpen(false);
            }}
            style={{
              border: "none",
              background: "transparent",
              color: "#777777",
              fontSize: "20px",
              cursor: "pointer",
            }}
          >
            ×
          </button>
        )}
      </div>

      {isOpen && query.trim() && (
        <div
          style={{
            marginTop: "6px",
            background: "#ffffff",
            borderRadius: "12px",
            boxShadow: "0 3px 12px rgba(0,0,0,0.2)",
            overflow: "hidden",
          }}
        >
          {isSearching && (
            <div style={{ padding: "14px", color: "#777777", fontSize: "13px" }}>
              検索中...
            </div>
          )}

          {!isSearching && suggestions.length === 0 && (
            <div style={{ padding: "14px", color: "#777777", fontSize: "13px" }}>
              検索候補がありません
            </div>
          )}

          {suggestions.map((item: any, index: number) => (
            <button
              key={index}
              type="button"
              onClick={() => handleSelect(item)}
              style={{
                display: "block",
                width: "100%",
                padding: "13px 14px",
                border: "none",
                borderBottom: "1px solid #eeeeee",
                background: "#ffffff",
                textAlign: "left",
                cursor: "pointer",
                color: "#333333",
                fontSize: "14px",
              }}
            >
              <div style={{ fontWeight: 600 }}>
                {item.placePrediction.text.toString()}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ========================================
// 投稿一覧・選択した投稿の詳細
// ========================================
function PostBottomSheet({
  posts,
  selectedPost,
  onSelectPost,
  onClose,
}: {
  posts: PostSummary[];
  selectedPost: PostSummary;
  onSelectPost: (post: PostSummary) => void;
  onClose: () => void;
}) {
  const map = useMap();

  // 選択中の投稿を先頭にする
  const sortedPosts = [
    ...posts.filter(
      (post) => post.id === selectedPost.id
    ),
    ...posts.filter(
      (post) => post.id !== selectedPost.id
    ),
  ];

  // 一覧から投稿を選択
  function handleSelect(post: PostSummary) {
    onSelectPost(post);

    map?.panTo({
      lat: post.lat,
      lng: post.lng,
    });
  }

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 30,
        height: "min(65dvh, 600px)",
        minHeight: "300px",
        background: "#ffffff",
        borderRadius: "20px 20px 0 0",
        boxShadow: "0 -4px 20px rgba(0,0,0,0.18)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* 上部のつまみ */}
      <div
        style={{
          padding: "10px 0 6px",
          display: "flex",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: "42px",
            height: "5px",
            borderRadius: "10px",
            background: "#d5d5d5",
          }}
        />
      </div>

      {/* 一覧のタイトル */}
      <div
        style={{
          padding: "8px 18px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid #eeeeee",
          flexShrink: 0,
        }}
      >
        <div>
          <div
            style={{
              fontSize: "18px",
              fontWeight: 700,
              color: "#333333",
            }}
          >
            カラス目撃情報
          </div>

          <div
            style={{
              marginTop: "3px",
              fontSize: "12px",
              color: "#888888",
            }}
          >
            {posts.length}件の投稿
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="一覧を閉じる"
          style={{
            width: "36px",
            height: "36px",
            border: "none",
            borderRadius: "50%",
            background: "#f1f1f1",
            color: "#555555",
            fontSize: "23px",
            cursor: "pointer",
          }}
        >
          ×
        </button>
      </div>

      {/* 投稿一覧 */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          overscrollBehavior: "contain",
        }}
      >
        {sortedPosts.map((post) => {
          const isSelected =
            post.id === selectedPost.id;

          return (
            <div
              key={post.id}
              onClick={() => handleSelect(post)}
              style={{
                padding: "15px 16px",
                borderBottom: "1px solid #dddddd",
                background: isSelected
                  ? "#edf4ff"
                  : "#ffffff",
                cursor: "pointer",
              }}
            >
              {/* 場所・日時・羽数 */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                }}
              >
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      fontSize: "16px",
                      fontWeight: 700,
                      color: "#333333",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {post.place_name || "場所不明"}
                  </div>

                  <div
                    style={{
                      marginTop: "5px",
                      fontSize: "13px",
                      color: "#66809a",
                    }}
                  >
                    {formatObservedAt(post.observed_at)}
                    {" "}
                    {post.crow_count ?? "不明"}羽
                  </div>
                </div>

                {isSelected && (
                  <span
                    style={{
                      fontSize: "12px",
                      color: "#315b45",
                      fontWeight: 700,
                    }}
                  >
                    選択中
                  </span>
                )}
              </div>

              {/* 選択した投稿だけ詳細を表示 */}
              {isSelected && (
                <div
                  style={{
                    marginTop: "13px",
                    paddingTop: "12px",
                    borderTop: "1px solid #d9e3ef",
                  }}
                >
                  {/* 写真が登録されている場合だけ表示 */}
                  {post.photo_url && (
                    <div
                      style={{
                        width: "100%",
                        marginBottom: "12px",
                        borderRadius: "10px",
                        overflow: "hidden",
                        background: "#f0f0f0",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={post.photo_url}
                        alt="カラスの目撃写真"
                        style={{
                          display: "block",
                          width: "100%",
                          maxHeight: "240px",
                          aspectRatio: "16 / 9",
                          objectFit: "cover",
                        }}
                      />
                    </div>
                  )}

                  <div
                    style={{
                      fontSize: "14px",
                      color: "#444444",
                      marginBottom: "10px",
                    }}
                  >
                    目撃日時：
                    {formatObservedAt(post.observed_at)}
                  </div>

                  <div
                    style={{
                      fontSize: "14px",
                      color: "#444444",
                      marginBottom: "12px",
                    }}
                  >
                    羽数：
                    {post.crow_count ?? "不明"} 羽
                  </div>

                  {/* 詳細ページへ移動 */}
                  <Link
                    href={`/posts/${post.id}`}
                    onClick={(event) =>
                      event.stopPropagation()
                    }
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: "100%",
                      minHeight: "42px",
                      borderRadius: "8px",
                      background: "#315b45",
                      color: "#ffffff",
                      fontSize: "14px",
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    詳細を見る →
                  </Link>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}


 // ========================================
 // マップ表示コンポーネント
 // ========================================
function CrowMapSection({
  posts,
}: {
  posts: PostSummary[];
}) {
  const apiKey =
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";

  // 選択した投稿
  const [selectedPost, setSelectedPost] =
    useState<PostSummary | null>(null);

  // 選択したピンに含まれる投稿
  const [selectedPosts, setSelectedPosts] =
    useState<PostSummary[]>([]);

  // 現在のズーム倍率
  const [zoom, setZoom] = useState(13);
  const [isLegendOpen, setIsLegendOpen] = useState(false);

  const MIN_ZOOM = 13;

  const handleZoomChange = useMemo(
    () => (nextZoom: number) => {
      setZoom(nextZoom);
    },
    []
  );

  // 50ピクセル以内の投稿を統合
  const postGroups = useMemo(
    () => groupNearbyPosts(posts, zoom, 50),
    [posts, zoom]
  );

  // 各ピンに含まれるカラスの羽数
  const groupCrowCounts = useMemo(
    () => postGroups.map((group) => getGroupCrowCount(group)),
    [postGroups]
  );

  // 最小羽数・最大羽数
  const minCrowCount =
    groupCrowCounts.length > 0
      ? Math.min(...groupCrowCounts)
      : 0;

  const maxCrowCount =
    groupCrowCounts.length > 0
      ? Math.max(...groupCrowCounts)
      : 0;

  // 金沢市の初期表示位置
  const defaultCenter = {
    lat: 36.5613,
    lng: 136.6562,
  };

  // 一覧を閉じる
  function handleCloseBottomSheet() {
    setSelectedPost(null);
    setSelectedPosts([]);
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        margin: 0,
        padding: 0,
        border: "none",
        borderRadius: 0,
        overflow: "hidden",
      }}
    >
<APIProvider apiKey={apiKey}>
  <Map
    defaultCenter={defaultCenter}
    defaultZoom={13}
    minZoom={12}
    zoomControl={false}
    restriction={{
      latLngBounds: {
        north: 36.75,
        south: 36.34,
        east: 136.85,
        west: 136.45,
      },
      strictBounds: true,
    }}
    gestureHandling="greedy"
    disableDefaultUI={true}
    clickableIcons={false}
styles={[
  // 飲食店・店舗など
  {
    featureType: "poi.business",
    stylers: [{ visibility: "off" }],
  },
  // 観光スポット・病院・ホテルなどの施設
  {
    featureType: "poi",
    stylers: [{ visibility: "off" }],
  },
]}
    style={{
      width: "100%",
      height: "100%",
    }}
        >
          {/* ズーム倍率の監視 */}
          <ZoomTracker
            onZoomChange={handleZoomChange}
          />


{/* 通常のピン表示・羽数による色分け */}
{postGroups.map((group, index) => {
  const {
    representative,
    items,
  } = group;

  // ピンに含まれる投稿数
  const count = items.length;

  const title =
    count > 1
      ? `${representative.place_name || "カラス目撃情報"}（周辺${count}件）`
      : representative.place_name ||
        "カラス目撃情報";

  // グループ内のカラスの合計羽数
  const totalCrowCount =
    groupCrowCounts[index];

  // 羽数に応じたピンの色
  const markerColor = getCrowCountColor(
    totalCrowCount,
    minCrowCount,
    maxCrowCount
  );

  // ピンの縁取りを色に応じて変更
  const ratio =
    maxCrowCount === minCrowCount
      ? 0.5
      : (totalCrowCount - minCrowCount) /
        (maxCrowCount - minCrowCount);

  // ピンの色に応じて数字の色を変更
  const labelColor =
    ratio > 0.5
      ? "#ffffff"
      : "#111111";

  // 2件以上の場合だけ数字を表示
  const label =
    count > 1
      ? {
          text: String(count),
          color: labelColor,
          fontSize: "14px",
          fontWeight: "bold",
        }
      : undefined;

  return (
    <Marker
      key={group.id}
      position={{
        lat: representative.lat,
        lng: representative.lng,
      }}
      label={label}
      title={`${title}・合計${totalCrowCount}羽`}
      clickable={true}
      icon={{
        path: "M 0,0 C -1.5,-2 -10,-11 -10,-17 A 10,10 0 1,1 10,-17 C 10,-11 1.5,-2 0,0 Z",
        fillColor: markerColor,
        fillOpacity: 1,
        strokeColor:
          ratio > 0.55
            ? "#ffffff"
            : "#555555",
        strokeWeight: 1.5,
        scale: 1,
        anchor: new google.maps.Point(0, 0),

        // 数字をピンの中央に配置
        labelOrigin: new google.maps.Point(0, -17),
      }}
      onClick={(event) => {
        event.domEvent?.stopPropagation();

        // 代表投稿を選択
        setSelectedPost(representative);

        // 選択したピンに含まれる投稿だけを保存
        setSelectedPosts(items);
      }}
    />
  );
})}

        </Map>

        {/* 地図操作ボタン */}
        <MapControls />
        
        {/* 施設検索 */}
        <PlaceSearch />
{/* マーカーの説明ボタン */}
<button
  type="button"
  aria-label="マーカーの説明"
  aria-expanded={isLegendOpen}
  onClick={() => setIsLegendOpen((prev) => !prev)}
style={{
  position: "absolute",
  top: "16px",
  left: "16px",
  zIndex: 45,
  width: "40px",
  height: "40px",
  borderRadius: "50%",
  border: "none",
  background: "#ffffff",
  color: "#315b45",
  boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
  fontSize: "22px",
  fontWeight: 700,
  cursor: "pointer",
}}
>
  ？
</button>

{/* マーカーの説明パネル */}
{/* 説明パネル表示中の背景タップ領域 */}
{isLegendOpen && (
  <div
    onClick={() => setIsLegendOpen(false)}
    style={{
      position: "absolute",
      inset: 0,
      zIndex: 33,
      background: "transparent",
    }}
  />
)}
{isLegendOpen && (
  <div
    style={{
      position: "absolute",
      top: "64px",
      left: "16px",
      zIndex: 35,
      width: "min(270px, calc(100% - 32px))",
      padding: "14px",
      borderRadius: "12px",
      background: "#ffffff",
      boxShadow: "0 3px 12px rgba(0,0,0,0.2)",
      color: "#333333",
    }}
  >
    <div
      style={{
        fontSize: "15px",
        fontWeight: 700,
        marginBottom: "12px",
      }}
    >
      マーカーの見方
    </div>

    {[
      { color: "#ffffff", text: "白色に近い：羽数が少ない" },
      { color: "#888888", text: "灰色：羽数が中程度" },
      { color: "#222222", text: "黒色に近い：羽数が多い" },
    ].map((item) => (
      <div
        key={item.text}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          marginBottom: "10px",
          fontSize: "13px",
        }}
      >
        <div
          style={{
            width: "18px",
            height: "18px",
            flexShrink: 0,
            borderRadius: "50%",
            background: item.color,
            border: "1px solid #777777",
          }}
        />
        {item.text}
      </div>
    ))}

    <div
      style={{
        fontSize: "13px",
        borderTop: "1px solid #eeeeee",
        paddingTop: "10px",
      }}
    >
      ピンの数字：まとめられた投稿件数
    </div>
  </div>
)}

        {/* GPS でカラスを追跡（GPS ボタン・再生パネル・目印・軌跡） */}
        <GpsLayer />

        {/* ピン選択時の投稿一覧 */}
        {selectedPost && (
          <PostBottomSheet
            posts={selectedPosts}
            selectedPost={selectedPost}
            onSelectPost={setSelectedPost}
            onClose={handleCloseBottomSheet}
          />
        )}
      </APIProvider>
    </div>
  );
}

// ========================================
// ホーム画面
// ========================================
export default function Home() {
  const [posts, setPosts] = useState<PostSummary[]>([]);

  const adminTapCount = useRef(0);
  const adminTapTimer = useRef<number | null>(null);

  // ========================================
  // 管理者モード
  // ========================================
  async function handleAdminTriggerClick() {
    adminTapCount.current += 1;

    if (adminTapTimer.current !== null) {
      window.clearTimeout(adminTapTimer.current);
    }

    if (adminTapCount.current < 3) {
      adminTapTimer.current = window.setTimeout(() => {
        adminTapCount.current = 0;
        adminTapTimer.current = null;
      }, 1500);

      return;
    }

    adminTapCount.current = 0;
    adminTapTimer.current = null;

    const pin = window.prompt(
      "管理者パスワード（4桁）を入力してください"
    );

    if (pin === null) return;

    if (!/^\d{4}$/.test(pin)) {
      window.alert(
        "パスワードは4桁の数字で入力してください。"
      );
      return;
    }

    try {
      if (!(await verifyAdminDeletePin(pin))) {
        window.alert("パスワードが違います。");
        return;
      }

      unlockAdminDelete(pin);

      window.alert(
        "管理者モードを有効にしました。投稿の詳細画面に削除ボタンが表示されます。"
      );
    } catch (error) {
      window.alert(
        error instanceof Error
          ? error.message
          : "管理者設定を確認できませんでした。"
      );
    }
  }

  // ========================================
  // 投稿情報の取得・60秒ごとの更新
  // ========================================
  useEffect(() => {
    let isActive = true;
    let isLoadingPosts = false;

    async function loadPosts() {
      if (!isActive || isLoadingPosts) return;

      isLoadingPosts = true;

      try {
        const data = await getPosts();

        if (isActive) {
          setPosts(data);
        }
      } catch (error) {
        console.error(
          "投稿の取得に失敗しました",
          error
        );
      } finally {
        isLoadingPosts = false;
      }
    }

    // 初回読み込み
    void loadPosts();

    // ページが表示されたときに再取得
    function refreshWhenVisible() {
      if (document.visibilityState === "visible") {
        void loadPosts();
      }
    }

    // 60秒ごとに更新
    const refreshInterval = window.setInterval(
      refreshWhenVisible,
      60_000
    );

    // タブが再び表示されたときにも更新
    document.addEventListener(
      "visibilitychange",
      refreshWhenVisible
    );

    return () => {
      isActive = false;

      window.clearInterval(refreshInterval);

      document.removeEventListener(
        "visibilitychange",
        refreshWhenVisible
      );

      if (adminTapTimer.current !== null) {
        window.clearTimeout(adminTapTimer.current);
        adminTapTimer.current = null;
      }
    };
  }, []);

  // ========================================
  // 画面表示
  // ========================================
  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100dvh",
        margin: 0,
        padding: 0,
        overflow: "hidden",
        background: "#ffffff",
        border: "none",
        borderRadius: 0,
        boxShadow: "none",
        isolation: "isolate",
      }}
    >
      {/* 全画面マップ */}
      <Suspense
        fallback={
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#ffffff",
            }}
          >
            地図を読み込み中...
          </div>
        }
      >
        <CrowMapSection posts={posts} />
      </Suspense>

      
{/* 下部ナビゲーションバー */}
<nav
  style={{
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 25,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-around",
    padding: "8px 12px calc(8px + env(safe-area-inset-bottom))",
    background: "#ffffff",
    borderTop: "1px solid #eeeeee",
    boxShadow: "0 -2px 10px rgba(0,0,0,0.08)",
  }}
>
  {/* マップ */}
  <Link
    href="/"
    aria-label="マップ"
    style={{
      flex: 1,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "4px",
      padding: "7px 0",
      borderRadius: "14px",
      background: "#edf0f3",
      color: "#315b45",
      textDecoration: "none",
      WebkitTapHighlightColor: "transparent",
    }}
  >
    <svg width="23" height="23" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
      <path d="M9 3v15M15 6v15" />
    </svg>
    <span style={{ fontSize: "11px", fontWeight: 700 }}>
      マップ
    </span>
  </Link>

  {/* 投稿する */}
  <Link
    href="/post"
    aria-label="目撃情報を投稿する"
    style={{
      flex: 1,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "4px",
      padding: "7px 0",
      borderRadius: "14px",
      color: "#555555",
      textDecoration: "none",
      WebkitTapHighlightColor: "transparent",
    }}
  >
    <svg width="23" height="23" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
    <span style={{ fontSize: "11px", fontWeight: 600 }}>
      投稿する
    </span>
  </Link>

  {/* マイページ */}
  <Link
    href="/mypage"
    aria-label="マイページを開く"
    style={{
      flex: 1,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: "4px",
      padding: "7px 0",
      borderRadius: "14px",
      color: "#555555",
      textDecoration: "none",
      WebkitTapHighlightColor: "transparent",
    }}
  >
    <svg width="23" height="23" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </svg>
    <span style={{ fontSize: "11px", fontWeight: 600 }}>
      マイページ
    </span>
  </Link>
</nav>

      {/* 管理者モード起動用の透明なクリック領域 */}
      <button
        type="button"
        aria-label="管理者モード"
        onClick={handleAdminTriggerClick}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "44px",
          height: "44px",
          opacity: 0,
          border: "none",
          padding: 0,
          zIndex: 40,
          cursor: "default",
        }}
      />
    </main>
  );
}
