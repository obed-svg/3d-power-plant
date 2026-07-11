import { Sky } from "@react-three/drei";
import { useEffect, useMemo, useState } from "react";

/**
 * Sol en su posición "real" según la hora local (Bogotá para los operadores):
 * amanece por el ESTE (+X, el mismo lado hacia el que miran los paneles en la
 * mañana — coherente con los ángulos de las TCUs), culmina cerca del cenit
 * (Colombia es casi ecuatorial) y se pone por el OESTE (−X). El disco solar
 * lo dibuja el shader de <Sky>, así que el sol es visible en el cielo.
 *
 * Es una aproximación estética (no efemérides): suficiente para que el sol y
 * los trackers "cuenten la misma historia" a lo largo del día.
 */

const EAST: [number, number, number] = [1, 0, 0];
const SOUTH_TILT = 0.32; // sesgo del arco solar hacia +Z (estética + sombras)
const MAX_ELEVATION = 0.85; // 1.0 = cenit exacto; un poco menos da mejores sombras

interface SunState {
  position: [number, number, number];
  lightIntensity: number;
  ambientIntensity: number;
  isDay: boolean;
}

export function computeSun(date: Date): SunState {
  const hour = date.getHours() + date.getMinutes() / 60;
  // t: 0 = amanecer (6 h), 1 = atardecer (18 h)
  const t = (hour - 6) / 12;
  const theta = Math.PI * Math.min(Math.max(t, -0.08), 1.08);

  const x = Math.cos(theta) * EAST[0];
  const y = Math.sin(theta) * MAX_ELEVATION;
  const z = SOUTH_TILT;

  const isDay = y > 0.02;
  const elevation = Math.max(y, 0);

  return {
    position: [x, isDay ? y : -0.12, z],
    // Luz directa fuerte a mediodía, cálida y tenue en los bordes del día.
    lightIntensity: isDay ? 0.6 + 1.0 * elevation : 0.08,
    ambientIntensity: isDay ? 0.55 + 0.2 * elevation : 0.25,
    isDay,
  };
}

export function SunSky() {
  const [now, setNow] = useState(() => new Date());

  // El sol se mueve: recalcular cada minuto basta (0.25°/min).
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const sun = useMemo(() => computeSun(now), [now]);
  const lightPosition: [number, number, number] = [
    sun.position[0] * 160,
    Math.max(sun.position[1], 0.05) * 160,
    sun.position[2] * 160,
  ];

  return (
    <>
      <Sky
        sunPosition={sun.position}
        turbidity={sun.isDay ? 4 : 8}
        rayleigh={sun.position[1] < 0.25 ? 2.5 : 0.8}
        mieCoefficient={0.004}
        mieDirectionalG={0.85}
      />
      <ambientLight intensity={sun.ambientIntensity} />
      {/* Rebote del cielo/suelo: exteriores sin zonas negras */}
      <hemisphereLight
        args={["#cfe5f2", "#4a7a52"]}
        intensity={sun.isDay ? 0.45 : 0.15}
      />
      <directionalLight
        position={lightPosition}
        intensity={sun.lightIntensity}
        color={sun.position[1] < 0.2 ? "#ffd9a0" : "#ffffff"}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-130}
        shadow-camera-right={130}
        shadow-camera-top={130}
        shadow-camera-bottom={-130}
      />
    </>
  );
}
