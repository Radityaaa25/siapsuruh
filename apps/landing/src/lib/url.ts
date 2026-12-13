// URL aplikasi web utama. `NEXT_PUBLIC_APP_URL` wajib diisi saat production:
// kalau kosong, build digagalkan supaya tidak pernah menghasilkan tautan relatif
// (yang bisa 404) atau localhost di situs publik.

export function appUrl(path = ""): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (base) return `${base}${path}`;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "NEXT_PUBLIC_APP_URL wajib diisi saat production (build digagalkan untuk mencegah tautan relatif/localhost).",
    );
  }

  return `http://localhost:3000${path}`;
}
