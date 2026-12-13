export function AppPreview() {
  return (
    <div
      className="pv"
      role="img"
      aria-label="Pratinjau aplikasi Siapsuruh di laptop dan ponsel: beranda dengan ide tugas dan daftar tugas terdekat di Dago, Bandung."
    >
      <div className="pv-laptop">
        <div className="pv-browserbar" aria-hidden="true">
          <span className="pv-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="pv-url">app.siapsuruh.com/beranda</span>
        </div>
        <div className="pv-laptop-screen">
          <img
            className="pv-shot"
            src="/preview/app-desktop.webp"
            alt=""
            width={2560}
            height={1600}
            loading="eager"
            decoding="async"
          />
        </div>
      </div>

      <div className="pv-phone">
        <div className="pv-phone-screen">
          <img
            className="pv-shot"
            src="/preview/app-phone.webp"
            alt=""
            width={780}
            height={1688}
            loading="eager"
            decoding="async"
          />
        </div>
      </div>
    </div>
  );
}
