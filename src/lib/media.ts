import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const MEDIA_BUCKET = "field-media";

/** Resize + re-encode an image in the browser before upload (max edge 1600px, JPEG). */
export async function compressImage(file: File, maxEdge = 1600, quality = 0.78): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", quality));
}

export async function uploadMedia(path: string, blob: Blob, contentType = "image/jpeg") {
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, { contentType, upsert: false });
  if (error) throw error;
  return path;
}

export function useSignedUrls(paths: string[]) {
  return useQuery({
    queryKey: ["signed", paths],
    enabled: paths.length > 0,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(paths, 3600);
      if (error) throw error;
      const map: Record<string, string> = {};
      data.forEach((d) => {
        if (d.path && d.signedUrl) map[d.path] = d.signedUrl;
      });
      return map;
    },
  });
}

export const rid = () => crypto.randomUUID().slice(0, 8);

/** Best-effort removal of a work order's stored files (photos, signature) before the row is deleted. Errors are ignored — the row delete must still proceed. */
export async function removeWoFiles(workOrderId: string) {
  try {
    const { data } = await supabase.storage.from(MEDIA_BUCKET).list(`wo/${workOrderId}`, { limit: 1000 });
    const paths = (data ?? []).filter((f) => f.name && !f.name.endsWith("/")).map((f) => `wo/${workOrderId}/${f.name}`);
    if (paths.length) await supabase.storage.from(MEDIA_BUCKET).remove(paths);
  } catch { /* orphaned files are harmless */ }
}
