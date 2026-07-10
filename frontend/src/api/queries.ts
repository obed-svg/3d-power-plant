import { useQuery } from "@tanstack/react-query";

import { fetchFarms, fetchLayout, fetchLive } from "./client";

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

export function useLive(slug: string | null, pollSeconds: number | undefined) {
  return useQuery({
    queryKey: ["live", slug],
    queryFn: () => fetchLive(slug as string),
    enabled: slug !== null,
    // Cadencia controlada por el servidor (/api/farms/ → poll_seconds).
    refetchInterval: (pollSeconds ?? 30) * 1000,
    refetchIntervalInBackground: false,
    retry: 1,
  });
}
