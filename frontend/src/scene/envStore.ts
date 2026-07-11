import type * as THREE from "three";
import { create } from "zustand";

/**
 * Env map del cielo (generado por SunSky con PMREM) aplicado SOLO a los
 * paneles: reflejan el cielo y el destello del sol sin lavar los colores
 * del resto de la escena (un scene.environment global palidecía pasto y
 * árboles).
 */
interface EnvState {
  panelEnv: THREE.Texture | null;
  setPanelEnv: (texture: THREE.Texture | null) => void;
}

export const useEnvStore = create<EnvState>((set) => ({
  panelEnv: null,
  setPanelEnv: (texture) => set({ panelEnv: texture }),
}));
