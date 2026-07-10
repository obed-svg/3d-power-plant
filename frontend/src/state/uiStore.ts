import { create } from "zustand";

export type ControlsMode = "orbit" | "fly";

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
  setActiveFarm: (slug: string) => void;
  setControlsMode: (mode: ControlsMode) => void;
  toggleControlsMode: () => void;
  setFlyLocked: (locked: boolean) => void;
  toggleLabelsAll: () => void;
  setHovered: (target: HoverTarget | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeFarm: null,
  controlsMode: "orbit",
  flyLocked: false,
  labelsAll: false,
  hovered: null,
  setActiveFarm: (slug) => set({ activeFarm: slug, hovered: null }),
  setControlsMode: (mode) => set({ controlsMode: mode, flyLocked: false }),
  toggleControlsMode: () =>
    set((state) => ({
      controlsMode: state.controlsMode === "orbit" ? "fly" : "orbit",
      flyLocked: false,
    })),
  setFlyLocked: (locked) => set({ flyLocked: locked }),
  toggleLabelsAll: () => set((state) => ({ labelsAll: !state.labelsAll })),
  setHovered: (target) => set({ hovered: target }),
}));
