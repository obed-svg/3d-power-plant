import { useQuery } from "@tanstack/react-query";

import { fetchFarms, fetchLayout } from "./client";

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
