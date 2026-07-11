import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

import { sameHoverTarget } from "../hooks/useHover";
import { useUiStore, type HoverTarget } from "../state/uiStore";

const SCREEN_CENTER = new THREE.Vector2(0, 0);

/**
 * Selección con el retículo en modo vuelo: mientras el pointer lock está
 * activo, lanza un rayo desde el centro de la pantalla (cada 5 frames) y
 * marca como hovered el equipo apuntado — el mismo tooltip del modo órbita
 * muestra sus datos, anclado junto al retículo.
 */
export function CrosshairPicker() {
  const flyLocked = useUiStore((state) => state.flyLocked);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const frameCount = useRef(0);

  useFrame(() => {
    if (!flyLocked) {
      return;
    }
    frameCount.current = (frameCount.current + 1) % 5;
    if (frameCount.current !== 0) {
      return;
    }

    raycaster.setFromCamera(SCREEN_CENTER, camera);
    // Los primeros impactos bastan: si lo primero es suelo/cielo no hay equipo.
    const hits = raycaster.intersectObjects(scene.children, true).slice(0, 6);

    let target: HoverTarget | null = null;
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        const candidate = node.userData?.hoverTarget as HoverTarget | undefined;
        if (candidate) {
          target = candidate;
          break;
        }
        node = node.parent;
      }
      if (target) {
        break;
      }
    }

    const state = useUiStore.getState();
    if (!sameHoverTarget(state.hovered, target)) {
      state.setHovered(target);
    }
  });

  return null;
}
