/**
 * Matemática de posicionamiento de la escena (unidades convencionales).
 *
 * Convención: las FILAS se distribuyen sobre X (una junto a otra) y las
 * POSICIONES de cada fila se extienden sobre Z (trackers colineales,
 * extremo con extremo) — como en el plano de La Vaquería, donde cada fila
 * es una línea N-S. Todo centrado en el origen.
 */

import { FILA_PITCH, TRACKER_GAP, TRACKER_LENGTH } from "./constants";

const SLOT = TRACKER_LENGTH + TRACKER_GAP;

/** X del eje de una fila (1-based), centrado en el origen. */
export function filaX(row: number, totalRows: number): number {
  return (row - (totalRows + 1) / 2) * FILA_PITCH;
}

/** Z del centro de una posición (1-based) dentro de la fila. */
export function posZ(col: number, totalCols: number): number {
  return (col - (totalCols + 1) / 2) * SLOT;
}

/** Z de la "cabecera" de la fila (antes de la posición 1) — ahí va el inversor. */
export function headZ(totalCols: number): number {
  return posZ(1, totalCols) - TRACKER_LENGTH / 2 - TRACKER_GAP - 1.2;
}

/** Semiancho del arreglo en X/Z (para encuadre de cámara y equipos fijos). */
export function arrayExtents(totalRows: number, totalCols: number) {
  return {
    halfX: ((totalRows - 1) / 2) * FILA_PITCH + FILA_PITCH,
    halfZ: ((totalCols - 1) / 2) * SLOT + TRACKER_LENGTH / 2 + TRACKER_GAP,
  };
}

/** Posiciones del clúster de equipos fijos: esquina junto a la cabecera. */
export function fixedEquipmentOrigin(totalRows: number, totalCols: number) {
  const { halfX } = arrayExtents(totalRows, totalCols);
  return {
    x: halfX + 6,
    z: headZ(totalCols) - 4,
  };
}
