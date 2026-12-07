"use client";

import { mutate } from "swr";

export class ClientError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) {
    super(message);
  }
}

export async function request<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined && !(body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    credentials: "same-origin",
  });
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const data = isJson ? await res.json() : null;
  if (res.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/auth")) {
    window.location.href = `/entrar?next=${encodeURIComponent(window.location.pathname)}`;
  }
  if (!res.ok) throw new ClientError(res.status, data?.error ?? "Falha na comunicação com o servidor", data?.fields);
  return data as T;
}

export const fetcher = (url: string) => request(url.startsWith("/") ? "GET" : "GET", url);

/** Recarrega os dados financeiros: todos os indicadores derivados são recalculados. */
export const refreshData = () => mutate("/api/data");

/** Operações CRUD genéricas seguidas de revalidação. */
export const api = {
  create: async <T = Record<string, unknown>>(resource: string, body: unknown) => { const r = await request<T>("POST", `/api/r/${resource}`, body); await refreshData(); return r; },
  update: async <T = Record<string, unknown>>(resource: string, id: string, body: unknown) => { const r = await request<T>("PATCH", `/api/r/${resource}/${id}`, body); await refreshData(); return r; },
  remove: async (resource: string, id: string) => { await request("DELETE", `/api/r/${resource}/${id}`); await refreshData(); },
  action: async <T = unknown>(name: string, body: unknown, refresh = true) => { const r = await request<T>("POST", `/api/actions/${name}`, body); if (refresh) await refreshData(); return r; },
};

export function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : "Erro inesperado";
}
