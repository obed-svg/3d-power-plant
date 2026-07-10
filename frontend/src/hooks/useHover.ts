import type { ThreeEvent } from "@react-three/fiber";

import { useUiStore, type HoverTarget } from "../state/uiStore";

/**
 * Handlers de hover para grupos interactivos de la escena.
 * `onPointerOut` solo limpia si el hovered actual sigue siendo este target
 * (al pasar entre dos equipos, el out del viejo llega después del over del
 * nuevo y no debe borrarlo).
 */
export function hoverHandlers(target: HoverTarget) {
  const { setHovered } = useUiStore.getState();

  const isSame = (other: HoverTarget | null) => {
    if (!other || other.kind !== target.kind) {
      return false;
    }
    if (target.kind === "tracker" && other.kind === "tracker") {
      return other.row === target.row && other.col === target.col;
    }
    if (target.kind === "inverter" && other.kind === "inverter") {
      return other.row === target.row;
    }
    return true; // equipos fijos: basta el kind
  };

  return {
    onPointerOver: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      useUiStore.getState().setHovered(target);
      document.body.style.cursor = "pointer";
    },
    onPointerOut: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      if (isSame(useUiStore.getState().hovered)) {
        setHovered(null);
        document.body.style.cursor = "";
      }
    },
  };
}
