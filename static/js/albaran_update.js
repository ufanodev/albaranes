/**
 * ARCHIVO: static/js/albaran_update.js
 * DESCRIPCIÓN: Lógica de actualización para usuarios (Titulares).
 * ACTUALIZADO: 06/12/2026
 *   - Campos de texto solo en MAYÚSCULAS (al cargar, escribir, pegar y al enviar).
 *   18/11/2026
 *   - Espera Total (HH:MM) -> tiempo_espera, la introduce el taxista. hora_total ya no
 *     se envía: lo rellena el servidor a partir de tiempo_espera.
 *   12/11/2026
 *   - FIX: se envían km_nacionales y km_internacionales (antes faltaban y el backend los ponía a 0).
 *   - FIX: adjuntos (bool) y adjuntos_ref (texto) con los nombres que espera el backend.
 *   - FIX: si un input no existe en el HTML, el campo no se envía (no rompe ni pone a 0).
 *   15/04/2026 - FIX: Compatibilidad con corrección horaria dinámica del Backend.
 */

document.addEventListener('DOMContentLoaded', async () => {
    console.log("%c🚀 [UPDATE] Iniciando motor de edición...", "color: #3B82F6; font-weight: bold;");

    const segments = window.location.pathname.split('/').filter(p => p !== "");
    const albaranId = segments[segments.length - 1];

    if (!albaranId || isNaN(albaranId)) {
        showStatus("ID de albarán no válido", "error");
        return;
    }

    try {
        // 1. Cargar catálogo de empresas primero
        await cargarCatalogoEmpresas();

        // 2. Obtener datos del albarán
        const response = await fetch(`/api/v1/albaranes/id/${albaranId}`, { 
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });
        const result = await response.json();

        if (response.ok && result.data) {
            const data = result.data;
            const albaranIdInput = document.getElementById('albaran_id');
            if (albaranIdInput) albaranIdInput.value = data.id;

            // 3. Usar el motor universal para rellenar el formulario (Fix de zona horaria incluido en Loader)
            if (window.AlbaranLoader) {
                window.AlbaranLoader.populateForm(data);
            }

            // 4. Inicializar formateadores numéricos
            initUpdateFormatters();

            // 5. Forzar MAYÚSCULAS (también pasa a mayúsculas los datos ya guardados)
            initMayusculas();

            console.log("%c✅ [UPDATE] Datos cargados con ajuste local.", "color: #10B981; font-weight: bold;");
        } else {
            throw new Error(result.error || "No se encontró el albarán.");
        }
    } catch (error) {
        showStatus(error.message, "error");
    }

    // 5. Listener para el envío
    document.getElementById('albaranForm')?.addEventListener('submit', handleFormSubmit);
    if (window.lucide) lucide.createIcons();
});

/**
 * Mantiene el formato numérico y sexagesimal en los inputs al perder el foco
 */
function initUpdateFormatters() {
    const fields = ['importe_suplidos', 'importe_total', 'km_totales',
                    'km_nacionales', 'km_internacionales'];
    fields.forEach(name => {
        const input = document.querySelector(`[name="${name}"]`);
        if (input) {
            input.addEventListener('blur', () => {
                let rawVal = input.value.replace(',', '.');
                let val = parseFloat(rawVal);
                if (isNaN(val)) { input.value = "0.00"; return; }
                
                input.value = val.toFixed(2);
            });
        }
    });
}

/**
 * Fuerza MAYÚSCULAS en todos los campos de texto editables (inputs de texto y textarea).
 * Convierte el valor real (no solo el aspecto), respetando la posición del cursor
 * y los acentos escritos con tecla muerta (á, é, ü...).
 */
function initMayusculas() {
    const campos = document.querySelectorAll(
        '#albaranForm input[type="text"]:not([readonly]), #albaranForm textarea'
    );

    const aMayusculas = (campo) => {
        const mayus = campo.value.toLocaleUpperCase('es-ES');
        if (campo.value === mayus) return;
        const ini = campo.selectionStart;
        const fin = campo.selectionEnd;
        campo.value = mayus;
        if (ini !== null && document.activeElement === campo) {
            campo.setSelectionRange(ini, fin);
        }
    };

    campos.forEach(campo => {
        // Los datos que vienen de la BD también se pasan a mayúsculas
        aMayusculas(campo);

        // Teclado del móvil en mayúsculas
        campo.setAttribute('autocapitalize', 'characters');

        campo.addEventListener('input', (e) => {
            if (e.isComposing) return; // esperar a que termine el acento
            aMayusculas(campo);
        });
        campo.addEventListener('compositionend', () => aMayusculas(campo));
        campo.addEventListener('change', () => aMayusculas(campo)); // autocompletado del navegador
    });
}

async function cargarCatalogoEmpresas() {
    const select = document.getElementById('empresa');
    if (!select) return;
    try {
        const res = await fetch('/api/v1/empresas', { 
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
        });
        const result = await res.json();
        const empresas = result.data || [];
        select.innerHTML = '<option value="">-- Seleccionar Empresa --</option>';
        empresas.sort((a,b) => a.nombre.localeCompare(b.nombre)).forEach(emp => {
            select.innerHTML += `<option value="${emp.id}">${emp.nombre.toUpperCase()}</option>`;
        });
    } catch (e) { console.error("Error catálogo:", e); }
}

/**
 * ENVÍO: Sincronización con el Backend Go (Normalización a string plano)
 */
async function handleFormSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('albaran_id').value;
    const btn = e.target.querySelector('button[type="submit"]');

    // Captura literal del valor (HH:mm). El Backend compensará el desfase.
    const getTimeValue = (id) => {
        const el = document.getElementById(id);
        return (el && el.value) ? el.value : "";
    };

    // Helpers seguros: si el input no existe devuelven undefined
    // y JSON.stringify omite la clave (el backend conserva el valor actual).
    const txt = (id) => {
        const el = document.getElementById(id);
        return el ? el.value : undefined;
    };
    // Texto libre: siempre viaja en MAYÚSCULAS (garantía final)
    const txtU = (id) => {
        const v = txt(id);
        return v === undefined ? undefined : String(v).trim().toLocaleUpperCase('es-ES');
    };
    const num = (id) => {
        const el = document.getElementById(id);
        if (!el) return undefined;
        const raw = String(el.value).trim().replace(',', '.');
        if (raw === '') return undefined;
        return parseFloat(raw) || 0;
    };
    const chk = (id) => {
        const el = document.getElementById(id);
        return el ? el.checked : undefined;
    };

    const payload = {
        "fecha":            txt('fecha'),
        "hora_ini":         getTimeValue('hora_ini'),
        "hora_fin":         getTimeValue('hora_fin'),
        "espera_ini":       getTimeValue('espera_ini'),
        "espera_fin":       getTimeValue('espera_fin'),
        "tiempo_espera":    getTimeValue('tiempo_espera'),
        "nombre_pasajero":  txtU('nombre_pasajero'),
        "referencia":       txtU('referencia'),
        "origen":           txtU('origen'),
        "parada":           txtU('parada'),
        "destino":          txtU('destino'),
        "tlf_pasajero":     txtU('tlf_pasajero'),
        "dni_pasajero":     txtU('dni_pasajero'),
        "matricula":        txtU('matricula'),
        "observaciones":    txtU('observaciones'),
        "autorizado_por":   txtU('autorizado_por'),
        "asalariado":       txtU('asalariado'),

        // Adjuntos: el backend espera 'adjuntos' (bool) y 'adjuntos_ref' (texto)
        "adjuntos":         chk('adjuntos_bool'),
        "adjuntos_ref":     txtU('adjuntos_ref'),

        // Números
        "empresa_ref":      parseInt(txt('empresa')) || 0,
        "km_totales":       num('km_totales'),
        "km_nacionales":    num('km_nacionales'),
        "km_internacionales": num('km_internacionales'),
        "importe_total":    num('importe_total'),
        "importe_suplidos": num('importe_suplidos'),
        "num_plazas":       parseInt(txt('num_plazas')) || 4,

        // Booleanos
        "urbano":           chk('urbano'),
        "diurno":           chk('diurno'),
        "noct_fest":        chk('noct_fest'),
        "remolque":         chk('remolque')
    };

    console.log("📤 [UPDATE] Payload enviado:", JSON.stringify(payload, null, 2));

    btn.disabled = true;
    try {
        const res = await fetch(`/api/v1/albaranes/user/${id}`, {
            method: 'PUT',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token')}`
            },
            body: JSON.stringify(payload)
        });

        const resData = await res.json();

        if (res.ok) {
            showStatus("✅ Albarán actualizado correctamente.", "success");
            setTimeout(() => window.location.href = '/titulares/pendientes', 1500);
        } else {
            throw new Error(resData.error || "Error al procesar la actualización.");
        }
    } catch (error) {
        showStatus(error.message, "error");
    } finally {
        btn.disabled = false;
    }
}

function showStatus(msg, type) {
    const el = document.getElementById('statusMessage');
    if (!el) return;
    el.className = `mt-6 p-4 rounded-xl text-center font-bold w-full max-w-md border-2 ${
        type === 'success' ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200'
    }`;
    el.textContent = msg;
    el.classList.remove('hidden');
}