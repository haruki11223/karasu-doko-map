 "use client";

import { createClient } from "@/lib/supabase/client";
import { FormEvent, useState } from "react";
import Link from "next/link";
import "../login/login.css";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  
async function handleSubmit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  setMessage("");

  if (password !== confirmPassword) {
    setMessage("確認用パスワードが一致しません。");
    return;
  }

  if (password.length < 8) {
    setMessage("パスワードは8文字以上で入力してください。");
    return;
  }

  setIsLoading(true);

  try {
    const supabase = createClient();

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          name: name,
        },
        emailRedirectTo: `${window.location.origin}/auth/confirm`,
      },
    });

    if (error) {
      setMessage(`登録に失敗しました：${error.message}`);
      return;
    }

    if (data.user) {
      setMessage(
        "確認メールを送信しました。メール内のリンクをクリックして登録を完了してください。"
      );
    }
  } catch (error) {
    console.error("新規登録エラー:", error);
    setMessage("登録中にエラーが発生しました。時間をおいて再度お試しください。");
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
          <h1>アカウントを作成</h1>
          <p>アカウントを作成して、カラスの目撃情報を共有しましょう。</p>
        </div>

        <section className="login-card" aria-labelledby="signup-card-title">
          <div className="login-card-heading">
            <div>
              <h2 id="signup-card-title">新規アカウント登録</h2>
              <p>以下の情報を入力してください。</p>
            </div>
            <span className="login-required"><span>*</span> 必須</span>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="login-field">
              <label htmlFor="signup-name">ニックネーム <span>*</span></label>
              <input id="signup-name" type="text" value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="表示する名前" autoComplete="nickname" maxLength={30} required />
            </div>

            <div className="login-field">
              <label htmlFor="signup-email">メールアドレス <span>*</span></label>
              <input id="signup-email" type="email" value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="example@email.com" autoComplete="email" required />
            </div>

            <div className="login-field">
              <label htmlFor="signup-password">パスワード <span>*</span></label>
              <div className="login-password-wrap">
                <input id="signup-password" type={showPassword ? "text" : "password"}
                  value={password} onChange={(event) => setPassword(event.target.value)}
                  placeholder="8文字以上で入力" autoComplete="new-password" minLength={8} required />
                <button className="login-password-toggle" type="button"
                  onClick={() => setShowPassword((current) => !current)}>
                  {showPassword ? "隠す" : "表示"}
                </button>
              </div>
              <p className="login-field-hint">パスワードは8文字以上で設定してください。</p>
            </div>

            <div className="login-field">
              <label htmlFor="signup-confirm-password">パスワード（確認） <span>*</span></label>
              <input id="signup-confirm-password" type={showPassword ? "text" : "password"}
                value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="もう一度パスワードを入力" autoComplete="new-password" minLength={8} required />
            </div>

            {message && <p className="login-message" role="status">{message}</p>}
            <button  className="login-submit"  type="submit"  disabled={isLoading}>  {isLoading ? "登録中..." : "アカウントを作成"}</button>
          </form>

          <p className="login-switch">
            すでにアカウントをお持ちですか？ <Link href="/login">ログインはこちら</Link>
          </p>
        </section>

        <p className="login-back"><Link href="/">← 地図ページに戻る</Link></p>
        <footer className="login-footer">カラス被害どこマップ <span>｜</span> 金沢市</footer>
      </section>
    </main>
  );
}

