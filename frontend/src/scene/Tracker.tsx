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
  PANELS_PER_TRACKER,
  PIER_RADIUS,
  TRACKER_LENGTH,
  TUBE_HEIGHT,
} from "./constants";

// --- textura de celdas ----------------------------------------------------------
// Divisiones transversales del vidrio = módulos a lo largo del tubo (2P: 57
// columnas de 2 módulos → una por slab; 1P: 114). Textura en vez de wireframe:
// un PlaneGeometry segmentado en wireframe dibuja también las diagonales de
// cada quad, y esto no agrega geometría.

const cellTextureCache = new Map<number, THREE.CanvasTexture>();

function cellGridTexture(cells: number): THREE.CanvasTexture {
  const cached = cellTextureCache.get(cells);
  if (cached) {
    return cached;
  }
  const width = 64; // u → ancho del slab
  const height = 2048; // v → largo del tracker (Z)
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  // El map MULTIPLICA el color del material: blanco = sin efecto, líneas
  // grisáceas = juntas entre módulos ligeramente más oscuras.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#aab6cc";
  ctx.lineWidth = 2;
  for (let i = 0; i <= cells; i++) {
    const y = Math.round((i * height) / cells) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // Borde longitudinal (marco del slab)
  ctx.strokeRect(1, 1, width - 2, height - 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  cellTextureCache.set(cells, texture);
  return texture;
}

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

// Piers cada ~12 m (como en campo): a escala real un tracker de 114 m con
// solo 2 apoyos se vería flotando.
const PIER_SPACING = 12;
const PIER_COUNT = Math.max(2, Math.round(TRACKER_LENGTH / PIER_SPACING));
const PIER_POSITIONS = Array.from(
  { length: PIER_COUNT },
  (_, index) => -TRACKER_LENGTH / 2 + ((index + 0.5) * TRACKER_LENGTH) / PIER_COUNT,
);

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
      {/* Piers a lo largo del tubo (cónicos: más anchos en la base) + placa */}
      {PIER_POSITIONS.map((pz) => (
        <group key={pz} position={[0, 0, pz]}>
          <mesh position={[0, TUBE_HEIGHT / 2, 0]} castShadow>
            <cylinderGeometry args={[PIER_RADIUS, PIER_RADIUS * 1.3, TUBE_HEIGHT, 8]} />
            <meshStandardMaterial color={COLORS.pier} roughness={0.7} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0.05, 0]}>
            <cylinderGeometry args={[PIER_RADIUS * 2, PIER_RADIUS * 2.6, 0.1, 12]} />
            <meshStandardMaterial color="#6b7684" roughness={0.6} metalness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Torque tube a lo largo de Z */}
      <mesh position={[0, TUBE_HEIGHT, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[PIER_RADIUS * 0.9, PIER_RADIUS * 0.9, TRACKER_LENGTH, 10]} />
        <meshStandardMaterial color={COLORS.tube} roughness={0.5} metalness={0.6} />
      </mesh>

      {/* Indicador de estado en la cabecera del tracker */}
      {/* A escala real (114 m) la esfera debe ser mayor para leerse de lejos */}
      <mesh position={[0, TUBE_HEIGHT + 0.6, -TRACKER_LENGTH / 2 + 0.6]}>
        <sphereGeometry args={[0.35, 12, 12]} />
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
            <PanelSlab
              x={-halfPanel / 2 - 0.05}
              width={halfPanel - 0.1}
              cells={PANELS_PER_TRACKER / 2}
              {...slabProps}
            />
            <PanelSlab
              x={halfPanel / 2 + 0.05}
              width={halfPanel - 0.1}
              cells={PANELS_PER_TRACKER / 2}
              {...slabProps}
            />
          </>
        ) : (
          <PanelSlab x={0} width={width} cells={PANELS_PER_TRACKER} {...slabProps} />
        )}
      </group>
    </group>
  );
}

interface PanelSlabProps {
  x: number;
  width: number;
  /** Módulos a lo largo del tubo: divisiones de la grilla de celdas. */
  cells: number;
  color: string;
  emissive: string;
  emissiveIntensity: number;
}

// Índices de material de boxGeometry: [+X, -X, +Y, -Y, +Z, -Z].
const GLASS_FACE = 2; // +Y: la cara que sigue al sol (el tracker la orienta)
const BACK_FACES = [0, 1, 3, 4, 5];

/** Slab de paneles: material/geometría en un ÚNICO lugar (1P y 2P lo reusan). */
function PanelSlab({ x, width, cells, color, emissive, emissiveIntensity }: PanelSlabProps) {
  const panelEnv = useEnvStore((state) => state.panelEnv);
  const gridMap = cellGridTexture(cells);
  return (
    <mesh position={[x, PANEL_THICKNESS, 0]} castShadow>
      <boxGeometry args={[width, PANEL_THICKNESS, TRACKER_LENGTH]} />
      {/* Dorso y cantos: backsheet opaco — el lado que NO mira al sol no
          refleja nada y conserva el color oscuro. */}
      {BACK_FACES.map((face) => (
        <meshStandardMaterial
          key={face}
          attach={`material-${face}`}
          color={color}
          roughness={0.85}
          metalness={0.05}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      ))}
      {/* Cara superior: vidrio fotovoltaico con reflejo sutil del cielo y
          destello del sol (env map de SunSky, solo paneles). */}
      <meshPhysicalMaterial
        attach={`material-${GLASS_FACE}`}
        color={color}
        map={gridMap}
        roughness={0.4}
        metalness={0.08}
        clearcoat={0.6}
        clearcoatRoughness={0.3}
        envMap={panelEnv ?? undefined}
        envMapIntensity={0.25}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
      />
    </mesh>
  );
}
