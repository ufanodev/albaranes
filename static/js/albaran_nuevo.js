/**
 * ARCHIVO: static/js/albaran_nuevo.js
 * DESCRIPCIÓN: Lógica maestra para la creación de albaranes.
 * ACTUALIZADO: 06/12/2026 - Campos de texto solo en MAYÚSCULAS (al escribir, pegar y al enviar).
 *              18/11/2026 - Espera Total (HH:MM) -> tiempo_espera. El taxista la introduce;
 *              hora_total lo rellena el servidor a partir de tiempo_espera.
 *              15/04/2026 - FIX: Fecha local y compatibilidad con corrección horaria Backend.
 */

document.addEventListener('DOMContentLoaded', async () => {
    console.log("🚀 [INIT] Formulario de Albarán iniciado.");

    // 1. Carga de datos iniciales
    await Promise.all([
        getLicenciaInfo(),
        cargarEmpresas()
    ]);

    // 2. Fecha de hoy por defecto (Local, no UTC)
    const fechaInput = document.getElementById('fecha');
    if (fechaInput) {
        const hoy = new Date();
        const offset = hoy.getTimezoneOffset() * 60000;
        const localISOTime = (new Date(hoy - offset)).toISOString().split('T')[0];
        fechaInput.value = localISOTime;
    }
    
    // 3. Inicializar formateadores visuales
    initFormatters();

    // 4. Forzar MAYÚSCULAS en los campos de texto
    initMayusculas();

    if (window.lucide) lucide.createIcons();
});

/**
 * Función para limpiar y mostrar el Pop-up de ERROR descriptivo
 */
function handleDatabaseError(rawError) {
    let msg = typeof rawError === 'object' ? (rawError.error || rawError.message) : String(rawError);
    
    // Limpieza de rutas técnicas del backend
    const errorIndex = msg.indexOf("Error ");
    if (errorIndex !== -1) {
        msg = msg.substring(errorIndex);
    }

    // Traducción para errores de Duplicado (MySQL 1062)
    if (msg.includes("Duplicate entry") || msg.includes("1062")) {
        const match = msg.match(/'([^']+)'/);
        const valorConflictivo = match ? match[1] : "desconocido";
        msg = `El Nº de Albarán o Referencia '${valorConflictivo}' ya está registrado.\n\nPor favor, usa un número diferente.`;
    }

    // DISPARO DEL POP-UP
    alert(`❌ ERROR\n\n${msg}`);
    return msg;
}

/**
 * Recupera la información de la licencia del titular
 */
async function getLicenciaInfo() {
    try {
        const res = await fetch('/api/v1/user/licencia_info');
        const data = await res.json();
        if (data.licencia_id) {
            const inputLic = document.getElementById('licencia');
            inputLic.value = data.licencia_numero || "";
            inputLic.dataset.id = data.licencia_id; 
            console.log("✅ Licencia cargada:", data.licencia_numero);
        }
    } catch (err) {
        console.error("❌ Error cargando licencia:", err);
    }
}

/**
 * Carga el catálogo de empresas
 */
async function cargarEmpresas() {
    const select = document.getElementById('empresa');
    if (!select) return;
    try {
        const res = await fetch('/api/v1/empresas');
        const result = await res.json();
        const data = result.data || result;
        if (!Array.isArray(data)) return;

        const ordenadas = data.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

        select.innerHTML = '<option value="">-- Seleccionar Empresa --</option>';
        ordenadas.forEach(emp => {
            const opt = document.createElement('option');
            opt.value = emp.id;
            opt.textContent = emp.nombre.toUpperCase();
            select.appendChild(opt);
        });
    } catch (err) {
        console.error("❌ Error cargando empresas:", err);
    }
}

/**
 * Formatea decimales y valida la lógica sexagesimal (.59 máx)
 */
function initFormatters() {
    const numFields = ['importe_suplidos', 'importe_total', 'km_totales', 'km_nacionales', 'km_internacionales'];
    
    numFields.forEach(name => {
        const input = document.querySelector(`input[name="${name}"]`);
        if (input) {
            input.addEventListener('blur', () => {
                let cleanVal = input.value.replace(',', '.');
                let val = parseFloat(cleanVal);
                
                if (cleanVal === "" || isNaN(val)) {
                    input.value = "0.00";
                    return;
                }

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

/**
 * Procesa y envía el formulario al Backend Go
 */
async function handleAction(action, event) {
    if (event) event.preventDefault();
    
    const form = document.getElementById('albaranForm');
    const statusMsg = document.getElementById('statusMessage');
    const formData = new FormData(form);
    const plainData = {};

    // 1. Recolección de datos
    formData.forEach((value, key) => {
        const input = form.querySelector(`[name="${key}"]`);
        if (input && input.type === 'checkbox') {
            plainData[key] = input.checked;
        } else if (input && (input.type === 'text' || input.tagName === 'TEXTAREA')) {
            // Garantía final: los textos siempre viajan en MAYÚSCULAS
            plainData[key] = String(value).trim().toLocaleUpperCase('es-ES');
        } else {
            plainData[key] = value;
        }
    });

    // 2. MAPEOS OBLIGATORIOS PARA BACKEND GO
    plainData.cliente = plainData.nombre_pasajero || "";
    delete plainData.nombre_pasajero;

    plainData.adjuntos_ref = plainData.adjuntos || "";
    plainData.adjuntos = plainData.adjuntos_bool || false;
    delete plainData.adjuntos_bool;

    const licId = document.getElementById('licencia').dataset.id;
    plainData.licencia_ref = parseInt(licId) || 0;
    plainData.empresa_ref = parseInt(plainData.empresa_ref) || 0;
    plainData.num_plazas = parseInt(plainData.num_plazas) || 4;

    // 3. CONVERSIÓN SEGURA DE NÚMEROS
    const decimalFields = ['km_totales', 'km_nacionales', 'km_internacionales', 'importe_suplidos', 'importe_total'];
    decimalFields.forEach(field => {
        let raw = String(plainData[field] ?? '').replace(',', '.');
        plainData[field] = parseFloat(raw) || 0.0;
    });

    plainData.km_ini = 0.0;
    plainData.km_fin = 0.0;
    plainData.importe_espera = 0.0;

    // 4. Limpieza de tiempos vacíos
    ['hora_fin', 'espera_ini', 'espera_fin', 'tiempo_espera'].forEach(f => {
        if (!plainData[f]) delete plainData[f];
    });

    console.log("📝 Payload Final Enviado:", plainData);

    try {
        const response = await fetch('/api/v1/albaranes', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${localStorage.getItem('token')}`
            },
            body: JSON.stringify(plainData)
        });

        let result;
        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
            result = await response.json();
        } else {
            const rawText = await response.text();
            result = { error: rawText };
        }

        if (response.ok) {
            statusMsg.className = "mt-6 p-4 rounded-xl text-center font-bold w-full max-w-md border-2 bg-green-100 text-green-700 border-green-200";
            statusMsg.innerHTML = `ALBARÁN REGISTRADO CON ÉXITO`;
            statusMsg.classList.remove('hidden');
            
            form.reset();
            setTimeout(() => window.location.href = '/titulares', 1500);
        } else {
            console.error("🔥 Error de servidor:", result.error);
            const cleanMsg = handleDatabaseError(result.error);
            
            statusMsg.className = "mt-6 p-4 rounded-xl text-center font-bold w-full max-w-md border-2 bg-red-100 text-red-700 border-red-200";
            statusMsg.innerHTML = `❌ ERROR: ${cleanMsg.split('\n')[0]}`;
            statusMsg.classList.remove('hidden');
        }
    } catch (err) {
        console.error("🌐 Error de red:", err);
        alert("❌ ERROR DE CONEXIÓN\n\nNo se pudo contactar con el servidor local.");
    }
}