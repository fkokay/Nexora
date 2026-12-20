import { validPrintToolboxImage } from "./printToolbox";

export const toolboxImageUrlLimit = 100_000;
export const toolboxTotalImagesLimit = 200_000;
const maxInputBytes = 10 * 1024 * 1024;
const maxInputEdge = 8192;
const maxInputPixels = 24_000_000;
const maxStoredEdge = 2048;

export type PreparedPrintImage = { dataUrl: string; optimized: boolean } | { error: string };

// Inspect the raster header before decoding, so a small compressed file cannot allocate an unbounded canvas.
function rasterInfo(bytes: Uint8Array): { mime: "image/png" | "image/jpeg"; width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 33 && [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82].every((byte, i) => bytes[i] === byte)) {
    return { mime: "image/png", width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length >= 20 && bytes[0] === 255 && bytes[1] === 216) {
    for (let i = 2; i < bytes.length - 4;) {
      if (bytes[i++] !== 255) return;
      while (bytes[i] === 255) i++;
      if (i > bytes.length - 3) return;
      const marker = bytes[i++];
      const length = view.getUint16(i);
      if (length < 2 || i + length > bytes.length) return;
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker)) {
        if (length < 11) return;
        return { mime: "image/jpeg", width: view.getUint16(i + 5), height: view.getUint16(i + 3) };
      }
      if (marker === 218 || marker === 217) return;
      i += length;
    }
  }
}

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject();
  reader.onerror = reader.onabort = reject;
  reader.readAsDataURL(blob);
});

export async function preparePrintToolboxImage(file: File, availableChars: number): Promise<PreparedPrintImage> {
  if (!file.size) return { error: "Dosya boş. Bir PNG veya JPEG seçin." };
  if (file.size > maxInputBytes) return { error: "En fazla 10 MB boyutunda bir PNG veya JPEG seçin." };
  if (availableChars < 100) return { error: "Şablonun görsel alanı dolu. Önce başka bir görseli kaldırın." };
  let bitmap: ImageBitmap | undefined;
  try {
    const source = await file.arrayBuffer();
    const info = rasterInfo(new Uint8Array(source));
    if (!info || (file.type && file.type !== "application/octet-stream" && file.type !== info.mime)) {
      return { error: "Bu dosya geçerli bir PNG veya JPEG değil." };
    }
    if (!info.width || !info.height || Math.max(info.width, info.height) > maxInputEdge || info.width * info.height > maxInputPixels) {
      return { error: "Görsel çok büyük. Kenarları en fazla 8192 piksel ve toplamı en fazla 24 megapiksel olan bir dosya seçin." };
    }
    const blob = new Blob([source], { type: info.mime });
    bitmap = await createImageBitmap(blob);
    const fits = (value: string) => value.length <= availableChars && validPrintToolboxImage(value);
    if (file.size * 4 / 3 + 24 <= availableChars && Math.max(bitmap.width, bitmap.height) <= maxStoredEdge) {
      const original = await toDataUrl(blob);
      if (fits(original)) return { dataUrl: original, optimized: false };
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return { error: "Tarayıcı görseli hazırlayamadı." };
    let scale = Math.min(1, maxStoredEdge / Math.max(bitmap.width, bitmap.height));
    for (let i = 0; i < 12; i++, scale *= .72) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const value = canvas.toDataURL(info.mime, .82);
      if (fits(value)) return { dataUrl: value, optimized: true };
      if (canvas.width === 1 && canvas.height === 1) break;
    }
    return { error: "Görsel şablona sığmadı. Daha küçük bir dosya seçin veya başka bir görseli kaldırın." };
  } catch {
    return { error: "Görsel dosyası okunamadı. Geçerli bir PNG veya JPEG seçin." };
  } finally {
    bitmap?.close();
  }
}
