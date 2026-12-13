import { Badge, Card, Icon } from "@siapsuruh/ui";
import { AdminSettingKey } from "@siapsuruh/validators";
import { AdminSettingForm } from "@/components/admin-setting-form";
import { getAdminServerSupabase } from "@/lib/supabase/server";

const settingDefinitions = [
  {
    key: "kill_claims",
    label: "Klaim tugas",
    description: "Menghentikan pengguna mengambil tugas baru.",
  },
  {
    key: "kill_withdraw",
    label: "Penarikan saldo",
    description: "Menghentikan permintaan penarikan saldo.",
  },
  {
    key: "kill_ai",
    label: "Fitur AI",
    description:
      "Menyimpan status kill_ai. Endpoint AI belum memeriksa flag ini, jadi perubahan belum menghentikan pemanggilan AI.",
  },
] as const;

type SettingsPageProps = {
  searchParams: Promise<{
    updated?: string;
    value?: string;
  }>;
};

function PageError({ message }: { message: string }) {
  return (
    <Card className="card--pad mt-20" role="alert">
      <div className="row gap-8">
        <Icon name="warning" />
        <p className="small">{message}</p>
      </div>
    </Card>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const params = await searchParams;
  const updatedKey = AdminSettingKey.safeParse(params.updated);
  const updatedValue = params.value === "true" ? true : params.value === "false" ? false : null;

  const supabase = await getAdminServerSupabase();
  if (!supabase) {
    return (
      <>
        <h1 className="admin-title">Pengaturan</h1>
        <PageError message="Konfigurasi Supabase admin belum tersedia." />
      </>
    );
  }

  const { data: rows, error } = await supabase
    .from("app_settings")
    .select("key, value, updated_at")
    .in(
      "key",
      settingDefinitions.map((setting) => setting.key),
    );
  if (error) {
    return (
      <>
        <h1 className="admin-title">Pengaturan</h1>
        <PageError message={`Pengaturan gagal dimuat: ${error.message}`} />
      </>
    );
  }

  const settingsByKey = new Map(rows.map((row) => [row.key, row]));
  const settings = settingDefinitions.map((definition) => {
    const row = settingsByKey.get(definition.key);
    if (!row || typeof row.value !== "boolean") return null;
    return { ...definition, value: row.value, updatedAt: row.updated_at };
  });
  if (settings.some((setting) => setting === null)) {
    return (
      <>
        <h1 className="admin-title">Pengaturan</h1>
        <PageError message="Ada kill-switch yang belum tersedia atau nilainya bukan boolean." />
      </>
    );
  }

  const updatedSetting = updatedKey.success
    ? settingDefinitions.find((setting) => setting.key === updatedKey.data)
    : undefined;

  return (
    <>
      <div className="row--between" style={{ alignItems: "flex-start" }}>
        <div>
          <h1 className="admin-title">Pengaturan</h1>
          <p className="admin-sub">Kontrol darurat untuk layanan Siapsuruh.</p>
        </div>
        <Badge variant="warning" icon="warning">
          Perubahan butuh konfirmasi
        </Badge>
      </div>

      {updatedSetting && updatedValue !== null ? (
        <div className="card card--subtle card--pad mt-16" role="status">
          {updatedSetting.label} berhasil {updatedValue ? "diaktifkan" : "dinonaktifkan"}.
        </div>
      ) : null}

      <div className="stack-lg mt-20">
        {settings.map((setting) =>
          setting ? (
            <Card className="card--pad" key={setting.key}>
              <div className="row--between">
                <h2 style={{ fontSize: 16 }}>{setting.label}</h2>
                <Badge variant={setting.value ? "danger" : "success"}>
                  {setting.value ? "Aktif" : "Nonaktif"}
                </Badge>
              </div>
              <p className="small mt-8">{setting.description}</p>
              <p className="tiny mt-8">Terakhir diubah: {formatDate(setting.updatedAt)}</p>
              <AdminSettingForm
                settingKey={setting.key}
                currentValue={setting.value}
                label={setting.label}
              />
            </Card>
          ) : null,
        )}
      </div>
    </>
  );
}
