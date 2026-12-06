/**
 * ARCHIVO: static/js/admin_pago_emp.js
 * ACTUALIZADO: 06/12/2026
 *   - NEW: columna Acciones con iconos Ver / Editar / Borrar (SVG en línea).
 * 15/11/2026
 *   - CAMBIO: fechas en formato dd/mm/yyyy (tabla, PDF e historial) vía fmtFechaES().
 *     Ordenación y filtros siguen usando el ISO original.
 * 24/06/2026
 *   - NEW: Historial de búsquedas persistente (localStorage, máx. 15 entradas)
 *          — mismo patrón que admin_pago_tit.js
 */

'use strict';

/**
 * Fecha ISO → dd/mm/yyyy (texto puro, sin new Date() → sin saltos de zona horaria).
 *   "2026-05-26T05:16:00+02:00" → "26/05/2026"   ·   "0001-..." / vacío → "-"
 */
const fmtFechaES = iso => {
    if (!iso || typeof iso !== 'string' || iso.startsWith('0001')) return '-';
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

/** "2026-05-26" → "26/05" (etiquetas cortas del historial) */
const fmtFechaCorta = iso => fmtFechaES(iso).substring(0, 5);

/* ═══════════════════════ ACCIONES (ver / editar / borrar) ═══════════════════════
 * Rutas centralizadas: si en tu backend la de edición es otra, cámbiala SOLO aquí.
 * Los iconos van como SVG en línea (no dependen de lucide.createIcons(), que es
 * lo que hacía que la columna saliera vacía).
 * ═════════════════════════════════════════════════════════════════════════════ */
const RUTAS_ALB = {
    ver   : id => `/admin/albaranes/view/${id}`,
    // ?volver=… → al guardar o cancelar, la edición regresa a Cobros a Empresas
    editar: id => `/admin/albaranes/edit/${id}?volver=${encodeURIComponent('/admin/pago_emp')}`,
    api   : id => `/api/v1/albaranes/id/${id}`
};

const _svg = paths =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block">${paths}</svg>`;

const ICONOS = {
    ver   : _svg('<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>'),
    editar: _svg('<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>'),
    borrar: _svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>')
};

const STATE = {
    allData: [],
    currentPage: 1,
    pageSize: 25,
    sortKey: 'fecha',
    sortDir: 'desc',
    searchMode: 'campos'
};

/* ═══════════════════════ HISTORIAL ═══════════════════════ */

const HISTORY_KEY = 'pago_emp_search_history';
const HISTORY_MAX = 15;

const SearchHistory = {
    load() {
        try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; }
        catch { return []; }
    },
    save(list) {
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); }
        catch { /* storage lleno */ }
    },
    capture() {
        const form = document.getElementById('searchForm');
        const fd   = form ? new FormData(form) : new FormData();
        return {
            ts         : Date.now(),
            mode       : STATE.searchMode,
            licencia   : fd.get('licencia_ref')  || '',
            empresa    : fd.get('empresa_ref')    || '',
            cobrado    : fd.get('cobrado')        ?? 'false',
            referencia : fd.get('referencia')     || '',
            fecha_desde: fd.get('fecha_desde')    || '',
            fecha_hasta: fd.get('fecha_hasta')    || '',
            palabra    : document.getElementById('palabra')?.value || '',

            // Filtros avanzados
            matricula        : fd.get('matricula')         || '',
            num_factura      : fd.get('num_factura')       || '',
            fecha_cobro_desde: fd.get('fecha_cobro_desde') || '',
            fecha_cobro_hasta: fd.get('fecha_cobro_hasta') || '',
            pagado           : fd.get('pagado')            || '',
            fecha_pago_desde : fd.get('fecha_pago_desde')  || '',
            fecha_pago_hasta : fd.get('fecha_pago_hasta')  || ''
        };
    },
    isBlank(s) {
        if (s.mode === 'palabra') return !s.palabra.trim();
        return !s.licencia && !s.empresa && !s.referencia &&
               !s.fecha_desde && !s.fecha_hasta && s.cobrado === '' &&
               !s.matricula && !s.num_factura &&
               !s.fecha_cobro_desde && !s.fecha_cobro_hasta &&
               !s.pagado && !s.fecha_pago_desde && !s.fecha_pago_hasta;
    },
    _same(a, b) {
        return a.mode === b.mode && a.licencia === b.licencia &&
               a.empresa === b.empresa && a.cobrado === b.cobrado &&
               a.referencia === b.referencia && a.fecha_desde === b.fecha_desde &&
               a.fecha_hasta === b.fecha_hasta && a.palabra === b.palabra &&
               a.matricula === b.matricula && a.num_factura === b.num_factura &&
               a.fecha_cobro_desde === b.fecha_cobro_desde && a.fecha_cobro_hasta === b.fecha_cobro_hasta &&
               a.pagado === b.pagado &&
               a.fecha_pago_desde === b.fecha_pago_desde && a.fecha_pago_hasta === b.fecha_pago_hasta;
    },
    push(snap) {
        if (this.isBlank(snap)) return;
        let list = this.load().filter(e => !this._same(e, snap));
        list.unshift(snap);
        if (list.length > HISTORY_MAX) list = list.slice(0, HISTORY_MAX);
        this.save(list);
        HistoryUI.render();
    },
    clear() { this.save([]); HistoryUI.render(); }
};

function _histLabel(item) {
    const d  = new Date(item.ts);
    const hm = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
    if (item.mode === 'palabra' && item.palabra)
        return `${hm} · BÚSQ: ${item.palabra.toUpperCase().substring(0, 30)}`;
    const parts = [];
    if (item.licencia)           parts.push(`LIC ${item.licencia}`);
    if (item.empresa)            parts.push(item.empresa.substring(0, 20).toUpperCase());
    if (item.cobrado === 'false') parts.push('PENDIENTES');
    if (item.cobrado === 'true')  parts.push('COBRADOS');
    if (item.referencia)         parts.push(`EXP:${item.referencia}`);
    if (item.fecha_desde)        parts.push(`D:${fmtFechaCorta(item.fecha_desde)}`);
    if (item.fecha_hasta)        parts.push(`H:${fmtFechaCorta(item.fecha_hasta)}`);
    if (item.matricula)          parts.push(`MAT:${item.matricula.toUpperCase()}`);
    if (item.num_factura)        parts.push(`FAC:${item.num_factura}`);
    if (item.pagado === 'true')  parts.push('PAGADO A TIT.');
    if (item.pagado === 'false') parts.push('NO PAGADO A TIT.');
    return `${hm} · ${parts.length ? parts.join(' · ') : 'FILTRO: MANUAL'}`;
}

const HistoryUI = {
    render() {
        const sel = document.getElementById('histSelect');
        if (!sel) return;
        const list = SearchHistory.load();
        sel.innerHTML = '';

        const hdr = document.createElement('option');
        hdr.value    = '__hdr__';
        hdr.text     = list.length ? `🕐 BÚSQUEDAS RECIENTES (${list.length})` : '🕐 BÚSQUEDAS RECIENTES';
        hdr.selected = true;
        sel.appendChild(hdr);

        if (!list.length) {
            const emp = document.createElement('option');
            emp.value = '__empty__'; emp.text = '  — Sin búsquedas guardadas —'; emp.disabled = true;
            sel.appendChild(emp);
            return;
        }

        list.forEach((item, i) => {
            const opt = document.createElement('option');
            opt.value = String(i); opt.text = _histLabel(item);
            sel.appendChild(opt);
        });

        const sep = document.createElement('option');
        sep.value = '__sep__'; sep.text = '─────────────────────────────'; sep.disabled = true;
        sel.appendChild(sep);

        const clr = document.createElement('option');
        clr.value = '__clear__'; clr.text = '🗑  Borrar historial';
        sel.appendChild(clr);
    },

    onSelectChange(sel) {
        const val = sel.value;
        if (!val || val === '__hdr__' || val === '__empty__' || val === '__sep__') return;
        if (val === '__clear__') { SearchHistory.clear(); sel.selectedIndex = 0; return; }

        const snap = SearchHistory.load()[parseInt(val, 10)];
        if (!snap) { sel.selectedIndex = 0; return; }

        UI_EMP.setSearchModeManual(snap.mode);

        // Restaurar campos de formulario
        const form = document.getElementById('searchForm');
        const setField = (name, v) => {
            const el = form?.querySelector(`[name="${name}"]`);
            if (el) el.value = v;
        };
        setField('licencia_ref',  snap.licencia);
        setField('empresa_ref',   snap.empresa);
        setField('cobrado',       snap.cobrado);
        setField('referencia',    snap.referencia);
        setField('fecha_desde',   snap.fecha_desde);
        setField('fecha_hasta',   snap.fecha_hasta);
        const pal = document.getElementById('palabra');
        if (pal) pal.value = snap.palabra;

        // Filtros avanzados
        setField('matricula',         snap.matricula);
        setField('num_factura',       snap.num_factura);
        setField('fecha_cobro_desde', snap.fecha_cobro_desde);
        setField('fecha_cobro_hasta', snap.fecha_cobro_hasta);
        setField('pagado',            snap.pagado);
        setField('fecha_pago_desde',  snap.fecha_pago_desde);
        setField('fecha_pago_hasta',  snap.fecha_pago_hasta);

        sel.selectedIndex = 0;
        window.handleSearch(); // sin event → no guarda en historial
    }
};

window.SearchHistory = SearchHistory;
window.HistoryUI     = HistoryUI;

/* ═══════════════════════ UI EMP ═══════════════════════ */

const UI_EMP = {
    formatDate(iso) {
        return fmtFechaES(iso);
    },
    boolIcon(val) {
        return (val === true || val === 1 || val === '1')
            ? '<span class="text-green-500 font-black text-base">✅</span>'
            : '<span class="text-red-400 font-black text-base">✗</span>';
    },
    alertMessage(message, type = 'info') {
        const s = document.getElementById('statusMessage');
        if (!s) return;
        s.textContent = message;
        const cls = type === 'success' ? 'border-green-500 text-green-600'
                  : type === 'error'   ? 'border-red-500 text-red-600'
                                       : 'border-blue-400 text-blue-600';
        s.className = `fixed bottom-5 right-5 z-[2000] p-4 rounded-xl shadow-2xl border-2 bg-white font-black text-xs uppercase tracking-widest ${cls}`;
        s.classList.remove('hidden');
        setTimeout(() => s.classList.add('hidden'), 4000);
    },
    setSearchModeManual(mode) {
        STATE.searchMode = mode;
        const btnC = document.getElementById('btn-mode-campos');
        const btnP = document.getElementById('btn-mode-palabra');
        const secC = document.getElementById('camposSection');
        const secP = document.getElementById('palabraSection');
        const ON  = 'px-5 py-2 rounded-lg bg-primary-link text-white font-black text-[10px] uppercase shadow-lg flex items-center gap-2';
        const OFF = 'px-5 py-2 rounded-lg bg-slate-50 text-slate-400 font-black text-[10px] border border-slate-200 uppercase flex items-center gap-2 hover:bg-white transition-all';
        if (mode === 'campos') {
            if (btnC) btnC.className = ON;
            if (btnP) btnP.className = OFF;
            secC?.classList.remove('hidden');
            secP?.classList.add('hidden');
        } else {
            if (btnP) btnP.className = ON;
            if (btnC) btnC.className = OFF;
            secC?.classList.add('hidden');
            secP?.classList.remove('hidden');
            document.getElementById('palabra')?.focus();
        }
    },
    updateSelectionUI() {
        const all     = Array.from(document.querySelectorAll('.cb-seleccion:not(:disabled)'));
        const checked = all.filter(cb => cb.checked);
        const counter = document.getElementById('selectedCount');
        const cbAll   = document.getElementById('cb-select-all');
        if (checked.length > 0) {
            counter.textContent = `${checked.length} seleccionado${checked.length > 1 ? 's' : ''}`;
            counter.classList.remove('hidden');
        } else {
            counter.classList.add('hidden');
        }
        if (cbAll) {
            cbAll.checked       = all.length > 0 && checked.length === all.length;
            cbAll.indeterminate = checked.length > 0 && checked.length < all.length;
        }
    }
};

window.UI_EMP = UI_EMP;

window.handleSelectAll = (masterCb, event) => {
    if (event) event.stopPropagation();
    document.querySelectorAll('.cb-seleccion:not(:disabled)').forEach(cb => { cb.checked = masterCb.checked; });
    UI_EMP.updateSelectionUI();
};

/* ═══════════════════════ FILTROS AVANZADOS POR URL ═══════════════════════
 * Llegan desde /admin/pago_emp/busqueda_avanzada como query params y se
 * vuelcan aquí en el formulario antes de la primera búsqueda automática.
 * ═══════════════════════════════════════════════════════════════════════ */

function applyURLParamsToUI() {
    const qs = new URLSearchParams(window.location.search);
    if ([...qs.keys()].length === 0) return false;

    if (window.UI_EMP) UI_EMP.setSearchModeManual('campos');

    const form = document.getElementById('searchForm');
    const setField = (name, v) => {
        const el = form?.querySelector(`[name="${name}"]`);
        if (el) el.value = v;
    };

    if (qs.has('licencia')) setField('licencia_ref', qs.get('licencia'));
    if (qs.has('empresa'))  setField('empresa_ref',  qs.get('empresa'));

    const camposDirectos = [
        'referencia', 'fecha_desde', 'fecha_hasta', 'cobrado',
        'matricula', 'num_factura', 'fecha_cobro_desde', 'fecha_cobro_hasta',
        'pagado', 'fecha_pago_desde', 'fecha_pago_hasta'
    ];
    camposDirectos.forEach(name => { if (qs.has(name)) setField(name, qs.get(name)); });

    // Limpiamos la URL para que un refresco no repita la búsqueda por sorpresa.
    window.history.replaceState({}, '', window.location.pathname);
    return true;
}

/* ═══════════════════════ SEARCH ═══════════════════════ */

window.handleSearch = async (e, opciones = {}) => {
    if (e) e.preventDefault();
    const { forzarHistorial = false } = opciones;

    const tbody       = document.getElementById('albaranResults');
    const tableFooter = document.getElementById('tableFooter');
    const cbAll       = document.getElementById('cb-select-all');

    tbody.innerHTML = '<tr><td colspan="14" class="p-10 text-center italic text-slate-400 animate-pulse">Sincronizando cobros...</td></tr>';
    tableFooter?.classList.add('hidden');
    if (cbAll) { cbAll.checked = false; cbAll.indeterminate = false; }
    document.getElementById('selectedCount')?.classList.add('hidden');

    const form       = document.getElementById('searchForm');
    const formData   = new FormData(form);
    const cobradoVal = formData.get('cobrado');

    const searchParams = {
        mode    : STATE.searchMode,
        licencia: formData.get('licencia_ref') || '',
        empresa : formData.get('empresa_ref')  || '',
        ref     : formData.get('referencia')   || '',
        desde   : formData.get('fecha_desde')  || '',
        hasta   : formData.get('fecha_hasta')  || '',
        palabra : document.getElementById('palabra')?.value || '',
        enviado : true,

        // Filtros avanzados (los resuelve SearchEngine.applyFilters en search.js)
        matricula        : formData.get('matricula')         || '',
        num_factura      : formData.get('num_factura')       || '',
        fecha_cobro_desde: formData.get('fecha_cobro_desde') || '',
        fecha_cobro_hasta: formData.get('fecha_cobro_hasta') || '',
        pagado           : formData.get('pagado')            || '',
        fecha_pago_desde : formData.get('fecha_pago_desde')  || '',
        fecha_pago_hasta : formData.get('fecha_pago_hasta')  || ''
    };

    try {
        const token = localStorage.getItem('token');
        const res   = await fetch('/api/v1/albaranes/search?enviado=true', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const json    = await res.json();
        const rawData = Array.isArray(json.data) ? json.data : (Array.isArray(json) ? json : []);

        let filtered = SearchEngine.applyFilters(rawData, searchParams);

        if (cobradoVal !== '') {
            const want = cobradoVal === 'true';
            filtered = filtered.filter(alb => {
                const esCobrado = alb.cobrado === true || alb.cobrado === 1 || alb.cobrado === '1';
                return want ? esCobrado : !esCobrado;
            });
        }

        STATE.allData     = filtered;
        STATE.currentPage = 1;
        renderTable();
        if (window.refreshAdvancedFiltersBannerEmp) window.refreshAdvancedFiltersBannerEmp();
    } catch {
        UI_EMP.alertMessage('Error de conexión', 'error');
    }

    // Guardar en historial si lo disparó el usuario, o si venía de la
    // búsqueda avanzada (forzarHistorial=true desde applyURLParamsToUI)
    if (e instanceof Event || forzarHistorial) SearchHistory.push(SearchHistory.capture());
};

/* ═══════════════════════ RENDER ═══════════════════════ */

function renderTable() {
    const tbody       = document.getElementById('albaranResults');
    const tableFooter = document.getElementById('tableFooter');
    if (!tbody) return;
    tbody.innerHTML = '';

    const cbAll = document.getElementById('cb-select-all');
    if (cbAll) { cbAll.checked = false; cbAll.indeterminate = false; }
    document.getElementById('selectedCount')?.classList.add('hidden');

    const start    = (STATE.currentPage - 1) * STATE.pageSize;
    const pageData = STATE.allData.slice(start, start + STATE.pageSize);

    if (!pageData.length) {
        tbody.innerHTML = '<tr><td colspan="14" class="p-20 text-center font-black text-slate-300 uppercase tracking-widest">Sin registros encontrados</td></tr>';
        tableFooter?.classList.add('hidden');
        updatePaginationUI();
        return;
    }

    let suma = 0;

    pageData.forEach(alb => {
        const imp     = parseFloat(alb.importe_total || 0);
        suma         += imp;
        const isCob   = alb.cobrado === true || alb.cobrado === 1 || alb.cobrado === '1';
        const isPag   = alb.pagado  === true || alb.pagado  === 1 || alb.pagado  === '1';
        const isEnv   = alb.enviado === true || alb.enviado === 1 || alb.enviado === '1';

        const tr = document.createElement('tr');
        tr.className = 'hover:bg-orange-50/30 transition-colors border-b border-slate-50 group';
        tr.innerHTML = `
            <td class="p-3 text-center">
                <input type="checkbox" value="${alb.id}" data-licencia="${alb.licencia_ref}"
                    class="cb-seleccion h-4 w-4 rounded border-slate-300 cursor-pointer accent-orange-500"
                    ${isCob ? 'disabled checked' : ''}
                    onchange="UI_EMP.updateSelectionUI()">
            </td>
            <td class="p-3 text-slate-400 font-mono text-[11px]">#${alb.id}</td>
            <td class="p-3 font-black text-slate-800 text-[11px]">${alb.numero_albaran}</td>
            <td class="p-3 font-bold text-blue-600 uppercase text-[11px]">${SearchEngine.getLicenciaNumero(alb)}</td>
            <td class="p-3 font-medium text-slate-500 text-[11px]">${UI_EMP.formatDate(alb.fecha)}</td>
            <td class="p-3 font-bold text-slate-700 uppercase truncate text-[11px]">${SearchEngine.getEmpresaNombre(alb)}</td>
            <td class="p-3 font-bold text-slate-500 uppercase text-[11px] truncate">${alb.referencia || '-'}</td>
            <td class="p-3 font-bold text-slate-500 text-[11px] truncate">${alb.num_factura || '-'}</td>
            <td class="p-3 text-right font-black text-primary-link text-sm bg-orange-50/20">€${imp.toFixed(2)}</td>
            <td class="p-3 text-center">${UI_EMP.boolIcon(isEnv)}</td>
            <td class="p-3 text-center">${UI_EMP.boolIcon(isCob)}</td>
            <td class="p-3 text-center">${UI_EMP.boolIcon(isPag)}</td>
            <td class="p-3 text-slate-500 text-[10px] truncate" title="${alb.observaciones || ''}">${alb.observaciones || '-'}</td>
            <td class="p-3 text-center !overflow-visible sticky right-0 z-10 bg-white group-hover:bg-orange-50 shadow-[-6px_0_8px_-6px_rgba(0,0,0,0.15)]">
                <div class="flex items-center justify-center gap-3">
                    <button type="button" onclick="window.location.href='${RUTAS_ALB.ver(alb.id)}'"
                        class="text-blue-600 hover:text-primary-link transition active:scale-90" title="Ver albarán">
                        ${ICONOS.ver}
                    </button>
                    <button type="button" onclick="window.location.href='${RUTAS_ALB.editar(alb.id)}'"
                        class="text-blue-600 hover:text-primary-link transition active:scale-90" title="Editar albarán">
                        ${ICONOS.editar}
                    </button>
                    <button type="button" onclick="handleDeleteAlbaran(${alb.id}, '${String(alb.numero_albaran || '').replace(/'/g, '')}')"
                        class="text-slate-400 hover:text-red-600 transition active:scale-90" title="Borrar albarán">
                        ${ICONOS.borrar}
                    </button>
                </div>
            </td>`;
        tbody.appendChild(tr);
    });

    const elTotal = document.getElementById('totalImporte');
    if (elTotal) elTotal.textContent = `€${suma.toLocaleString('es-ES', { minimumFractionDigits: 2 })}`;
    tableFooter?.classList.remove('hidden');
    updatePaginationUI();
    if (window.lucide) lucide.createIcons();
}

/* ═══════════════════════ BULK PAY ═══════════════════════ */

window.handleBulkPay = async () => {
    const boxes = Array.from(document.querySelectorAll('.cb-seleccion:checked:not(:disabled)'));
    if (!boxes.length) return UI_EMP.alertMessage('Selecciona al menos un registro pendiente', 'error');
    if (!confirm(`¿Confirmas marcar como COBRADOS ${boxes.length} albarán(es)?`)) return;

    UI_EMP.alertMessage(`Procesando ${boxes.length} cobro(s)...`, 'info');
    const token    = localStorage.getItem('token');
    const fechaHoy = new Date().toISOString().substring(0, 10);
    let errores = 0;

    for (const cb of boxes) {
        try {
            const res = await fetch(`/api/v1/albaranes/id/${cb.value}`, {
                method : 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body   : JSON.stringify({ cobrado: true, fecha_cobro: fechaHoy, licencia_ref: parseInt(cb.dataset.licencia) || 0 })
            });
            if (!res.ok) errores++;
        } catch { errores++; }
    }

    UI_EMP.alertMessage(
        errores === 0 ? `✅ ${boxes.length} albarán(es) marcado(s) como cobrados` : `⚠️ Completado con ${errores} error(es)`,
        errores === 0 ? 'success' : 'error'
    );
    window.handleSearch();
};

/* ═══════════════════════ BORRAR ═══════════════════════ */

window.handleDeleteAlbaran = async (id, numero = '') => {
    if (!confirm(`¿Seguro que quieres BORRAR el albarán ${numero ? numero + ' ' : ''}(#${id})?\nEsta acción no se puede deshacer.`)) return;

    try {
        const token = localStorage.getItem('token');
        const res = await fetch(RUTAS_ALB.api(id), {
            method : 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        UI_EMP.alertMessage(`🗑 Albarán #${id} eliminado`, 'success');
        window.handleSearch();
    } catch (err) {
        console.error('[BORRAR] Error eliminando albarán:', err);
        UI_EMP.alertMessage('No se pudo borrar el albarán', 'error');
    }
};

/* ═══════════════════════ SORT / PAGINACIÓN ═══════════════════════ */

window.handleSort = (key, type) => {
    STATE.sortDir = (STATE.sortKey === key && STATE.sortDir === 'asc') ? 'desc' : 'asc';
    STATE.sortKey = key;
    STATE.allData.sort((a, b) => {
        let vA = a[key] || '', vB = b[key] || '';
        if (type === 'number') { vA = parseFloat(vA) || 0; vB = parseFloat(vB) || 0; }
        if (type === 'date')   { vA = new Date(vA).getTime(); vB = new Date(vB).getTime(); }
        return STATE.sortDir === 'asc' ? (vA < vB ? -1 : 1) : (vA < vB ? 1 : -1);
    });
    renderTable();
};

function updatePaginationUI() {
    const total      = STATE.allData.length;
    const totalPages = Math.ceil(total / STATE.pageSize) || 1;
    const elRes = document.getElementById('resultsCount');
    const elPag = document.getElementById('pageInfo');
    if (elRes) elRes.textContent = total;
    if (elPag) elPag.textContent = `Página ${STATE.currentPage} / ${totalPages}`;
    document.getElementById('prevPageBtn').disabled = STATE.currentPage === 1;
    document.getElementById('nextPageBtn').disabled = STATE.currentPage >= totalPages;
    if (window.lucide) lucide.createIcons();
}

/* ═══════════════════════ EXPORT / MISC ═══════════════════════ */

/**
 * PDF generado aquí mismo con jsPDF + autoTable (cargados en el <head>).
 * Antes delegaba en Oficina.generarPDF(), que no funcionaba en esta página.
 * STATE.allData ya contiene los registros filtrados (ver handleSearch).
 */
window.handleGeneratePDF = () => {
    const datos = STATE.allData;
    if (!datos.length) return UI_EMP.alertMessage('No hay datos para imprimir', 'error');

    const JsPDF = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
    if (!JsPDF) {
        console.error('[PDF] jsPDF no está cargado');
        return UI_EMP.alertMessage('Error: librería jsPDF no cargada', 'error');
    }

    try {
        const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        if (typeof doc.autoTable !== 'function') {
            console.error('[PDF] jspdf-autotable no está cargado');
            return UI_EMP.alertMessage('Error: plugin autoTable no cargado', 'error');
        }

        const asBool = v => v === true || v === 1 || v === '1';
        const fmtEUR = n => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' EUR';
        const siNo   = v => asBool(v) ? 'SÍ' : 'NO';

        // Cabecera con filtros activos
        const form = document.getElementById('searchForm');
        const fld  = name => form?.querySelector(`[name="${name}"]`);
        const txt  = name => { const el = fld(name); return el?.selectedOptions?.[0]?.text || el?.value || ''; };

        const cobradoVal = fld('cobrado')?.value ?? '';
        const estado = cobradoVal === 'false' ? 'Pendientes de cobro'
                     : cobradoVal === 'true'  ? 'Ya cobrados' : 'Todos';
        const filtros = [`Estado: ${estado}`];
        if (fld('licencia_ref')?.value) filtros.push(`Licencia: ${txt('licencia_ref')}`);
        if (fld('empresa_ref')?.value)  filtros.push(`Empresa: ${txt('empresa_ref')}`);
        if (fld('fecha_desde')?.value)  filtros.push(`Desde: ${fmtFechaES(fld('fecha_desde').value)}`);
        if (fld('fecha_hasta')?.value)  filtros.push(`Hasta: ${fmtFechaES(fld('fecha_hasta').value)}`);

        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text('Cobros a Empresas', 14, 14);
        doc.setFontSize(8);
        doc.setFont('helvetica', 'normal');
        doc.text(filtros.join('   ·   '), 14, 20);
        doc.text(`Generado: ${new Date().toLocaleString('es-ES')}   ·   Registros: ${datos.length}`, 14, 25);

        // Cuerpo
        let total = 0;
        const body = datos.map(alb => {
            const imp = parseFloat(alb.importe_total || 0) || 0;
            total += imp;
            return [
                alb.id,
                alb.numero_albaran || '-',
                SearchEngine.getLicenciaNumero(alb) || '-',
                UI_EMP.formatDate(alb.fecha),
                SearchEngine.getEmpresaNombre(alb) || '-',
                alb.referencia || '-',
                alb.num_factura || '-',
                fmtEUR(imp),
                siNo(alb.cobrado),
                siNo(alb.pagado),
                alb.observaciones || ''
            ];
        });

        doc.autoTable({
            startY: 29,
            head: [['Nº', 'Albarán', 'Licencia', 'Fecha', 'Empresa', 'Exp', 'Factura', 'Importe', 'Cob', 'Pag', 'Observaciones']],
            body,
            foot: [[{ content: 'TOTAL', colSpan: 7, styles: { halign: 'right' } }, fmtEUR(total), '', '', '']],
            showFoot: 'lastPage',
            theme: 'grid',
            styles: { fontSize: 7, cellPadding: 1.5, overflow: 'linebreak' },
            headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
            footStyles: { fillColor: [255, 140, 0], textColor: 255, fontStyle: 'bold' },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            columnStyles: {
                0: { cellWidth: 12 },
                3: { cellWidth: 20 },
                7: { halign: 'right', cellWidth: 26 },
                8: { halign: 'center', cellWidth: 11 },
                9: { halign: 'center', cellWidth: 11 },
                10: { cellWidth: 55 }
            },
            didDrawPage: () => {
                const h = doc.internal.pageSize.getHeight();
                const w = doc.internal.pageSize.getWidth();
                doc.setFontSize(7);
                doc.text(`Página ${doc.internal.getNumberOfPages()}`, w - 14, h - 6, { align: 'right' });
            }
        });

        const hoy = new Date().toISOString().substring(0, 10);
        doc.save(`Cobros_Empresas_${hoy}.pdf`);
    } catch (err) {
        console.error('[PDF] Error generando PDF:', err);
        UI_EMP.alertMessage('Error al generar el PDF (ver consola)', 'error');
    }
};
window.handleGenerateXLSX = () => { if (!STATE.allData.length) return alert('No hay datos'); Oficina.generarExcel('Cobros_Empresas', STATE.allData); };

window.handleClearAllFilters = () => {
    document.getElementById('searchForm')?.reset();
    const pal = document.getElementById('palabra');
    if (pal) pal.value = '';
    window.handleSearch();
};

window.handleLogout = () => { localStorage.removeItem('token'); window.location.href = '/login'; };

document.addEventListener('DOMContentLoaded', async () => {
    HistoryUI.render();
    if (window.SearchEngine) await SearchEngine.initCatalog(true);
    const vieneDeURL = applyURLParamsToUI();
    document.getElementById('recordsPerPage').onchange = e => { STATE.pageSize = parseInt(e.target.value); STATE.currentPage = 1; renderTable(); };
    document.getElementById('prevPageBtn').onclick = () => { if (STATE.currentPage > 1) { STATE.currentPage--; renderTable(); } };
    document.getElementById('nextPageBtn').onclick = () => { if (STATE.currentPage < Math.ceil(STATE.allData.length / STATE.pageSize)) { STATE.currentPage++; renderTable(); } };
    window.handleSearch(null, { forzarHistorial: vieneDeURL });
});