"use client";

import { Badge, Button, Card, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/demo-provider";
import { formatRupiah } from "@/lib/demo-data";

const CATEGORIES = [
  { id: "angkut-barang", label: "Angkut Barang", icon: "package" },
  { id: "antri-belanja", label: "Antri & Belanja", icon: "shopping-bag" },
  { id: "desain", label: "Desain", icon: "photo" },
  { id: "lainnya", label: "Lainnya", icon: "list" },
];

export function PostingClient() {
  const { state, analyze, setDraftText, clearDraft } = useDemo();
  const [text, setText] = useState(state.draft.text);
  const [category, setCategory] = useState("angkut-barang");
  const [loading, setLoading] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);
  const router = useRouter();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (text.trim().length < 12) {
      toast.error("Ceritakan minimal satu kalimat agar AI bisa membantu.");
      return;
    }
    setLoading(true);
    setRejected(null);
    setDraftText(text);
    const preview = await analyze(text);
    setLoading(false);
    if (!preview) {
      toast.error("Analisis gagal. Coba lagi sebentar.");
      return;
    }
    if (!preview.safety.ok) {
      setRejected(preview.safety.reason ?? "Teks belum lolos pemeriksaan keamanan.");
      return;
    }
    router.push("/tugas/baru/pratinjau");
  }

  return (
    <div style={{ maxWidth: 600, margin: "0 auto" }}>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/beranda" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div className="topbar-title" style={{ fontSize: 18 }}>
            Tugas Baru
          </div>
        </div>
        <Badge variant="primary" icon="lock">
          Draf lokal
        </Badge>
      </div>

      <Card className="card--soft card--pad mb-16">
        <div className="row gap-10 row--top">
          <span style={{ color: "var(--tier-gold)" }}>
            <Icon name="bolt" />
          </span>
          <div>
            <div className="strong" style={{ fontSize: 14.5, color: "var(--on-primary-soft)" }}>
              Tulis aja dengan bahasa sehari-hari.
            </div>
            <p className="tiny mt-4" style={{ color: "var(--on-primary-soft)", opacity: 0.8 }}>
              Nanti AI yang rapikan jadi checklist dan perkiraan harga wajarnya. Kamu tetap bisa
              mengedit semuanya.
            </p>
          </div>
        </div>
      </Card>

      <form className="stack-lg" onSubmit={submit}>
        <div className="field">
          <div className="row--between">
            <label className="label" htmlFor="taskText">
              Apa yang kamu butuhkan?
            </label>
            <span className="tiny row gap-4" style={{ color: "var(--success)" }}>
              <Icon name="check-circle" className="icon--sm" /> Draf tersimpan otomatis
            </span>
          </div>
          <div className="textarea-wrap">
            <textarea
              className="textarea"
              id="taskText"
              name="task"
              maxLength={500}
              required
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setDraftText(event.target.value);
              }}
              placeholder="Contoh: Butuh bantuin angkat kulkas kecil ke lantai 3 kosan sore ini, ada tangga tanpa lift…"
            />
            <span className="char-count">{text.length}/500</span>
          </div>
          <div className="row gap-8 wrap mt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => toast.info("Merekam suara… (maks 30 detik)")}
            >
              <Icon name="mic" /> Rekam suara
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => toast.info("Pilih maksimal 3 foto dari galeri.")}
            >
              <Icon name="add-photo" /> Tambah foto <span className="tiny">(opsional)</span>
            </Button>
          </div>
        </div>

        <div className="field">
          <span className="label">
            Kategori <span className="opt">opsional, AI bisa menebak</span>
          </span>
          <div className="chip-row">
            {CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip${category === item.id ? " is-active" : ""}`}
                onClick={() => setCategory(item.id)}
              >
                <Icon name={item.icon} /> {item.label}
              </button>
            ))}
          </div>
        </div>

        <Card className="card--pad">
          <div className="row gap-10">
            <span
              className="job-icon"
              style={{ background: "var(--success-container)", color: "var(--success)" }}
            >
              <Icon name="shield-check" />
            </span>
            <div className="grow">
              <div className="strong" style={{ fontSize: 14 }}>
                Dana &amp; keamanan
              </div>
              <p className="tiny mt-2">
                Saldo kamu{" "}
                <strong style={{ color: "var(--text)" }}>{formatRupiah(state.balance)}</strong>.
                Dana dikunci di escrow setelah Pengerja mengambil tugas, bukan saat publish.
              </p>
            </div>
          </div>
        </Card>

        {rejected ? (
          <div className="notice notice--danger">
            <Icon name="warning" />
            <span>{rejected}</span>
          </div>
        ) : null}

        <div className="stack">
          <Button type="submit" size="lg" block disabled={loading}>
            <Icon name="sparkles" /> {loading ? "Menganalisis…" : "Analisis dengan AI"}
          </Button>
          <p className="tiny center">
            Teks akan diperiksa ulang sebelum tayang. Tugas berbahaya tidak akan dipublikasikan.
          </p>
          <Button asChild variant="ghost" size="sm" block>
            <Link href="/tugas/baru/kondisi">
              <Icon name="help" /> Lihat kondisi khusus posting
            </Link>
          </Button>
          {text ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setText("");
                clearDraft();
                toast.success("Draf dihapus.");
              }}
            >
              <Icon name="trash" /> Hapus draf
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
