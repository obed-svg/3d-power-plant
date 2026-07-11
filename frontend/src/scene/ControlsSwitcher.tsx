import { OrbitControls, PointerLockControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";

import { usePressedKeys } from "../hooks/useWasd";
import { useUiStore } from "../state/uiStore";

const BASE_SPEED = 16; // unidades/s
const SPRINT_FACTOR = 3;
const MIN_Y = 1.7; // altura de ojos
const MAX_Y = 70;
const BOUNDS_MARGIN = 80;

export interface SceneBounds {
  halfX: number;
  halfZ: number;
}

interface ControlsSwitcherProps {
  bounds: SceneBounds;
}

// Pivote de la órbita: leve sesgo +X hacia el clúster de equipos fijos.
const ORBIT_TARGET: [number, number, number] = [6, 0, 0];
// Piso del dolly: sin esto el radio cámara–target colapsa multiplicativamente
// con la rueda y pan/zoom (que escalan ∝ radio) se vuelven microscópicos —
// era el bug de "la navegación se pone lenta después de scrollear".
const MIN_DISTANCE = 6;
const MAX_DISTANCE = 350;

/** Órbita por defecto; tecla F cambia a vuelo (pointer lock + WASD). */
export function ControlsSwitcher({ bounds }: ControlsSwitcherProps) {
  const mode = useUiStore((state) => state.controlsMode);
  if (mode === "fly") {
    return <FlyRig bounds={bounds} />;
  }
  return (
    <OrbitControls
      makeDefault
      target={ORBIT_TARGET}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      maxPolarAngle={Math.PI / 2.05}
      // Zoom hacia el puntero: el target sigue a donde miras, navegación natural.
      zoomToCursor
      // Pan paralelo al suelo: el target no deriva en altura al desplazarse.
      screenSpacePanning={false}
    />
  );
}

interface OrbitLike {
  target: THREE.Vector3;
  update: () => void;
}

/**
 * Encuadre inicial según el tamaño de la granja: garantiza que el arreglo
 * completo Y el clúster de equipos fijos (a +X de la última fila) entren en
 * el primer vistazo. Se re-aplica al cambiar de granja y con la tecla R
 * (resetNonce) — la vía de escape cuando el usuario "se pierde" navegando.
 */
export function CameraFramer({ bounds }: ControlsSwitcherProps) {
  const camera = useThree((state) => state.camera);
  const rawControls = useThree((state) => state.controls);
  const resetNonce = useUiStore((state) => state.resetNonce);

  useEffect(() => {
    const reach = Math.max(bounds.halfX + 18, bounds.halfZ + 10);
    camera.position.set(reach * 1.05, reach * 0.72, reach * 1.35);
    // OrbitControls ignora lookAt externos: su update() re-apunta la cámara a
    // su `target` interno, así que el pivote se fija ahí (no con lookAt).
    const controls =
      rawControls && "target" in rawControls ? (rawControls as unknown as OrbitLike) : null;
    if (controls) {
      controls.target.set(...ORBIT_TARGET);
      controls.update();
    } else {
      camera.lookAt(...ORBIT_TARGET);
    }
  }, [bounds, camera, rawControls, resetNonce]);

  return null;
}

// Temporales reutilizados en useFrame (cero allocs por frame).
const tmpForward = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpMove = new THREE.Vector3();

function FlyRig({ bounds }: ControlsSwitcherProps) {
  const setFlyLocked = useUiStore((state) => state.setFlyLocked);
  const keys = usePressedKeys();
  const camera = useThree((state) => state.camera);
  const lockedRef = useRef(false);
  const velocity = useRef(new THREE.Vector3());

  useFrame((_, delta) => {
    if (!lockedRef.current) {
      return;
    }
    const pressed = keys.current;

    camera.getWorldDirection(tmpForward);
    tmpForward.y = 0;
    if (tmpForward.lengthSq() > 0) {
      tmpForward.normalize();
    }
    tmpRight.crossVectors(tmpForward, camera.up).normalize();

    tmpMove.set(0, 0, 0);
    if (pressed.has("KeyW")) tmpMove.add(tmpForward);
    if (pressed.has("KeyS")) tmpMove.sub(tmpForward);
    if (pressed.has("KeyD")) tmpMove.add(tmpRight);
    if (pressed.has("KeyA")) tmpMove.sub(tmpRight);
    if (pressed.has("KeyE") || pressed.has("Space")) tmpMove.y += 1;
    if (pressed.has("KeyQ")) tmpMove.y -= 1;
    if (tmpMove.lengthSq() > 0) {
      tmpMove.normalize();
    }

    const sprint = pressed.has("ShiftLeft") || pressed.has("ShiftRight") ? SPRINT_FACTOR : 1;
    tmpMove.multiplyScalar(BASE_SPEED * sprint);

    // Suavizado exponencial: sensación de aceleración/frenado de videojuego.
    velocity.current.lerp(tmpMove, 1 - Math.exp(-10 * delta));
    camera.position.addScaledVector(velocity.current, delta);

    camera.position.y = THREE.MathUtils.clamp(camera.position.y, MIN_Y, MAX_Y);
    const limitX = bounds.halfX + BOUNDS_MARGIN;
    const limitZ = bounds.halfZ + BOUNDS_MARGIN;
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -limitX, limitX);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -limitZ, limitZ);
  });

  return (
    <PointerLockControls
      makeDefault
      onLock={() => {
        lockedRef.current = true;
        setFlyLocked(true);
      }}
      onUnlock={() => {
        lockedRef.current = false;
        setFlyLocked(false);
      }}
    />
  );
}
