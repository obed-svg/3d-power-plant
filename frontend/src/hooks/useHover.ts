import type { ThreeEvent } from "@react-three/fiber";

import { useUiStore, type HoverTarget } from "../state/uiStore";

/** Igualdad de targets de hover — única definición (puntero y crosshair). */
export function sameHoverTarget(a: HoverTarget | null, b: HoverTarget | null): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.kind !== b.kind) {
    return false;
  }
  if (a.kind === "tracker" && b.kind === "tracker") {
    return a.row === b.row && a.col === b.col;
  }
  if (a.kind === "inverter" && b.kind === "inverter") {
    return a.row === b.row;
  }
  return true; // equipos fijos: basta el kind
}

/**
 * Props de interactividad para grupos de la escena:
 * - handlers de puntero (hover con mouse, modo órbita) — el out no pisa el
 *   over del equipo vecino;
 * - `userData.hoverTarget`, que permite al CrosshairPicker (modo vuelo)
 *   identificar el equipo bajo el retículo vía raycast desde el centro.
 */
export function hoverHandlers(target: HoverTarget) {
  const { setHovered } = useUiStore.getState();

  return {
    userData: { hoverTarget: target },
    onPointerOver: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      useUiStore.getState().setHovered(target);
      document.body.style.cursor = "pointer";
    },
    onPointerOut: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      if (sameHoverTarget(useUiStore.getState().hovered, target)) {
        setHovered(null);
        document.body.style.cursor = "";
      }
    },
  };
}
