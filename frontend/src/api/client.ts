import type { FarmLayout, FarmsResponse, LiveResponse } from "./types";

/** El backend exige sesión de Django: sin sesión redirige al login. */
export class AuthRequiredError extends Error {
  constructor() {
    super("Se requiere iniciar sesión");
    this.name = "AuthRequiredError";
  }
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (response.redirected && response.url.includes("/login")) {
    throw new AuthRequiredError();
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} en ${url}`);
  }
  return (await response.json()) as T;
}

export const fetchFarms = () => getJson<FarmsResponse>("/api/farms/");

export const fetchLayout = (slug: string) => getJson<FarmLayout>(`/api/farms/${slug}/layout/`);

export const fetchLive = (slug: string) => getJson<LiveResponse>(`/api/farms/${slug}/live/`);
