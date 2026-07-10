import { COLORS } from "./constants";

interface ClusterProps {
  x: number;
  z: number;
}

/**
 * Clúster de equipos fijos: shelter, reconectador, medidor frontera y
 * estación meteorológica. Posición convencional (esquina de la cabecera),
 * NO a escala — es representación, igual que el resto de la escena.
 */
export function FixedEquipmentCluster({ x, z }: ClusterProps) {
  return (
    <group position={[x, 0, z]}>
      <Shelter position={[0, 0, 0]} />
      <RelayPole position={[6, 0, 1]} />
      <MeterCabinet position={[4, 0, -2.5]} />
      <WeatherMast position={[8.5, 0, -1.5]} />
    </group>
  );
}

type Pos = { position: [number, number, number] };

/** Shelter: contenedor con puerta. */
export function Shelter({ position }: Pos) {
  return (
    <group position={position}>
      <mesh position={[0, 1.3, 0]} castShadow>
        <boxGeometry args={[6, 2.6, 3]} />
        <meshStandardMaterial color={COLORS.shelter} roughness={0.6} metalness={0.2} />
      </mesh>
      {/* Puerta */}
      <mesh position={[3.01, 1.05, 0]}>
        <boxGeometry args={[0.04, 1.9, 1]} />
        <meshStandardMaterial color="#6b7280" roughness={0.7} />
      </mesh>
    </group>
  );
}

/** Reconectador: poste con equipo en altura. */
export function RelayPole({ position }: Pos) {
  return (
    <group position={position}>
      <mesh position={[0, 2.5, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.15, 5, 10]} />
        <meshStandardMaterial color="#7f6a4f" roughness={0.9} />
      </mesh>
      <mesh position={[0, 4.2, 0]} castShadow>
        <boxGeometry args={[1.2, 0.8, 0.8]} />
        <meshStandardMaterial color={COLORS.relay} roughness={0.5} metalness={0.3} />
      </mesh>
    </group>
  );
}

/** Medidor frontera: gabinete sobre pedestal. */
export function MeterCabinet({ position }: Pos) {
  return (
    <group position={position}>
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[0.5, 0.9, 0.4]} />
        <meshStandardMaterial color="#9ca3af" roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.35, 0]} castShadow>
        <boxGeometry args={[0.9, 1.1, 0.6]} />
        <meshStandardMaterial color={COLORS.meter} roughness={0.5} metalness={0.2} />
      </mesh>
    </group>
  );
}

/** Estación meteorológica: mástil con brazo y sensores. */
export function WeatherMast({ position }: Pos) {
  return (
    <group position={position}>
      <mesh position={[0, 3, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.08, 6, 8]} />
        <meshStandardMaterial color={COLORS.pier} metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0.5, 5.4, 0]} castShadow>
        <boxGeometry args={[1.4, 0.06, 0.06]} />
        <meshStandardMaterial color={COLORS.pier} metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[1.1, 5.55, 0]} castShadow>
        <sphereGeometry args={[0.14, 12, 12]} />
        <meshStandardMaterial color={COLORS.weatherMast} roughness={0.4} />
      </mesh>
      {/* Panel del piranómetro */}
      <mesh position={[-0.35, 5.3, 0]} rotation={[0, 0, 0.5]} castShadow>
        <boxGeometry args={[0.5, 0.04, 0.4]} />
        <meshStandardMaterial color={COLORS.panelOnline} roughness={0.35} />
      </mesh>
    </group>
  );
}
