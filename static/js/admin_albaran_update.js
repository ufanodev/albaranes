/**
 * ARCHIVO: static/js/admin_albaran_update.js
 * DESCRIPCIÓN: Edición total de albaranes para Administrador.
 * ACTUALIZADO: 06/12/2026 (b)
 *   - FIX REDIRECCIÓN: al guardar o cancelar se vuelve a la página de origen
 *     (?volver=/admin/pago_emp, o la página anterior si es del admin). Antes
 *     siempre iba a /admin/albaranes. Respaldo: /admin/ (Listado Principal).
 * 06/12/2026
 *   - SERVICIO CERRADO: el check se pinta SOLO con lo que hay en BD
 *     (finalizado === true/1). Nunca marcado por defecto.
 *   - ADD: fecha_finalizado (se activa al marcar Servicio Cerrado, como cobro/pago).
 *   18/11/2026
 *   - FIX HORAS: las horas se envían TAL CUAL (HH:mm). Se elimina la suma del
 *     offset de Madrid: desde el 18/11/2026 el backend guarda la hora literal y
 *     esa suma desplazaba +1h/+2h en cada edición.
 *   - Espera Total (HH:MM) -> tiempo_espera (como en el panel del taxista).
 *     hora_total ya no se envía: lo rellena el servidor a partir de tiempo_espera.
 *   17/11/2026 (b)
 *   - FIX: 'adjuntos' se envía como booleano (antes llegaba "on" o no llegaba).
 *   - ADD: adjuntos_ref (referencia de adjuntos).
 *   17/11/2026
 *   - FIX: el desfase horario ya no es fijo (+2h). Se calcula el offset real de
 *          Europe/Madrid para la fecha del albarán (+1h invierno / +2h verano).
 *   12/11/2026
 *   - FIX: km_nacionales y km_internacionales se normalizan como número.
 *   - FIX: campos numéricos vacíos no se envían (el backend conserva el valor actual).
 *   04/06/2026
 *   - FIX: empresa_ref se fuerza desde el select id='empresa'.
 *   - FIX: fecha se fuerza desde el input directamente.
 *   - FIX: nombre_pasajero se envía como 'nombre_pasajero'.
 *   - FIX: Campo 'enviado' siempre = true en cada actualización admin.
 *   - FIX: espera_ini y espera_fin son HH:mm (pasan por addTwoHours).
 *   - FIX: hora_total es entero (minutos totales de espera, tecleado por admin).
 *   - ADD: toggleFecha y syncFechasFacturacion para cobrado/pagado con fecha inline.
 */

/* ═══════════════ VOLVER A LA PÁGINA DE ORIGEN ═══════════════
 * Prioridad: 1) ?volver=/admin/...   2) página anterior (mismo sitio, /admin)
 *            3) /admin/ (Listado Principal)
 * Solo se aceptan rutas internas /admin/... (nada de "//otro-dominio").
 * ═══════════════════════════════════════════════════════════ */
const RUTA_VOLVER_DEFECTO = '/admin/';

function _rutaAdminSegura(ruta) {
    return typeof ruta === 'string' && ruta.startsWith('/admin') && !ruta.startsWith('//')
        && !/\/(edit|update)\//.test(ruta);   // nunca volver a otra pantalla de edición
}

function getRutaVolver() {
    const qs = new URLSearchParams(window.location.search).get('volver');
    if (_rutaAdminSegura(qs)) return qs;

    try {
        if (document.referrer) {
            const ref = new URL(document.referrer);
            const ruta = ref.pathname + ref.search;
            if (ref.origin === window.location.origin && _rutaAdminSegura(ruta)) return ruta;
        }
    } catch { /* referrer no válido */ }

    return RUTA_VOLVER_DEFECTO;
}

const RUTA_VOLVER = getRutaVolver();
window.volverAtras = () => { window.location.href = RUTA_VOLVER; };

document.addEventListener('DOMContentLoaded', async () => {
    const urlParts = window.location.pathname.split('/').filter(p => p !== "");
    const albaranId = urlParts[urlParts.length - 1];

    if (!albaranId || isNaN(albaranId)) {
        showStatus("ID de albarán no válido en la URL", "error");
        return;
    }

    console.group(`🚀 [ADMIN-UPDATE] Inicializando Edición - ID: ${albaranId}`);

    try {
        console.log("⏳ 1. Cargando diccionarios maestros...");
        await Promise.all([
            loadSelectData('/api/v1/licencias', 'licencia_ref', 'licencia'),
            loadSelectData('/api/v1/empresas', 'empresa', 'nombre'),
        ]);

        const response = await fetch(`/api/v1/albaranes/id/${albaranId}`, {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });

        if (!response.ok) throw new Error(`Error ${response.status}: No se pudo obtener el registro.`);

        const result = await response.json();
        const data = result.data;

        if (window.AlbaranLoader) {
            window.AlbaranLoader.populateForm(data);
        } else {
            console.warn("⚠️ AlbaranLoader no encontrado, usando fallback local.");
            fallbackPopulate(data);
        }

        lockLicenseField(data);

        // Servicio cerrado: se pinta SOLO con lo que diga la BD (nunca por defecto)
        const finEl = document.getElementById('finalizado');
        if (finEl) finEl.checked = data.finalizado === true || data.finalizado === 1;
        const fFinEl = document.getElementById('fecha_finalizado');
        if (fFinEl) fFinEl.value = data.fecha_finalizado ? String(data.fecha_finalizado).substring(0, 10) : '';

        syncFechasFacturacion();

        if (document.getElementById('header_num')) {
            document.getElementById('header_num').textContent = `#${data.numero_albaran}`;
        }
        console.log("✅ 2. Formulario poblado correctamente.");

    } catch (err) {
        console.error("❌ [CRITICAL-ERROR]:", err.message);
        showStatus("Error al cargar datos: " + err.message, "error");
    }
    console.groupEnd();

    initCalculosKms();
    if (window.lucide) lucide.createIcons();
});

function lockLicenseField(data) {
    const selectLic = document.getElementById('licencia_ref');
    if (selectLic) {
        selectLic.value = data.licencia_ref;
        selectLic.disabled = true;
        selectLic.classList.add('bg-gray-100', 'cursor-not-allowed', 'border-orange-300');

        if (!document.getElementById('lic-lock-msg')) {
            const msg = document.createElement('div');
            msg.id = 'lic-lock-msg';
            msg.className = 'text-[10px] text-orange-600 font-bold uppercase mt-1';
            msg.innerHTML = '🔒 Propiedad vinculada (No editable)';
            selectLic.parentNode.appendChild(msg);
        }
    }
}

async function loadSelectData(url, elementId, textField, useTextAsValue = false) {
    const select = document.getElementById(elementId);
    if (!select) return;
    try {
        const response = await fetch(url, {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });
        const json = await response.json();
        const list = json.data || json;

        if (Array.isArray(list)) {
            const options = list.map(item => {
                const val = useTextAsValue ? item[textField] : item.id;
                return `<option value="${val}">${String(item[textField]).toUpperCase()}</option>`;
            }).join('');
            const firstOption = select.options[0] ? select.options[0].outerHTML : '<option value="">Seleccione...</option>';
            select.innerHTML = firstOption + options;
        }
    } catch (e) { console.warn(`⚠️ No se cargó selector: ${elementId}`); }
}

function fallbackPopulate(data) {
    const form = document.getElementById('albaranForm');
    if (!form) return;
    if (data.cliente !== undefined && data.nombre_pasajero === undefined) {
        data.nombre_pasajero = data.cliente;
    }
    Object.keys(data).forEach(key => {
        const el = form.querySelector(`[name="${key}"]`) || document.getElementById(key);
        if (el) {
            if (el.type === 'checkbox') el.checked = !!data[key];
            else if (el.type === 'date') el.value = data[key] ? data[key].substring(0, 10) : '';
            else el.value = data[key] || '';
        }
    });
    const empresaSelect = document.getElementById('empresa');
    if (empresaSelect && data.empresa_ref) empresaSelect.value = data.empresa_ref;
}

// MANEJO DEL ENVÍO (PUT)
document.getElementById('albaranForm').onsubmit = async (e) => {
    e.preventDefault();
    const albaranId = document.getElementById('albaran_id').value;

    if (!albaranId) {
        showStatus("Error: ID de albarán no encontrado", "error");
        return;
    }

    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    // Fecha: forzar desde input
    const fechaEl = document.getElementById('fecha');
    if (fechaEl && fechaEl.value) payload.fecha = fechaEl.value;

    // Empresa: forzar desde select
    const empresaEl = document.getElementById('empresa');
    if (empresaEl && empresaEl.value) payload.empresa_ref = empresaEl.value;

    // Horas HH:mm: se envían tal cual (el backend guarda la hora literal).
    // Vacías: se envían "" para que el campo quede vacío en la BD.
    const times = ['hora_ini', 'hora_fin', 'espera_ini', 'espera_fin', 'tiempo_espera'];
    times.forEach(t => {
        const el = document.getElementById(t);
        if (el) payload[t] = el.value || "";
    });

    // Normalizar Checkboxes
    const bools = ['urbano', 'diurno', 'noct_fest', 'remolque', 'cobrado', 'pagado', 'finalizado', 'adjuntos'];
    bools.forEach(name => {
        const el = e.target.querySelector(`[name="${name}"]`);
        payload[name] = el ? el.checked : false;
    });

    // Normalizar Números decimales
    const nums = ['empresa_ref', 'num_plazas', 'km_ini', 'km_fin', 'km_totales',
                  'km_nacionales', 'km_internacionales',
                  'importe_suplidos', 'importe_total'];
    nums.forEach(f => {
        if (payload[f] === undefined) return;               // no está en el form: no tocar
        const raw = String(payload[f]).trim().replace(',', '.');
        if (raw === '') { delete payload[f]; return; }      // vacío: el backend conserva el valor
        payload[f] = parseFloat(raw) || 0;
    });

    // Fechas cobro/pago: solo si el check está activo y hay valor, si no null
    const fechaCobro = document.getElementById('fecha_cobro');
    const fechaPago  = document.getElementById('fecha_pago');
    payload.fecha_cobro = (document.getElementById('cobrado')?.checked && fechaCobro?.value)
        ? fechaCobro.value : null;
    payload.fecha_pago  = (document.getElementById('pagado')?.checked && fechaPago?.value)
        ? fechaPago.value : null;
    const fechaFin = document.getElementById('fecha_finalizado');
    payload.fecha_finalizado = (document.getElementById('finalizado')?.checked && fechaFin?.value)
        ? fechaFin.value : null;

    // Referencia de adjuntos: texto libre (vacío = sin referencia)
    payload.adjuntos_ref = (document.getElementById('adjuntos_ref')?.value || '').trim();

    // Admin siempre marca como enviado
    payload.enviado = true;

    // Limpiar campos que no deben enviarse
    delete payload.id;
    delete payload.licencia_ref;
    delete payload.numero_albaran;

    console.log("📤 [ADMIN-UPDATE] Payload enviado:", JSON.stringify(payload, null, 2));

    try {
        const res = await fetch(`/api/v1/albaranes/${albaranId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token')}`
            },
            body: JSON.stringify(payload)
        });

        const result = await res.json();
        if (res.ok) {
            showStatus("✅ ACTUALIZADO CORRECTAMENTE", "success");
            setTimeout(() => window.volverAtras(), 1500);
        } else {
            throw new Error(result.error || "Error al actualizar");
        }
    } catch (err) {
        console.error("❌ [UPDATE-ERROR]:", err.message);
        showStatus(err.message, "error");
    }
};

function initCalculosKms() {
    const v1 = document.querySelector('[name="km_ini"]');
    const v2 = document.querySelector('[name="km_fin"]');
    const tot = document.querySelector('[name="km_totales"]');
    const calcular = () => {
        if (v1 && v2 && tot) {
            const val1 = parseFloat(v1.value) || 0;
            const val2 = parseFloat(v2.value) || 0;
            if (val2 > 0) tot.value = Math.max(0, val2 - val1).toFixed(2);
        }
    };
    v1?.addEventListener('input', calcular);
    v2?.addEventListener('input', calcular);
}

/**
 * Activa/desactiva el input de fecha según el estado del checkbox.
 * Si se desmarca, limpia el valor.
 */
function toggleFecha(checkId, dateId) {
    const check = document.getElementById(checkId);
    const dateEl = document.getElementById(dateId);
    if (!check || !dateEl) return;
    if (check.checked) {
        dateEl.disabled = false;
        if (!dateEl.value) {
            const hoy = new Date();
            const offset = hoy.getTimezoneOffset() * 60000;
            dateEl.value = new Date(hoy - offset).toISOString().split('T')[0];
        }
    } else {
        dateEl.disabled = true;
        dateEl.value = '';
    }
}

/**
 * Sincroniza el estado inicial de las fechas al cargar el formulario.
 * Se llama tras populateForm para reflejar los datos del backend.
 */
function syncFechasFacturacion() {
    toggleFecha('cobrado', 'fecha_cobro');
    toggleFecha('pagado',  'fecha_pago');
    toggleFecha('finalizado', 'fecha_finalizado');
}

function showStatus(msg, type) {
    const el = document.getElementById('statusMessage');
    if (!el) return;
    el.textContent = msg;
    el.className = `mt-8 p-5 rounded-2xl text-center font-black border-2 uppercase text-xs block ${
        type === 'success' ? 'bg-green-100 text-green-700 border-green-500' : 'bg-red-100 text-red-700 border-red-500'
    }`;
    el.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}