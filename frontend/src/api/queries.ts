import { useQuery } from "@tanstack/react-query";

import { fetchFarms, fetchLayout, fetchLayoutOptions, fetchLive } from "./client";

export function useFarms() {
  return useQuery({
    queryKey: ["farms"],
    queryFn: fetchFarms,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

export function useLayout(slug: string | null) {
  return useQuery({
    queryKey: ["layout", slug],
    queryFn: () => fetchLayout(slug as string),
    enabled: slug !== null,
    staleTime: Infinity, // el layout solo cambia desde el admin
    retry: 1,
  });
}

/** Opciones (TCUs/inversores) para el editor: solo se piden con el panel abierto. */
export function useLayoutOptions(slug: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["layout-options", slug],
    queryFn: () => fetchLayoutOptions(slug as string),
    enabled: enabled && slug !== null,
    staleTime: 60_000,
    retry: 1,
  });
}

export function useLive(slug: string | null, pollSeconds: number | undefined) {
  return useQuery({
    queryKey: ["live", slug],
    queryFn: () => fetchLive(slug as string),
    enabled: slug !== null,
    // Cadencia controlada por el servidor (/api/farms/ → poll_seconds).
    refetchInterval: (pollSeconds ?? 30) * 1000,
    // Visor tipo dashboard: sigue poleando aunque la pestaña pierda el foco.
    // Con false quedaba congelado: en Brave/Wayland los eventos de foco no
    // siempre disparan el refetch al volver y exigía recargar la página.
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: "always",
    retry: 1,
  });
}
