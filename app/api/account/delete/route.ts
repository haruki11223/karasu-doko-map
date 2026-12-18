
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

export async function POST() {
  try {
    // ログイン中のユーザーを確認
    const supabase = await createClient();
    const { data: { user }, error: userError } =
      await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "ログイン状態を確認できません。" },
        { status: 401 }
      );
    }

    // 管理者用クライアントを作成
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "サーバーの環境変数が設定されていません。" },
        { status: 500 }
      );
    }

    const admin = createAdminClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Supabase Authからアカウントを削除
    const { error: deleteError } =
      await admin.auth.admin.deleteUser(user.id);

    if (deleteError) {
      console.error("アカウント削除エラー:", deleteError);

      return NextResponse.json(
        { error: "アカウントを削除できませんでした。" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("削除APIエラー:", error);

    return NextResponse.json(
      { error: "予期しないエラーが発生しました。" },
      { status: 500 }
    );
  }
}
