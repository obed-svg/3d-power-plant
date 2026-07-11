import type { TcuItem } from "../api/types";
import { STR } from "../hud/strings";

/**
 * Clasificación de estado de un tracker — ÚNICA fuente para el color del
 * mesh (FarmScene) y las cards de etiquetas (TrackerLabels). Un estado nuevo
 * (p. ej. "wind protect") se agrega aquí y ambos consumidores lo reciben.
 */
export type TrackerStatus = "online" | "offline" | "unknown";

export function trackerStatus(item: TcuItem | null | undefined): TrackerStatus {
  if (!item) {
    return "unknown";
  }
  return item.status === "online" ? "online" : "offline";
}

export const TRACKER_STATUS_LABEL: Record<TrackerStatus, string> = {
  online: STR.status.online,
  offline: STR.status.offline,
  unknown: STR.status.unknown,
};
