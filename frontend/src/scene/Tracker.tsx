import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

import type { PanelType } from "../api/types";
import { hoverHandlers } from "../hooks/useHover";
import { useUiStore } from "../state/uiStore";
import { useEnvStore } from "./envStore";
import type { TrackerStatus } from "./status";
import {
  ANGLE_SIGN,
  COLORS,
  PANEL_THICKNESS,
  PANEL_WIDTH_1P,
  PANEL_WIDTH_2P,
  PIER_RADIUS,
  TRACKER_LENGTH,
  TUBE_HEIGHT,
} from "./constants";

// El estado visual del tracker es la clasificación compartida (scene/status.ts).
export type TrackerAppearance = TrackerStatus;

interface TrackerMeshProps {
  x: number;
  z: number;
  row: number;
  col: number;
  tcuKey: string;
  panelType: PanelType;
  /** Ángulo objetivo en grados (actual de la TCU); null = stow plano. */
  targetAngleDeg?: number | null;
  /** online → paneles azules; offline/unknown → gris desaturado. */
  appearance?: TrackerAppearance;
}

const PUCK_COLOR: Record<TrackerAppearance, string> = {
  online: COLORS.statusOnline,
  offline: COLORS.statusStop,
  unknown: COLORS.statusOffline,
};

/**
 * Tracker de eje único: 2 piers + torque tube (a lo largo de Z) + slab de
 * paneles que rota sobre el eje del tubo con animación amortiguada.
 */
export function TrackerMesh({
  x,
  z,
  row,
  col,
  tcuKey,
  panelType,
  targetAngleDeg = null,
  appearance = "unknown",
}: TrackerMeshProps) {
  const panelGroup = useRef<THREE.Group>(null);
  const target =
    targetAngleDeg === null ? 0 : ANGLE_SIGN * THREE.MathUtils.degToRad(targetAngleDeg);

  const isHovered = useUiStore(
    (state) =>
      state.hovered?.kind === "tracker" &&
      state.hovered.row === row &&
      state.hovered.col === col,
  );

  useFrame((_, delta) => {
    const group = panelGroup.current;
    if (!group) {
      return;
    }
    // Amortiguado: los cambios de ángulo entre polls se ven suaves.
    group.rotation.z = THREE.MathUtils.damp(group.rotation.z, target, 2.5, delta);
  });

  const slabProps = {
    color: appearance === "online" ? COLORS.panelOnline : COLORS.panelOffline,
    emissive: isHovered ? "#38bdf8" : "#000000",
    emissiveIntensity: isHovered ? 0.35 : 0,
  };
  const width = panelType === "2P" ? PANEL_WIDTH_2P : PANEL_WIDTH_1P;
  const halfPanel = width / 2;

  return (
    <group position={[x, 0, z]} {...hoverHandlers({ kind: "tracker", tcuKey, row, col })}>
      {/* Piers (2 apoyos) */}
      {[-TRACKER_LENGTH / 4, TRACKER_LENGTH / 4].map((pz) => (
        <mesh key={pz} position={[0, TUBE_HEIGHT / 2, pz]} castShadow>
          <cylinderGeometry args={[PIER_RADIUS, PIER_RADIUS, TUBE_HEIGHT, 8]} />
          <meshStandardMaterial color={COLORS.pier} roughness={0.7} metalness={0.4} />
        </mesh>
      ))}

      {/* Torque tube a lo largo de Z */}
      <mesh position={[0, TUBE_HEIGHT, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[PIER_RADIUS * 0.9, PIER_RADIUS * 0.9, TRACKER_LENGTH, 10]} />
        <meshStandardMaterial color={COLORS.tube} roughness={0.5} metalness={0.6} />
      </mesh>

      {/* Indicador de estado en la cabecera del tracker */}
      <mesh position={[0, TUBE_HEIGHT + 0.45, -TRACKER_LENGTH / 2 + 0.35]}>
        <sphereGeometry args={[0.16, 12, 12]} />
        <meshStandardMaterial
          color={PUCK_COLOR[appearance]}
          emissive={PUCK_COLOR[appearance]}
          emissiveIntensity={0.6}
        />
      </mesh>

      {/* Grupo de paneles: rota sobre el eje del tubo (Z) */}
      <group ref={panelGroup} position={[0, TUBE_HEIGHT, 0]}>
        {panelType === "2P" ? (
          <>
            <PanelSlab x={-halfPanel / 2 - 0.05} width={halfPanel - 0.1} {...slabProps} />
            <PanelSlab x={halfPanel / 2 + 0.05} width={halfPanel - 0.1} {...slabProps} />
          </>
        ) : (
          <PanelSlab x={0} width={width} {...slabProps} />
        )}
      </group>
    </group>
  );
}

interface PanelSlabProps {
  x: number;
  width: number;
  color: string;
  emissive: string;
  emissiveIntensity: number;
}

/** Slab de paneles: material/geometría en un ÚNICO lugar (1P y 2P lo reusan). */
function PanelSlab({ x, width, color, emissive, emissiveIntensity }: PanelSlabProps) {
  const panelEnv = useEnvStore((state) => state.panelEnv);
  return (
    <mesh position={[x, PANEL_THICKNESS, 0]} castShadow>
      <boxGeometry args={[width, PANEL_THICKNESS, TRACKER_LENGTH]} />
      {/* Vidrio fotovoltaico: clearcoat para el destello del sol y env map
          del cielo (solo paneles — ver envStore) para el reflejo. */}
      <meshPhysicalMaterial
        color={color}
        roughness={0.35}
        metalness={0.1}
        clearcoat={1}
        clearcoatRoughness={0.18}
        envMap={panelEnv ?? undefined}
        envMapIntensity={0.55}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
      />
    </mesh>
  );
}
