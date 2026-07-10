import { OrbitControls, Sky } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect } from "react";

import { AuthRequiredError } from "./api/client";
import { useFarms, useLayout } from "./api/queries";
import { Ground } from "./scene/Ground";
import { FarmScene } from "./scene/FarmScene";
import { COLORS } from "./scene/constants";
import { useUiStore } from "./state/uiStore";

/**
 * Shell del visor: carga granjas + layout y renderiza la escena.
 * (F3: controles de vuelo · F4: datos vivos · F5: hover · F6: HUD completo)
 */
export default function App() {
  const activeFarm = useUiStore((state) => state.activeFarm);
  const setActiveFarm = useUiStore((state) => state.setActiveFarm);

  const farmsQuery = useFarms();
  const farms = farmsQuery.data?.farms ?? [];

  // Selecciona la primera granja activa al cargar (las tabs llegan en F6).
  useEffect(() => {
    if (activeFarm === null && farms.length > 0) {
      setActiveFarm(farms[0].slug);
    }
  }, [activeFarm, farms, setActiveFarm]);

  const layoutQuery = useLayout(activeFarm);
  const layout = layoutQuery.data;

  return (
    <div className="app">
      <div className="hud-top">
        <h1 className="hud-title">Visor 3D — Minigranjas</h1>
        {layout && <span className="hud-farm">{layout.name}</span>}
      </div>

      <Overlay
        farmsError={farmsQuery.error}
        layoutError={layoutQuery.error}
        loading={farmsQuery.isLoading || (activeFarm !== null && layoutQuery.isLoading)}
        empty={farmsQuery.isSuccess && farms.length === 0}
      />

      <Canvas
        shadows
        camera={{ position: [55, 38, 55], fov: 50, near: 0.1, far: 1200 }}
      >
        <color attach="background" args={[COLORS.groundFog]} />
        <fog attach="fog" args={[COLORS.groundFog, 180, 550]} />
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
        {layout && <FarmScene layout={layout} />}
        <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.05} maxDistance={350} />
      </Canvas>
    </div>
  );
}

interface OverlayProps {
  farmsError: unknown;
  layoutError: unknown;
  loading: boolean;
  empty: boolean;
}

/** Estados globales: cargando, sin sesión, sin granjas, error de red. */
function Overlay({ farmsError, layoutError, loading, empty }: OverlayProps) {
  const error = farmsError ?? layoutError;

  if (error instanceof AuthRequiredError) {
    return (
      <div className="overlay">
        <div className="overlay-card">
          <h2>Se requiere iniciar sesión</h2>
          <p>
            El visor usa la sesión de Django. Inicia sesión en{" "}
            <a href="/admin/login/">/admin/login/</a> y recarga esta página.
          </p>
          <p className="overlay-hint">
            En desarrollo el login se hace directo en el backend (puerto 8000).
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="overlay">
        <div className="overlay-card">
          <h2>No se pudo cargar el visor</h2>
          <p>{error instanceof Error ? error.message : "Error desconocido"}</p>
          <p className="overlay-hint">¿Está corriendo el backend en el puerto 8000?</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="overlay overlay-transparent">
        <div className="overlay-card">Cargando…</div>
      </div>
    );
  }

  if (empty) {
    return (
      <div className="overlay">
        <div className="overlay-card">
          <h2>Sin granjas configuradas</h2>
          <p>
            Crea una minigranja en el <a href="/admin/farms/farm/">admin</a> o corre{" "}
            <code>./manage.py load_demo</code>.
          </p>
        </div>
      </div>
    );
  }

  return null;
}
