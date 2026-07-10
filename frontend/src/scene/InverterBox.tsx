import { hoverHandlers } from "../hooks/useHover";
import { useUiStore } from "../state/uiStore";
import { COLORS } from "./constants";

interface InverterBoxProps {
  x: number;
  z: number;
  row: number;
  upstreamId: number | null;
  name: string;
  /** online = hay datos vivos del inversor; unknown = sin datos → gris. */
  appearance?: "online" | "unknown";
}

/** Inversor en la cabecera de su fila: caja sobre un poste corto. */
export function InverterBox({
  x,
  z,
  row,
  upstreamId,
  name,
  appearance = "unknown",
}: InverterBoxProps) {
  const online = appearance === "online";
  const color = online ? COLORS.inverter : COLORS.panelOffline;
  const puck = online ? COLORS.statusOnline : COLORS.statusOffline;
  const isHovered = useUiStore(
    (state) => state.hovered?.kind === "inverter" && state.hovered.row === row,
  );
  return (
    <group
      position={[x, 0, z]}
      {...hoverHandlers({ kind: "inverter", row, upstreamId, name })}
    >
      <mesh position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.07, 1, 8]} />
        <meshStandardMaterial color={COLORS.pier} metalness={0.5} roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.25, 0]} castShadow>
        <boxGeometry args={[1.1, 0.9, 0.5]} />
        <meshStandardMaterial
          color={color}
          roughness={0.5}
          metalness={0.2}
          emissive={isHovered ? "#38bdf8" : "#000000"}
          emissiveIntensity={isHovered ? 0.4 : 0}
        />
      </mesh>
      <mesh position={[0, 1.95, 0]}>
        <sphereGeometry args={[0.12, 12, 12]} />
        <meshStandardMaterial color={puck} emissive={puck} emissiveIntensity={0.6} />
      </mesh>
    </group>
  );
}
