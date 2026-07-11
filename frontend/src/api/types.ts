/**
 * Tipos espejo EXACTO del JSON del BFF (backend/bff/).
 * Si el backend cambia un shape, este archivo cambia con él.
 */

export type PanelType = "1P" | "2P";

// --- /api/farms/ -------------------------------------------------------------

export interface FarmSummary {
  id: number;
  slug: string;
  name: string;
  upstream_project_id: number;
  display_order: number;
}

export interface FarmsResponse {
  farms: FarmSummary[];
  poll_seconds: number;
}

// --- /api/farms/<slug>/layout/ -----------------------------------------------

export interface LayoutTracker {
  row: number;
  col: number;
  tcu_key: string; // clave string exacta de la API ("13"); "" = sin asignar
  panel_type: PanelType | null; // null = hereda default_panel_type
}

export interface LayoutInverter {
  row: number;
  upstream_inverter_id: number | null;
  name: string;
}

export interface FarmLayout {
  farm_id: number;
  slug: string;
  name: string;
  upstream_project_id: number;
  grid: { rows: number; cols: number };
  default_panel_type: PanelType;
  trackers: LayoutTracker[];
  inverters: LayoutInverter[];
}

// --- /api/farms/<slug>/layout-options/ -----------------------------------------

export interface TcuOption {
  key: string;
  status: string;
}

export interface InverterOption {
  id: number;
  dev_name: string;
}

export interface LayoutOptions {
  tcu_options: {
    available: boolean;
    keys: TcuOption[];
    error: string | null;
  };
  inverter_options: {
    available: boolean;
    items: InverterOption[];
    error: string | null;
  };
}

// --- POST /api/farms/<slug>/layout/ ----------------------------------------------

export interface LayoutSaveTracker {
  row: number;
  col: number;
  tcu_key: string;
  panel_type: "" | PanelType; // "" = hereda default_panel_type
}

export interface LayoutSaveInverter {
  row: number;
  upstream_inverter_id: number | null;
  name: string;
}

export interface LayoutSavePayload {
  grid: { rows: number; cols: number };
  default_panel_type: PanelType;
  trackers: LayoutSaveTracker[];
  inverters: LayoutSaveInverter[];
}

export type LayoutSaveResponse =
  | { ok: true; layout: FarmLayout }
  | { ok: false; errors: string[] };

// --- /api/farms/<slug>/live/ ---------------------------------------------------

export interface SectionEnvelope<T> {
  available: boolean;
  stale: boolean;
  fetched_at: string | null;
  data: T | null;
  error: string | null;
}

export interface TcuItem {
  status: "online" | "offline" | string;
  setpoint: number | null;
  actual: number | null;
  time: string | null;
}

export interface TcusData {
  online: number;
  offline: number;
  items: Record<string, TcuItem>;
}

export interface InverterItem {
  id: number;
  dev_name: string;
  state: number | string;
  power: number;
  efficiency: number;
  temperature: number;
  time: string;
}

export interface LatestPoint {
  time: string;
  value: number;
  unit?: string;
}

export interface WeatherData {
  irradiation: LatestPoint | null;
  temperature: LatestPoint | null;
  wind_speed: LatestPoint | null;
}

export interface RelayData {
  time: string;
  i_a: number;
  i_b: number;
  i_c: number;
  u_a: number;
  u_b: number;
  u_c: number;
  f_abc: number;
  kva: number;
  kw: number;
  pf: number;
  v_three_phase: number;
  p_three_phase: number;
  active: boolean;
}

export interface MeterData {
  today_kwh: number | null;
  unit: string;
  first: { time: string; value: number | null } | null;
  last: { time: string; value: number | null } | null;
}

export type ShelterData = Record<string, LatestPoint | null>;

export interface LiveSections {
  tcus: SectionEnvelope<TcusData>;
  inverters: SectionEnvelope<InverterItem[]>;
  weather: SectionEnvelope<WeatherData>;
  relay: SectionEnvelope<RelayData>;
  meter: SectionEnvelope<MeterData>;
  shelter: SectionEnvelope<ShelterData>;
}

export type SectionKey = keyof LiveSections;

export interface LiveResponse {
  generated_at: string;
  sections: LiveSections;
}
