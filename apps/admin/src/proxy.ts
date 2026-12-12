import { createServerSupabase } from "@siapsuruh/db";
import { type NextRequest, NextResponse } from "next/server";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next();

  let response = NextResponse.next({ request });
  const cookieUpdates = new Map<string, { value: string; options?: Record<string, unknown> }>();
  const supabase = createServerSupabase({
    getAll: () => request.cookies.getAll(),
    set: (name, value, options) => {
      request.cookies.set(name, value);
      cookieUpdates.set(name, { value, options });
      response = NextResponse.next({ request });
      for (const [cookieName, cookie] of cookieUpdates) {
        response.cookies.set(
          cookieName,
          cookie.value,
          cookie.options as Parameters<typeof response.cookies.set>[2],
        );
      }
    },
  });

  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
