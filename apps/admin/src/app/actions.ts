"use server";

import { redirect } from "next/navigation";
import { getAdminServerSupabase } from "@/lib/supabase/server";

export async function signOutAdmin() {
  const supabase = await getAdminServerSupabase();
  if (!supabase) redirect("/login?error=config");

  const { error } = await supabase.auth.signOut();
  if (error) redirect("/login?error=signout");

  redirect("/login?signedOut=1");
}
