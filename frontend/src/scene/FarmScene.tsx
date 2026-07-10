import type { FarmLayout } from "../api/types";
import { FixedEquipmentCluster } from "./FixedEquipment";
import { InverterBox } from "./InverterBox";
import { TrackerMesh } from "./Tracker";
import { filaX, fixedEquipmentOrigin, headZ, posZ } from "./layoutMath";

interface FarmSceneProps {
  layout: FarmLayout;
}

/** Construye la escena completa de una granja a partir del layout del BFF. */
export function FarmScene({ layout }: FarmSceneProps) {
  const { rows, cols } = layout.grid;
  const fixedOrigin = fixedEquipmentOrigin(rows, cols);

  return (
    <group>
      {layout.trackers.map((tracker) => (
        <TrackerMesh
          key={`${tracker.row}-${tracker.col}`}
          x={filaX(tracker.row, rows)}
          z={posZ(tracker.col, cols)}
          panelType={tracker.panel_type ?? layout.default_panel_type}
          appearance="unknown"
        />
      ))}

      {layout.inverters.map((inverter) => (
        <InverterBox
          key={`inv-${inverter.row}`}
          x={filaX(inverter.row, rows)}
          z={headZ(cols)}
          appearance="unknown"
        />
      ))}

      <FixedEquipmentCluster x={fixedOrigin.x} z={fixedOrigin.z} />
    </group>
  );
}
