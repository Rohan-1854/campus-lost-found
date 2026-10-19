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
