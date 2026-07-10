import { COLORS } from "./constants";

/** Suelo: plano grande + grilla sutil para dar sensación de escala. */
export function Ground() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[600, 600]} />
        <meshStandardMaterial color={COLORS.ground} roughness={1} metalness={0} />
      </mesh>
      <gridHelper
        args={[600, 120, "#4d8a5e", "#4d8a5e"]}
        position={[0, 0.02, 0]}
      />
    </group>
  );
}
