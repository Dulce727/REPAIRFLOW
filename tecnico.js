// tecnico.js - Lógica dinámica con Ordenamiento Híbrido (Prioridad + Estado + Cronológico FIFO)

const HORARIOS_LABORALES_TEC = [
    '09:00', '10:00', '11:00', '12:00',
    '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'
];

const HORARIOS_FIN_TEC = [
    '10:00', '11:00', '12:00', '13:00',
    '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'
];

let fechaBaseSemanaTec = new Date();
let misOrdenesAgenda = [];
let filtroActualTabla = 'activas'; // 'activas' | 'listas' | 'todas'

function normalizarTexto(texto) {
    return (texto || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function formatearFechaLocalISO(fechaObj) {
    const anio = fechaObj.getFullYear();
    const mes = String(fechaObj.getMonth() + 1).padStart(2, '0');
    const dia = String(fechaObj.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
}

function horaAMinutos(horaStr) {
    if (!horaStr) return null;
    const [h, m] = horaStr.slice(0, 5).split(':').map(Number);
    return h * 60 + (m || 0);
}

function sumarUnaHora(horaStr) {
    const mins = horaAMinutos(horaStr);
    if (mins === null) return '10:00';
    const nuevaH = Math.min(19, Math.floor((mins + 60) / 60));
    return String(nuevaH).padStart(2, '0') + ':00';
}

// =========================================================================
// MOTOR DE ORDENAMIENTO HÍBRIDO PARA TALLER FÍSICO
// =========================================================================
function obtenerNivelOrdenHibrido(orden) {
    const prio = normalizarTexto(orden.prioridad || 'normal');
    const estatus = normalizarTexto(orden.estatus);
    const etapa = Number(orden.etapa_index || 0);

    // Nivel 5 (Hasta abajo): Ya entregados
    if (estatus === 'entregado') return 5;

    // Nivel 1 (Arriba del todo): Urgentes
    if (prio === 'urgente') return 1;

    // Nivel 2: Garantías
    if (prio === 'garantia') return 2;

    // Nivel 3: Listos para entrega (liberar espacio y cobrar rápido)
    if (etapa === 5 || estatus === 'listo para entrega') return 3;

    // Nivel 4: Flujo normal activo (1. Cotización, 2. Diagnóstico, 3. Reparación, 4. Calidad)
    return 4;
}

function ordenarHibrido(listaOrdenes) {
    return [...listaOrdenes].sort((a, b) => {
        // 1. Comparar por nivel de prioridad/estado
        const nivelA = obtenerNivelOrdenHibrido(a);
        const nivelB = obtenerNivelOrdenHibrido(b);
        if (nivelA !== nivelB) {
            return nivelA - nivelB;
        }

        // 2. Dentro del mismo nivel, ordenar cronológicamente (FIFO: más vieja primero)
        const fechaA = a.fecha_cita || a.fecha || '9999-12-31';
        const fechaB = b.fecha_cita || b.fecha || '9999-12-31';
        if (fechaA !== fechaB) {
            return fechaA.localeCompare(fechaB);
        }

        // 3. Si es el mismo día, ordenar por hora de inicio más temprana
        const horaA = a.hora_cita ? a.hora_cita.slice(0, 5) : '23:59';
        const horaB = b.hora_cita ? b.hora_cita.slice(0, 5) : '23:59';
        if (horaA !== horaB) {
            return horaA.localeCompare(horaB);
        }

        // 4. Desempate por ID de llegada
        return Number(a.id || 0) - Number(b.id || 0);
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    const storedName = localStorage.getItem('userName');
    const userDisplay = document.getElementById('userNameDisplay');
    const roleBadge = document.getElementById('userRoleBadge');

    if (userDisplay && storedName) {
        userDisplay.textContent = storedName;
    }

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

    // Eventos de navegación semanal
    document.getElementById('btnSemanaAnteriorTec')?.addEventListener('click', () => {
        fechaBaseSemanaTec.setDate(fechaBaseSemanaTec.getDate() - 7);
        renderizarCalendarioPersonalTecnico();
    });

    document.getElementById('btnSemanaSiguienteTec')?.addEventListener('click', () => {
        fechaBaseSemanaTec.setDate(fechaBaseSemanaTec.getDate() + 7);
        renderizarCalendarioPersonalTecnico();
    });

    // Eventos de los botones de filtro rápido
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            filtroActualTabla = btn.dataset.filtro;
            renderizarTablaOrdenes();
        });
    });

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
                <td colspan="8" style="text-align: center; color: #64748b; padding: 20px;">
                    No hay sesión activa de técnico o Supabase no está disponible.
                </td>
            </tr>
        `;
        renderizarCalendarioPersonalTecnico();
        return;
    }

    const { data: todasOrdenes, error } = await supabaseClient
        .from('ordenes')
        .select('*');

    const nombreBuscado = normalizarTexto(nombreTecnico);
    const ordenesFiltradas = (!error && todasOrdenes)
        ? todasOrdenes.filter(o => normalizarTexto(o.tecnico).includes(nombreBuscado))
        : [];

    // Aplicamos el ordenamiento híbrido desde la carga
    misOrdenesAgenda = ordenarHibrido(ordenesFiltradas);
    renderizarCalendarioPersonalTecnico();

    if (error || misOrdenesAgenda.length === 0) {
        if (metricAsignadas) metricAsignadas.textContent = 0;
        if (metricDiagnostico) metricDiagnostico.textContent = 0;
        if (metricCalidad) metricCalidad.textContent = 0;

        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="text-align: center; color: #64748b; padding: 20px;">
                    No tienes órdenes de trabajo asignadas en este momento.
                </td>
            </tr>
        `;
        return;
    }

    const activas = misOrdenesAgenda.filter(o => normalizarTexto(o.estatus) !== 'entregado');
    const enDiagnostico = activas.filter(o => o.estatus === 'En Diagnóstico' || o.etapa_index == 2).length;
    const enCalidadOListas = activas.filter(o =>
        o.estatus === 'Pruebas de Calidad' || o.etapa_index == 4 ||
        o.estatus === 'Listo para Entrega' || o.etapa_index == 5
    ).length;

    if (metricAsignadas) metricAsignadas.textContent = activas.length;
    if (metricDiagnostico) metricDiagnostico.textContent = enDiagnostico;
    if (metricCalidad) metricCalidad.textContent = enCalidadOListas;

    renderizarTablaOrdenes();
}

function renderizarTablaOrdenes() {
    const tbody = document.getElementById('tablaOrdenesTecnico');
    if (!tbody) return;

    const hoyLocal = formatearFechaLocalISO(new Date());

    // Filtrado según la pestaña activa
    const listaVisible = misOrdenesAgenda.filter(orden => {
        const estatus = normalizarTexto(orden.estatus);
        const etapa = Number(orden.etapa_index || 0);
        const esListo = etapa === 5 || estatus === 'listo para entrega';
        const esEntregado = estatus === 'entregado';

        if (filtroActualTabla === 'activas') {
            return !esListo && !esEntregado;
        }
        if (filtroActualTabla === 'listas') {
            return esListo;
        }
        return true; // 'todas'
    });

    if (listaVisible.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="text-align: center; color: #64748b; padding: 20px;">
                    No hay órdenes en esta vista. Prueba cambiando el filtro superior.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = '';
    listaVisible.forEach(orden => {
        const etapaActual = orden.etapa_index || orden.estatus;
        const fechaAsignada = orden.fecha_cita || orden.fecha || hoyLocal;
        const horaInicioActual = orden.hora_cita ? orden.hora_cita.slice(0, 5) : '09:00';
        const horaFinActual = orden.hora_fin ? orden.hora_fin.slice(0, 5) : sumarUnaHora(horaInicioActual);
        const prioActual = normalizarTexto(orden.prioridad || 'normal');

        let claseFila = '';
        if (prioActual === 'urgente') claseFila = 'row-urgente';
        else if (prioActual === 'garantia') claseFila = 'row-garantia';
        else if (Number(etapaActual) === 5 || normalizarTexto(orden.estatus) === 'listo para entrega') claseFila = 'row-listo';

        const claseSelectPrio = `prio-${prioActual}`;

        const opcionesInicio = HORARIOS_LABORALES_TEC.map(h =>
            `<option value="${h}" ${horaInicioActual === h ? 'selected' : ''}>${h}</option>`
        ).join('');

        const opcionesFin = HORARIOS_FIN_TEC.map(h =>
            `<option value="${h}" ${horaFinActual === h ? 'selected' : ''}>${h}</option>`
        ).join('');

        tbody.innerHTML += `
            <tr class="${claseFila}">
                <td>
                    <span class="folio-chip">#${orden.folio}</span>
                    <small style="display:block; color:#64748b; font-size:0.66rem; margin-top:3px;">
                        ${fechaAsignada}
                    </small>
                </td>
                <td>
                    <select id="prio-${orden.id}" class="select-priority ${claseSelectPrio}">
                        <option value="normal" ${prioActual === 'normal' ? 'selected' : ''}>Normal</option>
                        <option value="urgente" ${prioActual === 'urgente' ? 'selected' : ''}>🔴 Urgente</option>
                        <option value="garantia" ${prioActual === 'garantia' ? 'selected' : ''}>🟡 Garantía</option>
                    </select>
                </td>
                <td style="font-weight: 600; color: #0f172a; max-width: 110px;">${orden.equipo}</td>
                <td class="falla-cell">${orden.falla || orden.diagnostico || 'Sin reporte'}</td>
                <td>
                    <div style="display:flex; flex-direction:column; gap:3px; width:112px;">
                        <input type="date" id="fecha-${orden.id}" value="${fechaAsignada}" class="select-status mono-time" style="padding:3px 4px; width:100%;">
                        <div style="display:flex; align-items:center; gap:2px;">
                            <select id="inicio-${orden.id}" class="select-status mono-time" style="padding:3px 2px; flex:1;" title="Hora inicio">
                                ${opcionesInicio}
                            </select>
                            <span style="font-size:0.65rem; color:#94a3b8;">-</span>
                            <select id="fin-${orden.id}" class="select-status mono-time" style="padding:3px 2px; flex:1;" title="Hora fin">
                                ${opcionesFin}
                            </select>
                        </div>
                    </div>
                </td>
                <td>
                    <input type="text" class="input-note" id="nota-${orden.id}" value="${orden.notas_tecnicas || ''}" placeholder="Diagnóstico...">
                </td>
                <td>
                    <select class="select-status" id="estatus-${orden.id}" style="max-width: 118px;">
                        <option value="1" ${etapaActual == '1' || orden.estatus === 'Cotización Aprobada' ? 'selected' : ''}>1. Cotización</option>
                        <option value="2" ${etapaActual == '2' || orden.estatus === 'En Diagnóstico' ? 'selected' : ''}>2. Diagnóstico</option>
                        <option value="3" ${etapaActual == '3' || orden.estatus === 'En Reparación' || orden.estatus === 'En Proceso' ? 'selected' : ''}>3. Reparación</option>
                        <option value="4" ${etapaActual == '4' || orden.estatus === 'Pruebas de Calidad' ? 'selected' : ''}>4. Calidad</option>
                        <option value="5" ${etapaActual == '5' || orden.estatus === 'Listo para Entrega' || orden.estatus === 'Entregado' ? 'selected' : ''}>5. Listo Entrega</option>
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

async function guardarCambiosOrden(idOrden, folioOrden) {
    const nuevaNota = document.getElementById(`nota-${idOrden}`).value.trim();
    const nuevaPrioridad = document.getElementById(`prio-${idOrden}`).value;
    const etapaSeleccionada = parseInt(document.getElementById(`estatus-${idOrden}`).value, 10);
    const nuevaFecha = document.getElementById(`fecha-${idOrden}`).value;
    const horaInicio = document.getElementById(`inicio-${idOrden}`).value;
    const horaFin = document.getElementById(`fin-${idOrden}`).value;

    const minInicio = horaAMinutos(horaInicio);
    const minFin = horaAMinutos(horaFin);

    if (minFin <= minInicio) {
        alert('La hora de finalización debe ser mayor a la hora de inicio.');
        return;
    }

    const choquePropio = misOrdenesAgenda.find(o => {
        if (String(o.id) === String(idOrden)) return false;
        if ((o.estatus || '').toLowerCase() === 'entregado') return false;
        const fechaOrd = o.fecha_cita || o.fecha;
        if (fechaOrd !== nuevaFecha) return false;

        const oIni = horaAMinutos(o.hora_cita);
        const oFin = o.hora_fin ? horaAMinutos(o.hora_fin) : (oIni + 60);
        return minInicio < oFin && minFin > oIni;
    });

    if (choquePropio) {
        const continuar = confirm(
            `⚠️ Ese horario se cruza con el folio #${choquePropio.folio} (${choquePropio.equipo}).\n¿Deseas guardarlo de todas formas?`
        );
        if (!continuar) return;
    }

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
            prioridad: nuevaPrioridad,
            notas_tecnicas: nuevaNota,
            estatus: textoEstatus,
            etapa_index: etapaSeleccionada,
            fecha_cita: nuevaFecha,
            hora_cita: horaInicio,
            hora_fin: horaFin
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
            accion: `Prioridad: ${nuevaPrioridad.toUpperCase()} | Estatus: ${textoEstatus} | Horario: ${horaInicio} - ${horaFin}`,
            detalle: nuevaNota ? `Nota técnica: ${nuevaNota}` : `Bloque agendado para el ${nuevaFecha} de ${horaInicio} a ${horaFin}`
        }]);

    alert('¡Orden actualizada y reordenada!');
    await cargarMisOrdenes(usuarioTecnico);
}

function obtenerDiasSemanaLunesASabado(fechaReferencia) {
    const copia = new Date(
        fechaReferencia.getFullYear(),
        fechaReferencia.getMonth(),
        fechaReferencia.getDate(),
        12, 0, 0
    );
    const diaSemana = copia.getDay();
    const diffALunes = diaSemana === 0 ? -6 : 1 - diaSemana;
    copia.setDate(copia.getDate() + diffALunes);

    const nombresDias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const dias = [];

    for (let i = 0; i < 6; i++) {
        const d = new Date(copia.getFullYear(), copia.getMonth(), copia.getDate() + i, 12, 0, 0);
        const iso = formatearFechaLocalISO(d);
        const diaNum = d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
        dias.push({
            nombre: nombresDias[i],
            iso,
            etiqueta: `${nombresDias[i]} ${diaNum}`
        });
    }
    return dias;
}

function renderizarCalendarioPersonalTecnico() {
    const thead = document.getElementById('encabezadoSemanaTecnico');
    const tbody = document.getElementById('cuerpoSemanaTecnico');
    const rangoTexto = document.getElementById('rangoSemanaTecnico');

    if (!thead || !tbody) return;

    const diasSemana = obtenerDiasSemanaLunesASabado(fechaBaseSemanaTec);
    const hoyISO = formatearFechaLocalISO(new Date());

    if (rangoTexto) {
        rangoTexto.textContent = `${diasSemana[0].etiqueta} - ${diasSemana[5].etiqueta}`;
    }

    thead.innerHTML = '<th style="width: 55px; background: #f8fafc;">Hora</th>' +
        diasSemana.map(dia => {
            const esHoy = dia.iso === hoyISO;
            const bg = esHoy ? '#dbeafe' : '#f8fafc';
            const color = esHoy ? '#1d4ed8' : '#334155';
            return `<th style="background: ${bg}; color: ${color};">${dia.etiqueta}</th>`;
        }).join('');

    let totalLibres = 0;
    let totalOcupadas = 0;

    tbody.innerHTML = HORARIOS_LABORALES_TEC.map(hora => {
        const slotInicioMin = horaAMinutos(hora);

        const celdas = diasSemana.map(dia => {
            const ordenEnSlot = misOrdenesAgenda.find(o => {
                const fechaOrd = o.fecha_cita || o.fecha;
                const activa = (o.estatus || '').toLowerCase() !== 'entregado';
                if (!activa || fechaOrd !== dia.iso || !o.hora_cita) return false;

                const ordInicioMin = horaAMinutos(o.hora_cita);
                const ordFinMin = o.hora_fin ? horaAMinutos(o.hora_fin) : (ordInicioMin + 60);

                return slotInicioMin >= ordInicioMin && slotInicioMin < ordFinMin;
            });

            if (ordenEnSlot) {
                totalOcupadas++;
                const rangoStr = ordenEnSlot.hora_fin
                    ? `${ordenEnSlot.hora_cita.slice(0, 5)}-${ordenEnSlot.hora_fin.slice(0, 5)}`
                    : ordenEnSlot.hora_cita.slice(0, 5);

                return `
                    <td style="background: #eff6ff; color: #1e3a8a; border-color: #bfdbfe;">
                        <strong class="mono-time" style="display: block; color: #1d4ed8;">#${ordenEnSlot.folio}</strong>
                        <span style="display: block; font-size: 0.64rem; color: #1e40af; font-weight: 600;">${ordenEnSlot.equipo}</span>
                        <small class="mono-time" style="display: block; font-size: 0.6rem; color: #3b82f6;">${rangoStr}</small>
                    </td>
                `;
            }

            totalLibres++;
            return `
                <td style="background: #f8fafc; color: #16a34a;">
                    <span style="font-weight: 600; font-size: 0.68rem;">Libre</span>
                </td>
            `;
        }).join('');

        return `
            <tr>
                <td class="mono-time" style="font-weight: 700; background: #f8fafc; color: #475569;">${hora}</td>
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