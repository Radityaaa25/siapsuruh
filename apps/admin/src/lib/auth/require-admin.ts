import { redirect } from "next/navigation";
import { getAdminServerSupabase } from "@/lib/supabase/server";

export async function requireAdminSession() {
  const supabase = await getAdminServerSupabase();
  if (!supabase) redirect("/login?error=config");

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(
      userError && userError.name !== "AuthSessionMissingError" ? "/login?error=session" : "/login",
    );
  }
  if (userError) redirect("/login?error=session");

  const { data: role, error: roleError } = await supabase
    .from("admin_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError) redirect("/login?error=access");
  if (!role) redirect("/unauthorized");

  const { data: assurance, error: assuranceError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  if (assuranceError) redirect("/login?error=mfa");
  if (assurance.currentLevel !== "aal2") redirect("/login?step=mfa");

  const { data: isAdmin, error: adminError } = await supabase.rpc("is_admin");
  if (adminError) redirect("/login?error=access");
  if (!isAdmin) redirect("/unauthorized");

  return {
    email: user.email ?? null,
    userId: user.id,
    role: role.role,
    assuranceLevel: assurance.currentLevel,
  };
}
