/**
 * ARCHIVO: static/js/admin_albaran_nuevo.js
 * DESCRIPCIÓN: Lógica de inserción administrativa rápida con soporte para facturación.
 * ACTUALIZADO: 06/12/2026
 *   - SERVICIO CERRADO: el check sale SIN marcar (antes venía 'checked' en el HTML).
 *   - ADD: fecha_finalizado. Cobro / Pago / Finalizado con su fecha debajo:
 *     al marcar se activa la fecha (hoy si está vacía); al desmarcar se borra.
 *   18/11/2026
 *   - Espera Total (HH:MM) -> tiempo_espera (como en el panel del taxista).
 *     hora_total ya no se envía: lo rellena el servidor a partir de tiempo_espera.
 *   17/11/2026
 *   - FIX: checkbox 'adjuntos' (bool) + 'adjuntos_ref' (texto), igual que en edición.
 *   - FIX: checkboxes desmarcados se envían como false (FormData los omitía).
 *   - FIX: fechas vacías (fecha_cobro / fecha_pago) se envían como null, no "-".
 *   - FIX: hora_total = minutos enteros (igual que en edición), no HH.mm.
 *   - ADD: km_ini, km_fin, fecha_pago.
 * 23/04/2026 - REFACTOR: Soporte para bloque de facturación y liquidación.
 */

document.addEventListener('DOMContentLoaded', async () => {
    console.log("🚀 [ADMIN-MAESTRO] Motor de Inserción blindado iniciado");

    // 1. Carga de Catálogos
    await Promise.all([cargarLicencias(), cargarEmpresas()]);

    // 2. Fecha de hoy por defecto (Local España)
    const fechaInput = document.getElementById('fecha');
    if (fechaInput) {
        const hoy = new Date();
        const offset = hoy.getTimezoneOffset() * 60000;
        const localISOTime = (new Date(hoy - offset)).toISOString().split('T')[0];
        fechaInput.value = localISOTime;
    }

    // 3. Inicializar Lógicas de cálculo y eventos
    initCalculosKms();
    
    // El listener del formulario
    document.getElementById('albaranForm')?.addEventListener('submit', handleInsertMaestro);
    
    if (window.lucide) lucide.createIcons();
});

/**
 * Carga todas las licencias del sistema para el administrador
 */
async function cargarLicencias() {
    const select = document.getElementById('licencia_ref');
    if (!select) return;
    try {
        const res = await fetch('/api/v1/licencias', {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });
        const result = await res.json();
        const list = result.data || result;
        select.innerHTML = '<option value="0" disabled selected>-- LICENCIA TITULAR --</option>';
        list.sort((a,b) => String(a.licencia).localeCompare(String(b.licencia), undefined, {numeric:true})).forEach(l => {
            select.innerHTML += `<option value="${l.id}">LICENCIA: ${l.licencia}</option>`;
        });
    } catch (err) { console.error("❌ Error licencias:", err); }
}

/**
 * Carga todas las empresas clientes
 */
async function cargarEmpresas() {
    const select = document.getElementById('empresa_ref');
    if (!select) return;
    try {
        const res = await fetch('/api/v1/empresas', {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });
        const result = await res.json();
        const list = result.data || result;
        select.innerHTML = '<option value="0" disabled selected>-- SELECCIONAR EMPRESA --</option>';
        list.sort((a, b) => a.nombre.localeCompare(b.nombre)).forEach(e => {
            select.innerHTML += `<option value="${e.id}">${e.nombre.toUpperCase()}</option>`;
        });
    } catch (err) { console.error("❌ Error empresas:", err); }
}

/**
 * Procesa el envío del albarán con rol de administrador
 */
async function handleInsertMaestro(event) {
    event.preventDefault();
    const form = event.target;
    const formData = new FormData(form);
    const data = {};

    // 1. PROCESAMIENTO DINÁMICO DE CAMPOS
    formData.forEach((value, key) => {
        const input = form.querySelector(`[name="${key}"]`);
        if (!input) return;
        
        const valStr = value.toString().trim();

        if (input.type === 'checkbox') {
            return; // se tratan todos abajo (incluidos los desmarcados)
        }
        else if (input.type === 'date') {
            data[key] = valStr === "" ? null : valStr;
        }
        else if (input.type === 'number') {
            data[key] = valStr === "" ? 0 : parseFloat(valStr);
        } 
        else if (input.type === 'time') {
            data[key] = valStr === "" ? null : valStr;
        }
        else {
            data[key] = valStr === "" ? "-" : valStr;
        }
    });

    // Checkboxes: true/false siempre (FormData omite los desmarcados)
    form.querySelectorAll('input[type="checkbox"][name]').forEach(cb => {
        data[cb.name] = cb.checked;
    });

    // Fechas de cobro / pago / finalizado: solo si su check está marcado
    // (los inputs desactivados no viajan en FormData).
    [['cobrado', 'fecha_cobro'], ['pagado', 'fecha_pago'], ['finalizado', 'fecha_finalizado']]
        .forEach(([chk, fecha]) => {
            const f = document.getElementById(fecha);
            data[fecha] = (document.getElementById(chk)?.checked && f?.value) ? f.value : null;
        });

    // 2. MAPEADO DE LÓGICA DE NEGOCIO
    data.cliente = data.nombre_pasajero || "-";
    delete data.nombre_pasajero;

    // Asegurar IDs numéricos desde los selects
    data.licencia_ref = parseInt(document.getElementById('licencia_ref').value) || 0;
    data.empresa_ref = parseInt(document.getElementById('empresa_ref').value) || 0;
    
    // Adjuntos: checkbox (bool) + referencia (texto)
    data.adjuntos_ref = (data.adjuntos_ref && data.adjuntos_ref !== "-") ? data.adjuntos_ref : "";

    // Forzado de tipos técnicos
    data.num_plazas = parseInt(data.num_plazas) || 4;
    
    // Validación mínima
    if (data.licencia_ref === 0 || data.empresa_ref === 0 || data.numero_albaran === "-") {
        showUIStatus("⚠️ Mínimo requerido: Licencia, Empresa y Nº Albarán.", "error");
        return;
    }

    console.log("📤 [DEBUG] Enviando Albarán Maestro:", data);

    try {
        const res = await fetch('/api/v1/albaranes', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token')}` 
            },
            body: JSON.stringify(data)
        });

        const result = await res.json();

        if (res.ok) {
            showUIStatus("✅ ALBARÁN MAESTRO GUARDADO CON ÉXITO", "success");
            setTimeout(() => window.location.href = '/admin', 1500);
        } else {
            throw new Error(result.error || "Error al procesar en el servidor");
        }
    } catch (err) {
        console.error("❌ Error en POST:", err);
        showUIStatus(`❌ FALLO: ${err.message}`, "error");
    }
}

/**
 * Activa/desactiva el input de fecha según su checkbox (cobrado, pagado, finalizado).
 * Al marcar pone hoy si está vacía; al desmarcar la borra.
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
 * Muestra mensajes de estado en la interfaz
 */
function showUIStatus(msg, type) {
    const el = document.getElementById('statusMessage');
    if (!el) return;
    el.className = `mt-8 p-5 rounded-2xl text-center font-black w-full max-w-2xl border-2 uppercase text-xs tracking-widest block shadow-lg ${
        type === 'success' ? 'bg-green-100 text-green-700 border-green-500' : 'bg-red-100 text-red-700 border-red-500'
    }`;
    el.textContent = msg;
    el.classList.remove('hidden');
}

/**
 * Lógica de autocalculado de KMS
 */
function initCalculosKms() {
    const v1 = document.querySelector('input[name="km_ini"]');
    const v2 = document.querySelector('input[name="km_fin"]');
    const tot = document.querySelector('input[name="km_totales"]');
    
    const calc = () => { 
        if (v1 && v2 && tot) {
            const val1 = parseFloat(v1.value) || 0;
            const val2 = parseFloat(v2.value) || 0;
            if (val2 > 0) {
                tot.value = Math.max(0, (val2 - val1)).toFixed(2);
            }
        }
    };
    
    v1?.addEventListener('input', calc); 
    v2?.addEventListener('input', calc);
}