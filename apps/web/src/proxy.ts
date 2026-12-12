import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const APP_ROUTE = /^\/(beranda|peta|tugasku|dompet|profil|notifikasi|izin|chat|tugas)(\/|$)/;

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const path = request.nextUrl.pathname;
  const isResetFlow = path === "/masuk" && request.nextUrl.searchParams.get("mode") === "reset";

  // Tampilkan onboarding sekali sebelum masuk ke halaman login/register.
  const onboarded = request.cookies.get("siapsuruh-onboarded")?.value === "1";
  if (
    !onboarded &&
    !isResetFlow &&
    path !== "/onboarding" &&
    (APP_ROUTE.test(path) || path === "/masuk")
  ) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/onboarding";
    redirect.search = "";
    if (path !== "/masuk") redirect.searchParams.set("next", path);
    return NextResponse.redirect(redirect);
  }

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

  if (!user && APP_ROUTE.test(path)) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/masuk";
    redirect.search = "";
    redirect.searchParams.set("next", path);
    return NextResponse.redirect(redirect);
  }

  // Biarkan halaman reset kata sandi tampil walau sesi pemulihan sudah aktif.
  if (user && path === "/masuk" && !isResetFlow) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/beranda";
    redirect.search = "";
    return NextResponse.redirect(redirect);
  }

  // Onboarding hanya untuk pengunjung baru; sembunyikan setelah user login.
  if (user && path === "/onboarding") {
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
