import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const APP_ROUTE = /^\/(beranda|peta|tugasku|dompet|profil|notifikasi|izin|tugas)(\/|$)/;

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // Demo mode: no credentials means no session requirements.
  if (!url || !key) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(items) {
        for (const item of items) {
          request.cookies.set(item.name, item.value);
        }
        response = NextResponse.next({ request });
        for (const item of items) {
          response.cookies.set(item.name, item.value, item.options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  if (!user && APP_ROUTE.test(path)) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/masuk";
    redirect.search = "";
    redirect.searchParams.set("next", path);
    return NextResponse.redirect(redirect);
  }

  // Biarkan halaman reset kata sandi tampil walau sesi pemulihan sudah aktif.
  const isResetFlow = path === "/masuk" && request.nextUrl.searchParams.get("mode") === "reset";
  if (user && path === "/masuk" && !isResetFlow) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/beranda";
    redirect.search = "";
    return NextResponse.redirect(redirect);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|icon-maskable.svg|manifest.webmanifest|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
