export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Options = Omit<RequestInit, "body"> & { body?: unknown };

/** Calls the API on the same origin (proxied by Next.js) and returns parsed JSON. */
export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const isForm = typeof FormData !== "undefined" && opts.body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    ...opts,
    credentials: "include",
    headers: {
      ...(opts.body && !isForm ? { "content-type": "application/json" } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, (data as { error?: string }).error || `Request failed (${res.status}).`);
  }
  return data as T;
}

export type Role = "student" | "staff" | "security" | "admin";

export interface User {
  _id: string;
  email: string;
  name: string;
  registrationId: string;
  phone: string;
  role: Role;
  department: string;
  hostel: string;
  room: string;
  office: string | null;
  profileComplete: boolean;
}

export interface Office {
  _id: string;
  name: string;
  landmark: string;
  location: { lat: number; lng: number };
  opensAt: string;
  closesAt: string;
  phone: string;
}

export interface Block {
  _id: string;
  name: string;
  code: string;
  type: string;
  location: { lat: number; lng: number };
  nearestOffice: Office | null;
}

export interface Category {
  _id: string;
  name: string;
  slug: string;
  icon: string;
  verificationHints: string[];
}

/**
 * Uploads a form with photos and reports progress (0-100), so people on slow
 * mobile data can see it's working. Same errors as api().
 */
export function apiUpload<T = unknown>(
  path: string,
  form: FormData,
  onProgress?: (percent: number) => void,
  method: "POST" | "PUT" = "POST"
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `/api${path}`);
    xhr.withCredentials = true;
    xhr.timeout = 120000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };
    // Upload finished; the server is now saving (shown as "Saving" rather than a stuck 99%).
    xhr.upload.onload = () => onProgress?.(100);
    xhr.onload = () => {
      let data: unknown = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        // non-JSON error page (e.g. a proxy's "413 Request Entity Too Large")
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(data as T);
      } else {
        const msg =
          (data as { error?: string }).error ||
          (xhr.status === 413 ? "The photos are too large to upload. Remove one and try again." : `Upload failed (${xhr.status}). Try again.`);
        reject(new ApiError(xhr.status, msg));
      }
    };
    xhr.onerror = () => reject(new ApiError(0, "No connection. Check your internet and try again."));
    xhr.ontimeout = () => reject(new ApiError(0, "The upload took too long. Check your connection and try again."));
    xhr.send(form);
  });
}
