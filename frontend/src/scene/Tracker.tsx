import type { PanelType } from "../api/types";
import {
  COLORS,
  PANEL_THICKNESS,
  PANEL_WIDTH_1P,
  PANEL_WIDTH_2P,
  PIER_RADIUS,
  TRACKER_LENGTH,
  TUBE_HEIGHT,
} from "./constants";

interface TrackerMeshProps {
  x: number;
  z: number;
  panelType: PanelType;
  /** Ángulo de inclinación en radianes sobre el eje largo (F4 lo anima). */
  tiltRad?: number;
  /** Apariencia según datos vivos (F4): online normal, offline/sin datos gris. */
  appearance?: "online" | "offline" | "unknown";
}

/**
 * Un tracker de eje único: 2 piers + torque tube (a lo largo de Z) + slab de
 * paneles que rota sobre el eje del tubo. 1P = slab angosto; 2P = dos slabs.
 */
export function TrackerMesh({ x, z, panelType, tiltRad = 0, appearance = "unknown" }: TrackerMeshProps) {
  const panelColor = appearance === "online" ? COLORS.panelOnline : COLORS.panelOffline;
  const width = panelType === "2P" ? PANEL_WIDTH_2P : PANEL_WIDTH_1P;
  const halfPanel = width / 2;

  return (
    <group position={[x, 0, z]}>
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

      {/* Grupo de paneles: rota sobre el eje del tubo (Z) */}
      <group position={[0, TUBE_HEIGHT, 0]} rotation={[0, 0, tiltRad]}>
        {panelType === "2P" ? (
          <>
            <mesh position={[-halfPanel / 2 - 0.05, PANEL_THICKNESS, 0]} castShadow>
              <boxGeometry args={[halfPanel - 0.1, PANEL_THICKNESS, TRACKER_LENGTH]} />
              <meshStandardMaterial color={panelColor} roughness={0.35} metalness={0.25} />
            </mesh>
            <mesh position={[halfPanel / 2 + 0.05, PANEL_THICKNESS, 0]} castShadow>
              <boxGeometry args={[halfPanel - 0.1, PANEL_THICKNESS, TRACKER_LENGTH]} />
              <meshStandardMaterial color={panelColor} roughness={0.35} metalness={0.25} />
            </mesh>
          </>
        ) : (
          <mesh position={[0, PANEL_THICKNESS, 0]} castShadow>
            <boxGeometry args={[width, PANEL_THICKNESS, TRACKER_LENGTH]} />
            <meshStandardMaterial color={panelColor} roughness={0.35} metalness={0.25} />
          </mesh>
        )}
      </group>
    </group>
  );
}
