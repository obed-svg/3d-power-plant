import { Sky } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo } from "react";

import { AuthRequiredError } from "./api/client";
import { useFarms, useLayout, useLive } from "./api/queries";
import { Hud } from "./hud/Hud";
import { HoverTooltip } from "./hud/Tooltip";
import { CameraFramer, ControlsSwitcher } from "./scene/ControlsSwitcher";
import { Ground } from "./scene/Ground";
import { FarmScene } from "./scene/FarmScene";
import { COLORS } from "./scene/constants";
import { arrayExtents } from "./scene/layoutMath";
import { useUiStore } from "./state/uiStore";

/**
 * Shell del visor: carga granjas + layout y renderiza la escena.
 * (F3: controles de vuelo · F4: datos vivos · F5: hover · F6: HUD completo)
 */
export default function App() {
  const activeFarm = useUiStore((state) => state.activeFarm);
  const setActiveFarm = useUiStore((state) => state.setActiveFarm);
  const controlsMode = useUiStore((state) => state.controlsMode);
  const flyLocked = useUiStore((state) => state.flyLocked);
  const toggleControlsMode = useUiStore((state) => state.toggleControlsMode);
  const toggleLabelsAll = useUiStore((state) => state.toggleLabelsAll);
  const resetView = useUiStore((state) => state.resetView);

  const farmsQuery = useFarms();
  const farms = farmsQuery.data?.farms ?? [];

  // Selecciona la primera granja activa al cargar (las tabs llegan en F6).
  useEffect(() => {
    if (activeFarm === null && farms.length > 0) {
      setActiveFarm(farms[0].slug);
    }
  }, [activeFarm, farms, setActiveFarm]);

  // Atajos: F alterna órbita ↔ vuelo · L alterna etiquetas-todas.
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return (
        el !== null &&
        (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)
      );
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || isEditable(event.target)) {
        return;
      }
      if (event.code === "KeyF") {
        toggleControlsMode();
      } else if (event.code === "KeyL") {
        toggleLabelsAll();
      } else if (event.code === "KeyR") {
        resetView();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleControlsMode, toggleLabelsAll, resetView]);

  const layoutQuery = useLayout(activeFarm);
  const layout = layoutQuery.data;
  const liveQuery = useLive(activeFarm, farmsQuery.data?.poll_seconds);
  const live = liveQuery.data;

  const bounds = useMemo(
    () =>
      layout
        ? arrayExtents(layout.grid.rows, layout.grid.cols)
        : { halfX: 60, halfZ: 60 },
    [layout],
  );

  return (
    <div className="app">
      <Hud farms={farms} live={live} />

      <HoverTooltip live={live} />

      {controlsMode === "fly" && !flyLocked && (
        <div className="fly-overlay">
          <div className="fly-card">
            <strong>Modo vuelo</strong>
            <p>Haz clic para tomar el control</p>
            <p className="fly-keys">
              WASD moverse · Q/E bajar/subir · Shift rápido · Esc soltar · F órbita
            </p>
          </div>
        </div>
      )}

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
        {layout && <FarmScene layout={layout} live={live} />}
        <ControlsSwitcher bounds={bounds} />
        {layout && <CameraFramer bounds={bounds} />}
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

// En dev el admin vive en el backend (:8000) — el proxy de Vite no cubre
// /admin (rompería CSRF). En prod es same-origin.
const ADMIN_BASE = import.meta.env.DEV ? "http://localhost:8000" : "";
const ADMIN_LOGIN_URL = `${ADMIN_BASE}/admin/login/${import.meta.env.DEV ? "" : "?next=/"}`;
const ADMIN_FARMS_URL = `${ADMIN_BASE}/admin/farms/farm/`;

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
            <a href={ADMIN_LOGIN_URL} target={import.meta.env.DEV ? "_blank" : "_self"} rel="noreferrer">
              {ADMIN_LOGIN_URL}
            </a>{" "}
            y luego recarga esta página.
          </p>
          <p className="overlay-hint">
            En desarrollo el login abre en otra pestaña (el admin vive en el
            backend, puerto 8000); usa el mismo hostname (localhost) para que
            la sesión se comparta.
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
            Crea una minigranja en el{" "}
            <a href={ADMIN_FARMS_URL} target={import.meta.env.DEV ? "_blank" : "_self"} rel="noreferrer">
              admin
            </a>{" "}
            o corre <code>./manage.py load_demo</code>.
          </p>
        </div>
      </div>
    );
  }

  return null;
}
