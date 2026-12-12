// Normalisasi gambar klien: konversi (termasuk HEIC dari iOS) ke JPEG, perkecil
// dimensi agar lolos batas ukuran/tipografi bucket. Hanya untuk gambar.

export async function normalizeImageFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) {
    throw new Error(
      "Hanya gambar (JPG/PNG/WebP) yang bisa diunggah langsung. Untuk file lain atau >25 MB, pakai Kirim link.",
    );
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Gambar tidak bisa dibaca. Coba ekspor ke JPG/PNG atau pakai Kirim link.");
  }

  const max = 1600;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Perangkat tidak mendukung pemrosesan gambar.");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.8),
  );
  if (!blob) throw new Error("Gagal memproses gambar. Coba lagi atau pakai Kirim link.");

  const base = file.name.replace(/\.[^.]+$/, "") || "bukti";
  return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
}
