"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Camera-first photo input. On phones it opens the rear camera directly;
 * on laptops it opens the file picker.
 */
export function PhotoPicker({
  id,
  label,
  hint,
  max = 1,
  files,
  onChange,
  capture = "environment",
}: {
  id: string;
  label: string;
  hint?: string;
  max?: number;
  files: File[];
  onChange: (files: File[]) => void;
  /** "environment" opens the rear camera on phones, "user" the front (selfie) camera */
  capture?: "environment" | "user";
}) {
  const input = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    const next = files.map((f) => URL.createObjectURL(f));
    setUrls(next);
    return () => next.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  function add(list: FileList | null) {
    if (!list) return;
    const picked = Array.from(list).filter((f) => f.type.startsWith("image/"));
    onChange([...files, ...picked].slice(0, max));
    if (input.current) input.current.value = "";
  }

  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold" id={`${id}-label`}>
        {label}
      </p>
      <div className="flex flex-wrap gap-3">
        {urls.map((u, i) => (
          <div key={u} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u} alt={`${label} ${i + 1}`} className="h-28 w-28 rounded-2xl object-cover shadow-md" />
            <button
              type="button"
              onClick={() => onChange(files.filter((_, j) => j !== i))}
              className="clay absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-ink text-paper"
              aria-label={`Remove photo ${i + 1}`}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        ))}
        {files.length < max && (
          <label
            htmlFor={id}
            className="neu-inset flex h-28 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl text-sm font-semibold text-muted hover:text-ink"
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              <circle cx="12" cy="13" r="3.5" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            {files.length === 0 ? "Take photo" : "Add another"}
          </label>
        )}
      </div>
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/*"
        capture={capture}
        multiple={max > 1}
        className="sr-only"
        aria-labelledby={`${id}-label`}
        onChange={(e) => add(e.target.files)}
      />
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
    </div>
  );
}
