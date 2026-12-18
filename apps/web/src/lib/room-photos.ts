import { createClient } from "./supabase/client";
import { trClient } from "@/lib/i18n/config";

export const ROOM_PHOTOS_BUCKET = "room-photos";
export const MAX_ROOM_PHOTOS = 3;
export const MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB raw input limit
export const MAX_UPLOAD_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB Supabase Free bucket limit
export const MAX_IMAGE_DIMENSION_PX = 1600;

export const ALLOWED_ROOM_PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type RoomPhotoDraftItem =
  | {
      id: string;
      kind: "existing";
      url: string;
    }
  | {
      id: string;
      kind: "staged";
      file: File;
      previewUrl: string;
    };

export interface RoomPhotoSaveSubmission {
  orderedItems: RoomPhotoDraftItem[];
  removedExistingUrls: string[];
}

export function validateRoomPhotoFile(file: File): string | null {
  const mime = file.type.toLowerCase();
  if (
    !ALLOWED_ROOM_PHOTO_MIME_TYPES.includes(
      mime as (typeof ALLOWED_ROOM_PHOTO_MIME_TYPES)[number]
    )
  ) {
    return trClient(
      `Format "${file.name}" tidak didukung. Gunakan file JPG, PNG, atau WebP.`,
      `Unsupported format for "${file.name}". Please use JPG, PNG, or WebP.`
    );
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return trClient(
      `Ukuran "${file.name}" (${mb} MB) melebihi batas 5 MB.`,
      `"${file.name}" (${mb} MB) exceeds the 5 MB file limit.`
    );
  }

  return null;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new Error(
          trClient(
            `File "${file.name}" tidak dapat dibaca sebagai gambar.`,
            `Couldn't read "${file.name}" as an image.`
          )
        )
      );
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Resize and compress a photo client-side before uploading directly to Supabase Storage.
 * Keeps uploads <= 2 MB (typically 120-350 KB WebP) to stay well within Supabase Free
 * storage/egress limits and avoid Vercel Serverless payload limits.
 */
export async function compressRoomPhoto(file: File): Promise<{
  blob: Blob;
  contentType: string;
  extension: "webp" | "jpg" | "png";
}> {
  if (typeof window === "undefined") {
    throw new Error("Photo compression is only available in the browser.");
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;

  const scale = Math.min(
    1,
    MAX_IMAGE_DIMENSION_PX / Math.max(srcWidth, srcHeight, 1)
  );
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if (file.size <= MAX_UPLOAD_IMAGE_BYTES) {
      const ext =
        file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";
      return { blob: file, contentType: file.type, extension: ext };
    }
    throw new Error(
      trClient(
        "Browser gagal mengompresi gambar. Coba unggah foto berukuran di bawah 2 MB.",
        "Your browser couldn't compress this image. Try an image smaller than 2 MB."
      )
    );
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const attempts: { mime: string; ext: "webp" | "jpg"; quality: number }[] = [
    { mime: "image/webp", ext: "webp", quality: 0.82 },
    { mime: "image/webp", ext: "webp", quality: 0.68 },
    { mime: "image/jpeg", ext: "jpg", quality: 0.82 },
    { mime: "image/jpeg", ext: "jpg", quality: 0.66 },
  ];

  for (const attempt of attempts) {
    const blob = await canvasToBlob(canvas, attempt.mime, attempt.quality);
    if (
      blob &&
      blob.type === attempt.mime &&
      blob.size <= MAX_UPLOAD_IMAGE_BYTES
    ) {
      return {
        blob,
        contentType: attempt.mime,
        extension: attempt.ext,
      };
    }
  }

  throw new Error(
    trClient(
      `Foto "${file.name}" tetap melebihi 2 MB setelah dikompresi. Gunakan foto beresolusi lebih kecil.`,
      `"${file.name}" is still over 2 MB after compression. Please use a smaller photo.`
    )
  );
}

function generateObjectUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function uploadRoomPhotoToSupabase(
  facultyId: string,
  roomId: string,
  file: File
): Promise<string> {
  const validationError = validateRoomPhotoFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const supabase = createClient();
  if (!supabase) {
    throw new Error(
      trClient(
        "Koneksi Supabase Storage belum tersedia.",
        "Supabase Storage isn't configured yet."
      )
    );
  }

  const { blob, contentType, extension } = await compressRoomPhoto(file);
  const storagePath = `${facultyId}/${roomId}/${generateObjectUuid()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(ROOM_PHOTOS_BUCKET)
    .upload(storagePath, blob, {
      contentType,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(
      trClient(
        `Gagal mengunggah foto "${file.name}": ${uploadError.message}`,
        `Couldn't upload "${file.name}": ${uploadError.message}`
      )
    );
  }

  const { data } = supabase.storage
    .from(ROOM_PHOTOS_BUCKET)
    .getPublicUrl(storagePath);

  if (!data?.publicUrl) {
    throw new Error(
      trClient(
        "Foto berhasil diunggah tetapi tautan publik tidak tersedia.",
        "The photo uploaded, but its public URL couldn't be generated."
      )
    );
  }

  return data.publicUrl;
}

export function extractStoragePathFromPublicUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const marker = `/storage/v1/object/public/${ROOM_PHOTOS_BUCKET}/`;
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    const rawPath = parsed.pathname.slice(idx + marker.length);
    return decodeURIComponent(rawPath);
  } catch {
    return null;
  }
}

export async function deleteRoomPhotosFromSupabase(
  urls: string[]
): Promise<void> {
  const paths = urls
    .map(extractStoragePathFromPublicUrl)
    .filter((p): p is string => Boolean(p));

  if (paths.length === 0) return;

  const supabase = createClient();
  if (!supabase) return;

  try {
    await supabase.storage.from(ROOM_PHOTOS_BUCKET).remove(paths);
  } catch {
    // Best-effort storage cleanup so DB operations aren't blocked by missing files
  }
}
