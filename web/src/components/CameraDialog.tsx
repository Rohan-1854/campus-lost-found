"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { captureFrame, PhotoError } from "@/lib/image";

export type Facing = "environment" | "user";

/** Can this browser show a live camera inside the page? (Needs HTTPS or localhost.) */
export function canUseLiveCamera() {
  return typeof window !== "undefined" && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
}

function cameraError(err: unknown): string {
  const name = (err as DOMException)?.name;
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Camera access is blocked. Allow the camera for this site in your browser settings (the camera or lock icon next to the address), then try again. You can also upload a photo instead.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No camera was found on this device. Upload a photo instead.";
    case "NotReadableError":
    case "AbortError":
      return "The camera is being used by another app. Close it and try again.";
    default:
      return "The camera could not be started. Upload a photo instead.";
  }
}

/**
 * Full-screen live camera: viewfinder, shutter, switch between front and back camera,
 * then "Use photo" or "Retake". Works on phones and on laptops with a webcam.
 */
export function CameraDialog({
  open,
  facing: initialFacing = "environment",
  title,
  onCapture,
  onClose,
}: {
  open: boolean;
  facing?: Facing;
  title: string;
  onCapture: (file: File) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [facing, setFacing] = useState<Facing>(initialFacing);
  const [cameras, setCameras] = useState(0);
  const [status, setStatus] = useState<"starting" | "live" | "error">("starting");
  const [error, setError] = useState("");
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const [flash, setFlash] = useState(false);
  // Keep the latest onClose without restarting the camera when the parent re-renders.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const start = useCallback(
    async (want: Facing) => {
      stop();
      setStatus("starting");
      setError("");
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: want }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        setCameras(devices.filter((d) => d.kind === "videoinput").length);
        setStatus("live");
      } catch (err) {
        setStatus("error");
        setError(cameraError(err));
      }
    },
    [stop]
  );

  useEffect(() => {
    if (!open) return;
    setFacing(initialFacing);
    setShot(null);
    start(initialFacing);
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      stop();
    };
  }, [open, initialFacing, start, stop]);

  useEffect(() => {
    return () => {
      if (shot) URL.revokeObjectURL(shot.url);
    };
  }, [shot]);

  async function takePhoto() {
    if (!video.current) return;
    try {
      const file = await captureFrame(video.current, "camera");
      setFlash(true);
      setTimeout(() => setFlash(false), 180);
      setShot({ file, url: URL.createObjectURL(file) });
      stop();
    } catch (err) {
      setError(err instanceof PhotoError ? err.message : "Could not take the photo. Try again.");
    }
  }

  function switchCamera() {
    const next = facing === "user" ? "environment" : "user";
    setFacing(next);
    start(next);
  }

  if (!open) return null;

  // Selfie view is mirrored on screen like a mirror; the saved photo is not.
  const mirrored = facing === "user";

  // Rendered into <body>: cards with glass/blur effects would otherwise trap a fixed overlay inside them.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex flex-col bg-[#0b1020] text-white"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="font-display text-lg font-bold">{title}</p>
        <button ref={closeBtn} type="button" onClick={onClose} className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/25">
          Close
        </button>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {shot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shot.url} alt="Photo you just took" className="h-full w-full object-contain" />
        ) : (
          <video
            ref={video}
            playsInline
            muted
            autoPlay
            className={`h-full w-full object-contain ${mirrored ? "-scale-x-100" : ""} ${status === "live" ? "" : "opacity-0"}`}
          />
        )}
        {status === "starting" && !shot && (
          <p className="absolute inset-0 grid place-items-center text-white/80" role="status">
            Starting camera. Allow access if your browser asks.
          </p>
        )}
        {status === "error" && !shot && (
          <div className="absolute inset-0 grid place-items-center p-6">
            <p className="max-w-md rounded-2xl bg-white/10 p-5 text-center" role="alert">
              {error}
            </p>
          </div>
        )}
        {flash && <div className="pointer-events-none absolute inset-0 bg-white motion-reduce:hidden" />}
      </div>

      <div className="flex items-center justify-center gap-6 px-4 py-5">
        {shot ? (
          <>
            <button
              type="button"
              onClick={() => {
                setShot(null);
                start(facing);
              }}
              className="rounded-full bg-white/15 px-6 py-3 font-semibold hover:bg-white/25"
            >
              Retake
            </button>
            <button
              type="button"
              onClick={() => {
                onCapture(shot.file);
                onClose();
              }}
              className="rounded-full bg-[#ffc72c] px-7 py-3 font-bold text-[#16213e]"
            >
              Use photo
            </button>
          </>
        ) : (
          <>
            <span className="w-24" aria-hidden />
            <button
              type="button"
              onClick={takePhoto}
              disabled={status !== "live"}
              aria-label="Take photo"
              className="grid h-20 w-20 place-items-center rounded-full border-4 border-white disabled:opacity-40"
            >
              <span className="h-14 w-14 rounded-full bg-white" />
            </button>
            <span className="w-24">
              {cameras > 1 && status === "live" && (
                <button type="button" onClick={switchCamera} className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/25">
                  {facing === "user" ? "Back camera" : "Front camera"}
                </button>
              )}
            </span>
          </>
        )}
      </div>
      {error && status === "live" && <p className="px-4 pb-4 text-center text-sm text-[#f28c63]">{error}</p>}
    </div>,
    document.body
  );
}
