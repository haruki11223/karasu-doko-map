import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MyPageClient from "./MyPageClient";

export default async function MyPage() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

  return <MyPageClient />;
}
