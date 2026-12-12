// URL aplikasi web utama. `NEXT_PUBLIC_APP_URL` wajib diisi saat production.
// ponytail: kalau kosong di production, pakai path relatif (bukan localhost);
// upgrade ke hard-fail build begitu env selalu tersedia di pipeline deploy.

export function appUrl(path = ""): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (base) return `${base}${path}`;
  return process.env.NODE_ENV === "production" ? path : `http://localhost:3000${path}`;
}
