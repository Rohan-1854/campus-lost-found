"use client";

import { useEffect, useRef, useState } from "react";
import { preparePhoto, PhotoError } from "@/lib/image";
import { CameraDialog, canUseLiveCamera, type Facing } from "./CameraDialog";

/**
 * Photo input with two ways in:
 *  - Take photo: live camera inside the page (phones and laptop webcams). Where the live
 *    camera isn't available (plain http on a phone), it falls back to the phone's own camera app.
 *  - Upload: choose from the gallery or files, or drag photos onto the box (desktop).
 * Every photo is resized and converted to JPEG on the device before upload.
 *
 * mode="camera" allows only a fresh camera photo (used for the live photo at handover).
 */
export function PhotoPicker({
  id,
  label,
  hint,
  max = 1,
  files,
  onChange,
  mode = "both",
  facing = "environment",
  tone = "light",
}: {
  id: string;
  label: string;
  hint?: string;
  max?: number;
  files: File[];
  onChange: (files: File[]) => void;
  mode?: "both" | "camera";
  facing?: Facing;
  tone?: "light" | "dark";
}) {
  const uploadInput = useRef<HTMLInputElement>(null);
  const nativeCameraInput = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<string[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const next = files.map((f) => URL.createObjectURL(f));
    setUrls(next);
    return () => next.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const room = max - files.length;

  async function addFiles(list: File[]) {
    setError("");
    const picked = list.slice(0, room);
    if (list.length > room) setError(`Only ${max} photo${max > 1 ? "s" : ""} allowed here. The extra ones were left out.`);
    if (picked.length === 0) return;
    setBusy(picked.length);
    const ready: File[] = [];
    for (const f of picked) {
      try {
        ready.push(await preparePhoto(f, id));
      } catch (err) {
        setError(err instanceof PhotoError ? err.message : `"${f.name}" could not be added.`);
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (ready.length) onChange([...files, ...ready].slice(0, max));
  }

  function openCamera() {
    setError("");
    if (canUseLiveCamera()) setCameraOpen(true);
    else nativeCameraInput.current?.click(); // phone's own camera app
  }

  const dark = tone === "dark";
  const muted = dark ? "text-white/70" : "text-muted";

  return (
    <div
      onDragOver={(e) => {
        if (mode === "camera" || room <= 0) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (mode === "camera" || room <= 0) return;
        e.preventDefault();
        setDragging(false);
        addFiles(Array.from(e.dataTransfer.files));
      }}
      className={`rounded-2xl transition-colors ${dragging ? "outline-3 outline-dashed outline-[var(--signal-deep)] outline-offset-4" : ""}`}
    >
      <p className="mb-2 text-sm font-semibold" id={`${id}-label`}>
        {label}
        {max > 1 && (
          <span className={`tabular ml-2 font-normal ${muted}`}>
            {files.length} of {max}
          </span>
        )}
      </p>

      <div className="flex flex-wrap items-start gap-3">
        {urls.map((u, i) => (
          <div key={u} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u} alt={`${label} ${i + 1}`} className="h-28 w-28 rounded-2xl object-cover shadow-md" />
            <button
              type="button"
              onClick={() => onChange(files.filter((_, j) => j !== i))}
              className="clay absolute -right-2 -top-2 grid h-9 w-9 place-items-center rounded-full bg-[#16213e] text-white"
              aria-label={`Remove photo ${i + 1}`}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        ))}
        {Array.from({ length: busy }).map((_, i) => (
          <div key={`busy-${i}`} className="neu-inset grid h-28 w-28 place-items-center rounded-2xl text-xs text-muted" role="status">
            Preparing
          </div>
        ))}

        {room > 0 && busy === 0 && (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={openCamera}
              className="clay inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[#16213e] px-5 py-3 font-semibold text-white"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M4 8h3l2-3h6l2 3h3v11H4z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                <circle cx="12" cy="13" r="3.5" stroke="currentColor" strokeWidth="1.8" />
              </svg>
              {files.length === 0 ? "Take photo" : "Take another"}
            </button>
            {mode === "both" && (
              <button
                type="button"
                onClick={() => uploadInput.current?.click()}
                className={`inline-flex min-h-12 items-center gap-2 rounded-2xl px-5 py-3 font-semibold ${dark ? "bg-white/15 text-white hover:bg-white/25" : "glass text-ink"}`}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M12 16V4m0 0l-4 4m4-4l4 4M5 16v3h14v-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Upload from device
              </button>
            )}
          </div>
        )}
      </div>

      {mode === "both" && room > 0 && <p className={`mt-2 hidden text-sm sm:block ${muted}`}>You can also drag photos onto this box.</p>}
      {hint && <p className={`mt-2 text-sm ${muted}`}>{hint}</p>}
      {error && (
        <p className={`mt-2 text-sm font-semibold ${dark ? "text-[#f28c63]" : "text-warn"}`} role="alert">
          {error}
        </p>
      )}

      {/* Upload from gallery / files: no `capture`, so phones offer the gallery and the camera */}
      <input
        ref={uploadInput}
        id={id}
        type="file"
        accept="image/*,.heic,.heif"
        multiple={max > 1}
        className="sr-only"
        tabIndex={-1}
        aria-labelledby={`${id}-label`}
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {/* Fallback camera: opens the phone's camera app directly when the live camera is unavailable */}
      <input
        ref={nativeCameraInput}
        id={`${id}-camera`}
        type="file"
        accept="image/*"
        capture={facing}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />

      <CameraDialog
        open={cameraOpen}
        facing={facing}
        title={label}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => onChange([...files, file].slice(0, max))}
      />
    </div>
  );
}
