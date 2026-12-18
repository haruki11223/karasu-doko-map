"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import "./mypage.css";

type Screen = "home" | "points" | "profile" | "profile-edit" | "posts" | "post-detail";
type DialogAction = "logout" | "delete" | null;

type Profile = {
  name: string;
  email: string;
};

type SamplePost = {
  title: string;
  place: string;
  date: string;
  count: number;
  note: string;
};

const screenTitles: Record<Screen, string> = {
  home: "マイページ",
  points: "ポイント履歴",
  profile: "プロフィール",
  "profile-edit": "登録情報の編集",
  posts: "自分の投稿",
  "post-detail": "投稿の詳細",
};

const samplePosts: SamplePost[] = [
  {
    title: "カラスを3羽見かけました",
    place: "金沢市広坂",
    date: "2026年11月6日 08:20",
    count: 3,
    note: "近くの木にとまっていました",
  },
  {
    title: "公園のごみ置き場付近",
    place: "金沢市兼六町",
    date: "2026年11月4日 17:40",
    count: 5,
    note: "ごみ置き場の周辺に集まっていました",
  },
  {
    title: "電線に集まっています",
    place: "金沢市本多町",
    date: "2026年10月29日 16:15",
    count: 2,
    note: "電線にとまっていました",
  },
];

const sampleHistory = [
  { title: "目撃情報を投稿", date: "2026年11月6日", amount: "+10 pt", kind: "plus" },
  { title: "写真付き投稿ボーナス", date: "2026年11月5日", amount: "+5 pt", kind: "plus" },
  { title: "ポイントを利用", date: "2026年11月3日", amount: "−20 pt", kind: "minus" },
  { title: "目撃情報を投稿", date: "2026年10月29日", amount: "+10 pt", kind: "plus" },
];

function RowIcon({ kind }: { kind: "list" | "logout" }) {
  return (
    <span className="mypage-row-icon" aria-hidden="true">
      <svg viewBox="0 0 20 20">
        {kind === "list" ? (
          <path d="M4 5h12M4 9h12M4 13h9M4 16h8" />
        ) : (
          <path d="M8 4H4v12h4M11 6l4 4-4 4M7 10h8" />
        )}
      </svg>
    </span>
  );
}

export default function MyPage() {
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>("home");
  const [screenHistory, setScreenHistory] = useState<Screen[]>([]);
  const [profile, setProfile] = useState<Profile>({
    name: "読み込み中...",
    email: "",
  });
  const [draftProfile, setDraftProfile] = useState(profile);
  const [selectedPost, setSelectedPost] = useState<SamplePost>(samplePosts[0]);
  const [dialogAction, setDialogAction] = useState<DialogAction>(null);
  const [toast, setToast] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const supabase = createClient();

    supabase.auth.getUser().then(({ data, error }) => {
      if (!isMounted) return;
      if (error || !data.user) {
        router.replace("/login");
        return;
      }
      const user = data.user;
      const name = typeof user.user_metadata?.name === "string" ? user.user_metadata.name : "未設定";
      setProfile({ name, email: user.email ?? "未設定" });
    });

    return () => { isMounted = false; };
  }, [router]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 2300);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  function navigate(nextScreen: Screen) {
    setScreenHistory((history) => [...history, screen]);
    setScreen(nextScreen);
  }

  function goBack() {
    const previous = screenHistory[screenHistory.length - 1];
    if (!previous) return;
    setScreenHistory((history) => history.slice(0, -1));
    setScreen(previous);
  }

  function openProfileEditor() {
    setDraftProfile(profile);
    navigate("profile-edit");
  }

  async function saveProfile() {
    const name = draftProfile.name.trim() || "未設定";
    const email = draftProfile.email.trim();
    const isEmailChanged = email.toLowerCase() !== profile.email.toLowerCase();
    const { error } = await createClient().auth.updateUser({
      ...(isEmailChanged ? { email } : {}),
      data: { name },
    });
    if (error) {
      setToast("登録情報を保存できませんでした。入力内容を確認してください。");
      return;
    }
    setProfile((current) => ({ ...current, name }));
    goBack();
    setToast(isEmailChanged
      ? "名前を更新しました。メールアドレスの変更確認メールを確認してください。"
      : "名前を更新しました");
  }

  function openPost(post: SamplePost) {
    setSelectedPost(post);
    navigate("post-detail");
  }

  async function confirmAction() {
  const action = dialogAction;
  setDialogAction(null);

  if (action === "logout") {
    setIsLoggingOut(true);

    const { error } = await createClient().auth.signOut();

    if (error) {
      setIsLoggingOut(false);
      setToast("ログアウトに失敗しました。もう一度お試しください。");
      return;
    }

    router.replace("/login");
    router.refresh();

  } else if (action === "delete") {
    setIsDeleting(true);

    try {
      // アカウント削除APIを呼び出す
      const response = await fetch("/api/account/delete", {
        method: "POST",
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "アカウントを削除できませんでした。");
      }

      // ブラウザ側のログイン状態を解除
      await createClient().auth.signOut({ scope: "local" });

      // ログイン画面へ移動
      router.replace("/login?deleted=1");
      router.refresh();

    } catch (error) {
      console.error("アカウント削除エラー:", error);
      setIsDeleting(false);

      setToast(
        error instanceof Error
          ? error.message
          : "アカウントの削除に失敗しました。"
      );
    }
  }
}

  return (
    <div className="mypage-shell">
      <div className="mypage-phone">
        <header className="mypage-topbar">
          {screen === "home" ? (
            <Link className="mypage-back mypage-back-home" href="/" aria-label="地図に戻る">
              <span aria-hidden="true">‹</span><span className="mypage-back-label">地図に戻る</span>
            </Link>
          ) : (
            <button className="mypage-back" type="button" aria-label="戻る" onClick={goBack}>‹</button>
          )}
          <h1>{screenTitles[screen]}</h1>
        </header>

        <main className="mypage-content">
          {screen === "home" && (
            <section>
              <p className="mypage-eyebrow">アカウント情報</p>
              <button className="mypage-card mypage-profile-card" type="button" onClick={() => navigate("profile")}>
                <span className="mypage-avatar" aria-hidden="true">
                  <svg viewBox="0 0 32 32"><circle cx="16" cy="10" r="5" /><path d="M5 28c1-7 5-11 11-11s10 4 11 11" /></svg>
                </span>
                <span className="mypage-profile-copy">
                  <span className="mypage-label">プロフィール</span>
                  <span className="mypage-name">{profile.name}</span>
                  <span className="mypage-sub">プロフィールを見る</span>
                </span>
                <span className="mypage-chevron" aria-hidden="true">›</span>
              </button>

              <button className="mypage-points-card" type="button" onClick={() => navigate("points")}>
                <span className="mypage-points-head">現在のポイント</span>
                <span className="mypage-points-bottom"><span className="mypage-balance">240</span><span className="mypage-pt">pt</span><span className="mypage-inline-link">ポイント履歴　›</span></span>
              </button>
              <div className="mypage-points-guide">
                <p className="mypage-points-guide-title">ポイントのためかた（仮）</p>
                <p>目撃情報を投稿すると <strong>＋10 pt</strong></p>
                <p>写真付きで投稿すると <strong>さらに＋5 pt</strong></p>
                <p>被害状況のメモを添えると <strong>＋3 pt</strong></p>
                <p>継続して投稿すると <strong>＋5 pt</strong></p>
              </div>

              <h2 className="mypage-section-title">利用情報</h2>
              <div className="mypage-card mypage-rows">
                <button className="mypage-row" type="button" onClick={() => navigate("posts")}>
                  <RowIcon kind="list" /><span className="mypage-row-title">自分の投稿</span><span className="mypage-row-note">3件</span><span className="mypage-chevron" aria-hidden="true">›</span>
                </button>
              </div>
              <div className="mypage-card mypage-actions">
                <button className="mypage-row" type="button" onClick={() => setDialogAction("logout")}>
                  <RowIcon kind="logout" /><span className="mypage-row-title">ログアウト</span>
                </button>
              </div>
              <p className="mypage-prototype-note">画面デザイン案 · 表示内容は試作イメージです</p>
            </section>
          )}

          {screen === "points" && (
            <section>
              <h2 className="mypage-page-title">ポイント履歴</h2>
              <p className="mypage-page-desc">ポイントの獲得・利用履歴を確認できます。</p>
              <div className="mypage-balance-card"><div className="mypage-caption">現在の保有ポイント</div><div className="mypage-total">240 <small>pt</small></div></div>
              <h3 className="mypage-history-heading">履歴</h3>
              <div className="mypage-card mypage-history">
                {sampleHistory.map((item) => (
                  <div className="mypage-history-item" key={`${item.title}-${item.date}`}>
                    <span className={`mypage-history-mark${item.kind === "minus" ? " is-minus" : ""}`}>{item.kind === "minus" ? "−" : "＋"}</span>
                    <span className="mypage-history-text"><span className="mypage-history-item-title">{item.title}</span><span className="mypage-history-date">{item.date}</span></span>
                    <span className={`mypage-amount${item.kind === "minus" ? " is-minus" : ""}`}>{item.amount}</span>
                  </div>
                ))}
              </div>
              <p className="mypage-prototype-note">履歴はサンプルデータです</p>
            </section>
          )}

          {screen === "profile" && (
            <section>
              <h2 className="mypage-page-title">プロフィール</h2>
              <p className="mypage-page-desc">アカウント情報を確認できます。</p>
              <div className="mypage-card mypage-info-card">
                <div className="mypage-info-line"><span>表示名</span><strong>{profile.name}</strong></div>
              </div>
              <h3 className="mypage-section-title">連絡先</h3>
              <div className="mypage-card mypage-info-card">
                <div className="mypage-info-line"><span>メールアドレス</span><strong>{profile.email}</strong></div>
              </div>
              <button className="mypage-primary" type="button" onClick={openProfileEditor}>登録情報を編集</button>
              <button className="mypage-primary mypage-admin-button" type="button" onClick={() => setToast("管理者向けの投稿削除機能は準備中です。")}>管理者として投稿を削除する</button>
              <button className="mypage-delete-link" type="button" onClick={() => setDialogAction("delete")}>アカウントを削除</button>
            </section>
          )}

          {screen === "profile-edit" && (
            <section>
              <h2 className="mypage-page-title">登録情報の編集</h2>
              <p className="mypage-page-desc">プロフィールと連絡先を編集できます。</p>
              <div className="mypage-card mypage-info-card mypage-edit-form">
                <label>表示名<input value={draftProfile.name} onChange={(event) => setDraftProfile({ ...draftProfile, name: event.target.value })} /></label>
                <label>メールアドレス<input type="email" value={draftProfile.email} onChange={(event) => setDraftProfile({ ...draftProfile, email: event.target.value })} /></label>
              </div>
              <button className="mypage-primary" type="button" onClick={saveProfile}>変更を保存</button>
              <button className="mypage-primary is-secondary" type="button" onClick={goBack}>キャンセル</button>
            </section>
          )}

          {screen === "posts" && (
            <section>
              <h2 className="mypage-page-title">自分の投稿</h2>
              <p className="mypage-page-desc">投稿した目撃情報の一覧です。</p>
              <div className="mypage-card mypage-posts-list">
                {samplePosts.map((post) => (
                  <button className="mypage-post-item" type="button" key={`${post.place}-${post.date}`} onClick={() => openPost(post)}>
                    <span className="mypage-post-thumb" aria-hidden="true">🐦‍⬛</span>
                    <span className="mypage-post-copy"><span className="mypage-post-title">{post.title}</span><span className="mypage-post-meta">{post.place} · {post.date.replace(/^2026年/, "")}</span></span>
                    <span className="mypage-chevron" aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
              <div className="mypage-notice">投稿内容は試作のサンプルです。投稿を選ぶと詳細画面のイメージを表示します。</div>
            </section>
          )}

          {screen === "post-detail" && (
            <section>
              <h2 className="mypage-page-title">投稿の詳細</h2>
              <p className="mypage-page-desc">目撃情報の内容</p>
              <div className="mypage-card mypage-info-card">
                <div className="mypage-info-line"><span>場所</span><strong>{selectedPost.place}</strong></div>
                <div className="mypage-info-line"><span>目撃日時</span><strong>{selectedPost.date}</strong></div>
                <div className="mypage-info-line"><span>羽数</span><strong>{selectedPost.count}羽</strong></div>
                <div className="mypage-info-line"><span>メモ</span><strong>{selectedPost.note}</strong></div>
              </div>
            </section>
          )}
        </main>

        {dialogAction && (
          <div className="mypage-overlay" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setDialogAction(null); }}>
            <div className="mypage-dialog" role="dialog" aria-modal="true" aria-labelledby="mypage-dialog-title">
              <h2 id="mypage-dialog-title">{dialogAction === "logout" ? "ログアウトしますか？" : "アカウントを削除しますか？"}</h2>
              <p>{dialogAction === "logout" ? "ログアウトすると、ログイン画面に戻ります。" : "アカウントと関連する投稿・ポイントが削除されます。この操作は取り消せません。"}</p>
              <button  
                className={`mypage-primary${dialogAction === "delete" ? " is-danger" : ""}`}  
                type="button"
                onClick={confirmAction}
                disabled={isLoggingOut || isDeleting}
              >
                {dialogAction === "logout"
                  ? (isLoggingOut ? "ログアウト中..." : "ログアウト")
                  : (isDeleting ? "削除中..." : "削除する")}
              </button>
              <button className="mypage-primary is-secondary" type="button" onClick={() => setDialogAction(null)}>キャンセル</button>
            </div>
          </div>
        )}
        {toast && <div className="mypage-toast" role="status">{toast}</div>}
      </div>
    </div>
  );
}
