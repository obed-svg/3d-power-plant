import { useMemo } from "react";
import * as THREE from "three";

/**
 * Suelo de pasto: textura procedural generada en un canvas (varios tonos de
 * verde con ruido multi-escala) — sin grilla de "cuadrados" ni assets
 * externos. La variación de tono rompe la sensación de plano uniforme.
 */
function makeGrassTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

  // Base
  ctx.fillStyle = "#4e8c59";
  ctx.fillRect(0, 0, size, size);

  // RNG determinista (misma pradera en cada carga)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  // Manchas grandes (variación de pradera)
  for (let i = 0; i < 60; i++) {
    const g = 120 + Math.floor(rand() * 60);
    ctx.fillStyle = `rgba(${Math.floor(g * 0.5)}, ${g}, ${Math.floor(g * 0.58)}, 0.09)`;
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 18 + rand() * 42, 12 + rand() * 30, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Briznas / ruido fino
  for (let i = 0; i < 6500; i++) {
    const g = 115 + Math.floor(rand() * 75);
    ctx.fillStyle = `rgba(${Math.floor(g * 0.48)}, ${g}, ${Math.floor(g * 0.55)}, 0.22)`;
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillRect(x, y, 1 + rand() * 1.5, 1 + rand() * 2.5);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(48, 48);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function Ground() {
  const texture = useMemo(makeGrassTexture, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
      <planeGeometry args={[900, 900]} />
      <meshStandardMaterial map={texture} roughness={1} metalness={0} />
    </mesh>
  );
}
