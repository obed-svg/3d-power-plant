import { useEffect, useRef, type ReactNode } from "react";

import type {
  InverterItem,
  LiveResponse,
  SectionEnvelope,
  TcuItem,
} from "../api/types";
import { useUiStore, type HoverTarget } from "../state/uiStore";
import { STR } from "./strings";

const T = STR.tooltip;

const fmt = (value: number | null | undefined, digits = 1, suffix = "") =>
  value === null || value === undefined ? "—" : `${value.toFixed(digits)}${suffix}`;

interface RowProps {
  label: string;
  value: string;
}

function Row({ label, value }: RowProps) {
  return (
    <div className="tooltip-row">
      <span className="tooltip-label">{label}</span>
      <span className="tooltip-value">{value}</span>
    </div>
  );
}

function StaleNote({ envelope }: { envelope: SectionEnvelope<unknown> | undefined }) {
  if (!envelope) {
    return null;
  }
  if (!envelope.available) {
    return (
      <div className="tooltip-warn">
        {T.noData} ({envelope.error ?? T.sectionDown})
      </div>
    );
  }
  if (envelope.stale) {
    return (
      <div className="tooltip-stale">
        ⚠ {T.stale} · {envelope.fetched_at ?? ""}
      </div>
    );
  }
  return null;
}

function TrackerContent({
  target,
  live,
}: {
  target: Extract<HoverTarget, { kind: "tracker" }>;
  live?: LiveResponse;
}) {
  const envelope = live?.sections.tcus;
  const item: TcuItem | undefined =
    envelope?.available && target.tcuKey ? envelope.data?.items[target.tcuKey] : undefined;
  return (
    <>
      <div className="tooltip-title">
        {T.tcuTitle} {target.tcuKey || T.unassigned}
        <span className="tooltip-sub">
          F{target.row} · P{target.col}
        </span>
      </div>
      {item ? (
        <>
          <Row
            label={T.state}
            value={item.status === "online" ? STR.status.online : STR.status.offline}
          />
          <Row label={T.actualAngle} value={fmt(item.actual, 1, "°")} />
          <Row label={T.setpoint} value={fmt(item.setpoint, 1, "°")} />
          <Row label={T.lastMeasure} value={item.time ?? "—"} />
        </>
      ) : (
        <div className="tooltip-warn">
          {target.tcuKey ? T.noTcuData : T.noTcuAssigned}
        </div>
      )}
      <StaleNote envelope={envelope} />
    </>
  );
}

function InverterContent({
  target,
  live,
}: {
  target: Extract<HoverTarget, { kind: "inverter" }>;
  live?: LiveResponse;
}) {
  const envelope = live?.sections.inverters;
  const item: InverterItem | undefined =
    envelope?.available && target.upstreamId !== null
      ? envelope.data?.find((inverter) => inverter.id === target.upstreamId)
      : undefined;
  return (
    <>
      <div className="tooltip-title">
        {target.name || item?.dev_name || T.inverterTitle}
        <span className="tooltip-sub">
          {T.row} {target.row}
        </span>
      </div>
      {item ? (
        <>
          <Row label={T.power} value={fmt(item.power, 1, " kW")} />
          <Row label={T.efficiency} value={fmt(item.efficiency, 1, " %")} />
          <Row label={T.temperature} value={fmt(item.temperature, 1, " °C")} />
          <Row label={T.stateCode} value={String(item.state)} />
          <Row label={T.lastMeasure} value={item.time} />
        </>
      ) : (
        <div className="tooltip-warn">
          {target.upstreamId === null ? T.noApiLink : T.noInverterData}
        </div>
      )}
      <StaleNote envelope={envelope} />
    </>
  );
}

function WeatherContent({ live }: { live?: LiveResponse }) {
  const envelope = live?.sections.weather;
  const data = envelope?.available ? envelope.data : null;
  return (
    <>
      <div className="tooltip-title">{T.weatherTitle}</div>
      {data ? (
        <>
          <Row
            label={T.irradiance}
            value={`${fmt(data.irradiation?.value)} ${data.irradiation?.unit ?? ""}`}
          />
          <Row
            label={T.temperature}
            value={`${fmt(data.temperature?.value)} ${data.temperature?.unit ?? ""}`}
          />
          <Row
            label={T.wind}
            value={`${fmt(data.wind_speed?.value)} ${data.wind_speed?.unit ?? ""}`}
          />
          <Row label={T.time} value={data.irradiation?.time ?? "—"} />
        </>
      ) : (
        <div className="tooltip-warn">{T.noWeather}</div>
      )}
      <StaleNote envelope={envelope} />
    </>
  );
}

function RelayContent({ live }: { live?: LiveResponse }) {
  const envelope = live?.sections.relay;
  const data = envelope?.available ? envelope.data : null;
  return (
    <>
      <div className="tooltip-title">{T.relayTitle}</div>
      {data ? (
        <>
          <Row label={T.state} value={data.active ? T.relayClosed : T.relayOpen} />
          <Row label={T.power} value={fmt(data.kw, 1, " kW")} />
          <Row label={T.apparent} value={fmt(data.kva, 1, " kVA")} />
          <Row label={T.powerFactor} value={fmt(data.pf, 2)} />
          <Row
            label={T.voltages}
            value={`${fmt(data.u_a, 0)} / ${fmt(data.u_b, 0)} / ${fmt(data.u_c, 0)} V`}
          />
          <Row
            label={T.currents}
            value={`${fmt(data.i_a)} / ${fmt(data.i_b)} / ${fmt(data.i_c)} A`}
          />
          <Row label={T.frequency} value={fmt(data.f_abc, 0, " Hz")} />
          <Row label={T.time} value={data.time} />
        </>
      ) : (
        <div className="tooltip-warn">{T.noRelay}</div>
      )}
      <StaleNote envelope={envelope} />
    </>
  );
}

function MeterContent({ live }: { live?: LiveResponse }) {
  const envelope = live?.sections.meter;
  const data = envelope?.available ? envelope.data : null;
  return (
    <>
      <div className="tooltip-title">{T.meterTitle}</div>
      {data ? (
        <>
          <Row label={T.energyToday} value={`${fmt(data.today_kwh, 1)} ${data.unit}`} />
          <Row
            label={T.lastAccumulated}
            value={`${fmt(data.last?.value ?? null, 1)} ${data.unit}`}
          />
          <Row label={T.time} value={data.last?.time ?? "—"} />
        </>
      ) : (
        <div className="tooltip-warn">{T.noMeter}</div>
      )}
      <StaleNote envelope={envelope} />
    </>
  );
}

function ShelterContent({ live }: { live?: LiveResponse }) {
  const envelope = live?.sections.shelter;
  const data = envelope?.available ? envelope.data : null;
  const entries = data ? Object.entries(data).slice(0, 6) : [];
  return (
    <>
      <div className="tooltip-title">{T.shelterTitle}</div>
      {entries.length > 0 ? (
        entries.map(([name, point]) => (
          <Row
            key={name}
            label={name}
            value={point ? `${fmt(point.value, 2)} ${point.unit ?? ""}` : "—"}
          />
        ))
      ) : (
        <div className="tooltip-warn">{T.noShelter}</div>
      )}
      <StaleNote envelope={envelope} />
    </>
  );
}

/**
 * Registro tipado kind → contenido. `Record` sobre la unión de kinds hace
 * EXHAUSTIVO el dispatch: agregar un kind nuevo en HoverTarget sin registrar
 * su contenido aquí es error de compilación (no un tooltip que "no aparece").
 */
const CONTENT: {
  [K in HoverTarget["kind"]]: (
    target: Extract<HoverTarget, { kind: K }>,
    live?: LiveResponse,
  ) => ReactNode;
} = {
  tracker: (target, live) => <TrackerContent target={target} live={live} />,
  inverter: (target, live) => <InverterContent target={target} live={live} />,
  weather: (_target, live) => <WeatherContent live={live} />,
  relay: (_target, live) => <RelayContent live={live} />,
  meter: (_target, live) => <MeterContent live={live} />,
  shelter: (_target, live) => <ShelterContent live={live} />,
};

function renderContent(hovered: HoverTarget, live?: LiveResponse): ReactNode {
  // Cast puntual: TS no correlaciona hovered.kind con la clave del registro.
  const render = CONTENT[hovered.kind] as (t: HoverTarget, l?: LiveResponse) => ReactNode;
  return render(hovered, live);
}

/**
 * Tooltip que sigue el cursor. Div HTML del HUD (no drei <Html>): no vibra
 * con la cámara y el posicionamiento va directo al DOM, sin renders de React
 * por movimiento.
 */
export function HoverTooltip({ live }: { live?: LiveResponse }) {
  const hovered = useUiStore((state) => state.hovered);
  const flyLocked = useUiStore((state) => state.flyLocked);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const el = ref.current;
      // Con pointer lock el cursor no existe: el tooltip se ancla junto al
      // retículo vía CSS (.tooltip-center), no sigue al puntero.
      if (!el || useUiStore.getState().flyLocked) {
        return;
      }
      const pad = 14;
      const rect = el.getBoundingClientRect();
      let x = event.clientX + pad;
      let y = event.clientY + pad;
      if (x + rect.width > window.innerWidth - 8) {
        x = event.clientX - rect.width - pad;
      }
      if (y + rect.height > window.innerHeight - 8) {
        y = event.clientY - rect.height - pad;
      }
      el.style.transform = `translate(${x}px, ${y}px)`;
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  return (
    <div
      className={`tooltip${flyLocked ? " tooltip-center" : ""}`}
      ref={ref}
      style={{ visibility: hovered ? "visible" : "hidden" }}
    >
      {hovered ? renderContent(hovered, live) : null}
    </div>
  );
}
