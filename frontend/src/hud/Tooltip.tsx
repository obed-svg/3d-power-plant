import { useEffect, useRef } from "react";

import type {
  InverterItem,
  LiveResponse,
  SectionEnvelope,
  TcuItem,
} from "../api/types";
import { useUiStore, type HoverTarget } from "../state/uiStore";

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
    return <div className="tooltip-warn">Sin datos ({envelope.error ?? "sección caída"})</div>;
  }
  if (envelope.stale) {
    return <div className="tooltip-stale">⚠ Dato obsoleto · {envelope.fetched_at ?? ""}</div>;
  }
  return null;
}

function TrackerContent({ target, live }: { target: Extract<HoverTarget, { kind: "tracker" }>; live?: LiveResponse }) {
  const envelope = live?.sections.tcus;
  const item: TcuItem | undefined =
    envelope?.available && target.tcuKey ? envelope.data?.items[target.tcuKey] : undefined;
  return (
    <>
      <div className="tooltip-title">
        TCU {target.tcuKey || "sin asignar"}
        <span className="tooltip-sub">
          F{target.row} · P{target.col}
        </span>
      </div>
      {item ? (
        <>
          <Row
            label="Estado"
            value={item.status === "online" ? "Online" : "Offline"}
          />
          <Row label="Ángulo actual" value={fmt(item.actual, 1, "°")} />
          <Row label="Setpoint" value={fmt(item.setpoint, 1, "°")} />
          <Row label="Última medición" value={item.time ?? "—"} />
        </>
      ) : (
        <div className="tooltip-warn">
          {target.tcuKey ? "Sin datos para esta TCU" : "Tracker sin TCU asignada"}
        </div>
      )}
      <StaleNote envelope={envelope} />
    </>
  );
}

function InverterContent({ target, live }: { target: Extract<HoverTarget, { kind: "inverter" }>; live?: LiveResponse }) {
  const envelope = live?.sections.inverters;
  const item: InverterItem | undefined =
    envelope?.available && target.upstreamId !== null
      ? envelope.data?.find((inverter) => inverter.id === target.upstreamId)
      : undefined;
  return (
    <>
      <div className="tooltip-title">
        {target.name || item?.dev_name || "Inversor"}
        <span className="tooltip-sub">Fila {target.row}</span>
      </div>
      {item ? (
        <>
          <Row label="Potencia" value={fmt(item.power, 1, " kW")} />
          <Row label="Eficiencia" value={fmt(item.efficiency, 1, " %")} />
          <Row label="Temperatura" value={fmt(item.temperature, 1, " °C")} />
          <Row label="Estado (código)" value={String(item.state)} />
          <Row label="Última medición" value={item.time} />
        </>
      ) : (
        <div className="tooltip-warn">
          {target.upstreamId === null ? "Sin enlace a la API" : "Sin datos del inversor"}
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
      <div className="tooltip-title">Estación meteorológica</div>
      {data ? (
        <>
          <Row
            label="Irradiancia"
            value={`${fmt(data.irradiation?.value)} ${data.irradiation?.unit ?? ""}`}
          />
          <Row
            label="Temperatura"
            value={`${fmt(data.temperature?.value)} ${data.temperature?.unit ?? ""}`}
          />
          <Row
            label="Viento"
            value={`${fmt(data.wind_speed?.value)} ${data.wind_speed?.unit ?? ""}`}
          />
          <Row label="Hora" value={data.irradiation?.time ?? "—"} />
        </>
      ) : (
        <div className="tooltip-warn">Sin datos de clima</div>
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
      <div className="tooltip-title">Reconectador</div>
      {data ? (
        <>
          <Row label="Estado" value={data.active ? "Cerrado (activo)" : "Abierto"} />
          <Row label="Potencia" value={fmt(data.kw, 1, " kW")} />
          <Row label="Aparente" value={fmt(data.kva, 1, " kVA")} />
          <Row label="Factor de potencia" value={fmt(data.pf, 2)} />
          <Row
            label="Tensiones"
            value={`${fmt(data.u_a, 0)} / ${fmt(data.u_b, 0)} / ${fmt(data.u_c, 0)} V`}
          />
          <Row
            label="Corrientes"
            value={`${fmt(data.i_a)} / ${fmt(data.i_b)} / ${fmt(data.i_c)} A`}
          />
          <Row label="Frecuencia" value={fmt(data.f_abc, 0, " Hz")} />
          <Row label="Hora" value={data.time} />
        </>
      ) : (
        <div className="tooltip-warn">Sin datos del reconectador</div>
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
      <div className="tooltip-title">Medidor frontera</div>
      {data ? (
        <>
          <Row label="Energía hoy" value={`${fmt(data.today_kwh, 1)} ${data.unit}`} />
          <Row
            label="Último acumulado"
            value={`${fmt(data.last?.value ?? null, 1)} ${data.unit}`}
          />
          <Row label="Hora" value={data.last?.time ?? "—"} />
        </>
      ) : (
        <div className="tooltip-warn">Sin datos del medidor</div>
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
      <div className="tooltip-title">Shelter</div>
      {entries.length > 0 ? (
        entries.map(([name, point]) => (
          <Row
            key={name}
            label={name}
            value={point ? `${fmt(point.value, 2)} ${point.unit ?? ""}` : "—"}
          />
        ))
      ) : (
        <div className="tooltip-warn">Sin datos del shelter</div>
      )}
      <StaleNote envelope={envelope} />
    </>
  );
}

/**
 * Tooltip que sigue el cursor. Div HTML del HUD (no drei <Html>): no vibra
 * con la cámara y el posicionamiento va directo al DOM, sin renders de React
 * por movimiento.
 */
export function HoverTooltip({ live }: { live?: LiveResponse }) {
  const hovered = useUiStore((state) => state.hovered);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const el = ref.current;
      if (!el) {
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
    <div className="tooltip" ref={ref} style={{ visibility: hovered ? "visible" : "hidden" }}>
      {hovered?.kind === "tracker" && <TrackerContent target={hovered} live={live} />}
      {hovered?.kind === "inverter" && <InverterContent target={hovered} live={live} />}
      {hovered?.kind === "weather" && <WeatherContent live={live} />}
      {hovered?.kind === "relay" && <RelayContent live={live} />}
      {hovered?.kind === "meter" && <MeterContent live={live} />}
      {hovered?.kind === "shelter" && <ShelterContent live={live} />}
    </div>
  );
}
