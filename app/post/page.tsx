"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { createPost } from "@/lib/posts";
import { uploadPhoto } from "@/lib/photos";
import { getNearestLandmarkLabel } from "./location/landmarks";
import "./post.css";

function getCurrentLocalDateTime() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

export default function PostPage() {
  const [crowCount, setCrowCount] = useState("");
  const [observedAt, setObservedAt] = useState("");
  const [selectedDateShortcut, setSelectedDateShortcut] = useState<number | null>(null);
  const [selectedTimeShortcut, setSelectedTimeShortcut] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [locationMessage, setLocationMessage] = useState("");
  const [placeName, setPlaceName] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [coordinates, setCoordinates] = useState<{ lat: number; lng: number } | null>(null);

  function setObservedDate(daysAgo: number) {
    const date = new Date();
    date.setDate(date.getDate() - daysAgo);
    const datePart = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    const timePart = observedAt.split("T")[1] ?? "08:00";
    setObservedAt(`${datePart}T${timePart}`);
    setSelectedDateShortcut(daysAgo);
  }

  function setObservedTime(hour: number) {
    const datePart = observedAt.split("T")[0] || (() => {
      const today = new Date();
      return [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, "0"),
        String(today.getDate()).padStart(2, "0"),
      ].join("-");
    })();
    setObservedAt(`${datePart}T${String(hour).padStart(2, "0")}:00`);
    setSelectedTimeShortcut(hour);
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const savedLocation = sessionStorage.getItem("postLocation");
      if (!savedLocation) return;
      try {
        const location = JSON.parse(savedLocation) as { place: string; lat: number; lng: number };
        setPlaceName(location.place);
        setCoordinates({ lat: location.lat, lng: location.lng });
        setLocationMessage("地図から場所を選択しました。");
      } catch {
        // 不正な一時データは下で削除します。
      }
      sessionStorage.removeItem("postLocation");
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0];
    setPhotoError("");
    setPhoto(null);
    setPhotoPreview("");

    if (!selectedFile) return;
    if (!selectedFile.type.startsWith("image/")) {
      setPhotoError("画像ファイルを選択してください。");
      event.target.value = "";
      return;
    }

    setPhoto(selectedFile);
    setPhotoPreview(URL.createObjectURL(selectedFile));
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationMessage("このブラウザーでは現在地を取得できません。");
      return;
    }

    setIsLocating(true);
    setLocationMessage("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const lat = Number(coords.latitude.toFixed(3));
        const lng = Number(coords.longitude.toFixed(3));
        setCoordinates({ lat, lng });
        setPlaceName(getNearestLandmarkLabel(coords.latitude, coords.longitude));
        setLocationMessage("現在地を場所に設定しました。");
        setIsLocating(false);
      },
      (error) => {
        setLocationMessage(error.code === error.PERMISSION_DENIED
          ? "位置情報が許可されていません。ブラウザーの設定を確認してください。"
          : "現在地を取得できませんでした。もう一度お試しください。");
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10000 },
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const selectedCoordinates = coordinates;

    if (!selectedCoordinates) {
              setLocationMessage("投稿する前に、地図から場所を選んでください。");
      setNotice("位置情報を取得してから投稿してください。");
      setNoticeIsError(true);
      return;
    }

    if (!form.reportValidity()) {
      setNotice("必須項目を入力してください。赤い「*」が付いた項目をご確認ください。");
      setNoticeIsError(true);
      return;
    }

    const formData = new FormData(form);
    setIsSubmitting(true);
    setNotice("");
    setNoticeIsError(false);

    try {
      const photoUrl = photo ? await uploadPhoto(photo) : undefined;
      await createPost({
        lat: selectedCoordinates.lat,
        lng: selectedCoordinates.lng,
        place_name: placeName,
        crow_count: Number(formData.get("crow_count")),
        observed_at: new Date(String(formData.get("observed_at"))).toISOString(),
        note: String(formData.get("note") ?? "").trim(),
        photo_url: photoUrl,
      });

      setNotice("投稿を保存しました。");
      form.reset();
      setCrowCount("");
      setObservedAt("");
      setSelectedDateShortcut(null);
      setSelectedTimeShortcut(null);
      setNote("");
      setPhoto(null);
      setPhotoPreview("");
      setCoordinates(null);
      setPlaceName("");
      setLocationMessage("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "投稿を保存できませんでした。入力内容を確認して、もう一度お試しください。");
      setNoticeIsError(true);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="地図に戻る">
          <span className="brand-mark" aria-hidden="true">烏</span>
          <span>カラスどこマップ</span>
        </Link>
        <Link className="topbar-note" href="/">地図に戻る ←</Link>
      </header>

      <div className="page-content">
        <section className="intro" aria-labelledby="page-title">
          <p className="eyebrow"><span className="eyebrow-dot" /> SIGHTING REPORT</p>
          <h1 id="page-title">目撃情報を投稿</h1>
          <p className="intro-copy">わかる範囲で入力してください。</p>
        </section>

        <section className="form-card" aria-labelledby="form-title">
          <div className="card-heading">
            <div>
              <h2 id="form-title">投稿内容</h2>
              <p>場所と目撃情報を入力してください。</p>
            </div>
            <span className="required-note"><span>*</span> 必須項目</span>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="field-group">
              <label htmlFor="place">場所 <span className="required-mark">*</span></label>
              <input type="hidden" name="place" value={placeName} />
              <div className="location-choice-row">
                <Link className="location-button" href="/post/location">地図から場所を選ぶ</Link>
                <button className="location-button" type="button" onClick={useCurrentLocation} disabled={isLocating}>
                  {isLocating ? "取得中…" : "現在地を場所にする"}
                </button>
              </div>
              {placeName && <p className="field-hint">選択中：{placeName}</p>}
              {locationMessage && <p className="inline-message" role="status">{locationMessage}</p>}
            </div>

            <div className="field-grid">
              <div className="field-group">
                <label htmlFor="crow-count">見かけた羽数 <span className="required-mark">*</span></label>
                <div className="count-control">
                  <button className="count-stepper" type="button" aria-label="羽数を1羽減らす" disabled={!crowCount || Number(crowCount) <= 1} onClick={() => setCrowCount(String(Math.max(1, Number(crowCount) - 1)))}>−</button>
                  <div className="count-input-wrap">
                    <input id="crow-count" name="crow_count" type="number" min="1" max="1000" placeholder="例：5" value={crowCount} onChange={(event) => { const nextCount = event.target.value; if (nextCount.startsWith("-")) return; setCrowCount(nextCount); }} required />
                    <span>羽</span>
                  </div>
                  <button className="count-stepper" type="button" aria-label="羽数を1羽増やす" disabled={Number(crowCount) >= 1000} onClick={() => setCrowCount(String(Math.min(1000, (Number(crowCount) || 0) + 1)))}>＋</button>
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="observed-at">見かけた日時 <span className="required-mark">*</span></label>
                <div className="quick-picks" aria-label="日付を簡単に入力">
                  {[{ label: "今日", days: 0 }, { label: "昨日", days: 1 }, { label: "2日前", days: 2 }, { label: "3日前", days: 3 }, { label: "7日前", days: 7 }].map(({ label, days }) => (
                    <button className={`quick-pick${selectedDateShortcut === days ? " is-selected" : ""}`} key={label} type="button" aria-pressed={selectedDateShortcut === days} onClick={() => setObservedDate(days)}>{label}</button>
                  ))}
                </div>
                <div className="quick-picks time-picks" aria-label="時間帯を簡単に入力">
                  {[{ label: "朝", hour: 8 }, { label: "昼", hour: 12 }, { label: "夜", hour: 20 }].map(({ label, hour }) => (
                    <button className={`quick-pick${selectedTimeShortcut === hour ? " is-selected" : ""}`} key={label} type="button" aria-pressed={selectedTimeShortcut === hour} onClick={() => setObservedTime(hour)}>{label} <span>{String(hour).padStart(2, "0")}:00</span></button>
                  ))}
                </div>
                <input id="observed-at" name="observed_at" type="datetime-local" max={getCurrentLocalDateTime()} value={observedAt} onChange={(event) => { setObservedAt(event.target.value); setSelectedDateShortcut(null); setSelectedTimeShortcut(null); }} required />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="note">メモ <span className="optional-label">任意</span></label>
              <textarea id="note" name="note" rows={4} maxLength={500} placeholder="カラスの様子や周辺の被害などを入力してください。" value={note} onChange={(event) => setNote(event.target.value)} />
              <p className="field-hint">個人が特定できる情報は入力しないでください。</p>
              <p className="field-hint">残り {500 - note.length} 文字</p>
            </div>

            <div className="field-group">
              <label htmlFor="photo">写真 <span className="optional-label">任意</span></label>
              <label className={`upload-box${photoPreview ? " has-photo" : ""}`} htmlFor="photo">
                {photoPreview ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="photo-preview" src={photoPreview} alt="選択した写真のプレビュー" />
                    <span className="upload-change">写真を変更</span>
                  </>
                ) : (
                  <>
                    <span className="upload-icon" aria-hidden="true">＋</span>
                    <span className="upload-title">写真を選択</span>
                    <span className="upload-hint">画像を選択すると投稿時に自動調整します</span>
                  </>
                )}
                <input id="photo" name="photo" type="file" accept="image/*" onChange={handlePhotoChange} />
              </label>
              <p className="field-hint">撮影した写真に人物や個人情報が写っている場合は、投稿前にぼかすなどの配慮をお願いします。</p>
              {photo && <p className="field-hint">選択済み（{Math.max(1, Math.round(photo.size / 1024))}KB）。投稿時に縮小・圧縮し、位置情報を含む画像情報を除去します。</p>}
              {photoError && <p className="error-message" role="alert">{photoError}</p>}
            </div>

            {notice && <p className={`submit-notice${noticeIsError ? " is-error" : ""}`} role={noticeIsError ? "alert" : "status"}>{notice}</p>}
            {!noticeIsError && notice.startsWith("投稿を保存しました") && <Link className="location-button" href="/">地図に戻る</Link>}
            <button className="submit-button" type="submit" disabled={isSubmitting}>{isSubmitting ? "投稿を保存中…" : "投稿する"} <span aria-hidden="true">→</span></button>
            <p className="privacy-note"><span aria-hidden="true">◇</span> 位置情報は安全のため約100m単位に丸めて記録し、地図に表示します。</p>
          </form>
        </section>
        <footer className="page-footer">カラスどこマップ <span>·</span> 金沢市内の目撃情報共有プロジェクト</footer>
      </div>
    </main>
  );
}
