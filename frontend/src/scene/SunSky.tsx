import { Sky } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { Sky as SkyImpl } from "three/examples/jsm/objects/Sky.js";

import { useEnvStore } from "./envStore";

/** Textura del disco solar: núcleo sólido + halo suave (gradiente radial). */
function makeSunTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0.0, "rgba(255, 252, 235, 1)");
  gradient.addColorStop(0.24, "rgba(255, 240, 185, 1)"); // núcleo: círculo definido
  gradient.addColorStop(0.3, "rgba(255, 216, 120, 0.9)"); // borde dorado: contraste
  gradient.addColorStop(0.42, "rgba(255, 196, 100, 0.32)");
  gradient.addColorStop(0.6, "rgba(255, 190, 110, 0.1)"); // halo
  gradient.addColorStop(1.0, "rgba(255, 185, 100, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const SUN_DISTANCE = 750; // dentro de la esfera del Sky; la niebla no lo toca (fog: false)
const SUN_SCALE = 135; // núcleo ≈ 5° aparentes: estilizado para que se VEA

/**
 * Sol en su posición "real" según la hora local (Bogotá para los operadores):
 * amanece por el ESTE (−X en la escena espejada — ver ANGLE_SIGN en
 * constants.ts —, el mismo lado hacia el que miran los paneles en la mañana,
 * coherente con los ángulos de las TCUs), culmina cerca del cenit (Colombia
 * es casi ecuatorial) y se pone por el OESTE (+X). El disco solar lo dibuja
 * el shader de <Sky>, así que el sol es visible en el cielo.
 *
 * Es una aproximación estética (no efemérides): suficiente para que el sol y
 * los trackers "cuenten la misma historia" a lo largo del día.
 */

const EAST: [number, number, number] = [-1, 0, 0]; // escena espejada (ver constants.ts)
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
  const sunTexture = useMemo(makeSunTexture, []);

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

  const gl = useThree((state) => state.gl);
  const setPanelEnv = useEnvStore((state) => state.setPanelEnv);

  // Env map del cielo SOLO para los paneles (ver envStore). Se regenera al
  // minuto siguiendo al sol; PMREM de una escena con el mismo shader de Sky.
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const skyScene = new THREE.Scene();
    const sky = new SkyImpl();
    sky.scale.setScalar(450000);
    const uniforms = sky.material.uniforms;
    uniforms.turbidity.value = sun.isDay ? 4 : 8;
    uniforms.rayleigh.value = sun.position[1] < 0.25 ? 2.5 : 0.8;
    uniforms.mieCoefficient.value = 0.004;
    uniforms.mieDirectionalG.value = 0.85;
    uniforms.sunPosition.value.set(...sun.position);
    skyScene.add(sky);

    const renderTarget = pmrem.fromScene(skyScene);
    setPanelEnv(renderTarget.texture);

    return () => {
      setPanelEnv(null);
      renderTarget.dispose();
      pmrem.dispose();
    };
  }, [gl, sun, setPanelEnv]);

  const sunLength = Math.hypot(...sun.position) || 1;
  const discPosition: [number, number, number] = [
    (sun.position[0] / sunLength) * SUN_DISTANCE,
    (sun.position[1] / sunLength) * SUN_DISTANCE,
    (sun.position[2] / sunLength) * SUN_DISTANCE,
  ];

  return (
    <>
      <Sky
        sunPosition={sun.position}
        turbidity={sun.isDay ? 3 : 8}
        rayleigh={sun.position[1] < 0.25 ? 1.3 : 0.8}
        mieCoefficient={0.0015}
        mieDirectionalG={0.92}
      />
      {/* Disco solar explícito: el shader del Sky solo da un resplandor
          difuso; este sprite garantiza el círculo visible en la posición
          exacta del sol. Aditivo, sin niebla, ocluido por la escena y
          excluido del raycast (no interfiere con hover/crosshair). */}
      <sprite
        position={discPosition}
        scale={[SUN_SCALE, SUN_SCALE, 1]}
        visible={sun.isDay}
        raycast={() => null}
      >
        <spriteMaterial
          map={sunTexture}
          transparent
          depthWrite={false}
          fog={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </sprite>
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
