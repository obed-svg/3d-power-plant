import type { FarmSummary, LiveResponse, SectionKey } from "../api/types";
import { DEEP_LINK, useUiStore } from "../state/uiStore";
import { LayoutEditor } from "./LayoutEditor";
import { STR } from "./strings";

interface HudProps {
  farms: FarmSummary[];
  live?: LiveResponse;
}

/** HUD completo: barra superior (tabs + toggles), resumen, chips y leyenda. */
export function Hud({ farms, live }: HudProps) {
  const controlsMode = useUiStore((state) => state.controlsMode);
  return (
    <>
      <TopBar farms={farms} />
      <SummaryCards live={live} />
      <SourceChips live={live} />
      <Legend />
      <LayoutEditor />
      <div className="hud-hint">
        {controlsMode === "orbit" ? STR.hintOrbit : STR.hintFly}
      </div>
    </>
  );
}

// --- barra superior: título, tabs de granjas, toggles -------------------------

function TopBar({ farms }: { farms: FarmSummary[] }) {
  const activeFarm = useUiStore((state) => state.activeFarm);
  const setActiveFarm = useUiStore((state) => state.setActiveFarm);
  const labelsAll = useUiStore((state) => state.labelsAll);
  const toggleLabelsAll = useUiStore((state) => state.toggleLabelsAll);
  const controlsMode = useUiStore((state) => state.controlsMode);
  const toggleControlsMode = useUiStore((state) => state.toggleControlsMode);
  const editorOpen = useUiStore((state) => state.editorOpen);
  const toggleEditor = useUiStore((state) => state.toggleEditor);

  return (
    <div className="hud-topbar">
      {/* Modo embed (iframe en Solarview): sin título ni pestañas — la
          plataforma anfitriona ya provee ese contexto. */}
      {!DEEP_LINK.embed && <h1 className="hud-title">{STR.appTitle}</h1>}

      {!DEEP_LINK.embed && (
        <nav className="farm-tabs">
          {farms.map((farm) => (
            <button
              key={farm.slug}
              type="button"
              className={`farm-tab${farm.slug === activeFarm ? " farm-tab-active" : ""}`}
              onClick={() => setActiveFarm(farm.slug)}
            >
              {farm.name}
            </button>
          ))}
        </nav>
      )}
      {DEEP_LINK.embed && <span className="farm-tabs" />}

      <div className="hud-toggles">
        <button
          type="button"
          className={`hud-toggle${labelsAll ? " hud-toggle-on" : ""}`}
          onClick={toggleLabelsAll}
        >
          {STR.labelsToggle}
        </button>
        <button
          type="button"
          className={`hud-toggle${controlsMode === "fly" ? " hud-toggle-on" : ""}`}
          onClick={toggleControlsMode}
        >
          {controlsMode === "fly" ? STR.orbitToggle : STR.flyToggle}
        </button>
        <button
          type="button"
          className={`hud-toggle${editorOpen ? " hud-toggle-on" : ""}`}
          onClick={toggleEditor}
        >
          {STR.editor.toggle}
        </button>
      </div>
    </div>
  );
}

// --- cards resumen (viento, TCUs, energía, actualización) ----------------------

function SummaryCards({ live }: { live?: LiveResponse }) {
  const weather = live?.sections.weather;
  const wind = weather?.available ? weather.data?.wind_speed : null;
  const tcus = live?.sections.tcus.available ? live.sections.tcus.data : null;
  const meter = live?.sections.meter.available ? live.sections.meter.data : null;
  const updatedAt = live?.generated_at?.split(" ")[1] ?? "—";

  return (
    <div className="hud-cards">
      <Card
        label={STR.wind}
        value={wind ? wind.value.toFixed(1) : "—"}
        unit={wind?.unit ?? "m/s"}
      />
      <Card
        label={STR.tcusOnline}
        value={tcus ? `${tcus.online}/${tcus.online + tcus.offline}` : "—"}
      />
      <Card
        label={STR.energyToday}
        value={meter?.today_kwh !== null && meter?.today_kwh !== undefined
          ? meter.today_kwh.toFixed(1)
          : "—"}
        unit={meter?.unit ?? "kWh"}
      />
      <Card label={STR.updated} value={updatedAt} />
    </div>
  );
}

function Card({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="hud-card">
      <span className="hud-card-label">{label}</span>
      <span className="hud-card-value">
        {value}
        {unit && value !== "—" ? <span className="hud-card-unit"> {unit}</span> : null}
      </span>
    </div>
  );
}

// --- chips de disponibilidad por sección ---------------------------------------

const SECTION_ORDER: SectionKey[] = [
  "tcus",
  "inverters",
  "weather",
  "relay",
  "meter",
  "shelter",
];

function minutesAgo(fetchedAt: string | null): number | null {
  if (!fetchedAt) {
    return null;
  }
  const parsed = new Date(fetchedAt.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return Math.max(0, Math.round((Date.now() - parsed.getTime()) / 60_000));
}

function SourceChips({ live }: { live?: LiveResponse }) {
  if (!live) {
    return null;
  }
  return (
    <div className="hud-chips">
      {SECTION_ORDER.map((key) => {
        const envelope = live.sections[key];
        let className = "hud-chip-down";
        let text: string = STR.sources[key];
        if (envelope.available && !envelope.stale) {
          className = "hud-chip-ok";
        } else if (envelope.available && envelope.stale) {
          className = "hud-chip-stale";
          const minutes = minutesAgo(envelope.fetched_at);
          text += minutes !== null ? ` · hace ${minutes} min` : " · obsoleto";
        }
        return (
          <span key={key} className={`hud-chip ${className}`} title={envelope.error ?? ""}>
            {text}
          </span>
        );
      })}
    </div>
  );
}

// --- leyenda --------------------------------------------------------------------

function Legend() {
  return (
    <div className="hud-legend">
      <span className="hud-legend-title">{STR.legend.title}</span>
      <span className="hud-legend-item">
        <i className="dot dot-green" /> {STR.legend.online}
      </span>
      <span className="hud-legend-item">
        <i className="dot dot-red" /> {STR.legend.offline}
      </span>
      <span className="hud-legend-item">
        <i className="dot dot-gray" /> {STR.legend.nodata}
      </span>
      <span className="hud-legend-item">
        <i className="dot dot-amber" /> {STR.legend.stale}
      </span>
    </div>
  );
}
