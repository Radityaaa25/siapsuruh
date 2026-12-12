import { Card, Icon } from "@siapsuruh/ui";

export default function AdminPage() {
  return (
    <>
      <h1 className="admin-title">Pondasi Admin</h1>
      <p className="admin-sub">
        Struktur panel admin disiapkan terpisah dari aplikasi web dan landing.
      </p>

      <Card className="card--pad mt-20">
        <div className="row gap-10">
          <span className="job-icon" aria-hidden="true">
            <Icon name="shield" />
          </span>
          <div>
            <h2 className="strong">Panel dasar siap</h2>
            <p className="tiny mt-4">
              Akses panel dilindungi login admin dan verifikasi MFA. Fitur operasional akan
              ditambahkan bertahap.
            </p>
          </div>
        </div>
      </Card>
    </>
  );
}
