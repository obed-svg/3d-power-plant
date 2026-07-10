import { Html } from "@react-three/drei";
import { useMemo } from "react";

import type { FarmLayout, InverterItem, LiveResponse, TcuItem } from "../api/types";
import { useUiStore } from "../state/uiStore";
import { FixedEquipmentCluster } from "./FixedEquipment";
import { InverterBox } from "./InverterBox";
import { TrackerMesh, type TrackerAppearance } from "./Tracker";
import { TrackerLabels } from "./TrackerLabels";
import { filaX, fixedEquipmentOrigin, headZ, posZ } from "./layoutMath";

interface FarmSceneProps {
  layout: FarmLayout;
  live?: LiveResponse;
}

/** Construye la escena de una granja: layout (DB) + datos vivos (upstream). */
export function FarmScene({ layout, live }: FarmSceneProps) {
  const { rows, cols } = layout.grid;
  const fixedOrigin = fixedEquipmentOrigin(rows, cols);
  const labelsAll = useUiStore((state) => state.labelsAll);

  const tcusSection = live?.sections.tcus;
  const tcusAvailable = tcusSection?.available ?? false;
  const tcuItems: Record<string, TcuItem> = tcusSection?.data?.items ?? {};

  const invSection = live?.sections.inverters;
  const invAvailable = invSection?.available ?? false;
  const invById = useMemo(() => {
    const map = new Map<number, InverterItem>();
    for (const item of invSection?.data ?? []) {
      map.set(item.id, item);
    }
    return map;
  }, [invSection]);

  const availability = {
    shelter: live?.sections.shelter.available ?? false,
    relay: live?.sections.relay.available ?? false,
    meter: live?.sections.meter.available ?? false,
    weather: live?.sections.weather.available ?? false,
  };

  return (
    <group>
      {layout.trackers.map((tracker) => {
        const item = tcusAvailable && tracker.tcu_key ? tcuItems[tracker.tcu_key] : undefined;
        const appearance: TrackerAppearance = !item
          ? "unknown"
          : item.status === "online"
            ? "online"
            : "offline";
        return (
          <TrackerMesh
            key={`${tracker.row}-${tracker.col}`}
            x={filaX(tracker.row, rows)}
            z={posZ(tracker.col, cols)}
            row={tracker.row}
            col={tracker.col}
            tcuKey={tracker.tcu_key}
            panelType={tracker.panel_type ?? layout.default_panel_type}
            targetAngleDeg={item?.actual ?? null}
            appearance={appearance}
          />
        );
      })}

      {layout.inverters.map((inverter) => {
        const item =
          invAvailable && inverter.upstream_inverter_id !== null
            ? invById.get(inverter.upstream_inverter_id)
            : undefined;
        return (
          <InverterBox
            key={`inv-${inverter.row}`}
            x={filaX(inverter.row, rows)}
            z={headZ(cols)}
            row={inverter.row}
            upstreamId={inverter.upstream_inverter_id}
            name={inverter.name}
            appearance={item ? "online" : "unknown"}
          />
        );
      })}

      <FixedEquipmentCluster x={fixedOrigin.x} z={fixedOrigin.z} availability={availability} />

      {/* Etiquetas-todas (tecla L): cards sobre cada tracker */}
      {labelsAll && (
        <TrackerLabels layout={layout} tcuItems={tcuItems} tcusAvailable={tcusAvailable} />
      )}

      {/* Aviso flotante cuando la sección de TCUs está caída */}
      {live && !tcusAvailable && (
        <Html position={[0, 14, 0]} center>
          <div className="scene-badge">Sin datos de TCUs</div>
        </Html>
      )}
    </group>
  );
}
