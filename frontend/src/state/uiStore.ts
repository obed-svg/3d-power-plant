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
  labelsAll: boolean;
  hovered: HoverTarget | null;
  setActiveFarm: (slug: string) => void;
  setControlsMode: (mode: ControlsMode) => void;
  toggleLabelsAll: () => void;
  setHovered: (target: HoverTarget | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeFarm: null,
  controlsMode: "orbit",
  labelsAll: false,
  hovered: null,
  setActiveFarm: (slug) => set({ activeFarm: slug, hovered: null }),
  setControlsMode: (mode) => set({ controlsMode: mode }),
  toggleLabelsAll: () => set((state) => ({ labelsAll: !state.labelsAll })),
  setHovered: (target) => set({ hovered: target }),
}));
