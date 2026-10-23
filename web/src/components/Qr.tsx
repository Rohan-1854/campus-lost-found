"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { canUseLiveCamera } from "./CameraDialog";

/** Link the desk opens when a code is scanned with any phone camera. */
export function deskLink(code: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/dashboard?code=${encodeURIComponent(code)}`;
}

/** Pulls an item reference or booking code out of whatever a QR code contained. */
export function codeFromScan(text: string): string {
  try {
    const u = new URL(text);
    const c = u.searchParams.get("code") || u.searchParams.get("tag");
    if (c) return c.toUpperCase();
  } catch {
    // not a URL: the code itself
  }
  return text.trim().toUpperCase();
}

/**
 * A QR code the security desk can scan instead of typing the code
 * (QR-based registration and hand-off, after Sinha et al. 2024 and Singh et al. 2026).
 */
export function QrCode({ value, label, size = 168 }: { value: string; label?: string; size?: number }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    QRCode.toString(value, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#111827", light: "#ffffff" } })
      .then(setSvg)
      .catch(() => setSvg(""));
  }, [value]);
  return (
    <figure className="inline-flex flex-col items-center gap-2">
      <div
        className="rounded-xl border border-line bg-white p-2"
        style={{ width: size, height: size }}
        role="img"
        aria-label={label ? `QR code: ${label}` : "QR code"}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {label && <figcaption className="tabular text-sm font-semibold tracking-wider">{label}</figcaption>}
    </figure>
  );
}

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/** Full-screen camera that reads a QR code and returns its text. */
export function QrScanner({ open, onResult, onClose }: { open: boolean; onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState("");
  const resultRef = useRef(onResult);
  useEffect(() => {
    resultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    if (!open) return;
    if (!canUseLiveCamera()) {
      setError("The camera only works on https or localhost. Type the code instead.");
      return;
    }
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    let last = 0;
    const W = window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector };
    const detector = W.BarcodeDetector ? new W.BarcodeDetector({ formats: ["qr_code"] }) : null;
    setError("");

    const tick = async (t: number) => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      const v = video.current;
      if (!v || v.readyState < 2 || t - last < 180) return;
      last = t;
      try {
        if (detector) {
          const found = await detector.detect(v);
          if (found[0]?.rawValue) return finish(found[0].rawValue);
        }
        const c = (canvas.current ??= document.createElement("canvas"));
        const w = Math.min(640, v.videoWidth);
        const h = Math.round((v.videoHeight / v.videoWidth) * w);
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(v, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h);
        const code = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
        if (code?.data) finish(code.data);
      } catch {
        // keep scanning
      }
    };
    const finish = (text: string) => {
      if (stopped) return;
      stopped = true;
      navigator.vibrate?.(60);
      resultRef.current(text);
    };

    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((tr) => tr.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          video.current.play().catch(() => {});
        }
        raf = requestAnimationFrame(tick);
      })
      .catch((err) => {
        const name = (err as DOMException)?.name;
        setError(name === "NotAllowedError" ? "Camera access is blocked. Allow the camera for this site, or type the code instead." : "The camera could not be started. Type the code instead.");
      });

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label="Scan a QR code">
      <div className="flex items-center justify-between px-4 py-3">
        <p className="font-semibold">Scan the QR code on their phone</p>
        <button type="button" onClick={onClose} className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold">
          Close
        </button>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="h-full w-full object-cover" />
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="h-60 w-60 rounded-3xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
        </div>
        {error && (
          <div className="absolute inset-x-4 top-4 rounded-xl bg-white p-4 text-sm text-[#111827]" role="alert">
            {error}
          </div>
        )}
      </div>
      <p className="px-4 py-4 text-center text-sm text-white/80">Hold steady. It opens the item or visit as soon as it reads the code.</p>
    </div>,
    document.body
  );
}
