import { Html } from "@react-three/drei";

import type { FarmLayout, TcuItem } from "../api/types";
import { TUBE_HEIGHT } from "./constants";
import { filaX, posZ } from "./layoutMath";

interface TrackerLabelsProps {
  layout: FarmLayout;
  tcuItems: Record<string, TcuItem>;
  tcusAvailable: boolean;
}

/**
 * Etiquetas-todas (tecla L): una card por tracker con n.º de TCU, estado y
 * ángulos, como el SCADA de referencia. Solo se monta con el toggle activo;
 * a 20–100 trackers drei <Html> va sobrado (umbral ~150 → troika/atlas).
 */
export function TrackerLabels({ layout, tcuItems, tcusAvailable }: TrackerLabelsProps) {
  const { rows, cols } = layout.grid;
  return (
    <>
      {layout.trackers.map((tracker) => {
        const item =
          tcusAvailable && tracker.tcu_key ? tcuItems[tracker.tcu_key] : undefined;
        const status = !item ? "unknown" : item.status === "online" ? "online" : "offline";
        const statusLabel = !item ? "Sin datos" : item.status === "online" ? "Online" : "Offline";
        return (
          <Html
            key={`label-${tracker.row}-${tracker.col}`}
            position={[
              filaX(tracker.row, rows),
              TUBE_HEIGHT + 2.6,
              posZ(tracker.col, cols),
            ]}
            center
            distanceFactor={28}
            zIndexRange={[15, 0]}
          >
            <div className={`tcu-card tcu-${status}`}>
              <div className="tcu-head">
                <span className="tcu-name">TCU {tracker.tcu_key || "—"}</span>
                <span className="tcu-status">{statusLabel}</span>
              </div>
              <div className="tcu-angles">
                {item?.actual !== null && item?.actual !== undefined
                  ? `${item.actual.toFixed(1)}°`
                  : "—"}
                <span className="tcu-sep">/</span>
                {item?.setpoint !== null && item?.setpoint !== undefined
                  ? `${item.setpoint.toFixed(1)}°`
                  : "—"}
              </div>
            </div>
          </Html>
        );
      })}
    </>
  );
}
