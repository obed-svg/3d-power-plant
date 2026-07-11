import { create } from "zustand";

export type ControlsMode = "orbit" | "fly";

/**
 * Parámetros de integración (leídos una vez de la URL):
 * - ?farm=<slug> o ?project=<id upstream> → abre esa granja directo
 *   (deep-link desde Solarview, que usa el id del proyecto en sus URLs).
 * - ?embed=1 → modo incrustado: sin título ni pestañas (iframe).
 */
const params = new URLSearchParams(window.location.search);
export const DEEP_LINK = {
  farmSlug: params.get("farm"),
  projectId: params.get("project") ? Number(params.get("project")) : null,
  embed: params.get("embed") === "1",
};

export type HoverTarget =
  | { kind: "tracker"; tcuKey: string; row: number; col: number }
  | { kind: "inverter"; row: number; upstreamId: number | null; name: string }
  | { kind: "weather" }
  | { kind: "relay" }
  | { kind: "meter" }
  | { kind: "shelter" };

interface UiState {
  activeFarm: string | null;
  controlsMode: ControlsMode;
  /** true mientras el pointer lock del modo vuelo está activo. */
  flyLocked: boolean;
  labelsAll: boolean;
  hovered: HoverTarget | null;
  /** true con el editor de distribución (drawer derecho) abierto. */
  editorOpen: boolean;
  /** Incrementa para re-encuadrar la cámara (tecla R). */
  resetNonce: number;
  setActiveFarm: (slug: string) => void;
  setControlsMode: (mode: ControlsMode) => void;
  toggleControlsMode: () => void;
  setFlyLocked: (locked: boolean) => void;
  toggleLabelsAll: () => void;
  setHovered: (target: HoverTarget | null) => void;
  toggleEditor: () => void;
  closeEditor: () => void;
  resetView: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeFarm: null,
  controlsMode: "orbit",
  flyLocked: false,
  labelsAll: false,
  hovered: null,
  editorOpen: false,
  resetNonce: 0,
  // Cambiar de granja cierra el editor: su borrador pertenece a la anterior.
  setActiveFarm: (slug) => set({ activeFarm: slug, hovered: null, editorOpen: false }),
  setControlsMode: (mode) => set({ controlsMode: mode, flyLocked: false }),
  toggleControlsMode: () =>
    set((state) => ({
      controlsMode: state.controlsMode === "orbit" ? "fly" : "orbit",
      flyLocked: false,
    })),
  // Al soltar el lock se limpia el hovered del crosshair (no queda pegado).
  setFlyLocked: (locked) => set(locked ? { flyLocked: true } : { flyLocked: false, hovered: null }),
  toggleLabelsAll: () => set((state) => ({ labelsAll: !state.labelsAll })),
  setHovered: (target) => set({ hovered: target }),
  toggleEditor: () => set((state) => ({ editorOpen: !state.editorOpen })),
  closeEditor: () => set({ editorOpen: false }),
  // Vuelve a órbita y dispara el re-encuadre del CameraFramer.
  resetView: () =>
    set((state) => ({
      controlsMode: "orbit",
      flyLocked: false,
      resetNonce: state.resetNonce + 1,
    })),
}));
