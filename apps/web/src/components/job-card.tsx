import { Badge, Icon } from "@siapsuruh/ui";
import Link from "next/link";
import { formatRupiah } from "@/lib/demo-data";
import { formatDistance } from "@/lib/geo";
import type { Job } from "@/lib/types";

const ICONS: Record<string, string> = {
  "angkut-barang": "package",
  "antri-belanja": "shopping-bag",
  desain: "photo",
  kebersihan: "sparkles",
  perbaikan: "settings",
  kurir: "navigation",
  lainnya: "clipboard",
};

export function JobCard({ job, href, distanceM }: { job: Job; href?: string; distanceM?: number }) {
  const distance = distanceM ?? job.distanceM;
  return (
    <Link href={href ?? `/tugas/${job.id}`} className="card card-interactive job-card">
      <div className="job-top">
        <Badge
          variant={job.mode === "online" ? "info" : "warning"}
          icon={job.mode === "online" ? "bolt" : "map-pin"}
        >
          {job.mode === "online" ? "Online" : "Offline"}
        </Badge>
        {job.paymentMethod === "cod" ? (
          <Badge variant="warning" icon="wallet">
            COD
          </Badge>
        ) : (
          <Badge variant="success" icon="shield-check">
            Escrow Aman
          </Badge>
        )}
        <span className="tiny">{job.postedAt}</span>
      </div>
      <div className="job-title-row">
        <span className={`job-icon${job.category === "antri-belanja" ? " job-icon--amber" : ""}`}>
          <Icon name={ICONS[job.category] ?? "package"} />
        </span>
        <div>
          <div className="job-title">{job.title}</div>
          <div className="job-sub">
            {job.location} • {job.mode === "online" ? "online" : "hari ini"}
          </div>
        </div>
      </div>
      <div className="job-meta">
        {job.mode === "online" ? (
          <span>
            <Icon name="bolt" /> Bisa dikerjakan dari mana saja
          </span>
        ) : (
          <span>
            <Icon name="navigation" /> ± {formatDistance(distance)}
          </span>
        )}
        <span>
          <Icon name="clock" /> ± {job.duration} menit
        </span>
      </div>
      <div className="job-foot">
        <div className="user-inline">
          <span className="avatar">{job.poster.initials}</span>
          <div>
            <div className="u-name">{job.poster.name}</div>
            <span className="rating-inline">
              <Icon name="star-fill" /> {job.poster.rating.toLocaleString("id-ID")}
            </span>
          </div>
        </div>
        <div className="right">
          <div className="price">{formatRupiah(job.price)}</div>
          <span className="points-pill">
            <Icon name="star-fill" /> +{job.points} poin
          </span>
        </div>
      </div>
    </Link>
  );
}
