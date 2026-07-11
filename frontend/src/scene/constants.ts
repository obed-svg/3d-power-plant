/**
 * Constantes de la escena. Todo en unidades convencionales (NO a escala:
 * el visor es una representación, decisión de diseño del proyecto).
 */

/**
 * Signo del ángulo del tracker. CONFIRMADO contra datos reales (Paso Norte,
 * 2026-07-11 17:10, sol al oeste, API reportando actual = +27°): la
 * convención de la API es + = oeste / − = este, y con ANGLE_SIGN = 1 el
 * render la respeta (rotation.z = +θ inclina el vidrio hacia −X = oeste).
 * El mock usa la misma convención (upstream/mock.py).
 */
export const ANGLE_SIGN = 1;

// --- geometría de trackers/filas (unidades three.js) ---
export const TRACKER_LENGTH = 12; // largo del tracker sobre el eje de la fila (Z)
export const TRACKER_GAP = 2; // separación entre posiciones de una misma fila
export const FILA_PITCH = 7; // distancia entre filas (eje X)
export const PANEL_WIDTH_1P = 2.2; // ancho del slab de paneles 1P
export const PANEL_WIDTH_2P = 4.2; // ancho del slab 2P
export const PANEL_THICKNESS = 0.08;
export const TUBE_HEIGHT = 2.2; // altura del torque tube sobre el suelo
export const PIER_RADIUS = 0.12;

// --- colores ---
export const COLORS = {
  ground: "#3e7c4f",
  groundFog: "#bcd7e8",
  panelOnline: "#1c2f5e",
  panelBorder: "#33477a",
  panelOffline: "#6b7280",
  tube: "#9aa3af",
  pier: "#8a929c",
  statusOnline: "#22c55e",
  statusStop: "#ef4444",
  statusOffline: "#9ca3af",
  inverter: "#d97706",
  shelter: "#e5e7eb",
  relay: "#7c3aed",
  meter: "#0ea5e9",
  weatherMast: "#f59e0b",
} as const;
