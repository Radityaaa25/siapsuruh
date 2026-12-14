"use client";

import { Avatar, Badge, Button, Card, Icon, type Step, Stepper, Tabs } from "@siapsuruh/ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage, useDemo } from "@/components/demo-provider";
import { SafetyActions } from "@/components/safety-actions";
import { formatRupiah } from "@/lib/demo-data";
import type { Job } from "@/lib/types";
import { JobPageLoading, useEnsureJob } from "@/lib/use-ensure-job";

const CATEGORY_ICON: Record<string, string> = {
  "angkut-barang": "package",
  "antri-belanja": "shopping-bag",
  desain: "photo",
  kebersihan: "sparkles",
  perbaikan: "tool",
  kurir: "navigation",
  lainnya: "clipboard",
};

function stepsFor(job: Job): Step[] {
  const order = ["open", "claimed", "in_progress", "submitted", "completed"];
  const index = order.indexOf(job.status === "disputed" ? "submitted" : job.status);
  return ["Dibuka", "Disepakati", "Dikerjakan", "Dikirim", "Selesai"].map((label, i) => ({
    label,
    done: job.status === "completed" ? true : i < index,
    active: job.status === "completed" ? i === 4 : i === index,
  }));
}

export function ChatClient() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { state, getChatMessages, sendMessage, respondOffer } = useDemo();
  const { job, loading } = useEnsureJob(id);
  const messages = getChatMessages(id);
  const jobOffers = state.offers.filter((offer) => offer.jobId === id);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const respondingRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  if (!job && loading) return <JobPageLoading />;

  if (!job) {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="message" />
        </div>
        <h3>Chat tidak ditemukan</h3>
        <p>Tugas ini mungkin sudah tidak tersedia.</p>
        <Button asChild className="mt-12">
          <Link href="/tugasku">Kembali ke Tugasku</Link>
        </Button>
      </Card>
    );
  }

  const isParty = job.role === "requester" || job.role === "solver";
  const hasBid = state.offers.some((offer) => offer.jobId === id);
  if (!isParty && !hasBid) {
    return (
      <Card className="empty">
        <div className="empty-icon">
          <Icon name="lock" />
        </div>
        <h3>Chat bersifat privat</h3>
        <p>Hanya Requester, Solver, atau Solver yang menawar yang bisa membuka chat ini.</p>
        <Button asChild className="mt-12">
          <Link href="/beranda">Kembali</Link>
        </Button>
      </Card>
    );
  }

  const mine = state.mine.find((item) => item.id === id);
  const status = mine?.status ?? job.status;
  const isSolver = mine?.role === "solver";
  const isRequester = job.role === "requester";
  const otherName = isRequester ? (job.solver?.name ?? "Solver") : job.poster.name;
  const otherInitials = isRequester ? (job.solver?.initials ?? "SV") : job.poster.initials;
  const checkedIn = state.checkIn?.jobId === id;
  const canCheckIn = isSolver && job.mode === "offline" && !checkedIn && status !== "completed";

  const bottomHref =
    status === "completed"
      ? `/tugas/${id}/selesai`
      : status === "submitted"
        ? `/tugas/${id}/tinjau`
        : status === "disputed"
          ? `/tugas/${id}/sengketa`
          : canCheckIn
            ? `/tugas/${id}/checkin`
            : `/tugas/${id}/kerjakan`;
  const bottomLabel =
    status === "completed"
      ? "Ringkasan"
      : status === "submitted"
        ? "Tinjau Bukti"
        : status === "disputed"
          ? "Lihat Sengketa"
          : canCheckIn
            ? "Check-in di Lokasi"
            : isRequester
              ? "Lihat Progres"
              : "Buka Pekerjaan";

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || sending) return;
    void (async () => {
      setSending(true);
      try {
        await sendMessage(id, text);
        setText("");
      } catch (error) {
        toast.error(errorMessage(error));
      } finally {
        setSending(false);
      }
    })();
  }

  function handlePhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void (async () => {
      setSending(true);
      try {
        await sendMessage(id, text, file);
        setText("");
      } catch (error) {
        toast.error(errorMessage(error));
      } finally {
        setSending(false);
      }
    })();
  }

  async function handleOffer(offerId: string, accept: boolean) {
    if (respondingRef.current) return;
    respondingRef.current = offerId;
    setRespondingId(offerId);
    try {
      await respondOffer(offerId, accept);
      toast.success(accept ? "Tawaran diterima. Dana masuk escrow." : "Tawaran ditolak.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      respondingRef.current = null;
      setRespondingId(null);
    }
  }

  const chatPanel = (
    <Card className="card--pad">
      <div className="notice notice--neutral mb-12" style={{ fontSize: "0.7812rem" }}>
        <Icon name="lock" />
        <span>Demi keamanan, jangan bagikan nomor telepon atau tautan pembayaran di chat.</span>
      </div>
      <div className="chat-stream">
        {jobOffers.map((offer) => (
          <div className="msg" key={offer.id}>
            <Avatar size="sm" variant="gold">
              <Icon name="scale" />
            </Avatar>
            <div>
              <div className="msg-bubble">
                Tawaran {formatRupiah(offer.amount)}
                {offer.message ? ` — “${offer.message}”` : ""} ·{" "}
                {offer.status === "pending"
                  ? "menunggu jawaban"
                  : offer.status === "accepted"
                    ? "diterima"
                    : "ditolak"}
              </div>
              <div className="msg-time">{offer.createdAt}</div>
              {isRequester && offer.status === "pending" ? (
                <div className="row gap-8 mt-8">
                  <Button
                    size="sm"
                    disabled={respondingId !== null}
                    onClick={() => handleOffer(offer.id, true)}
                  >
                    <Icon name="check" /> Terima
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={respondingId !== null}
                    onClick={() => handleOffer(offer.id, false)}
                  >
                    <Icon name="x" /> Tolak
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        ))}
        {messages.length === 0 && jobOffers.length === 0 ? (
          <div className="empty" style={{ padding: "24px 8px" }}>
            <div className="empty-icon">
              <Icon name="message" />
            </div>
            <h3>Mulai percakapan</h3>
            <p>Sapa {otherName} dan konfirmasi detail pekerjaan di sini.</p>
          </div>
        ) : (
          messages.map((message) => (
            <div key={message.id} className={`msg${message.from === "me" ? " msg--me" : ""}`}>
              <Avatar size="sm" variant={message.from === "me" ? "teal" : "gold"}>
                {message.from === "me" ? state.profile.initials : otherInitials}
              </Avatar>
              <div>
                <div className="msg-bubble">
                  {message.imageUrl ? (
                    <img
                      src={message.imageUrl}
                      alt="Foto chat"
                      style={{ maxWidth: 220, borderRadius: 10, display: "block" }}
                    />
                  ) : null}
                  {message.text ? (
                    <span style={{ display: message.imageUrl ? "block" : undefined }}>
                      {message.text}
                    </span>
                  ) : null}
                </div>
                <div className="msg-time">{message.time}</div>
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <form className="chat-composer mt-12" onSubmit={submit}>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={handlePhoto} />
        <button
          type="button"
          className="icon-btn icon-btn--plain"
          aria-label="Kirim foto"
          disabled={sending}
          onClick={() => fileRef.current?.click()}
        >
          <Icon name="camera" />
        </button>
        <input
          type="text"
          placeholder="Tulis pesan…"
          aria-label="Tulis pesan"
          maxLength={1000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button
          type="submit"
          size="icon"
          aria-label="Kirim pesan"
          disabled={!text.trim() || sending}
        >
          <Icon name="send" />
        </Button>
      </form>
    </Card>
  );

  const detailPanel = (
    <Card className="card--pad stack">
      <div>
        <div className="card-head">
          <h2>Lokasi persis</h2>
          <Badge variant="success" icon="lock">
            Terbuka
          </Badge>
        </div>
        <div className="row gap-10">
          <span className="job-icon">
            <Icon name="map-pin" />
          </span>
          <div className="grow">
            <div className="strong" style={{ fontSize: "0.875rem" }}>
              {job.location}
            </div>
            <div className="tiny">{job.area}</div>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/peta">
              <Icon name="external" /> Peta
            </Link>
          </Button>
        </div>
      </div>
      <div className="divider" />
      <div>
        <div className="card-head">
          <h2>Deskripsi</h2>
        </div>
        <p className="small muted" style={{ lineHeight: 1.6 }}>
          {job.description}
        </p>
      </div>
      <div className="divider" />
      <div>
        <div className="card-head">
          <h2>Checklist</h2>
          <Badge variant="success">{job.checklist.length} item</Badge>
        </div>
        <ul className="checklist checklist--readonly">
          {job.checklist.map((item) => (
            <li key={item.id}>
              <span className="check-box">
                <Icon name="check" />
              </span>
              <span className="check-label">{item.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );

  const proofPanel = (
    <Card className="card--pad center">
      <div className="empty" style={{ padding: "24px 8px" }}>
        <div className="empty-icon">
          <Icon name="camera" />
        </div>
        <h3>Bukti pekerjaan</h3>
        <p>
          {checkedIn
            ? "Kamu sudah check-in. Unggah bukti dari halaman pekerjaan setelah checklist selesai."
            : "Bukti bisa diunggah setelah kamu check-in di lokasi. Foto wajib diambil langsung dari kamera."}
        </p>
        <Button asChild className="mt-12">
          <Link href={canCheckIn ? `/tugas/${id}/checkin` : `/tugas/${id}/kerjakan`}>
            <Icon name={canCheckIn ? "my-location" : "camera"} />
            {canCheckIn ? "Check-in di Lokasi" : "Buka Pekerjaan"}
          </Link>
        </Button>
      </div>
    </Card>
  );

  return (
    <>
      <div className="topbar">
        <div className="row gap-10">
          <Link className="icon-btn" href="/tugasku" aria-label="Kembali">
            <Icon name="arrow-left" />
          </Link>
          <div>
            <div className="topbar-title" style={{ fontSize: "1rem" }}>
              {job.title}
            </div>
            <div className="row gap-4 tiny">
              <Badge variant="success" dot>
                {status === "in_progress"
                  ? "Dikerjakan"
                  : status === "submitted"
                    ? "Dikirim"
                    : status === "completed"
                      ? "Selesai"
                      : "Disepakati"}
              </Badge>
            </div>
          </div>
        </div>
        <SafetyActions
          jobId={id}
          otherUserId={isRequester ? job.solverId : job.requesterId}
          otherName={otherName}
        />
      </div>

      <Stepper compact steps={stepsFor({ ...job, status })} />

      <div className="notice notice--success mt-16 mb-16">
        <Icon name="shield-check" />
        <span>
          <strong>Dana {formatRupiah(job.price)} terkunci di escrow.</strong> Upah cair setelah
          pekerjaan dikonfirmasi Requester.
        </span>
      </div>

      <div className="grid-2">
        <div className="stack">
          <Tabs
            defaultValue="chat"
            items={[
              { value: "chat", label: "Chat", content: chatPanel },
              { value: "detail", label: "Detail", content: detailPanel },
              { value: "bukti", label: "Bukti", content: proofPanel },
            ]}
          />
        </div>

        <aside className="stack sticky-col">
          <Card className="card--pad">
            <div className="card-head">
              <h2>Ringkasan tugas</h2>
              <Badge variant="success">
                {status === "in_progress"
                  ? "Dikerjakan"
                  : status === "submitted"
                    ? "Dikirim"
                    : status === "completed"
                      ? "Selesai"
                      : "Disepakati"}
              </Badge>
            </div>
            <div className="row gap-10">
              <span className="job-icon">
                <Icon name={CATEGORY_ICON[job.category] ?? "package"} />
              </span>
              <div>
                <div className="strong" style={{ fontSize: "0.875rem" }}>
                  {job.title}
                </div>
                <div className="tiny">
                  {otherName} • {isRequester ? "Solver" : "Requester"}
                </div>
              </div>
            </div>
            <div className="detail-price mt-12">
              <div>
                <div className="dp-label">Imbalan</div>
                <div className="dp-value" style={{ fontSize: "1.25rem" }}>
                  {formatRupiah(job.price)}
                </div>
              </div>
              <span className="points-pill">
                <Icon name="star-fill" /> +{job.points} poin
              </span>
            </div>
            <div className="divider" />
            <div className="row--between small">
              <span className="muted">Waktu</span>
              <strong>± {job.duration} menit</strong>
            </div>
            <div className="row--between small mt-4">
              <span className="muted">Jarak</span>
              <strong>± {job.distanceM} m</strong>
            </div>
          </Card>

          <Card className="card--pad">
            <div className="row gap-8 mb-8">
              <span style={{ color: "var(--primary-ink)" }}>
                <Icon name="lock" />
              </span>
              <span className="strong" style={{ fontSize: "0.875rem" }}>
                Akses bertahap
              </span>
            </div>
            <p className="tiny" style={{ lineHeight: 1.55 }}>
              Alamat persis hanya terbuka untuk kamu dan Requester. Jangan sebarkan ke pihak lain.
            </p>
          </Card>
        </aside>
      </div>

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          <Button asChild variant="outline" size="icon" aria-label="Kembali ke Tugasku">
            <Link href="/tugasku">
              <Icon name="clipboard" />
            </Link>
          </Button>
          <Button asChild size="lg" className="grow">
            <Link href={bottomHref}>
              <Icon name={canCheckIn ? "my-location" : "play"} /> {bottomLabel}
            </Link>
          </Button>
        </div>
      </div>
    </>
  );
}
