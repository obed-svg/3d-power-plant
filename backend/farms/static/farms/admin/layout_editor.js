/*
 * Editor interactivo de layout de minigranja (vanilla JS, un solo archivo).
 *
 * Flujo: el estado local es un espejo del layout canónico; cada guardado
 * hace POST del estado completo y re-renderiza con la respuesta canónica
 * del servidor (el servidor es la fuente de verdad, este JS es "tonto").
 *
 * Con upstream disponible, las claves TCU y los inversores se eligen de
 * listas en vivo; si upstream falla, degrada a inputs de texto/número.
 */
(function () {
  "use strict";

  var root = document.getElementById("layout-editor");
  if (!root) { return; }

  var DATA_URL = root.dataset.dataUrl;
  var SAVE_URL = root.dataset.saveUrl;
  var MAX_GRID = 50;

  var state = null;
  var tcuOptions = { available: false, keys: [], error: null };
  var inverterOptions = { available: false, items: [], error: null };
  var dirty = false;
  var saving = false;
  var status = { kind: "", text: "" };
  var errors = [];

  // ---------- utilidades ----------

  function getCookie(name) {
    var match = document.cookie.match(new RegExp("(^|;\\s*)" + name + "=([^;]*)"));
    return match ? decodeURIComponent(match[2]) : "";
  }

  function normalizeLayout(layout) {
    return {
      grid: { rows: layout.grid.rows, cols: layout.grid.cols },
      default_panel_type: layout.default_panel_type || "2P",
      trackers: (layout.trackers || []).map(function (t) {
        return { row: t.row, col: t.col, tcu_key: t.tcu_key || "", panel_type: t.panel_type || "" };
      }),
      inverters: (layout.inverters || []).map(function (i) {
        return {
          row: i.row,
          upstream_inverter_id: i.upstream_inverter_id === undefined ? null : i.upstream_inverter_id,
          name: i.name || "",
        };
      }),
    };
  }

  function trackerAt(row, col) {
    return state.trackers.find(function (t) { return t.row === row && t.col === col; });
  }

  function inverterAt(row) {
    return state.inverters.find(function (i) { return i.row === row; });
  }

  function usedTcuKeys(exceptRow, exceptCol) {
    var used = {};
    state.trackers.forEach(function (t) {
      if (t.tcu_key && !(t.row === exceptRow && t.col === exceptCol)) { used[t.tcu_key] = true; }
    });
    return used;
  }

  function usedInverterIds(exceptRow) {
    var used = {};
    state.inverters.forEach(function (i) {
      if (i.upstream_inverter_id !== null && i.row !== exceptRow) { used[i.upstream_inverter_id] = true; }
    });
    return used;
  }

  function markDirty() {
    dirty = true;
    status = { kind: "warn", text: "Cambios sin guardar" };
    renderStatus();
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === "class") { node.className = attrs[key]; }
      else if (key === "text") { node.textContent = attrs[key]; }
      else if (key.indexOf("on") === 0) { node.addEventListener(key.slice(2), attrs[key]); }
      else { node.setAttribute(key, attrs[key]); }
    });
    (children || []).forEach(function (child) { node.appendChild(child); });
    return node;
  }

  // ---------- acciones ----------

  function toggleTracker(row, col) {
    var existing = trackerAt(row, col);
    if (existing) {
      state.trackers = state.trackers.filter(function (t) { return t !== existing; });
    } else {
      state.trackers.push({ row: row, col: col, tcu_key: "", panel_type: "" });
    }
    markDirty();
    render();
  }

  function toggleInverter(row) {
    var existing = inverterAt(row);
    if (existing) {
      state.inverters = state.inverters.filter(function (i) { return i !== existing; });
    } else {
      state.inverters.push({ row: row, upstream_inverter_id: null, name: "" });
    }
    markDirty();
    render();
  }

  function resizeGrid(rows, cols) {
    rows = Math.max(1, Math.min(MAX_GRID, rows || 1));
    cols = Math.max(1, Math.min(MAX_GRID, cols || 1));
    var orphanTrackers = state.trackers.filter(function (t) { return t.row > rows || t.col > cols; });
    var orphanInverters = state.inverters.filter(function (i) { return i.row > rows; });
    var total = orphanTrackers.length + orphanInverters.length;
    if (total > 0) {
      var ok = window.confirm(
        "Al encoger la grilla se eliminarán " + orphanTrackers.length +
        " tracker(s) y " + orphanInverters.length + " inversor(es) fuera de rango. ¿Continuar?"
      );
      if (!ok) { render(); return; }
      state.trackers = state.trackers.filter(function (t) { return t.row <= rows && t.col <= cols; });
      state.inverters = state.inverters.filter(function (i) { return i.row <= rows; });
    }
    state.grid.rows = rows;
    state.grid.cols = cols;
    markDirty();
    render();
  }

  function save() {
    if (saving) { return; }
    saving = true;
    errors = [];
    status = { kind: "info", text: "Guardando…" };
    renderStatus();
    fetch(SAVE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": getCookie("csrftoken") },
      body: JSON.stringify(state),
    })
      .then(function (resp) {
        return resp.json().then(function (data) { return { ok: resp.ok, data: data }; });
      })
      .then(function (result) {
        saving = false;
        if (result.ok && result.data.ok) {
          state = normalizeLayout(result.data.layout);
          dirty = false;
          errors = [];
          status = { kind: "ok", text: "Guardado ✓" };
          render();
        } else {
          errors = result.data.errors || ["Error desconocido al guardar."];
          status = { kind: "error", text: "No se guardó: corrige los errores." };
          renderStatus();
        }
      })
      .catch(function () {
        saving = false;
        errors = ["Error de red al guardar. Reintenta."];
        status = { kind: "error", text: "Error de red." };
        renderStatus();
      });
  }

  // ---------- render ----------

  function render() {
    root.textContent = "";
    root.appendChild(renderToolbar());
    root.appendChild(renderTable());
    root.appendChild(renderFooter());
    renderStatus();
  }

  function renderToolbar() {
    var rowsInput = el("input", {
      type: "number", min: "1", max: String(MAX_GRID), value: String(state.grid.rows),
      class: "le-grid-input", id: "le-rows",
      onchange: function (event) { resizeGrid(parseInt(event.target.value, 10), state.grid.cols); },
    });
    var colsInput = el("input", {
      type: "number", min: "1", max: String(MAX_GRID), value: String(state.grid.cols),
      class: "le-grid-input", id: "le-cols",
      onchange: function (event) { resizeGrid(state.grid.rows, parseInt(event.target.value, 10)); },
    });
    var panelSelect = el("select", {
      onchange: function (event) { state.default_panel_type = event.target.value; markDirty(); },
    }, ["1P", "2P"].map(function (value) {
      var option = el("option", { value: value, text: value });
      if (state.default_panel_type === value) { option.selected = true; }
      return option;
    }));

    var sourceBits = [];
    sourceBits.push(el("span", {
      class: "le-chip " + (tcuOptions.available ? "le-chip-ok" : "le-chip-down"),
      text: tcuOptions.available ? "TCUs en vivo: " + tcuOptions.keys.length : "TCUs en vivo: no disponible",
      title: tcuOptions.error || "",
    }));
    sourceBits.push(el("span", {
      class: "le-chip " + (inverterOptions.available ? "le-chip-ok" : "le-chip-down"),
      text: inverterOptions.available
        ? "Inversores API: " + inverterOptions.items.length
        : "Inversores API: no disponible",
      title: inverterOptions.error || "",
    }));

    return el("div", { class: "le-toolbar" }, [
      el("label", { text: "Filas: ", for: "le-rows" }, [rowsInput]),
      el("label", { text: "Posiciones por fila: ", for: "le-cols" }, [colsInput]),
      el("label", { text: "Panel por defecto: " }, [panelSelect]),
      el("span", { class: "le-source" }, sourceBits),
    ]);
  }

  function renderTable() {
    var table = el("table", { class: "le-table" });
    var head = el("tr", {}, [el("th", { text: "" })]);
    for (var c = 1; c <= state.grid.cols; c++) {
      head.appendChild(el("th", { text: "P" + c }));
    }
    head.appendChild(el("th", { text: "Inversor", class: "le-inv-col" }));
    table.appendChild(head);

    for (var r = 1; r <= state.grid.rows; r++) {
      table.appendChild(renderRow(r));
    }
    return table;
  }

  function renderRow(row) {
    var tr = el("tr", {}, [el("th", { text: "Fila " + row })]);
    for (var c = 1; c <= state.grid.cols; c++) {
      tr.appendChild(renderCell(row, c));
    }
    tr.appendChild(renderInverterCell(row));
    return tr;
  }

  function renderCell(row, col) {
    var tracker = trackerAt(row, col);
    if (!tracker) {
      return el("td", { class: "le-cell le-cell-empty" }, [
        el("button", {
          type: "button", class: "le-add", text: "＋", title: "Agregar tracker",
          onclick: function () { toggleTracker(row, col); },
        }),
      ]);
    }

    var remove = el("button", {
      type: "button", class: "le-remove", text: "✕", title: "Quitar tracker",
      onclick: function () { toggleTracker(row, col); },
    });

    var tcuControl = renderTcuControl(tracker);

    var panelSelect = el("select", {
      class: "le-panel",
      title: "Tipo de panel",
      onchange: function (event) { tracker.panel_type = event.target.value; markDirty(); },
    }, [
      { value: "", label: "Def. (" + state.default_panel_type + ")" },
      { value: "1P", label: "1P" },
      { value: "2P", label: "2P" },
    ].map(function (item) {
      var option = el("option", { value: item.value, text: item.label });
      if ((tracker.panel_type || "") === item.value) { option.selected = true; }
      return option;
    }));

    return el("td", { class: "le-cell le-cell-active" }, [
      el("div", { class: "le-cell-head" }, [el("span", { text: "Tracker", class: "le-tag" }), remove]),
      el("label", { class: "le-field", text: "TCU " }, [tcuControl]),
      el("label", { class: "le-field", text: "Panel " }, [panelSelect]),
    ]);
  }

  function renderTcuControl(tracker) {
    if (!tcuOptions.available) {
      return el("input", {
        type: "text", value: tracker.tcu_key, placeholder: "clave TCU",
        class: "le-tcu-input", maxlength: "16",
        onchange: function (event) { tracker.tcu_key = event.target.value.trim(); markDirty(); },
      });
    }
    var used = usedTcuKeys(tracker.row, tracker.col);
    var known = tcuOptions.keys.some(function (k) { return k.key === tracker.tcu_key; });
    var select = el("select", {
      class: "le-tcu",
      onchange: function (event) {
        if (event.target.value === "__custom__") {
          var custom = window.prompt("Clave TCU personalizada:", tracker.tcu_key || "");
          if (custom !== null) { tracker.tcu_key = custom.trim(); }
          markDirty();
          render();
          return;
        }
        tracker.tcu_key = event.target.value;
        markDirty();
        render(); // refresca claves deshabilitadas en otras celdas
      },
    });
    select.appendChild(el("option", { value: "", text: "— sin asignar —" }));
    tcuOptions.keys.forEach(function (item) {
      var option = el("option", {
        value: item.key,
        text: item.key + (item.status ? " · " + item.status : ""),
      });
      if (used[item.key]) { option.disabled = true; }
      if (tracker.tcu_key === item.key) { option.selected = true; }
      select.appendChild(option);
    });
    if (tracker.tcu_key && !known) {
      var current = el("option", { value: tracker.tcu_key, text: tracker.tcu_key + " · (manual)" });
      current.selected = true;
      select.appendChild(current);
    }
    select.appendChild(el("option", { value: "__custom__", text: "✎ otra clave…" }));
    return select;
  }

  function renderInverterCell(row) {
    var inverter = inverterAt(row);
    var checkbox = el("input", {
      type: "checkbox", title: "Hay inversor en esta fila",
      onchange: function () { toggleInverter(row); },
    });
    if (inverter) { checkbox.checked = true; }

    var children = [checkbox];
    if (inverter) {
      if (inverterOptions.available) {
        var used = usedInverterIds(row);
        var select = el("select", {
          class: "le-inverter",
          onchange: function (event) {
            var value = event.target.value;
            if (value === "") {
              inverter.upstream_inverter_id = null;
              inverter.name = "";
            } else {
              inverter.upstream_inverter_id = parseInt(value, 10);
              var item = inverterOptions.items.find(function (i) { return String(i.id) === value; });
              inverter.name = item ? item.dev_name : "";
            }
            markDirty();
            render();
          },
        });
        select.appendChild(el("option", { value: "", text: "— sin enlace —" }));
        inverterOptions.items.forEach(function (item) {
          var option = el("option", { value: String(item.id), text: item.id + " — " + item.dev_name });
          if (used[item.id]) { option.disabled = true; }
          if (inverter.upstream_inverter_id === item.id) { option.selected = true; }
          select.appendChild(option);
        });
        if (inverter.upstream_inverter_id !== null &&
            !inverterOptions.items.some(function (i) { return i.id === inverter.upstream_inverter_id; })) {
          var current = el("option", {
            value: String(inverter.upstream_inverter_id),
            text: inverter.upstream_inverter_id + " — (manual)",
          });
          current.selected = true;
          select.appendChild(current);
        }
        children.push(select);
      } else {
        children.push(el("input", {
          type: "number", class: "le-inverter-manual", placeholder: "ID API",
          value: inverter.upstream_inverter_id === null ? "" : String(inverter.upstream_inverter_id),
          onchange: function (event) {
            var value = event.target.value.trim();
            inverter.upstream_inverter_id = value === "" ? null : parseInt(value, 10);
            markDirty();
          },
        }));
      }
    }
    return el("td", { class: "le-cell le-inv-cell" }, children);
  }

  function renderFooter() {
    var button = el("button", {
      type: "button", class: "default le-save", text: "Guardar layout",
      onclick: save,
    });
    return el("div", { class: "le-footer" }, [
      button,
      el("span", { class: "le-status", id: "le-status" }),
      el("ul", { class: "le-errors", id: "le-errors" }),
    ]);
  }

  function renderStatus() {
    var statusNode = document.getElementById("le-status");
    if (statusNode) {
      statusNode.textContent = status.text || "";
      statusNode.className = "le-status le-status-" + (status.kind || "none");
    }
    var errorsNode = document.getElementById("le-errors");
    if (errorsNode) {
      errorsNode.textContent = "";
      errors.forEach(function (message) {
        errorsNode.appendChild(el("li", { text: message }));
      });
    }
  }

  // ---------- arranque ----------

  window.addEventListener("beforeunload", function (event) {
    if (dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  var initialNode = document.getElementById("initial-layout");
  if (initialNode) {
    state = normalizeLayout(JSON.parse(initialNode.textContent));
    render();
  }

  fetch(DATA_URL, { headers: { Accept: "application/json" } })
    .then(function (resp) { return resp.json(); })
    .then(function (data) {
      tcuOptions = data.tcu_options || tcuOptions;
      inverterOptions = data.inverter_options || inverterOptions;
      if (!dirty) { state = normalizeLayout(data.layout); }
      render();
    })
    .catch(function () {
      status = { kind: "warn", text: "No se pudieron cargar las opciones en vivo (TCUs/inversores)." };
      render();
    });
})();
