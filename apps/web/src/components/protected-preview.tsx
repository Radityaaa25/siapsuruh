"use client";

import { Badge, Button, Icon } from "@siapsuruh/ui";
import { useState } from "react";

const WATERMARK_CELLS = Array.from({ length: 12 }, (_, index) => `watermark-${index}`);

type ProtectedPreviewProps = {
  src: string;
  label: string;
  locked: boolean;
  downloadHref?: string;
};

export function ProtectedPreview({ src, label, locked, downloadHref }: ProtectedPreviewProps) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="protected-preview">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: klik-kanan sengaja diblokir saat pratinjau terkunci */}
      <div
        className={locked ? "pp-media is-locked" : "pp-media"}
        onContextMenu={locked ? (event) => event.preventDefault() : undefined}
      >
        {failed ? (
          <div className="pp-fallback">
            <Icon name="image" />
            <span className="tiny">Pratinjau tidak tersedia.</span>
          </div>
        ) : (
          // biome-ignore lint/performance/noImgElement: pratinjau butuh URL API bertoken, bukan aset statis Next.
          <img
            src={src}
            alt={label}
            loading="lazy"
            decoding="async"
            draggable={false}
            onDragStart={(event) => event.preventDefault()}
            onError={() => setFailed(true)}
          />
        )}
        {locked ? (
          <div className="pp-watermark" aria-hidden="true">
            {WATERMARK_CELLS.map((cell) => (
              <span key={cell}>PRATINJAU · {label}</span>
            ))}
          </div>
        ) : null}
      </div>
      <figcaption className="pp-caption">
        <span className="tiny muted" title={label}>
          {label}
        </span>
        {locked ? (
          <Badge variant="warning" icon="lock">
            Terkunci sampai selesai
          </Badge>
        ) : downloadHref ? (
          <Button asChild size="sm" variant="outline">
            <a href={downloadHref} download>
              <Icon name="download" /> Unduh
            </a>
          </Button>
        ) : null}
      </figcaption>
    </figure>
  );
}
