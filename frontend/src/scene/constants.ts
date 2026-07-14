/**
 * Constantes de la escena. Desde 2026-07-14 la geometría de trackers está a
 * escala aproximada (1 unidad ≈ 1 m, derivada del tamaño real de los
 * paneles); el resto (equipos fijos, vegetación) sigue siendo representativo.
 */

/**
 * Signo del ángulo del tracker. Convención de la API CONFIRMADA contra datos
 * reales (Paso Norte, 2026-07-11 17:10, sol al oeste, actual = +27°):
 * + = oeste / − = este. El mock usa la misma convención (upstream/mock.py).
 *
 * La escena está ESPEJADA respecto a la convención original (pedido 2026-07-14:
 * los trackers miraban al lado equivocado): con ANGLE_SIGN = -1, rotation.z
 * = −θ inclina el vidrio hacia +X = oeste, así que este = −X. El sol usa el
 * mismo espejo (SunSky: EAST = −X) para que ambos cuenten la misma historia.
 */
export const ANGLE_SIGN = -1;

// --- geometría de trackers/filas (1 unidad three.js ≈ 1 m) ---
// Derivada de datos reales (2026-07-14): panel ≈ 2.0 × 1.3 m, 114 paneles
// por tracker. 2P = 2-Portrait: módulos VERTICALES en 2 filas (el lado largo
// del módulo cruza el tubo) → 57 columnas de 1.3 m a lo largo del tubo.
export const PANEL_LENGTH = 2.0; // lado largo del módulo (m)
export const PANEL_WIDTH = 1.3; // lado corto del módulo (m)
export const PANELS_PER_TRACKER = 114;
export const TRACKER_LENGTH = (PANELS_PER_TRACKER / 2) * PANEL_WIDTH; // 74.1 m (2P)
export const TRACKER_GAP = 2; // separación entre posiciones de una misma fila
export const FILA_PITCH = 7; // distancia entre ejes de filas
export const PANEL_WIDTH_1P = PANEL_LENGTH; // 2.0 m (1 fila de módulos verticales)
// Nota 1P: su largo real sería 114 × 1.3 ≈ 148 m; se renderiza al largo del
// slot (74 m) para no romper la grilla de posiciones — representación.
export const PANEL_WIDTH_2P = 2 * PANEL_LENGTH; // 4.0 m (2 filas de módulos verticales)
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
