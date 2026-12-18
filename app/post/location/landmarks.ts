export type Landmark = { name: string; lat: number; lng: number };

export const LANDMARKS: Landmark[] = [
  // 金沢市
  { name: "金沢城公園", lat: 36.565, lng: 136.659 },
  { name: "兼六園", lat: 36.5621, lng: 136.6626 },
  { name: "金沢駅", lat: 36.578, lng: 136.648 },
  { name: "香林坊", lat: 36.5622, lng: 136.6545 },
  { name: "片町", lat: 36.5585, lng: 136.6535 },
  { name: "近江町市場", lat: 36.5716, lng: 136.6564 },
  { name: "ひがし茶屋街", lat: 36.5725, lng: 136.6662 },
  { name: "金沢21世紀美術館", lat: 36.5609, lng: 136.6582 },
  { name: "尾山神社", lat: 36.5654, lng: 136.6556 },
  { name: "長町武家屋敷跡", lat: 36.562, lng: 136.651 },
  { name: "犀川大橋", lat: 36.556, lng: 136.654 },
  { name: "浅野川大橋", lat: 36.5712, lng: 136.6635 },
  { name: "卯辰山", lat: 36.5745, lng: 136.676 },
  { name: "にし茶屋街", lat: 36.554, lng: 136.65 },
  { name: "玉川公園", lat: 36.568, lng: 136.65 },
  { name: "金沢市役所", lat: 36.5613, lng: 136.6562 },
  { name: "泉野", lat: 36.545, lng: 136.656 },
  { name: "小立野", lat: 36.552, lng: 136.675 },
  { name: "鳴和", lat: 36.585, lng: 136.68 },
  { name: "東金沢駅", lat: 36.5895, lng: 136.673 },
  { name: "西金沢駅", lat: 36.5527, lng: 136.6226 },
  { name: "石川県庁", lat: 36.5947, lng: 136.6256 },
  { name: "金沢港", lat: 36.612, lng: 136.61 },
  { name: "金石", lat: 36.599, lng: 136.595 },
  { name: "大野", lat: 36.614, lng: 136.6 },
  { name: "健民海浜公園", lat: 36.608, lng: 136.59 },
  { name: "有松", lat: 36.542, lng: 136.641 },
  { name: "大乗寺丘陵公園", lat: 36.53, lng: 136.656 },
  { name: "額", lat: 36.517, lng: 136.63 },
  { name: "金沢大学 角間", lat: 36.5445, lng: 136.705 },
  { name: "森本駅", lat: 36.619, lng: 136.705 },
  { name: "粟崎", lat: 36.637, lng: 136.642 },
  { name: "湯涌温泉", lat: 36.485, lng: 136.757 },
  // 野々市市
  { name: "野々市市役所", lat: 36.5194, lng: 136.6098 },
  { name: "IR野々市駅", lat: 36.5417, lng: 136.5981 },
  { name: "野々市駅（北鉄）", lat: 36.5365, lng: 136.6209 },
  { name: "野々市工大前駅", lat: 36.5329, lng: 136.6218 },
  { name: "金沢工業大学", lat: 36.5299, lng: 136.6272 },
  { name: "石川県立大学", lat: 36.5065, lng: 136.5968 },
];

function distanceMeters(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadiusMeters = 6_371_000;
  const latDifference = radians(toLat - fromLat);
  const lngDifference = radians(toLng - fromLng);
  const arc = Math.sin(latDifference / 2) ** 2
    + Math.cos(radians(fromLat)) * Math.cos(radians(toLat)) * Math.sin(lngDifference / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

export function getNearestLandmarkLabel(lat: number, lng: number) {
  let nearest: Landmark | undefined;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const landmark of LANDMARKS) {
    const distance = distanceMeters(lat, lng, landmark.lat, landmark.lng);
    if (distance < nearestDistance) {
      nearest = landmark;
      nearestDistance = distance;
    }
  }

  if (!nearest) return "選択した場所";
  const roundedDistance = Math.max(10, Math.round(nearestDistance / 10) * 10);
  return `${nearest.name}から約${roundedDistance.toLocaleString("ja-JP")}m`;
}
