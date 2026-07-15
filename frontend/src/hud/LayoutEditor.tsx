import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { AuthRequiredError, saveLayout } from "../api/client";
import { useLayout, useLayoutOptions } from "../api/queries";
import type {
  FarmLayout,
  LayoutOptions,
  LayoutSavePayload,
  PanelType,
} from "../api/types";
import { useUiStore } from "../state/uiStore";
import { STR } from "./strings";

const E = STR.editor;

const MAX_ROWS = 50;
const MAX_COLS = 4;

// --- borrador local (espejo editable del FarmLayout) ---------------------------

interface DraftCell {
  tcuKey: string;
  panelType: "" | PanelType; // "" = hereda default_panel_type
}

interface DraftInverter {
  upstreamId: number | null;
  name: string;
}

interface Draft {
  rows: number;
  cols: number;
  defaultPanelType: PanelType;
  /** Trackers por celda; clave "fila:posición" (1-based, como el layout). */
  cells: Record<string, DraftCell>;
  /** A lo sumo un inversor por fila (clave = fila). */
  inverters: Record<number, DraftInverter>;
}

const cellKey = (row: number, col: number) => `${row}:${col}`;
const rowOfKey = (key: string) => Number(key.split(":")[0]);
const colOfKey = (key: string) => Number(key.split(":")[1]);

function cloneLayout(layout: FarmLayout): Draft {
  const cells: Record<string, DraftCell> = {};
  for (const tracker of layout.trackers) {
    cells[cellKey(tracker.row, tracker.col)] = {
      tcuKey: tracker.tcu_key,
      panelType: tracker.panel_type ?? "",
    };
  }
  const inverters: Record<number, DraftInverter> = {};
  for (const inverter of layout.inverters) {
    inverters[inverter.row] = {
      upstreamId: inverter.upstream_inverter_id,
      name: inverter.name,
    };
  }
  return {
    rows: layout.grid.rows,
    cols: layout.grid.cols,
    defaultPanelType: layout.default_panel_type,
    cells,
    inverters,
  };
}

function buildPayload(draft: Draft): LayoutSavePayload {
  const trackers = Object.entries(draft.cells)
    .map(([key, cell]) => ({
      row: rowOfKey(key),
      col: colOfKey(key),
      tcu_key: cell.tcuKey,
      panel_type: cell.panelType,
    }))
    .sort((a, b) => a.row - b.row || a.col - b.col);
  const inverters = Object.entries(draft.inverters)
    .map(([row, inverter]) => ({
      row: Number(row),
      upstream_inverter_id: inverter.upstreamId,
      name: inverter.name,
    }))
    .sort((a, b) => a.row - b.row);
  return {
    grid: { rows: draft.rows, cols: draft.cols },
    default_panel_type: draft.defaultPanelType,
    trackers,
    inverters,
  };
}

/** Parsea un input numérico controlado; null = ignorar el cambio (vacío / no numérico). */
function parseBounded(raw: string, min: number, max: number): number | null {
  if (raw.trim() === "") {
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return null;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Campo numérico de dimensión (filas / posiciones) con edición libre.
 *
 * El input mantiene su propio texto mientras se edita —permite vaciarlo y
 * teclear valores intermedios como "2" camino a "26"— y solo confirma el
 * número (recortado a [min, max]) al salir del campo o con Enter. Atarlo
 * directo a `value` haría que cada tecla recorte y, al reducir, dispare la
 * confirmación de poda a media escritura.
 */
function DimensionInput({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onCommit: (next: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);

  // Fuera de edición el campo refleja el valor canónico (tras podar o guardar).
  useEffect(() => {
    if (!editing) {
      setText(String(value));
    }
  }, [value, editing]);

  const commit = () => {
    setEditing(false);
    const parsed = parseBounded(text, min, max);
    if (parsed === null) {
      setText(String(value)); // vacío / no numérico: descarta la edición
      return;
    }
    setText(String(parsed));
    onCommit(parsed);
  };

  return (
    <label className="editor-field">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={text}
        onFocus={() => setEditing(true)}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

type SaveState =
  | { kind: "idle" }
  | { kind: "saved" }
  | { kind: "errors"; errors: string[] };

// --- panel ---------------------------------------------------------------------

/** Editor de distribución: drawer derecho sobre la escena. */
export function LayoutEditor() {
  const editorOpen = useUiStore((state) => state.editorOpen);
  const activeFarm = useUiStore((state) => state.activeFarm);
  if (!editorOpen || activeFarm === null) {
    return null;
  }
  // key por granja: al cambiar de granja el panel se remonta y re-clona el borrador.
  return <EditorPanel key={activeFarm} slug={activeFarm} />;
}

function EditorPanel({ slug }: { slug: string }) {
  const closeEditor = useUiStore((state) => state.closeEditor);
  const queryClient = useQueryClient();
  const layout = useLayout(slug).data;
  const optionsQuery = useLayoutOptions(slug, true);
  const options = optionsQuery.data;

  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });

  // Clona el layout canónico al abrir (el panel se monta al abrir / cambiar granja).
  useEffect(() => {
    if (layout && draft === null) {
      setDraft(cloneLayout(layout));
    }
  }, [layout, draft]);

  const apply = (next: Draft) => {
    setDraft(next);
    setDirty(true);
    setSaveState({ kind: "idle" });
  };

  const changeRows = (next: number) => {
    if (!draft || next === draft.rows) {
      return;
    }
    let cells = draft.cells;
    let inverters = draft.inverters;
    if (next < draft.rows) {
      const orphans =
        Object.keys(cells).some((key) => rowOfKey(key) > next) ||
        Object.keys(inverters).some((row) => Number(row) > next);
      if (orphans) {
        if (!window.confirm(E.confirmPrune)) {
          return; // input controlado: vuelve solo al valor anterior
        }
        const prunedCells: Record<string, DraftCell> = {};
        for (const [key, cell] of Object.entries(cells)) {
          if (rowOfKey(key) <= next) {
            prunedCells[key] = cell;
          }
        }
        const prunedInverters: Record<number, DraftInverter> = {};
        for (const [row, inverter] of Object.entries(inverters)) {
          if (Number(row) <= next) {
            prunedInverters[Number(row)] = inverter;
          }
        }
        cells = prunedCells;
        inverters = prunedInverters;
      }
    }
    apply({ ...draft, rows: next, cells, inverters });
  };

  const changeCols = (next: number) => {
    if (!draft || next === draft.cols) {
      return;
    }
    let cells = draft.cells;
    if (next < draft.cols) {
      const orphans = Object.keys(cells).some((key) => colOfKey(key) > next);
      if (orphans) {
        if (!window.confirm(E.confirmPrune)) {
          return;
        }
        const pruned: Record<string, DraftCell> = {};
        for (const [key, cell] of Object.entries(cells)) {
          if (colOfKey(key) <= next) {
            pruned[key] = cell;
          }
        }
        cells = pruned;
      }
    }
    apply({ ...draft, cols: next, cells });
  };

  const toggleCell = (row: number, col: number) => {
    if (!draft) {
      return;
    }
    const key = cellKey(row, col);
    const cells = { ...draft.cells };
    if (cells[key]) {
      delete cells[key];
    } else {
      cells[key] = { tcuKey: "", panelType: "" };
    }
    apply({ ...draft, cells });
  };

  const changeCell = (row: number, col: number, patch: Partial<DraftCell>) => {
    if (!draft) {
      return;
    }
    const key = cellKey(row, col);
    const current = draft.cells[key];
    if (!current) {
      return;
    }
    apply({ ...draft, cells: { ...draft.cells, [key]: { ...current, ...patch } } });
  };

  const toggleInverter = (row: number) => {
    if (!draft) {
      return;
    }
    const inverters = { ...draft.inverters };
    if (inverters[row]) {
      delete inverters[row];
    } else {
      inverters[row] = { upstreamId: null, name: "" };
    }
    apply({ ...draft, inverters });
  };

  const changeInverter = (row: number, patch: Partial<DraftInverter>) => {
    if (!draft) {
      return;
    }
    const current = draft.inverters[row];
    if (!current) {
      return;
    }
    apply({
      ...draft,
      inverters: { ...draft.inverters, [row]: { ...current, ...patch } },
    });
  };

  const handleSave = async () => {
    if (!draft || saving) {
      return;
    }
    setSaving(true);
    try {
      const response = await saveLayout(slug, buildPayload(draft));
      if (response.ok) {
        // La escena 3D lee ["layout", slug]: actualizarla re-renderiza al instante.
        queryClient.setQueryData(["layout", slug], response.layout);
        setDraft(cloneLayout(response.layout)); // sincroniza con lo canónico
        setDirty(false);
        setSaveState({ kind: "saved" });
      } else {
        setSaveState({ kind: "errors", errors: response.errors });
      }
    } catch (error) {
      setSaveState({
        kind: "errors",
        errors: [error instanceof AuthRequiredError ? E.authError : E.networkError],
      });
    } finally {
      setSaving(false);
    }
  };

  const usedTcuKeys = useMemo(() => {
    const used = new Set<string>();
    for (const cell of Object.values(draft?.cells ?? {})) {
      if (cell.tcuKey) {
        used.add(cell.tcuKey);
      }
    }
    return used;
  }, [draft]);

  const usedInverterIds = useMemo(() => {
    const used = new Set<number>();
    for (const inverter of Object.values(draft?.inverters ?? {})) {
      if (inverter.upstreamId !== null) {
        used.add(inverter.upstreamId);
      }
    }
    return used;
  }, [draft]);

  return (
    <aside className="layout-editor">
      <header className="editor-head">
        <span className="editor-title">{E.title}</span>
        <button
          type="button"
          className="editor-close"
          onClick={closeEditor}
          title={E.close}
          aria-label={E.close}
        >
          ✕
        </button>
      </header>

      {!draft ? (
        <p className="editor-note">{E.loadingLayout}</p>
      ) : (
        <>
          <div className="editor-grid">
            <DimensionInput
              label={E.rows}
              value={draft.rows}
              min={1}
              max={MAX_ROWS}
              onCommit={changeRows}
            />
            <DimensionInput
              label={E.cols}
              value={draft.cols}
              min={1}
              max={MAX_COLS}
              onCommit={changeCols}
            />
            <label className="editor-field">
              <span>{E.defaultPanel}</span>
              <select
                value={draft.defaultPanelType}
                onChange={(event) =>
                  apply({ ...draft, defaultPanelType: event.target.value as PanelType })
                }
              >
                <option value="1P">1P</option>
                <option value="2P">2P</option>
              </select>
            </label>
          </div>

          {optionsQuery.isLoading && <p className="editor-note">{E.loadingOptions}</p>}
          {options && !options.tcu_options.available && (
            <p className="editor-note editor-note-warn" title={options.tcu_options.error ?? ""}>
              {E.tcuListDown}
            </p>
          )}
          {options && !options.inverter_options.available && (
            <p
              className="editor-note editor-note-warn"
              title={options.inverter_options.error ?? ""}
            >
              {E.inverterListDown}
            </p>
          )}

          <div className="editor-rows">
            {Array.from({ length: draft.rows }, (_, index) => index + 1).map((row) => (
              <RowCard
                key={row}
                row={row}
                draft={draft}
                options={options}
                usedTcuKeys={usedTcuKeys}
                usedInverterIds={usedInverterIds}
                onToggleCell={toggleCell}
                onCellChange={changeCell}
                onToggleInverter={toggleInverter}
                onInverterChange={changeInverter}
              />
            ))}
          </div>

          <footer className="editor-foot">
            <div className="editor-foot-row">
              <button
                type="button"
                className="editor-save"
                onClick={handleSave}
                disabled={saving}
              >
                {saving ? E.saving : E.save}
              </button>
              {saveState.kind === "saved" && !dirty && (
                <span className="editor-saved">{E.saved}</span>
              )}
              {dirty && <span className="editor-dirty">{E.unsavedChanges}</span>}
            </div>
            {saveState.kind === "errors" && (
              <ul className="editor-errors">
                {saveState.errors.map((message, index) => (
                  <li key={index}>{message}</li>
                ))}
              </ul>
            )}
          </footer>
        </>
      )}
    </aside>
  );
}

// --- tarjeta de fila -------------------------------------------------------------

interface RowCardProps {
  row: number;
  draft: Draft;
  options: LayoutOptions | undefined;
  usedTcuKeys: Set<string>;
  usedInverterIds: Set<number>;
  onToggleCell: (row: number, col: number) => void;
  onCellChange: (row: number, col: number, patch: Partial<DraftCell>) => void;
  onToggleInverter: (row: number) => void;
  onInverterChange: (row: number, patch: Partial<DraftInverter>) => void;
}

function RowCard({
  row,
  draft,
  options,
  usedTcuKeys,
  usedInverterIds,
  onToggleCell,
  onCellChange,
  onToggleInverter,
  onInverterChange,
}: RowCardProps) {
  const inverter = draft.inverters[row];
  const cols = Array.from({ length: draft.cols }, (_, index) => index + 1);

  return (
    <section className="editor-row">
      <div className="editor-row-head">
        <span className="editor-row-title">
          {E.rowLabel} {row}
        </span>
        <div className="editor-cells">
          {cols.map((col) => {
            const cell = draft.cells[cellKey(row, col)];
            return (
              <button
                key={col}
                type="button"
                className={`editor-cell${cell ? " editor-cell-on" : ""}`}
                title={cell ? E.removeCell : E.addCell}
                onClick={() => onToggleCell(row, col)}
              >
                {cell ? `P${col} · ${cell.tcuKey || "—"}` : `P${col} +`}
              </button>
            );
          })}
        </div>
      </div>

      {cols.map((col) => {
        const cell = draft.cells[cellKey(row, col)];
        if (!cell) {
          return null;
        }
        return (
          <div className="editor-cell-config" key={col}>
            <span className="editor-cell-pos">
              {E.position}
              {col}
            </span>
            <TcuPicker
              cell={cell}
              options={options}
              usedTcuKeys={usedTcuKeys}
              onChange={(tcuKey) => onCellChange(row, col, { tcuKey })}
            />
            <select
              className="editor-select-panel"
              title={E.panelLabel}
              value={cell.panelType}
              onChange={(event) =>
                onCellChange(row, col, { panelType: event.target.value as "" | PanelType })
              }
            >
              <option value="">{E.panelDefault}</option>
              <option value="1P">1P</option>
              <option value="2P">2P</option>
            </select>
            {/* Quitar la posición, visible donde el usuario la busca */}
            <button
              type="button"
              className="editor-cell-remove"
              title={E.removeCell}
              onClick={() => onToggleCell(row, col)}
            >
              ✕
            </button>
          </div>
        );
      })}

      <div className="editor-inverter">
        <label className="editor-inverter-check">
          <input type="checkbox" checked={!!inverter} onChange={() => onToggleInverter(row)} />
          {E.inverterCheck}
        </label>
        {inverter && (
          <InverterPicker
            inverter={inverter}
            options={options}
            usedInverterIds={usedInverterIds}
            onChange={(patch) => onInverterChange(row, patch)}
          />
        )}
      </div>
    </section>
  );
}

// --- dropdown propio -------------------------------------------------------------
// El popup del <select> nativo lo pinta el OS: en Chromium/Wayland puede quedar
// más largo que la ventana sin scroll alcanzable (opciones invisibles). Este
// dropdown vive en el DOM del drawer, con max-height y scrollbar visibles.

interface DropdownOption {
  value: string;
  label: string;
  disabled?: boolean;
}

function EditorDropdown({
  value,
  buttonLabel,
  options,
  onSelect,
  title,
  className,
}: {
  value: string;
  buttonLabel: string;
  options: DropdownOption[];
  onSelect: (value: string) => void;
  title?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef<HTMLButtonElement | null>(null);

  // Cierra al hacer click fuera o con Escape.
  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Al abrir, muestra la opción activa dentro del área scrolleable.
  useEffect(() => {
    if (open) {
      selectedRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [open]);

  return (
    <div className={`editor-dd${className ? ` ${className}` : ""}`} ref={rootRef}>
      <button
        type="button"
        className="editor-dd-btn"
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="editor-dd-btn-label">{buttonLabel}</span>
        <span className="editor-dd-caret" aria-hidden>
          ▾
        </span>
      </button>
      {open && (
        <div className="editor-dd-panel" role="listbox">
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                ref={selected ? selectedRef : undefined}
                className={`editor-dd-option${selected ? " editor-dd-option-selected" : ""}`}
                disabled={option.disabled}
                onClick={() => {
                  onSelect(option.value);
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// --- selectores con fallback (API de opciones caída → entrada manual) -------------

function TcuPicker({
  cell,
  options,
  usedTcuKeys,
  onChange,
}: {
  cell: DraftCell;
  options: LayoutOptions | undefined;
  usedTcuKeys: Set<string>;
  onChange: (tcuKey: string) => void;
}) {
  const tcu = options?.tcu_options;
  if (!tcu || !tcu.available) {
    return (
      <input
        type="text"
        className="editor-input-tcu"
        title={E.tcuLabel}
        value={cell.tcuKey}
        placeholder={E.tcuPlaceholder}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  const known = tcu.keys.find((option) => option.key === cell.tcuKey);
  const ddOptions: DropdownOption[] = [
    { value: "", label: E.tcuUnassigned },
    ...(cell.tcuKey !== "" && !known ? [{ value: cell.tcuKey, label: cell.tcuKey }] : []),
    ...tcu.keys.map((option) => ({
      value: option.key,
      label: `${option.key} · ${option.status}`,
      disabled: usedTcuKeys.has(option.key) && option.key !== cell.tcuKey,
    })),
  ];
  const buttonLabel =
    cell.tcuKey === ""
      ? E.tcuUnassigned
      : known
        ? `${known.key} · ${known.status}`
        : cell.tcuKey;
  return (
    <EditorDropdown
      className="editor-select-tcu"
      title={E.tcuLabel}
      value={cell.tcuKey}
      buttonLabel={buttonLabel}
      options={ddOptions}
      onSelect={onChange}
    />
  );
}

function InverterPicker({
  inverter,
  options,
  usedInverterIds,
  onChange,
}: {
  inverter: DraftInverter;
  options: LayoutOptions | undefined;
  usedInverterIds: Set<number>;
  onChange: (patch: Partial<DraftInverter>) => void;
}) {
  const opts = options?.inverter_options;
  if (!opts || !opts.available) {
    return (
      <input
        type="number"
        className="editor-input-inverter"
        min={1}
        value={inverter.upstreamId ?? ""}
        placeholder={E.inverterIdPlaceholder}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === "") {
            onChange({ upstreamId: null });
            return;
          }
          const value = Number(raw);
          if (Number.isFinite(value)) {
            onChange({ upstreamId: Math.round(value) });
          }
        }}
      />
    );
  }
  const known = opts.items.find((item) => item.id === inverter.upstreamId);
  const ddOptions: DropdownOption[] = [
    { value: "", label: E.inverterUnlinked },
    ...(inverter.upstreamId !== null && !known
      ? [
          {
            value: String(inverter.upstreamId),
            label: inverter.name || `#${inverter.upstreamId}`,
          },
        ]
      : []),
    ...opts.items.map((item) => ({
      value: String(item.id),
      label: item.dev_name,
      disabled: usedInverterIds.has(item.id) && item.id !== inverter.upstreamId,
    })),
  ];
  const buttonLabel =
    inverter.upstreamId === null
      ? E.inverterUnlinked
      : (known?.dev_name ?? (inverter.name || `#${inverter.upstreamId}`));
  return (
    <EditorDropdown
      className="editor-select-inverter"
      value={inverter.upstreamId === null ? "" : String(inverter.upstreamId)}
      buttonLabel={buttonLabel}
      options={ddOptions}
      onSelect={(raw) => {
        if (raw === "") {
          onChange({ upstreamId: null });
          return;
        }
        const id = Number(raw);
        const item = opts.items.find((candidate) => candidate.id === id);
        // Al enlazar desde la lista, el nombre visible sigue al dev_name upstream.
        onChange({ upstreamId: id, name: item?.dev_name ?? inverter.name });
      }}
    />
  );
}
