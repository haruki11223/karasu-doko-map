 "use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import "./login.css";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  
async function handleSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  setMessage("");
  setIsLoading(true);

  try {
    const supabase = createClient();

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      if (error.message.toLowerCase().includes("email not confirmed")) {
        setMessage("メールアドレスの確認が完了していません。確認メールをご確認ください。");
      } else {
        setMessage("ログインに失敗しました。メールアドレスとパスワードを確認してください。");
      }
      return;
    }

    router.push("/");
  } catch (error) {
    console.error("ログインエラー:", error);
    setMessage("ログイン中にエラーが発生しました。時間をおいて再度お試しください。");
  } finally {
    setIsLoading(false);
  }
}


  return (
    <main className="login-page">
      <header className="login-header">
        <Link className="login-brand" href="/" aria-label="ホームに戻る">
          <span className="login-brand-mark" aria-hidden="true">烏</span>
          <span>カラス被害どこマップ</span>
        </Link>
        <span className="login-header-note">金沢のカラス情報を共有</span>
      </header>

      <section className="login-content">
        <div className="login-intro">
          <span className="login-eyebrow"><span className="login-eyebrow-dot" />CROW DAMAGE MAP</span>
          <h1>カラス被害どこマップ</h1>
          <p>ログインして、地域のカラス情報を確認しましょう。</p>
        </div>

        <section className="login-card" aria-labelledby="login-card-title">
          <div className="login-card-heading">
            <div>
              <h2 id="login-card-title">ログイン</h2>
              <p>登録済みのアカウント情報を入力してください。</p>
            </div>
            <span className="login-required"><span>*</span> 必須</span>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="login-field">
              <label htmlFor="login-email">メールアドレス <span>*</span></label>
              <input id="login-email" type="email" value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="example@email.com" autoComplete="email" required />
            </div>

            <div className="login-field">
              <label htmlFor="login-password">パスワード <span>*</span></label>
              <div className="login-password-wrap">
                <input id="login-password" type={showPassword ? "text" : "password"}
                  value={password} onChange={(event) => setPassword(event.target.value)}
                  placeholder="パスワードを入力" autoComplete="current-password" required />
                <button className="login-password-toggle" type="button"
                  onClick={() => setShowPassword((current) => !current)}>
                  {showPassword ? "隠す" : "表示"}
                </button>
              </div>
            </div>

            <div className="login-options">
              <label className="login-remember"><input type="checkbox" /><span>ログイン状態を保持する</span></label>
              <span className="login-forgot-note">パスワードを忘れた場合</span>
            </div>

            {message && <p className="login-message" role="status">{message}</p>}
            <button  className="login-submit"  type="submit"  disabled={isLoading}>  {isLoading ? "ログイン中..." : "ログイン"}  <span aria-hidden="true">→</span></button>
          </form>

          <p className="login-switch">
            アカウントをお持ちでない方は <Link href="/signup">こちら（新規登録）</Link>
          </p>
        </section>

        <p className="login-back"><Link href="/">← 地図ページに戻る</Link></p>
        <footer className="login-footer">カラス被害どこマップ <span>｜</span> 金沢市</footer>
      </section>
    </main>
  );
}
