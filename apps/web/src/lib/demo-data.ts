import type { DemoState, Job } from "./types";

export const SEED_JOBS: Job[] = [
  {
    id: "job-kulkas",
    title: "Bantu angkat kulkas kecil ke lantai 3",
    description:
      "Butuh bantuin angkat kulkas kecil ke lantai 3 kosan sore ini. Ada tangga, lift tidak tersedia. Barang sudah dikemas.",
    category: "angkut-barang",
    mode: "offline",
    status: "open",
    price: 50_000,
    points: 15,
    distanceM: 450,
    location: "Kosan Melati, Dago",
    area: "Dago, Bandung",
    postedAt: "2 menit lalu",
    duration: 30,
    skills: ["Fisik", "Angkat barang"],
    checklist: [
      { id: "chk-1", label: "Angkat kulkas 1 pintu dari lantai dasar" },
      { id: "chk-2", label: "Letakkan rapi di kamar lantai 3" },
      { id: "chk-3", label: "Foto posisi akhir langsung dari kamera" },
    ],
    poster: { name: "Pak Budi", initials: "PB", rating: 4.8, verified: true },
  },
  {
    id: "job-apotek",
    title: "Antri ambil nomor resep di Apotek Borromeus",
    description:
      "Tolong ambil nomor antrean resep di Apotek Borromeus, lalu kirim foto nomor antrean dan estimasi waktu tunggu.",
    category: "antri-belanja",
    mode: "offline",
    status: "open",
    price: 35_000,
    points: 10,
    distanceM: 720,
    location: "Jl. Ir. H. Juanda",
    area: "Dago, Bandung",
    postedAt: "8 menit lalu",
    duration: 45,
    skills: ["Antri", "Komunikasi"],
    checklist: [
      { id: "chk-1", label: "Ambil nomor antrean resep" },
      { id: "chk-2", label: "Foto nomor antrean dan jam kedatangan" },
      { id: "chk-3", label: "Kabari estimasi waktu tunggu" },
    ],
    poster: { name: "Dina", initials: "DN", rating: 4.9, verified: true },
  },
  {
    id: "job-foto",
    title: "Foto produk 8 SKU untuk toko online",
    description:
      "Butuh foto produk dengan background putih bersih untuk 8 SKU skincare. Bisa dikerjakan online via kirim file, tapi barang perlu diambil di Dago.",
    category: "desain",
    mode: "online",
    status: "open",
    price: 85_000,
    points: 20,
    distanceM: 900,
    location: "Dago Atas",
    area: "Dago, Bandung",
    postedAt: "14 menit lalu",
    duration: 60,
    skills: ["Fotografi", "Editing"],
    checklist: [
      { id: "chk-1", label: "Ambil 8 produk di titik temu" },
      { id: "chk-2", label: "Foto dengan background putih" },
      { id: "chk-3", label: "Kirim 8 file final via chat" },
    ],
    poster: { name: "Toko Rasa", initials: "TR", rating: 4.7 },
  },
  {
    id: "job-kamar",
    title: "Bantu rapikan 2 kamar kos",
    description:
      "Rapikan dua kamar kos: sapu, pel, dan buang sampah. Peralatan sudah tersedia di lokasi.",
    category: "kebersihan",
    mode: "offline",
    status: "open",
    price: 40_000,
    points: 12,
    distanceM: 1_200,
    location: "Coblong, Bandung",
    area: "Coblong, Bandung",
    postedAt: "21 menit lalu",
    duration: 90,
    skills: ["Kebersihan"],
    checklist: [
      { id: "chk-1", label: "Sapu dan pel kedua kamar" },
      { id: "chk-2", label: "Buang sampah ke tempat sampah" },
      { id: "chk-3", label: "Foto hasil akhir kedua kamar" },
    ],
    poster: { name: "Bu Sari", initials: "BS", rating: 4.6 },
  },
  {
    id: "job-desain",
    title: "Desain feed Instagram 3 post",
    description:
      "Buat 3 desain feed Instagram untuk promo kopi mingguan. Brief dan aset logo sudah disiapkan.",
    category: "desain",
    mode: "online",
    status: "open",
    price: 120_000,
    points: 25,
    distanceM: 3_000,
    location: "Online",
    area: "Bandung",
    postedAt: "35 menit lalu",
    duration: 120,
    skills: ["Canva", "Desain grafis"],
    checklist: [
      { id: "chk-1", label: "Konfirmasi brief dan referensi" },
      { id: "chk-2", label: "Buat 3 desain feed" },
      { id: "chk-3", label: "Kirim file final PNG dan sumber" },
    ],
    poster: { name: "Kopi Arah", initials: "KA", rating: 4.9, verified: true },
  },
];

export const SEED_MINE: Job[] = [
  {
    id: "job-pindahan",
    title: "Bantu pindahan kos kecil",
    description:
      "Pindahkan 3 kardus dan 1 kasur lipat dari kos lama ke kos baru, jarak sekitar 700 meter.",
    category: "angkut-barang",
    mode: "offline",
    status: "in_progress",
    price: 65_000,
    points: 18,
    distanceM: 700,
    location: "Dago → Coblong",
    area: "Bandung",
    postedAt: "Hari ini, 10:12",
    duration: 60,
    skills: ["Fisik"],
    checklist: [
      { id: "chk-1", label: "Angkut 3 kardus ke kos baru", done: true },
      { id: "chk-2", label: "Angkut kasur lipat" },
      { id: "chk-3", label: "Foto barang sudah tersusun" },
    ],
    poster: { name: "Bu Sari", initials: "BS", rating: 4.6, verified: true },
    role: "solver",
  },
  {
    id: "job-selesai",
    title: "Antar dokumen ke kampus",
    description: "Antar satu map dokumen ke gedung rektorat, sudah diterima dengan baik.",
    category: "kurir",
    mode: "offline",
    status: "completed",
    price: 25_000,
    points: 8,
    distanceM: 1_500,
    location: "Dago → ITB",
    area: "Bandung",
    postedAt: "Kemarin, 15:40",
    duration: 40,
    skills: ["Kurir"],
    checklist: [
      { id: "chk-1", label: "Ambil dokumen", done: true },
      { id: "chk-2", label: "Antar ke rektorat", done: true },
      { id: "chk-3", label: "Foto bukti serah terima", done: true },
    ],
    poster: { name: "Rian", initials: "RN", rating: 4.8 },
    role: "solver",
    completedAt: "Kemarin, 16:20",
  },
];

export const seedState: DemoState = {
  balance: 120_000,
  escrow: 50_000,
  points: 480,
  creditLimit: 100_000,
  creditRemaining: 100_000,
  creditDebt: 0,
  codDebt: 0,
  feed: SEED_JOBS,
  mine: SEED_MINE,
  offers: [
    {
      id: "offer-1",
      jobId: "job-kulkas",
      amount: 60_000,
      message: "Pak, karena naik tangga ke lantai 3 tanpa lift, boleh jadi Rp60.000 ya?",
      createdAt: "Baru saja",
      status: "pending",
    },
  ],
  chats: {
    "job-pindahan": [
      {
        id: "m1",
        from: "them",
        text: "Halo Rani, barangnya sudah siap di kos lama.",
        time: "10:15",
      },
      {
        id: "m2",
        from: "me",
        text: "Siap Bu, saya berangkat sekarang. Sekitar 10 menit lagi sampai.",
        time: "10:18",
      },
      {
        id: "m3",
        from: "them",
        text: "Baik, nanti masuk lewat gerbang samping ya.",
        time: "10:19",
      },
    ],
  },
  notifications: [
    {
      id: "n1",
      title: "Tawaranmu masih menunggu",
      body: "Pak Budi belum merespons tawaran Rp60.000 untuk tugas angkat kulkas.",
      time: "5 menit lalu",
      icon: "handshake",
      tone: "primary",
      read: false,
      href: "/tugas/job-kulkas/tawar",
    },
    {
      id: "n2",
      title: "Pembayaran escrow aman",
      body: "Dana Rp65.000 untuk tugas pindahan sudah dikunci di escrow.",
      time: "1 jam lalu",
      icon: "shield-check",
      tone: "success",
      read: false,
      href: "/tugas/job-pindahan",
    },
    {
      id: "n3",
      title: "Pengingat check-in",
      body: "Jangan lupa check-in GPS saat tiba di lokasi tugas pindahan.",
      time: "2 jam lalu",
      icon: "my-location",
      tone: "warning",
      read: false,
      href: "/tugas/job-pindahan/checkin",
    },
    {
      id: "n4",
      title: "Ulasan baru diterima",
      body: "Rian memberi ulasan 5,0 untuk tugas antar dokumen.",
      time: "Kemarin",
      icon: "star-fill",
      tone: "info",
      read: true,
      href: "/profil",
    },
    {
      id: "n5",
      title: "Poin bertambah",
      body: "Kamu mendapat 8 poin dari tugas antar dokumen.",
      time: "Kemarin",
      icon: "sparkles",
      tone: "warning",
      read: true,
      href: "/dompet",
    },
  ],
  ledger: [
    {
      id: "l1",
      title: "Pencairan tugas",
      detail: "Hari ini, 14:30 · Bantu angkat kulkas",
      amount: 50_000,
      time: "Hari ini, 14:30",
      tone: "in",
      status: "Masuk",
    },
    {
      id: "l2",
      title: "Kunci escrow",
      detail: "Kemarin, 16:05 · Bantu angkat kulkas",
      amount: -50_000,
      time: "Kemarin, 16:05",
      tone: "escrow",
      status: "Escrow",
    },
    {
      id: "l3",
      title: "Top up demo",
      detail: "2 hari lalu · Mode simulasi",
      amount: 150_000,
      time: "2 hari lalu",
      tone: "in",
      status: "Masuk",
    },
    {
      id: "l4",
      title: "Penarikan saldo",
      detail: "3 hari lalu · BCA ·••• 8821",
      amount: -25_000,
      time: "3 hari lalu",
      tone: "out",
      status: "Selesai",
    },
  ],
  profile: {
    name: "Rani Putri",
    initials: "RP",
    area: "Dago & Coblong, Bandung",
    bio: "Mahasiswi di Bandung. Siap bantu angkat ringan, antar dokumen, & desain menu UMKM.",
    rating: 4.8,
    reviews: 19,
    completed: 22,
    level: "Silver",
    verified: true,
    phoneVerified: true,
    identityStatus: "verified",
    skills: ["Angkat Ringan", "Antri & Belanja", "Desain Canva"],
    completionRate: 96,
    pointsToNext: "Gold · 12 tugas lagi",
  },
  draft: {
    text: "",
    preview: null,
    loading: false,
  },
};

export function findJob(state: DemoState, id: string): Job | undefined {
  return state.mine.find((job) => job.id === id) ?? state.feed.find((job) => job.id === id);
}

export function getChat(state: DemoState, id: string) {
  return state.chats[id] ?? [];
}

export function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatRupiahShort(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  })
    .format(value)
    .replace("Rp", "Rp");
}
