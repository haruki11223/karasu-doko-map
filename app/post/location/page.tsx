"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { APIProvider, Map, Marker, useMap, useMapsLibrary, type MapMouseEvent } from "@vis.gl/react-google-maps";
import { getNearestLandmarkLabel } from "./landmarks";
import "./location.css";

type SelectedLocation = { place: string; lat: number; lng: number };
const kanazawaCenter = { lat: 36.5613, lng: 136.6562 };

function PlaceSearch({ onSelect }: { onSelect: (location: SelectedLocation) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const map = useMap();
  const places = useMapsLibrary("places");

  useEffect(() => {
    if (!containerRef.current || !map || !places) return;

    const search = new places.PlaceAutocompleteElement({ includedRegionCodes: ["jp"] });
    search.setAttribute("placeholder", "場所を検索");
    containerRef.current.replaceChildren(search);

    const handleSelect = async (event: Event) => {
      const selection = event as google.maps.places.PlacePredictionSelectEvent;
      const place = selection.placePrediction.toPlace();
      await place.fetchFields({ fields: ["displayName", "formattedAddress", "location"] });
      if (!place.location) return;

      const lat = Number(place.location.lat().toFixed(3));
      const lng = Number(place.location.lng().toFixed(3));
      onSelect({
        lat,
        lng,
        place: place.displayName || place.formattedAddress || "選択した場所",
      });
      map.panTo(place.location);
      map.setZoom(17);
    };

    search.addEventListener("gmp-select", handleSelect);
    return () => {
      search.removeEventListener("gmp-select", handleSelect);
      search.remove();
    };
  }, [map, onSelect, places]);

  return <div ref={containerRef} className="location-search-container" />;
}

export default function PostLocationPage() {
  const router = useRouter();
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
  const [selected, setSelected] = useState<SelectedLocation | null>(null);
  const selectLocation = useCallback((location: SelectedLocation) => {
    setSelected(location);
  }, []);

  function handleMapClick(event: MapMouseEvent) {
    const point = event.detail.latLng;
    if (!point) return;
    const lat = Number(point.lat.toFixed(3));
    const lng = Number(point.lng.toFixed(3));
    setSelected({ lat, lng, place: getNearestLandmarkLabel(point.lat, point.lng) });
  }

  function confirmLocation() {
    if (!selected) return;
    sessionStorage.setItem("postLocation", JSON.stringify(selected));
    router.push("/post");
  }

  return (
    <main className="location-picker">
      {apiKey ? (
        <APIProvider apiKey={apiKey}>
          <Map
            className="location-picker-map"
            defaultCenter={kanazawaCenter}
            defaultZoom={13}
            minZoom={13}
            restriction={{ latLngBounds: { north: 36.75, south: 36.34, east: 136.85, west: 136.45 }, strictBounds: true }}
            gestureHandling="greedy"
            disableDefaultUI={false}
            mapTypeControl={false}
            fullscreenControl={false}
            clickableIcons={false}
            onClick={handleMapClick}
          >
            {selected && <Marker position={{ lat: selected.lat, lng: selected.lng }} title="選択した場所" />}
            <PlaceSearch onSelect={selectLocation} />
          </Map>
          <div className="location-picker-top">
            <Link className="location-picker-back" href="/post" aria-label="投稿画面に戻る">‹</Link>
          </div>
          <div className="location-picker-bottom">
            <p aria-live="polite">{selected?.place ?? "地図をタップするか、地名を検索してください"}</p>
            {selected && <p className="location-picker-distance-note">距離は添付の目印データにある座標からの目安です。</p>}
            <button type="button" onClick={confirmLocation} disabled={!selected}>この場所に決定</button>
          </div>
        </APIProvider>
      ) : (
        <div className="location-picker-message">Google Maps API キーが設定されていません。</div>
      )}
    </main>
  );
}
