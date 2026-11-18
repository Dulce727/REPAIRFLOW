// recepcion.js - Lógica dinámica exclusiva para la Recepción, Caja y Agenda de Técnicos

const HORARIOS_TALLER = [
    '09:00', '10:00', '11:00', '12:00',
    '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'
];

let listaTecnicosRecep = [];
let listaOrdenesRecep = [];

document.addEventListener('DOMContentLoaded', async () => {
    const hoy = new Date().toISOString().split('T')[0];

    const inputFechaCita = document.getElementById('fecha-cita');
    const inputFiltroCal = document.getElementById('calendarioFechaFiltro');

    if (inputFechaCita && !inputFechaCita.value) inputFechaCita.value = hoy;
    if (inputFiltroCal && !inputFiltroCal.value) inputFiltroCal.value = hoy;

    // Eventos de navegación del calendario
    document.getElementById('btnDiaAnterior')?.addEventListener('click', () => cambiarDiaCalendario(-1));
    document.getElementById('btnDiaSiguiente')?.addEventListener('click', () => cambiarDiaCalendario(1));

    inputFiltroCal?.addEventListener('change', () => {
        renderizarAgendaTecnicos(inputFiltroCal.value);
    });

    inputFechaCita?.addEventListener('change', () => {
        if (inputFiltroCal) {
            inputFiltroCal.value = inputFechaCita.value;
            renderizarAgendaTecnicos(inputFechaCita.value);
        }
    });

    await cargarTecnicosYAgenda();
    await cargarEquiposListos();
    inicializarFormulario();
});

function cambiarDiaCalendario(deltaDias) {
    const inputFiltroCal = document.getElementById('calendarioFechaFiltro');
    if (!inputFiltroCal || !inputFiltroCal.value) return;

    const fechaActual = new Date(inputFiltroCal.value + 'T12:00:00');
    fechaActual.setDate(fechaActual.getDate() + deltaDias);
    const nuevaFecha = fechaActual.toISOString().split('T')[0];

    inputFiltroCal.value = nuevaFecha;
    renderizarAgendaTecnicos(nuevaFecha);
}

// 1. Carga ingenieros, técnicos, órdenes y renderiza el calendario de disponibilidad
async function cargarTecnicosYAgenda() {
    const selectTecnico = document.getElementById('tecnico-asignado');

    try {
        const [{ data: usuarios, error: errUsr }, { data: ordenes, error: errOrd }] = await Promise.all([
            supabaseClient
                .from('usuarios')
                .select('nombre, rol')
                .or('rol.ilike.%tecnico%,rol.ilike.%ingeniero%'),
            supabaseClient
                .from('ordenes')
                .select('*')
        ]);

        if (!errUsr && usuarios) {
            listaTecnicosRecep = usuarios;
            if (selectTecnico) {
                selectTecnico.innerHTML = '<option value="">Selecciona un responsable...</option>';
                usuarios.forEach(usr => {
                    const option = document.createElement('option');
                    const esIngeniero = (usr.rol || '').toLowerCase().includes('ingeniero');
                    const prefijo = esIngeniero ? 'Ing.' : 'Téc.';

                    // Guarda el nombre exacto (ej. "Luis Garcia") para coincidir con tecnico.js
                    option.value = usr.nombre;
                    option.textContent = `${prefijo} ${usr.nombre}`;
                    selectTecnico.appendChild(option);
                });
            }
        }

        if (!errOrd && ordenes) {
            listaOrdenesRecep = ordenes;
        }

        const fechaActiva = document.getElementById('calendarioFechaFiltro')?.value || new Date().toISOString().split('T')[0];
        renderizarAgendaTecnicos(fechaActiva);

    } catch (err) {
        console.error('Error al cargar personal y agenda:', err);
    }
}

// Renderiza semáforo de carga y tabla horaria por ingeniero/técnico
function renderizarAgendaTecnicos(fechaISO) {
    const resumenDiv = document.getElementById('resumenCargaTecnicosRecepcion');
    const theadRow = document.getElementById('encabezadoCalendarioTecnicos');
    const tbody = document.getElementById('cuerpoCalendarioTecnicos');

    if (!resumenDiv || !theadRow || !tbody) return;

    // A) Semáforo de carga activa por técnico/ingeniero
    resumenDiv.innerHTML = listaTecnicosRecep.map(tec => {
        const esIngeniero = (tec.rol || '').toLowerCase().includes('ingeniero');
        const prefijo = esIngeniero ? 'Ing.' : 'Téc.';

        const activas = listaOrdenesRecep.filter(o =>
            o.tecnico &&
            o.tecnico.toLowerCase().includes(tec.nombre.toLowerCase()) &&
            (o.estatus || '').toLowerCase() !== 'entregado'
        );

        const cantidad = activas.length;
        let colorBorde = '#16a34a';
        let badgeBg = '#dcfce7';
        let badgeText = '#15803d';
        let estadoTexto = 'Disponible';

        if (cantidad >= 5) {
            colorBorde = '#dc2626';
            badgeBg = '#fee2e2';
            badgeText = '#b91c1c';
            estadoTexto = 'Saturado';
        } else if (cantidad >= 3) {
            colorBorde = '#d97706';
            badgeBg = '#fef3c7';
            badgeText = '#b45309';
            estadoTexto = 'Carga Media';
        }

        return `
            <div style="border: 1px solid #e2e8f0; border-left: 4px solid ${colorBorde}; border-radius: 6px; padding: 8px 10px; background: #f8fafc;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <strong style="font-size: 12px; color: #0f172a;">${prefijo} ${tec.nombre}</strong>
                    <span style="background: ${badgeBg}; color: ${badgeText}; font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 10px;">
                        ${estadoTexto}
                    </span>
                </div>
                <small style="color: #475569; display: block; margin-top: 3px; font-size: 11px;">
                    Equipos activos en mesa: <strong>${cantidad}</strong>
                </small>
            </div>
        `;
    }).join('');

    // B) Encabezado de columnas con cada técnico/ingeniero
    theadRow.innerHTML = '<th style="width: 90px;">Hora</th>' +
        listaTecnicosRecep.map(tec => {
            const prefijo = (tec.rol || '').toLowerCase().includes('ingeniero') ? 'Ing.' : 'Téc.';
            return `<th>${prefijo} ${tec.nombre}</th>`;
        }).join('');

    // C) Filas horarias (09:00 a 18:00)
    tbody.innerHTML = HORARIOS_TALLER.map(hora => {
        const celdas = listaTecnicosRecep.map(tec => {
            const citaOcupada = listaOrdenesRecep.find(o => {
                const mismoTec = o.tecnico && o.tecnico.toLowerCase().includes(tec.nombre.toLowerCase());
                const mismaFecha = (o.fecha_cita || o.fecha) === fechaISO;
                const mismaHora = o.hora_cita && o.hora_cita.startsWith(hora);
                return mismoTec && mismaFecha && mismaHora && (o.estatus || '').toLowerCase() !== 'entregado';
            });

            if (citaOcupada) {
                return `
                    <td class="slot-ocupado">
                        <strong>Ocupado (#${citaOcupada.folio})</strong>
                        <small style="display: block; font-size: 10.5px;">${citaOcupada.equipo}</small>
                    </td>
                `;
            }

            // Pasa el usr.nombre exacto para que coincida con option.value del select
            return `
                <td class="slot-disponible" onclick="seleccionarHorarioCalendario('${tec.nombre}', '${fechaISO}', '${hora}')">
                    + Disponible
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
}

// Al hacer clic en una celda disponible, rellena el técnico, día y hora en el formulario
window.seleccionarHorarioCalendario = function(nombreExactoTecnico, fechaISO, hora) {
    const selectTec = document.getElementById('tecnico-asignado');
    const inputFecha = document.getElementById('fecha-cita');
    const selectHora = document.getElementById('hora-cita');

    if (selectTec) selectTec.value = nombreExactoTecnico;
    if (inputFecha) inputFecha.value = fechaISO;
    if (selectHora) selectHora.value = hora;

    selectTec?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

// 2. Cargar la tabla de equipos listos para entrega
async function cargarEquiposListos() {
    const tabla = document.getElementById('tablaEquiposEntrega');
    if (!tabla) return;

    try {
        const { data: ordenes, error } = await supabaseClient
            .from('ordenes')
            .select('*')
            .or('estatus.eq.Listo para Entrega,estatus.eq.Listo,etapa_index.eq.5');

        if (error) throw error;

        if (!ordenes || ordenes.length === 0) {
            tabla.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align: center; color: #94a3b8; padding: 16px;">
                        No hay equipos listos para entrega
                    </td>
                </tr>
            `;
            return;
        }

        tabla.innerHTML = ordenes.map(orden => `
            <tr>
                <td style="font-weight: 700; color: #0f172a;">#${orden.folio}</td>
                <td>${orden.cliente_nombre || 'Cliente'}</td>
                <td>${orden.equipo}</td>
                <td><span class="badge-success"><i class="fa-solid fa-check"></i> ${orden.estatus || 'Listo'}</span></td>
                <td style="text-align: center;">
                    <button onclick="cobrarYEntregar('${orden.folio}')" class="btn-custom-primary" style="background: #16a34a; font-size: 11px; padding: 4px 8px;">
                        <i class="fa-solid fa-hand-holding-dollar"></i> Cobrar y Entregar
                    </button>
                </td>
            </tr>
        `).join('');

    } catch (err) {
        console.error('Error al obtener equipos listos:', err);
    }
}

// 3. Procesar el cobro y entrega de un equipo
async function cobrarYEntregar(folio) {
    if (!confirm(`¿Confirmar cobro y entrega del folio #${folio}?`)) return;

    try {
        const { error } = await supabaseClient
            .from('ordenes')
            .update({ estatus: 'Entregado' })
            .eq('folio', folio);

        if (!error) {
            alert(`¡Equipo con folio #${folio} marcado como Entregado!`);
            await cargarEquiposListos();
            await cargarTecnicosYAgenda(); // Libera la carga del técnico en el calendario
        } else {
            alert('Error al actualizar el estado de la orden: ' + error.message);
        }
    } catch (err) {
        console.error('Error al entregar equipo:', err);
    }
}

// 4. Manejar el guardado de nueva recepción y generación de ticket
function inicializarFormulario() {
    const form = document.getElementById('form-nueva-recepcion');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const tecnicoSeleccionado = document.getElementById('tecnico-asignado').value;
        const fechaCita = document.getElementById('fecha-cita')?.value || new Date().toISOString().split('T')[0];
        const horaCita = document.getElementById('hora-cita')?.value || '09:00';

        // Validar si el técnico ya tiene cita ocupada ese día y hora
        if (tecnicoSeleccionado) {
            const hayChoque = listaOrdenesRecep.some(o =>
                o.tecnico &&
                o.tecnico.toLowerCase().includes(tecnicoSeleccionado.toLowerCase()) &&
                (o.fecha_cita || o.fecha) === fechaCita &&
                o.hora_cita && o.hora_cita.startsWith(horaCita) &&
                (o.estatus || '').toLowerCase() !== 'entregado'
            );

            if (hayChoque) {
                const confirmarChoque = confirm(
                    `⚠️ ${tecnicoSeleccionado} ya tiene un equipo programado el ${fechaCita} a las ${horaCita}.\n¿Deseas asignarlo de todas formas?`
                );
                if (!confirmarChoque) return;
            }
        }

        const nuevoFolio = String(Math.floor(100000 + Math.random() * 900000));

        const nuevaOrden = {
            folio: nuevoFolio,
            cliente_nombre: document.getElementById('cliente-nombre').value.trim(),
            cliente_telefono: document.getElementById('cliente-telefono').value.trim(),
            cliente_correo: document.getElementById('cliente-correo').value.trim(),
            tipo_dispositivo: document.getElementById('tipo-dispositivo').value,
            equipo: document.getElementById('equipo-marca').value.trim(),
            serie_imei: document.getElementById('equipo-serie').value.trim(),
            password_patron: document.getElementById('equipo-pass').value.trim(),
            falla: document.getElementById('falla-reportada').value.trim(),
            diagnostico: document.getElementById('observaciones').value.trim(),
            costo: parseFloat(document.getElementById('costo-estimado').value) || 0,
            anticipo: parseFloat(document.getElementById('anticipo').value) || 0,
            tecnico: tecnicoSeleccionado,
            fecha_cita: fechaCita,
            hora_cita: horaCita,
            estatus: 'Recibido',
            etapa_index: 0,
            fecha: new Date().toISOString().split('T')[0]
        };

        try {
            const { error } = await supabaseClient
                .from('ordenes')
                .insert([nuevaOrden]);

            if (error) throw error;

            // Mostrar modal de ticket
            document.getElementById('ticketFolio').innerText = `#${nuevoFolio}`;
            document.getElementById('ticketFecha').innerText = new Date().toLocaleDateString();
            document.getElementById('ticketCliente').innerText = nuevaOrden.cliente_nombre;
            document.getElementById('ticketTelefono').innerText = nuevaOrden.cliente_telefono;
            document.getElementById('ticketEquipo').innerText = `${nuevaOrden.tipo_dispositivo} ${nuevaOrden.equipo}`;
            document.getElementById('ticketFalla').innerText = nuevaOrden.falla;
            
            const elTicketCita = document.getElementById('ticketCita');
            if (elTicketCita) elTicketCita.innerText = `${fechaCita} ${horaCita}`;
            
            document.getElementById('ticketCosto').innerText = nuevaOrden.costo.toFixed(2);
            document.getElementById('ticketAnticipo').innerText = nuevaOrden.anticipo.toFixed(2);

            document.getElementById('modalTicket').style.display = 'flex';
            form.reset();

            // Restaurar fecha de hoy en el formulario y refrescar calendario
            const hoy = new Date().toISOString().split('T')[0];
            if (document.getElementById('fecha-cita')) document.getElementById('fecha-cita').value = hoy;
            await cargarTecnicosYAgenda();

        } catch (err) {
            console.error('Error al registrar la recepción:', err.message || err);
            alert('Ocurrió un error al guardar la orden: ' + (err.message || 'Verifica los datos.'));
        }
    });
}