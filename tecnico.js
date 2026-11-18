// tecnico.js - Lógica dinámica del Panel del Técnico / Ingeniero y su Agenda Semanal

const HORARIOS_LABORALES_TEC = [
    '09:00', '10:00', '11:00', '12:00',
    '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'
];

let fechaBaseSemanaTec = new Date();
let misOrdenesAgenda = [];

// Quita acentos y pasa a minúsculas para evitar fallos entre "David perez" y "David Pérez"
function normalizarTexto(texto) {
    return (texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

document.addEventListener('DOMContentLoaded', async () => {
    const storedName = localStorage.getItem('userName');
    const userDisplay = document.getElementById('userNameDisplay');
    const roleBadge = document.getElementById('userRoleBadge');

    if (userDisplay && storedName) {
        userDisplay.textContent = storedName;
    }

    // 1. Detectar el rol real en Supabase para mostrar "Ingeniero / Taller" o "Técnico / Taller"
    if (typeof supabaseClient !== 'undefined' && storedName) {
        const { data: usuarios } = await supabaseClient
            .from('usuarios')
            .select('nombre, rol');

        const usuarioActual = (usuarios || []).find(u =>
            normalizarTexto(u.nombre) === normalizarTexto(storedName)
        );

        const rolGuardado = usuarioActual?.rol || localStorage.getItem('userRole') || '';
        const esIngeniero = normalizarTexto(rolGuardado).includes('ingeniero');

        if (roleBadge) {
            roleBadge.textContent = esIngeniero ? 'Ingeniero / Taller' : 'Técnico / Taller';
        }
        if (usuarioActual && userDisplay) {
            userDisplay.textContent = usuarioActual.nombre;
        }
    }

    // 2. Controles de navegación del calendario semanal
    document.getElementById('btnSemanaAnteriorTec')?.addEventListener('click', () => {
        fechaBaseSemanaTec.setDate(fechaBaseSemanaTec.getDate() - 7);
        renderizarCalendarioPersonalTecnico();
    });

    document.getElementById('btnSemanaSiguienteTec')?.addEventListener('click', () => {
        fechaBaseSemanaTec.setDate(fechaBaseSemanaTec.getDate() + 7);
        renderizarCalendarioPersonalTecnico();
    });

    // 3. Cargar órdenes asignadas y calendario del técnico/ingeniero en sesión
    await cargarMisOrdenes(storedName);
});

async function cargarMisOrdenes(nombreTecnico) {
    const tbody = document.getElementById('tablaOrdenesTecnico');
    const metricAsignadas = document.getElementById('numOrdenesAsignadas');
    const metricDiagnostico = document.getElementById('numEnDiagnostico');
    const metricCalidad = document.getElementById('numPruebasCalidad');

    if (!tbody) return;

    if (typeof supabaseClient === 'undefined' || !nombreTecnico) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align: center; color: #64748b; padding: 20px;">
                    No hay sesión activa de técnico o Supabase no está disponible.
                </td>
            </tr>
        `;
        renderizarCalendarioPersonalTecnico();
        return;
    }

    // Traer órdenes y filtrar normalizando acentos para coincidir siempre con el responsable
    const { data: todasOrdenes, error } = await supabaseClient
        .from('ordenes')
        .select('*');

    const nombreBuscado = normalizarTexto(nombreTecnico);
    const ordenes = (!error && todasOrdenes)
        ? todasOrdenes.filter(o => normalizarTexto(o.tecnico).includes(nombreBuscado))
        : [];

    misOrdenesAgenda = ordenes;

    // Actualizar calendario semanal con las órdenes obtenidas
    renderizarCalendarioPersonalTecnico();

    if (error || ordenes.length === 0) {
        if (metricAsignadas) metricAsignadas.textContent = 0;
        if (metricDiagnostico) metricDiagnostico.textContent = 0;
        if (metricCalidad) metricCalidad.textContent = 0;

        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align: center; color: #64748b; padding: 20px;">
                    No tienes órdenes de trabajo asignadas en este momento.
                </td>
            </tr>
        `;
        return;
    }

    // Calcular métricas dinámicas
    const enDiagnostico = ordenes.filter(o => o.estatus === 'En Diagnóstico' || o.etapa_index == 2).length;
    const enCalidad = ordenes.filter(o => o.estatus === 'Pruebas de Calidad' || o.etapa_index == 4).length;

    if (metricAsignadas) metricAsignadas.textContent = ordenes.length;
    if (metricDiagnostico) metricDiagnostico.textContent = enDiagnostico;
    if (metricCalidad) metricCalidad.textContent = enCalidad;

    // Renderizar filas dinámicas asignadas a este técnico/ingeniero
    tbody.innerHTML = '';
    ordenes.forEach(orden => {
        const etapaActual = orden.etapa_index || orden.estatus;
        const citaInfo = orden.fecha_cita
            ? `<small style="display:block; color:#0d9488; font-weight:600; margin-top:2px;"><i class="fa-regular fa-clock"></i> ${orden.fecha_cita} ${orden.hora_cita ? orden.hora_cita.slice(0, 5) : ''}</small>`
            : '';

        tbody.innerHTML += `
            <tr>
                <td>
                    <strong>#${orden.folio}</strong>
                    ${citaInfo}
                </td>
                <td>${orden.equipo}</td>
                <td>${orden.falla || orden.diagnostico || 'Sin reporte'}</td>
                <td>
                    <input type="text" class="input-note" id="nota-${orden.id}" value="${orden.notas_tecnicas || ''}" placeholder="Escribir diagnóstico o nota...">
                </td>
                <td>
                    <select class="select-status" id="estatus-${orden.id}">
                        <option value="1" ${etapaActual == '1' || orden.estatus === 'Cotización Aprobada' ? 'selected' : ''}>1. Cotización Aprobada</option>
                        <option value="2" ${etapaActual == '2' || orden.estatus === 'En Diagnóstico' ? 'selected' : ''}>2. En Diagnóstico</option>
                        <option value="3" ${etapaActual == '3' || orden.estatus === 'En Reparación' || orden.estatus === 'En Proceso' ? 'selected' : ''}>3. En Reparación</option>
                        <option value="4" ${etapaActual == '4' || orden.estatus === 'Pruebas de Calidad' ? 'selected' : ''}>4. Pruebas de Calidad</option>
                        <option value="5" ${etapaActual == '5' || orden.estatus === 'Listo para Entrega' || orden.estatus === 'Entregado' ? 'selected' : ''}>5. Listo para Entrega</option>
                    </select>
                </td>
                <td style="text-align: center;">
                    <button class="btn-save" onclick="guardarCambiosOrden('${orden.id}', '${orden.folio}')">
                        <i class="fa-solid fa-floppy-disk"></i> Guardar
                    </button>
                </td>
            </tr>
        `;
    });
}

// Función para actualizar la orden en Supabase y registrar el movimiento en historial_orden
async function guardarCambiosOrden(idOrden, folioOrden) {
    const nuevaNota = document.getElementById(`nota-${idOrden}`).value.trim();
    const etapaSeleccionada = parseInt(document.getElementById(`estatus-${idOrden}`).value, 10);

    const mapaEstatus = {
        1: 'Cotización Aprobada',
        2: 'En Diagnóstico',
        3: 'En Reparación',
        4: 'Pruebas de Calidad',
        5: 'Listo para Entrega'
    };

    const textoEstatus = mapaEstatus[etapaSeleccionada] || 'En Proceso';

    const { error } = await supabaseClient
        .from('ordenes')
        .update({
            notas_tecnicas: nuevaNota,
            estatus: textoEstatus,
            etapa_index: etapaSeleccionada
        })
        .eq('id', idOrden);

    if (error) {
        alert('Error al actualizar la orden: ' + error.message);
        return;
    }

    const usuarioTecnico = localStorage.getItem('userName') || 'Técnico';
    await supabaseClient
        .from('historial_orden')
        .insert([{
            folio: String(folioOrden),
            usuario: usuarioTecnico,
            accion: `Estatus actualizado a: ${textoEstatus}`,
            detalle: nuevaNota ? `Nota técnica: ${nuevaNota}` : 'Actualización de etapa sin notas adicionales'
        }]);

    alert('¡Estado, notas e historial actualizados correctamente!');
    await cargarMisOrdenes(usuarioTecnico);
}

// Obtener los 6 días (Lunes a Sábado) de la semana seleccionada
function obtenerDiasSemanaLunesASabado(fechaReferencia) {
    const copia = new Date(fechaReferencia);
    const diaSemana = copia.getDay();
    const diffALunes = diaSemana === 0 ? -6 : 1 - diaSemana;
    copia.setDate(copia.getDate() + diffALunes);

    const nombresDias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const dias = [];

    for (let i = 0; i < 6; i++) {
        const d = new Date(copia);
        d.setDate(copia.getDate() + i);
        const iso = d.toISOString().split('T')[0];
        const diaNum = d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
        dias.push({
            nombre: nombresDias[i],
            iso,
            etiqueta: `${nombresDias[i]} ${diaNum}`
        });
    }
    return dias;
}

// Renderizar el calendario semanal en la columna derecha
function renderizarCalendarioPersonalTecnico() {
    const thead = document.getElementById('encabezadoSemanaTecnico');
    const tbody = document.getElementById('cuerpoSemanaTecnico');
    const rangoTexto = document.getElementById('rangoSemanaTecnico');

    if (!thead || !tbody) return;

    const diasSemana = obtenerDiasSemanaLunesASabado(fechaBaseSemanaTec);
    const hoyISO = new Date().toISOString().split('T')[0];

    if (rangoTexto) {
        rangoTexto.textContent = `${diasSemana[0].etiqueta} - ${diasSemana[5].etiqueta}`;
    }

    thead.innerHTML = '<th style="width: 65px; background: #f1f5f9;">Hora</th>' +
        diasSemana.map(dia => {
            const esHoy = dia.iso === hoyISO;
            const bg = esHoy ? '#ccfbf1' : '#f1f5f9';
            const color = esHoy ? '#0f766e' : '#334155';
            return `<th style="background: ${bg}; color: ${color};">${dia.etiqueta}</th>`;
        }).join('');

    let totalLibres = 0;
    let totalOcupadas = 0;

    tbody.innerHTML = HORARIOS_LABORALES_TEC.map(hora => {
        const celdas = diasSemana.map(dia => {
            const ordenEnSlot = misOrdenesAgenda.find(o => {
                const fechaOrd = o.fecha_cita || o.fecha;
                const horaOrd = o.hora_cita || '';
                const activa = (o.estatus || '').toLowerCase() !== 'entregado';
                return fechaOrd === dia.iso && horaOrd.startsWith(hora) && activa;
            });

            if (ordenEnSlot) {
                totalOcupadas++;
                return `
                    <td style="background: #fef2f2; color: #991b1b;">
                        <strong style="display: block; font-size: 0.72rem;">#${ordenEnSlot.folio}</strong>
                        <span style="display: block; font-size: 0.68rem; color: #7f1d1d;">${ordenEnSlot.equipo}</span>
                    </td>
                `;
            }

            totalLibres++;
            return `
                <td style="background: #f0fdf4; color: #166534;">
                    <span style="font-weight: 600; font-size: 0.7rem;">Libre</span>
                </td>
            `;
        }).join('');

        return `
            <tr>
                <td style="font-weight: 700; background: #f8fafc; color: #334155;">${hora}</td>
                ${celdas}
            </tr>
        `;
    }).join('');

    const diasSinCitas = diasSemana.filter(dia => {
        return !misOrdenesAgenda.some(o => {
            const fechaOrd = o.fecha_cita || o.fecha;
            const activa = (o.estatus || '').toLowerCase() !== 'entregado';
            return fechaOrd === dia.iso && activa;
        });
    }).length;

    const elLibres = document.getElementById('tecEspaciosLibres');
    const elOcupadas = document.getElementById('tecCitasOcupadas');
    const elDiasLibres = document.getElementById('tecDiasLibres');

    if (elLibres) elLibres.textContent = totalLibres;
    if (elOcupadas) elOcupadas.textContent = totalOcupadas;
    if (elDiasLibres) elDiasLibres.textContent = `${diasSinCitas} / 6`;
}