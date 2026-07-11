import { hoverHandlers } from "../hooks/useHover";
import { useUiStore } from "../state/uiStore";
import { COLORS } from "./constants";

interface ClusterProps {
  x: number;
  z: number;
  /** Disponibilidad por sección del /live/ (F4): sin datos → equipo gris. */
  availability?: {
    shelter: boolean;
    relay: boolean;
    meter: boolean;
    weather: boolean;
  };
}

const NONE = { shelter: false, relay: false, meter: false, weather: false };

/**
 * Clúster de equipos fijos: shelter, reconectador, medidor frontera y
 * estación meteorológica. Posición convencional (esquina de la cabecera),
 * NO a escala — es representación, igual que el resto de la escena.
 */
export function FixedEquipmentCluster({ x, z, availability = NONE }: ClusterProps) {
  return (
    <group position={[x, 0, z]}>
      <Shelter position={[0, 0, 0]} available={availability.shelter} />
      <RelayPole position={[7.5, 0, 2]} available={availability.relay} />
      <MeterCabinet position={[4.5, 0, -3.5]} available={availability.meter} />
      <WeatherMast position={[12.5, 0, -2.5]} available={availability.weather} />
    </group>
  );
}

interface EquipmentProps {
  position: [number, number, number];
  available?: boolean;
}

function StatusPuck({ y, available }: { y: number; available: boolean }) {
  const color = available ? COLORS.statusOnline : COLORS.statusOffline;
  return (
    <mesh position={[0, y, 0]}>
      <sphereGeometry args={[0.14, 12, 12]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
    </mesh>
  );
}

/** Shelter: contenedor con puerta. */
export function Shelter({ position, available = false }: EquipmentProps) {
  const isHovered = useUiStore((state) => state.hovered?.kind === "shelter");
  return (
    <group position={position} {...hoverHandlers({ kind: "shelter" })}>
      <mesh position={[0, 1.3, 0]} castShadow>
        <boxGeometry args={[6, 2.6, 3]} />
        <meshStandardMaterial
          color={available ? COLORS.shelter : COLORS.panelOffline}
          roughness={0.6}
          metalness={0.2}
          emissive={isHovered ? "#38bdf8" : "#000000"}
          emissiveIntensity={isHovered ? 0.35 : 0}
        />
      </mesh>
      <mesh position={[3.01, 1.05, 0]}>
        <boxGeometry args={[0.04, 1.9, 1]} />
        <meshStandardMaterial color="#6b7280" roughness={0.7} />
      </mesh>
      <StatusPuck y={2.95} available={available} />
    </group>
  );
}

/** Reconectador: poste con equipo en altura. */
export function RelayPole({ position, available = false }: EquipmentProps) {
  const isHovered = useUiStore((state) => state.hovered?.kind === "relay");
  return (
    <group position={position} {...hoverHandlers({ kind: "relay" })}>
      <mesh position={[0, 2.5, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.15, 5, 10]} />
        <meshStandardMaterial color="#7f6a4f" roughness={0.9} />
      </mesh>
      <mesh position={[0, 4.2, 0]} castShadow>
        <boxGeometry args={[1.2, 0.8, 0.8]} />
        <meshStandardMaterial
          color={available ? COLORS.relay : COLORS.panelOffline}
          roughness={0.5}
          metalness={0.3}
          emissive={isHovered ? "#38bdf8" : "#000000"}
          emissiveIntensity={isHovered ? 0.4 : 0}
        />
      </mesh>
      <StatusPuck y={4.85} available={available} />
    </group>
  );
}

/** Medidor frontera: gabinete sobre pedestal. */
export function MeterCabinet({ position, available = false }: EquipmentProps) {
  const isHovered = useUiStore((state) => state.hovered?.kind === "meter");
  return (
    <group position={position} {...hoverHandlers({ kind: "meter" })}>
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[0.5, 0.9, 0.4]} />
        <meshStandardMaterial color="#9ca3af" roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.35, 0]} castShadow>
        <boxGeometry args={[0.9, 1.1, 0.6]} />
        <meshStandardMaterial
          color={available ? COLORS.meter : COLORS.panelOffline}
          roughness={0.5}
          metalness={0.2}
          emissive={isHovered ? "#38bdf8" : "#000000"}
          emissiveIntensity={isHovered ? 0.4 : 0}
        />
      </mesh>
      <StatusPuck y={2.1} available={available} />
    </group>
  );
}

/**
 * Estación meteorológica: plataforma propia con mástil alto, brazo con
 * sensores, pluviómetro y panelito solar — dimensionada para verse desde
 * lejos y ser fácil de apuntar/seleccionar.
 */
export function WeatherMast({ position, available = false }: EquipmentProps) {
  const isHovered = useUiStore((state) => state.hovered?.kind === "weather");
  const sensorColor = available ? COLORS.weatherMast : COLORS.panelOffline;
  return (
    <group position={position} {...hoverHandlers({ kind: "weather" })}>
      {/* Plataforma de concreto */}
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <boxGeometry args={[4.6, 0.12, 4.6]} />
        <meshStandardMaterial color="#b9bec4" roughness={0.95} />
      </mesh>
      {/* Mástil principal */}
      <mesh position={[0, 4.5, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.14, 9, 8]} />
        <meshStandardMaterial color={COLORS.pier} metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Brazo transversal */}
      <mesh position={[0.9, 8.1, 0]} castShadow>
        <boxGeometry args={[2.4, 0.09, 0.09]} />
        <meshStandardMaterial color={COLORS.pier} metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Anemómetro (esfera) al extremo del brazo */}
      <mesh position={[2.0, 8.35, 0]} castShadow>
        <sphereGeometry args={[0.26, 12, 12]} />
        <meshStandardMaterial
          color={sensorColor}
          roughness={0.4}
          emissive={isHovered ? "#38bdf8" : "#000000"}
          emissiveIntensity={isHovered ? 0.4 : 0}
        />
      </mesh>
      {/* Piranómetro inclinado */}
      <mesh position={[-0.7, 7.9, 0]} rotation={[0, 0, 0.5]} castShadow>
        <boxGeometry args={[0.9, 0.07, 0.7]} />
        <meshStandardMaterial
          color={COLORS.panelOnline}
          roughness={0.35}
          emissive={isHovered ? "#38bdf8" : "#000000"}
          emissiveIntensity={isHovered ? 0.3 : 0}
        />
      </mesh>
      {/* Pluviómetro sobre la plataforma */}
      <mesh position={[1.4, 0.75, 1.3]} castShadow>
        <cylinderGeometry args={[0.22, 0.22, 1.3, 10]} />
        <meshStandardMaterial color="#dfe3e8" roughness={0.6} />
      </mesh>
      {/* Panelito solar de la estación */}
      <mesh position={[-1.3, 1.0, -1.2]} rotation={[0, 0.6, -0.5]} castShadow>
        <boxGeometry args={[1.0, 0.06, 0.8]} />
        <meshStandardMaterial
          color={sensorColor}
          roughness={0.35}
          emissive={isHovered ? "#38bdf8" : "#000000"}
          emissiveIntensity={isHovered ? 0.3 : 0}
        />
      </mesh>
      <StatusPuck y={9.3} available={available} />
    </group>
  );
}
