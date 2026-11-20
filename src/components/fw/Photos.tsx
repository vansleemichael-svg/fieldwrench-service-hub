import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronLeft, ChevronRight, ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { compressImage, rid, uploadMedia, useSignedUrls } from "@/lib/media";
import { useMe } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";

export interface PhotoRow {
  id: string;
  storage_path: string;
  caption: string | null;
  created_at: string;
  equipment_id: string | null;
}

export function PhotoGallery({ photos, large }: { photos: PhotoRow[]; large?: boolean | undefined }) {
  const { data: urls } = useSignedUrls(photos.map((p) => p.storage_path));
  const [idx, setIdx] = useState<number | null>(null);
  if (!photos.length) return <p className="py-4 text-center text-sm text-muted-foreground">No photos yet.</p>;
  const cur = idx != null ? photos[idx] : null;
  const viewerEl = (
    <>
          {cur && (
            <div className="relative">
              <img src={urls?.[cur.storage_path]} alt={cur.caption ?? "Job photo"} className="max-h-[78vh] w-full rounded object-contain" />
              <div className="flex items-center justify-between px-2 py-2 text-sm">
                <span>{cur.caption || <span className="text-rail-muted">No caption</span>}</span>
                <span className="text-rail-muted">{fmtDateTime(cur.created_at)} · {idx! + 1}/{photos.length}</span>
              </div>
              {photos.length > 1 && (
                <>
                  <button aria-label="Previous" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-rail/80 p-2" onClick={() => setIdx((i) => ((i ?? 0) - 1 + photos.length) % photos.length)}>
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button aria-label="Next" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-rail/80 p-2" onClick={() => setIdx((i) => ((i ?? 0) + 1) % photos.length)}>
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>
          )}
    </>
  );
  return (
    <>
      {large && cur && (
        <div className="mb-3 rounded-lg bg-rail p-2 text-rail-foreground">
          {viewerEl}
          <button type="button" className="w-full py-2 text-sm text-rail-muted" onClick={() => setIdx(null)}>Close photo</button>
        </div>
      )}
      <div className={cn("grid gap-2", large ? "grid-cols-3" : "grid-cols-4 sm:grid-cols-6")}>
        {photos.map((p, i) => (
          <button key={p.id} type="button" onClick={() => setIdx(i)} className="group relative aspect-square overflow-hidden rounded-md border bg-muted">
            {urls?.[p.storage_path] ? (
              <img src={urls[p.storage_path]} alt={p.caption ?? "Job photo"} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
            ) : (
              <Loader2 className="m-auto h-4 w-4 animate-spin text-muted-foreground" />
            )}
          </button>
        ))}
      </div>
      <Dialog open={!large && idx != null} onOpenChange={(o) => !o && setIdx(null)}>
        <DialogContent className="max-w-4xl border-none bg-rail p-2 text-rail-foreground">
          <DialogTitle className="sr-only">Photo</DialogTitle>
          {viewerEl}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PhotoUploader({ workOrderId, equipmentId, large }: { workOrderId: string; equipmentId?: string | null | undefined; large?: boolean | undefined }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");

  const up = useMutation({
    mutationFn: async (files: File[]) => {
      for (const f of files) {
        const blob = await compressImage(f);
        const path = `wo/${workOrderId}/${Date.now()}-${rid()}.jpg`;
        await uploadMedia(path, blob);
        const { error } = await supabase.from("work_order_photos").insert({
          work_order_id: workOrderId,
          equipment_id: equipmentId ?? null,
          storage_path: path,
          caption: caption || null,
          taken_by: me?.userId ?? null,
        });
        if (error) throw error;
      }
    },
    onSuccess: (_d, files) => {
      toast.success(`${files.length} photo${files.length > 1 ? "s" : ""} uploaded`);
      setCaption("");
      qc.invalidateQueries({ queryKey: ["wo", workOrderId] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const onFiles = (fl: FileList | null) => fl && fl.length && up.mutate(Array.from(fl));

  return (
    <div className="space-y-2">
      <input
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Caption (optional)"
        className={cn("w-full rounded-md border bg-background px-3", large ? "h-12 text-base" : "h-8 text-sm")}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className={cn(large && "h-14 text-base")} disabled={up.isPending} onClick={() => cam.current?.click()}>
          {up.isPending ? <Loader2 className="animate-spin" /> : <Camera />} Camera
        </Button>
        <Button type="button" variant="outline" className={cn(large && "h-14 text-base")} disabled={up.isPending} onClick={() => gal.current?.click()}>
          <ImagePlus /> Gallery
        </Button>
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFiles(e.target.files)} />
      <input ref={gal} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
    </div>
  );
}

export function RemovableThumb({ onRemove }: { onRemove: () => void }) {
  return (
    <button onClick={onRemove} aria-label="Remove" className="absolute right-1 top-1 rounded-full bg-background/90 p-0.5">
      <X className="h-3 w-3" />
    </button>
  );
}
