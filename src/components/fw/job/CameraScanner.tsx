import { useEffect, useRef, useState } from "react";

/** Inline camera barcode scanner (tech app — no dialogs). Calls onCode once per scan. */
export function CameraScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let done = false;
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: "environment" } },
          videoRef.current!,
          (result) => {
            if (result && !done) { done = true; controls.stop(); onCode(result.getText()); }
          },
        );
        stop = () => controls.stop();
        if (done) controls.stop();
      } catch {
        setErr("Camera unavailable. Allow camera access or type the code.");
      }
    })();
    return () => { done = true; stop?.(); };
  }, [onCode]);
  return (
    <div className="space-y-1.5 rounded-md border bg-muted/40 p-2">
      {err ? <p className="text-xs text-destructive">{err}</p> : <video ref={videoRef} className="aspect-video w-full rounded bg-foreground/90 object-cover" muted playsInline />}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Point the camera at the barcode</span>
        <button type="button" className="font-medium text-primary underline" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
