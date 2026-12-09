import { Icon } from "@siapsuruh/ui";

function PvJob({
  title,
  meta,
  price,
  points,
  tone,
}: {
  title: string;
  meta: string;
  price: string;
  points: string;
  tone?: "online";
}) {
  return (
    <div className="pv-job">
      <div className="pv-job-top">
        <span className={`pv-tag ${tone === "online" ? "pv-tag--online" : ""}`}>
          <Icon name="map-pin" /> {tone === "online" ? "Online" : "Offline"}
        </span>
        <span className="pv-tag pv-tag--safe">
          <Icon name="shield-check" /> Dana ditahan
        </span>
      </div>
      <div className="pv-job-body">
        <div>
          <strong>{title}</strong>
          <small>{meta}</small>
        </div>
        <div className="pv-job-price">
          <strong>{price}</strong>
          <span>+{points} poin</span>
        </div>
      </div>
    </div>
  );
}

export function AppPreview() {
  return (
    <div
      className="pv"
      role="img"
      aria-label="Pratinjau aplikasi Siapsuruh di laptop dan ponsel: beranda dengan daftar tugas terdekat."
    >
      <div className="pv-laptop">
        <div className="pv-laptop-screen">
          <div className="pv-browserbar">
            <span className="pv-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="pv-url">
              <Icon name="lock" /> app.siapsuruh.com/beranda
            </span>
          </div>

          <div className="pv-desktop">
            <aside className="pv-side">
              <div className="pv-brand">
                <span className="pv-mark">
                  <Icon name="handshake" />
                </span>
                <strong>Siapsuruh</strong>
              </div>
              <div className="pv-nav">
                <span className="is-active">
                  <Icon name="home" /> Beranda
                </span>
                <span>
                  <Icon name="map" /> Peta
                </span>
                <span>
                  <Icon name="clipboard" /> Tugasku
                </span>
                <span>
                  <Icon name="wallet" /> Dompet
                </span>
                <span>
                  <Icon name="user" /> Profil
                </span>
              </div>
              <div className="pv-side-user">
                <span className="pv-avatar">RN</span>
                <div>
                  <strong>Rani</strong>
                  <small>Silver · Dago</small>
                </div>
              </div>
            </aside>

            <div className="pv-main">
              <div className="pv-top">
                <div>
                  <strong>Halo, Rani</strong>
                  <small>
                    <Icon name="map-pin" /> Dago, Bandung
                  </small>
                </div>
                <span className="pv-balance">Rp128.000</span>
              </div>

              <div className="pv-tabs">
                <span className="is-active">Terdekat</span>
                <span>Online</span>
                <span>Peta</span>
              </div>

              <div className="pv-feed">
                <PvJob
                  title="Bantu angkat kulkas kecil ke lantai 3"
                  meta="Kosan Melati · ±450 m · ±30 menit"
                  price="Rp50.000"
                  points="15"
                />
                <PvJob
                  title="Antri ambil nomor resep di apotek"
                  meta="Apotek Sehat · ±1,2 km · ±45 menit"
                  price="Rp35.000"
                  points="10"
                />
                <PvJob
                  title="Rapikan desain feed UMKM"
                  meta="Online · ±2 jam"
                  price="Rp75.000"
                  points="20"
                  tone="online"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="pv-phone">
        <div className="pv-phone-screen">
          <div className="pv-statusbar">
            <span>9:41</span>
            <span className="pv-island" aria-hidden="true" />
            <span className="pv-status-icons">
              <i />
              <i />
              <i />
            </span>
          </div>
          <div className="pv-phone-head">
            <div>
              <strong>Halo, Rani</strong>
              <small>
                <Icon name="map-pin" /> Dago, Bandung
              </small>
            </div>
            <span className="pv-bell">
              <Icon name="bell" />
            </span>
          </div>

          <div className="pv-phone-card">
            <div className="pv-job-top">
              <span className="pv-tag">
                <Icon name="map-pin" /> Offline
              </span>
              <span className="pv-tag pv-tag--safe">
                <Icon name="shield-check" /> Dana ditahan
              </span>
            </div>
            <strong className="pv-phone-title">Bantu angkat kulkas kecil ke lantai 3</strong>
            <small className="pv-phone-meta">±450 m · ±30 menit</small>
            <div className="pv-phone-price">
              <strong>Rp50.000</strong>
              <span>+15 poin</span>
            </div>
          </div>

          <div className="pv-phone-card pv-phone-card--muted">
            <strong className="pv-phone-title">Antri ambil nomor resep</strong>
            <div className="pv-phone-price">
              <strong>Rp35.000</strong>
              <span>±45 menit</span>
            </div>
          </div>

          <div className="pv-phone-nav">
            <span className="is-active">
              <Icon name="home" />
            </span>
            <span>
              <Icon name="map" />
            </span>
            <span className="pv-phone-post">
              <Icon name="plus" />
            </span>
            <span>
              <Icon name="clipboard" />
            </span>
            <span>
              <Icon name="user" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
