import { COLORS } from "./constants";

interface InverterBoxProps {
  x: number;
  z: number;
  /** F4: gris cuando no hay datos. */
  appearance?: "online" | "unknown";
}

/** Inversor en la cabecera de su fila: caja sobre un poste corto. */
export function InverterBox({ x, z, appearance = "unknown" }: InverterBoxProps) {
  const color = appearance === "online" ? COLORS.inverter : COLORS.panelOffline;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.07, 1, 8]} />
        <meshStandardMaterial color={COLORS.pier} metalness={0.5} roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.25, 0]} castShadow>
        <boxGeometry args={[1.1, 0.9, 0.5]} />
        <meshStandardMaterial color={color} roughness={0.5} metalness={0.2} />
      </mesh>
    </group>
  );
}
