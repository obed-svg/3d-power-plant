import type {
  FarmLayout,
  FarmsResponse,
  LayoutOptions,
  LayoutSavePayload,
  LayoutSaveResponse,
  LiveResponse,
} from "./types";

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

/** Lee una cookie por nombre (para el token CSRF de Django). */
export function getCookie(name: string): string | null {
  const row = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${name}=`));
  return row ? decodeURIComponent(row.slice(name.length + 1)) : null;
}

/**
 * POST JSON con CSRF de Django. Un 400 NO lanza: el contrato del backend
 * devuelve {"ok": false, "errors": [...]} y el caller decide qué mostrar.
 */
async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRFToken": getCookie("csrftoken") ?? "",
    },
    body: JSON.stringify(body),
  });
  if (response.redirected && response.url.includes("/login")) {
    throw new AuthRequiredError();
  }
  if (!response.ok && response.status !== 400) {
    throw new Error(`HTTP ${response.status} en ${url}`);
  }
  return (await response.json()) as T;
}

export const fetchFarms = () => getJson<FarmsResponse>("/api/farms/");

export const fetchLayout = (slug: string) => getJson<FarmLayout>(`/api/farms/${slug}/layout/`);

export const fetchLive = (slug: string) => getJson<LiveResponse>(`/api/farms/${slug}/live/`);

export const fetchLayoutOptions = (slug: string) =>
  getJson<LayoutOptions>(`/api/farms/${slug}/layout-options/`);

export const saveLayout = (slug: string, payload: LayoutSavePayload) =>
  postJson<LayoutSaveResponse>(`/api/farms/${slug}/layout/`, payload);
