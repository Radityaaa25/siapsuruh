import { Button, Card, Icon } from "@siapsuruh/ui";
import { signOutAdmin } from "@/app/actions";

export default function UnauthorizedPage() {
  return (
    <main className="col" style={{ maxWidth: 480, margin: "48px auto", padding: "0 16px" }}>
      <Card className="card--pad-lg">
        <div className="col gap-12">
          <span className="job-icon" aria-hidden="true">
            <Icon name="warning" />
          </span>
          <div>
            <h1 className="strong">Akses admin tidak tersedia</h1>
            <p className="tiny mt-4">
              Akun ini belum memiliki peran moderator atau administrator. Hubungi pemilik project
              jika akses diperlukan.
            </p>
          </div>
          <form action={signOutAdmin}>
            <Button type="submit" variant="outline">
              Keluar
            </Button>
          </form>
        </div>
      </Card>
    </main>
  );
}
