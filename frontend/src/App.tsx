import { OrbitControls, Sky } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";

import { Ground } from "./scene/Ground";
import { COLORS } from "./scene/constants";

/**
 * Shell del visor. F1: canvas con cielo/luces/suelo.
 * F2+ agregan FarmScene (trackers/inversores/equipos) y el HUD real.
 */
export default function App() {
  return (
    <div className="app">
      <div className="hud-top">
        <h1 className="hud-title">Visor 3D — Minigranjas</h1>
      </div>
      <Canvas
        shadows
        camera={{ position: [38, 28, 38], fov: 50, near: 0.1, far: 1200 }}
      >
        <color attach="background" args={[COLORS.groundFog]} />
        <fog attach="fog" args={[COLORS.groundFog, 150, 500]} />
        <Sky sunPosition={[80, 60, -40]} turbidity={6} />
        <ambientLight intensity={0.55} />
        <directionalLight
          position={[60, 80, -30]}
          intensity={1.2}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-120}
          shadow-camera-right={120}
          shadow-camera-top={120}
          shadow-camera-bottom={-120}
        />
        <Ground />
        <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.05} maxDistance={300} />
      </Canvas>
    </div>
  );
}
