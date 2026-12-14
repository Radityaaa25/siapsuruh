// Normalisasi gambar klien: konversi (termasuk HEIC dari iOS bila browser mampu)
// ke JPEG, perkecil dimensi agar lolos batas ukuran/tipografi bucket.
// Hanya untuk gambar; file non-gambar harus dikirim lewat link.

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;
const MAX_DIMENSION = 1600;
const QUALITY = 0.8;
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

type DecodedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
};

function decodeErrorMessage(): Error {
  return new Error(
    "Gambar tidak bisa dibaca di perangkat ini. Coba ekspor ke JPG/PNG, atau kirim lewat link.",
  );
}

async function decodeWithElement(file: File): Promise<DecodedImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(decodeErrorMessage());
      element.src = objectUrl;
    });
    return {
      source: image,
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Safari lama / format yang hanya bisa didekode lewat <img>.
    }
  }
  return decodeWithElement(file);
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

export async function normalizeImageFile(file: File): Promise<File> {
  const looksLikeImage = file.type.startsWith("image/") || IMAGE_EXT_RE.test(file.name);
  if (!looksLikeImage) {
    throw new Error(
      "Hanya gambar (JPG/PNG/WebP) yang bisa diunggah langsung. Untuk file lain, pakai Kirim link.",
    );
  }

  const decoded = await decodeImage(file);
  try {
    const longest = Math.max(decoded.width, decoded.height);
    if (!Number.isFinite(longest) || longest <= 0) throw decodeErrorMessage();
    const scale = Math.min(1, MAX_DIMENSION / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(decoded.width * scale));
    canvas.height = Math.max(1, Math.round(decoded.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Perangkat tidak mendukung pemrosesan gambar.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);

    let quality = QUALITY;
    let blob = await canvasToBlob(canvas, quality);
    while (blob && blob.size > MAX_OUTPUT_BYTES && quality > 0.5) {
      quality -= 0.1;
      blob = await canvasToBlob(canvas, quality);
    }
    if (!blob) throw new Error("Gagal memproses gambar. Coba lagi atau pakai Kirim link.");

    const base = file.name.replace(/\.[^.]+$/, "") || "bukti";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  } finally {
    decoded.release();
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      resolve(typeof result === "string" ? result : "");
    };
    reader.onerror = () => reject(new Error("Gagal membaca berkas."));
    reader.readAsDataURL(file);
  });
}

export async function normalizeImageToDataUrl(file: File): Promise<string> {
  const normalized = await normalizeImageFile(file);
  return readFileAsDataUrl(normalized);
}
