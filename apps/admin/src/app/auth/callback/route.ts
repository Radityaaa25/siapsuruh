import { type NextRequest, NextResponse } from "next/server";
import { getAdminServerSupabase } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const loginUrl = new URL("/login", request.url);
  const supabase = await getAdminServerSupabase();
  const code = request.nextUrl.searchParams.get("code");
  const authError = request.nextUrl.searchParams.get("error");

  if (!supabase || authError || !code) {
    loginUrl.searchParams.set("error", supabase ? "callback" : "config");
    return NextResponse.redirect(loginUrl);
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    loginUrl.searchParams.set("error", "callback");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.redirect(new URL("/", request.url));
}
