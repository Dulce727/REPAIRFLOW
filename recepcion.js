// recepcion.js - Lógica dinámica exclusiva para la Recepción, Inventario Seguro (RPC), Control de Saldos, Resguardo y Agenda de Técnicos

const HORARIOS_TALLER = [
    '09:00', '10:00', '11:00', '12:00',
    '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'
];

const URL_PORTAL_CLIENTE = 'https://repairflow-tau.vercel.app/cliente.html';

let listaTecnicosRecep = [];
let listaOrdenesRecep = [];
let listaInventarioRecep = [];
let folioAbandonoActivo = '';

// Estado del modal moderno de abonos
let ordenAbonoActiva = {
    folio: '',
    cliente: '',
    total: 0,
    anticipoActual: 0,
    metodo: 'Efectivo'
};

function renderBadgePrioridadRecep(prioridad) {
    const p = (prioridad || 'normal').toLowerCase().trim();
    if (p === 'urgente') {
        return `<span class="badge-urgente"><i class="fa-solid fa-fire"></i> Urgente</span>`;
    }
    if (p === 'garantia') {
        return `<span class="badge-garantia"><i class="fa-solid fa-shield-halved"></i> Garantía</span>`;
    }
    return '';
}

function mostrarToastRecepcion(titulo, mensaje) {
    const toast = document.getElementById('toastRecepcion');
    const elTit = document.getElementById('toastTitulo');
    const elMsg = document.getElementById('toastMensaje');
    if (!toast || !elTit || !elMsg) return;

    elTit.textContent = titulo;
    elMsg.textContent = mensaje;
    toast.style.display = 'flex';

    clearTimeout(window._toastTimerRecep);
    window._toastTimerRecep = setTimeout(() => {
        toast.style.display = 'none';
    }, 4200);
}

function formatearFechaLocalISORecep(fechaObj) {
    const anio = fechaObj.getFullYear();
    const mes = String(fechaObj.getMonth() + 1).padStart(2, '0');
    const dia = String(fechaObj.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
}

function horaAMinutosRecep(horaStr) {
    if (!horaStr) return null;
    const [h, m] = horaStr.slice(0, 5).split(':').map(Number);
    return h * 60 + (m || 0);
}

function calcularDiasEnEspera(orden) {
    const fechaBaseStr = orden.fecha_cita || orden.fecha || orden.created_at;
    if (!fechaBaseStr) return 0;

    const soloFecha = String(fechaBaseStr).slice(0, 10);
    const [anio, mes, dia] = soloFecha.split('-').map(Number);
    if (!anio || !mes || !dia) return 0;

    const fechaOrden = new Date(anio, mes - 1, dia, 12, 0, 0);
    const hoy = new Date();
    hoy.setHours(12, 0, 0, 0);

    const diffMs = hoy - fechaOrden;
    return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

document.addEventListener('DOMContentLoaded', async () => {
    const storedName = localStorage.getItem('userName');
    const badgeUser = document.getElementById('userNameRecepcion');
    if (badgeUser && storedName) {
        badgeUser.textContent = `${storedName} • Recepción`;
    }

    const btnLogout = document.getElementById('btnLogoutRecepcion');
    if (btnLogout) {
        btnLogout.addEventListener('click', () => {
            localStorage.removeItem('userName');
            localStorage.removeItem('userRole');
        });
    }

    const hoy = formatearFechaLocalISORecep(new Date());

    const inputFechaCita = document.getElementById('fecha-cita');
    const inputFiltroCal = document.getElementById('calendarioFechaFiltro');

    if (inputFechaCita && !inputFechaCita.value) inputFechaCita.value = hoy;
    if (inputFiltroCal && !inputFiltroCal.value) inputFiltroCal.value = hoy;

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

    document.getElementById('buscadorSaldosOrden')?.addEventListener('input', renderizarControlSaldos);
    document.getElementById('filtroEstadoSaldo')?.addEventListener('change', renderizarControlSaldos);
    document.getElementById('filtroResguardoEntregas')?.addEventListener('change', cargarEquiposListos);
    document.getElementById('buscadorStockRecepcion')?.addEventListener('input', renderizarStockRecepcion);
    document.getElementById('filtroDisponibilidadStock')?.addEventListener('change', renderizarStockRecepcion);

    inicializarModalAbono();
    inicializarModalAbandono();
    await cargarTecnicosYAgenda();
    await cargarStockRecepcion();
    await cargarEquiposListos();
    await cargarHistorialCortesRecepcion();
    inicializarFormulario();
    inicializarCorteCajaRecepcion();
});

function cambiarDiaCalendario(deltaDias) {
    const inputFiltroCal = document.getElementById('calendarioFechaFiltro');
    if (!inputFiltroCal || !inputFiltroCal.value) return;

    const [anio, mes, dia] = inputFiltroCal.value.split('-').map(Number);
    const fechaActual = new Date(anio, mes - 1, dia + deltaDias, 12, 0, 0);
    const nuevaFecha = formatearFechaLocalISORecep(fechaActual);

    inputFiltroCal.value = nuevaFecha;
    renderizarAgendaTecnicos(nuevaFecha);
}

// 1. Carga ingenieros, técnicos, órdenes y renderiza agenda + control de saldos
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
                .order('id', { ascending: false })
        ]);

        if (!errUsr && usuarios) {
            listaTecnicosRecep = usuarios;
            if (selectTecnico) {
                selectTecnico.innerHTML = '<option value="">Selecciona un responsable...</option>';
                usuarios.forEach(usr => {
                    const option = document.createElement('option');
                    const esIngeniero = (usr.rol || '').toLowerCase().includes('ingeniero');
                    const prefijo = esIngeniero ? 'Ing.' : 'Téc.';

                    option.value = usr.nombre;
                    option.textContent = `${prefijo} ${usr.nombre}`;
                    selectTecnico.appendChild(option);
                });
            }
        }

        if (!errOrd && ordenes) {
            listaOrdenesRecep = ordenes;
        }

        const fechaActiva = document.getElementById('calendarioFechaFiltro')?.value || formatearFechaLocalISORecep(new Date());
        renderizarAgendaTecnicos(fechaActiva);
        renderizarControlSaldos();

    } catch (err) {
        console.error('Error al cargar personal y agenda:', err);
    }
}

// =========================================================
// CONSULTA DE INVENTARIO / STOCK EN MOSTRADOR (VÍA RPC SEGURA)
// =========================================================
async function cargarStockRecepcion() {
    const tbody = document.getElementById('tablaStockRecepcion');
    if (!tbody || typeof supabaseClient === 'undefined') return;

    try {
        const { data: refacciones, error } = await supabaseClient
            .rpc('obtener_stock_recepcion');

        if (error) {
            console.error('Error RPC inventario:', error);
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="text-align: center; color: #dc2626; padding: 20px;">
                        Error al consultar inventario: ${error.message}
                    </td>
                </tr>
            `;
            return;
        }

        listaInventarioRecep = refacciones || [];

        const disponiblesCount = listaInventarioRecep.filter(r => (Number(r.stock) || 0) > 3).length;
        const bajoCount = listaInventarioRecep.filter(r => {
            const s = Number(r.stock) || 0;
            return s >= 1 && s <= 3;
        }).length;
        const agotadoCount = listaInventarioRecep.filter(r => (Number(r.stock) || 0) <= 0).length;

        const elDisp = document.getElementById('kpiStockDisponibles');
        const elBajo = document.getElementById('kpiStockBajo');
        const elAgot = document.getElementById('kpiStockAgotado');
        const elBadgeMenu = document.getElementById('badgeContadorStock');

        if (elDisp) elDisp.textContent = disponiblesCount;
        if (elBajo) elBajo.textContent = bajoCount;
        if (elAgot) elAgot.textContent = agotadoCount;
        if (elBadgeMenu) elBadgeMenu.textContent = disponiblesCount + bajoCount;

        renderizarStockRecepcion();
    } catch (err) {
        console.error('Error al cargar inventario en recepción:', err);
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="text-align: center; color: #dc2626; padding: 20px;">
                    No se pudo cargar el inventario: ${err.message || err}
                </td>
            </tr>
        `;
    }
}

function renderizarStockRecepcion() {
    const tbody = document.getElementById('tablaStockRecepcion');
    if (!tbody) return;

    const busqueda = (document.getElementById('buscadorStockRecepcion')?.value || '').toLowerCase().trim();
    const filtroDisp = document.getElementById('filtroDisponibilidadStock')?.value || 'todos';

    const filtradas = listaInventarioRecep.filter(item => {
        const stock = Number(item.stock) || 0;
        if (filtroDisp === 'disponible' && stock <= 0) return false;
        if (filtroDisp === 'bajo' && (stock < 1 || stock > 3)) return false;
        if (filtroDisp === 'agotado' && stock > 0) return false;

        if (!busqueda) return true;
        const sku = String(item.sku || '').toLowerCase();
        const nombre = String(item.nombre || item.descripcion || '').toLowerCase();
        const comp = String(item.compatibilidad || '').toLowerCase();
        const cat = String(item.categoria || '').toLowerCase();

        return sku.includes(busqueda) || nombre.includes(busqueda) || comp.includes(busqueda) || cat.includes(busqueda);
    });

    if (filtradas.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="text-align: center; color: #94a3b8; padding: 20px;">
                    No se encontraron refacciones con ese filtro.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtradas.map(item => {
        const stock = Number(item.stock) || 0;
        const precioVenta = Number(item.precio_venta) || 0;
        const nombrePieza = (item.nombre || item.descripcion || 'Refacción').replace(/'/g, "\\'");

        let badgeEstado = `<span class="badge-success"><i class="fa-solid fa-bolt"></i> Entrega inmediata</span>`;
        if (stock <= 0) {
            badgeEstado = `<span class="badge-danger"><i class="fa-solid fa-truck"></i> Pedir a proveedor</span>`;
        } else if (stock <= 3) {
            badgeEstado = `<span class="badge-pending"><i class="fa-solid fa-triangle-exclamation"></i> Últimas pzas</span>`;
        }

        return `
            <tr>
                <td class="mono-text" style="font-weight: 700; color: #475569;">${item.sku || 'N/A'}</td>
                <td>
                    <strong style="color: #0f172a;">${item.nombre || item.descripcion || ''}</strong>
                </td>
                <td style="font-size: 0.76rem; color: #475569;">${item.categoria || 'General'}</td>
                <td style="font-size: 0.76rem; color: #475569;">${item.compatibilidad || 'Universal'}</td>
                <td class="mono-text" style="text-align: center; font-weight: 800; color: ${stock <= 0 ? '#dc2626' : '#0f172a'};">
                    ${stock} pza${stock === 1 ? '' : 's'}
                </td>
                <td>${badgeEstado}</td>
                <td class="mono-text" style="text-align: right; font-weight: 800; color: #059669;">
                    $${precioVenta.toFixed(2)}
                </td>
                <td style="text-align: center;">
                    <button type="button" onclick="aplicarPrecioRefaccionAPresupuesto(${precioVenta}, '${nombrePieza}', ${stock})" class="btn-custom-secondary" style="font-size: 0.72rem; padding: 5px 9px;">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i> Usar precio
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

window.aplicarPrecioRefaccionAPresupuesto = function(precio, nombrePieza, stock) {
    const inputCosto = document.getElementById('costo-estimado');
    const inputFalla = document.getElementById('falla-reportada');

    if (inputCosto) {
        inputCosto.value = Number(precio || 0).toFixed(2);
    }

    if (inputFalla && !inputFalla.value.trim()) {
        inputFalla.value = `Cambio de ${nombrePieza}`;
    }

    if (typeof cambiarPestanaRecepcion === 'function') {
        cambiarPestanaRecepcion('tab-recepcion');
    }

    const avisoStock = stock <= 0
        ? '⚠️ Pieza agotada: recuerda avisar al cliente que se pedirá al proveedor.'
        : `✅ Hay ${stock} pza(s) en almacén para entrega rápida.`;

    mostrarToastRecepcion(
        `Cotización cargada: $${Number(precio || 0).toFixed(2)}`,
        `${nombrePieza} • ${avisoStock}`
    );
};

// =========================================================
// CONTROL DE SALDOS, ANTICIPOS Y MODAL MODERNO DE ABONOS
// =========================================================
function renderizarControlSaldos() {
    const tbody = document.getElementById('tablaControlSaldos');
    if (!tbody) return;

    const textoBusqueda = (document.getElementById('buscadorSaldosOrden')?.value || '').toLowerCase().trim();
    const filtroSaldo = document.getElementById('filtroEstadoSaldo')?.value || 'todos';

    const filtradas = listaOrdenesRecep.filter(o => {
        const total = Number(o.costo) || 0;
        const anticipo = Number(o.anticipo) || 0;
        const restante = Math.max(0, total - anticipo);

        if (filtroSaldo === 'pendiente' && restante <= 0) return false;
        if (filtroSaldo === 'liquidado' && restante > 0) return false;

        if (!textoBusqueda) return true;
        const folio = String(o.folio || '').toLowerCase();
        const cliente = String(o.cliente_nombre || '').toLowerCase();
        const equipo = String(o.equipo || '').toLowerCase();

        return folio.includes(textoBusqueda) || cliente.includes(textoBusqueda) || equipo.includes(textoBusqueda);
    });

    let sumaTotal = 0;
    let sumaAnticipo = 0;
    let sumaRestante = 0;

    filtradas.forEach(o => {
        const total = Number(o.costo) || 0;
        const anticipo = Number(o.anticipo) || 0;
        const restante = Math.max(0, total - anticipo);
        sumaTotal += total;
        sumaAnticipo += anticipo;
        sumaRestante += restante;
    });

    const elTotal = document.getElementById('kpiSaldosTotal');
    const elAnticipo = document.getElementById('kpiSaldosAnticipo');
    const elRestante = document.getElementById('kpiSaldosRestante');

    if (elTotal) elTotal.textContent = `$${sumaTotal.toFixed(2)}`;
    if (elAnticipo) elAnticipo.textContent = `$${sumaAnticipo.toFixed(2)}`;
    if (elRestante) elRestante.textContent = `$${sumaRestante.toFixed(2)}`;

    if (filtradas.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align: center; color: #94a3b8; padding: 20px;">
                    No se encontraron órdenes que coincidan con la búsqueda.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtradas.map(o => {
        const total = Number(o.costo) || 0;
        const anticipo = Number(o.anticipo) || 0;
        const restante = Math.max(0, total - anticipo);
        const pagadoCompleto = restante <= 0;
        const badgePrio = renderBadgePrioridadRecep(o.prioridad);

        return `
            <tr>
                <td class="mono-text" style="font-weight: 700; color: #059669;">
                    #${o.folio}
                    ${badgePrio ? `<div style="margin-top:3px;">${badgePrio}</div>` : ''}
                </td>
                <td>
                    <strong>${o.cliente_nombre || 'Cliente'}</strong>
                    <small style="display:block; color:#64748b; font-size:0.72rem;">${o.cliente_telefono || ''}</small>
                </td>
                <td>${o.equipo || ''}</td>
                <td><span class="${pagadoCompleto ? 'badge-success' : 'badge-pending'}">${o.estatus || 'Recibido'}</span></td>
                <td style="font-size: 0.76rem; color: #475569;">${o.metodo_pago || 'Efectivo'}</td>
                <td class="mono-text" style="text-align: right; font-weight: 600;">$${total.toFixed(2)}</td>
                <td class="mono-text" style="text-align: right; font-weight: 700; color: #059669;">$${anticipo.toFixed(2)}</td>
                <td class="mono-text" style="text-align: right; font-weight: 800; color: ${pagadoCompleto ? '#16a34a' : '#d97706'};">
                    $${restante.toFixed(2)}
                </td>
                <td style="text-align: center;">
                    ${pagadoCompleto
                        ? '<span class="badge-success"><i class="fa-solid fa-check-double"></i> Liquidado</span>'
                        : `<button onclick="abrirModalAbono('${o.folio}')" class="btn-custom-secondary" style="font-size: 0.73rem; padding: 5px 10px;">
                             <i class="fa-solid fa-plus"></i> Abonar
                           </button>`
                    }
                </td>
            </tr>
        `;
    }).join('');
}

window.abrirModalAbono = function(folio) {
    const orden = listaOrdenesRecep.find(o => String(o.folio) === String(folio));
    if (!orden) return;

    const total = Number(orden.costo) || 0;
    const anticipoActual = Number(orden.anticipo) || 0;
    const restante = Math.max(0, total - anticipoActual);

    ordenAbonoActiva = {
        folio: String(orden.folio),
        cliente: orden.cliente_nombre || 'Cliente',
        total,
        anticipoActual,
        metodo: orden.metodo_pago || 'Efectivo'
    };

    document.getElementById('abonoModalFolio').textContent = `#${ordenAbonoActiva.folio}`;
    document.getElementById('abonoModalCliente').textContent = ordenAbonoActiva.cliente;
    document.getElementById('abonoModalTotal').textContent = `$${total.toFixed(2)}`;
    document.getElementById('abonoModalActual').textContent = `$${anticipoActual.toFixed(2)}`;
    document.getElementById('abonoModalRestante').textContent = `$${restante.toFixed(2)}`;

    const mitad = +(restante / 2).toFixed(2);
    const btnLiquidar = document.getElementById('btnChipLiquidar');
    const btnMitad = document.getElementById('btnChipMitad');

    if (btnLiquidar) {
        btnLiquidar.innerHTML = `<i class="fa-solid fa-check-double"></i> Liquidar todo ($${restante.toFixed(2)})`;
        btnLiquidar.onclick = () => {
            document.getElementById('inputMontoAbonoModal').value = restante.toFixed(2);
            actualizarVistaPreviaAbono();
        };
    }

    if (btnMitad) {
        btnMitad.textContent = `50% restante ($${mitad.toFixed(2)})`;
        btnMitad.onclick = () => {
            document.getElementById('inputMontoAbonoModal').value = mitad.toFixed(2);
            actualizarVistaPreviaAbono();
        };
    }

    const inputMonto = document.getElementById('inputMontoAbonoModal');
    inputMonto.max = restante.toFixed(2);
    inputMonto.value = restante.toFixed(2);

    seleccionarMetodoAbono(ordenAbonoActiva.metodo);
    actualizarVistaPreviaAbono();

    const modal = document.getElementById('modalAbonoCaja');
    modal.style.display = 'flex';
    setTimeout(() => inputMonto.select(), 60);
};

window.cerrarModalAbono = function() {
    const modal = document.getElementById('modalAbonoCaja');
    if (modal) modal.style.display = 'none';
};

window.seleccionarMetodoAbono = function(metodo) {
    ordenAbonoActiva.metodo = metodo;
    document.querySelectorAll('.metodo-pill-btn').forEach(btn => {
        btn.classList.toggle('selected', btn.dataset.metodo === metodo);
    });
};

function actualizarVistaPreviaAbono() {
    const inputMonto = document.getElementById('inputMontoAbonoModal');
    const previewEl = document.getElementById('previewNuevoRestante');
    if (!inputMonto || !previewEl) return;

    const abono = Math.max(0, parseFloat(inputMonto.value) || 0);
    const restanteActual = Math.max(0, ordenAbonoActiva.total - ordenAbonoActiva.anticipoActual);
    const nuevoRestante = Math.max(0, restanteActual - abono);

    previewEl.textContent = `$${nuevoRestante.toFixed(2)}`;
    previewEl.style.color = nuevoRestante === 0 ? '#059669' : '#d97706';
}

function inicializarModalAbono() {
    const modal = document.getElementById('modalAbonoCaja');
    const inputMonto = document.getElementById('inputMontoAbonoModal');
    const formAbono = document.getElementById('formRegistrarAbonoModal');

    modal?.addEventListener('click', (e) => {
        if (e.target === modal) cerrarModalAbono();
    });

    inputMonto?.addEventListener('input', actualizarVistaPreviaAbono);

    formAbono?.addEventListener('submit', async (e) => {
        e.preventDefault();

        const montoAbono = parseFloat(inputMonto.value);
        const restanteActual = Math.max(0, ordenAbonoActiva.total - ordenAbonoActiva.anticipoActual);

        if (isNaN(montoAbono) || montoAbono <= 0) {
            mostrarToastRecepcion('Monto inválido', 'Ingresa una cantidad mayor a $0.00.');
            return;
        }

        const montoAplicado = Math.min(restanteActual, montoAbono);
        const nuevoAnticipo = +(ordenAbonoActiva.anticipoActual + montoAplicado).toFixed(2);
        const nuevoRestante = Math.max(0, +(ordenAbonoActiva.total - nuevoAnticipo).toFixed(2));

        const { error } = await supabaseClient
            .from('ordenes')
            .update({
                anticipo: nuevoAnticipo,
                metodo_pago: ordenAbonoActiva.metodo
            })
            .eq('folio', ordenAbonoActiva.folio);

        if (error) {
            mostrarToastRecepcion('Error al guardar', error.message);
            return;
        }

        const recepcionista = localStorage.getItem('userName') || 'Recepción';
        await supabaseClient
            .from('historial_orden')
            .insert([{
                folio: ordenAbonoActiva.folio,
                usuario: recepcionista,
                accion: 'Abono Registrado en Caja',
                detalle: `Abono: $${montoAplicado.toFixed(2)} (${ordenAbonoActiva.metodo}) • Anticipo acumulado: $${nuevoAnticipo.toFixed(2)} • Resta: $${nuevoRestante.toFixed(2)}`
            }]);

        cerrarModalAbono();
        mostrarToastRecepcion(
            `¡Abono de $${montoAplicado.toFixed(2)} registrado!`,
            `Folio #${ordenAbonoActiva.folio} • Anticipo: $${nuevoAnticipo.toFixed(2)} • Resta: $${nuevoRestante.toFixed(2)}`
        );

        await cargarTecnicosYAgenda();
        await cargarEquiposListos();
    });
}

// Renderiza semáforo de carga y tabla horaria por ingeniero/técnico
function renderizarAgendaTecnicos(fechaISO) {
    const resumenDiv = document.getElementById('resumenCargaTecnicosRecepcion');
    const theadRow = document.getElementById('encabezadoCalendarioTecnicos');
    const tbody = document.getElementById('cuerpoCalendarioTecnicos');

    if (!resumenDiv || !theadRow || !tbody) return;

    resumenDiv.innerHTML = listaTecnicosRecep.map(tec => {
        const esIngeniero = (tec.rol || '').toLowerCase().includes('ingeniero');
        const prefijo = esIngeniero ? 'Ing.' : 'Téc.';

        const activas = listaOrdenesRecep.filter(o =>
            o.tecnico &&
            o.tecnico.toLowerCase().includes(tec.nombre.toLowerCase()) &&
            (o.estatus || '').toLowerCase() !== 'entregado' &&
            (o.estatus || '').toLowerCase() !== 'abandonado'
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

    theadRow.innerHTML = '<th style="width: 90px;">Hora</th>' +
        listaTecnicosRecep.map(tec => {
            const prefijo = (tec.rol || '').toLowerCase().includes('ingeniero') ? 'Ing.' : 'Téc.';
            return `<th>${prefijo} ${tec.nombre}</th>`;
        }).join('');

    tbody.innerHTML = HORARIOS_TALLER.map(hora => {
        const slotMin = horaAMinutosRecep(hora);

        const celdas = listaTecnicosRecep.map(tec => {
            const citaOcupada = listaOrdenesRecep.find(o => {
                const mismoTec = o.tecnico && o.tecnico.toLowerCase().includes(tec.nombre.toLowerCase());
                const mismaFecha = (o.fecha_cita || o.fecha) === fechaISO;
                const estLower = (o.estatus || '').toLowerCase();
                const activa = estLower !== 'entregado' && estLower !== 'abandonado';
                if (!mismoTec || !mismaFecha || !activa || !o.hora_cita) return false;

                const iniMin = horaAMinutosRecep(o.hora_cita);
                const finMin = o.hora_fin ? horaAMinutosRecep(o.hora_fin) : (iniMin + 60);

                return slotMin >= iniMin && slotMin < finMin;
            });

            if (citaOcupada) {
                const rango = citaOcupada.hora_fin
                    ? `(${citaOcupada.hora_cita.slice(0, 5)}-${citaOcupada.hora_fin.slice(0, 5)})`
                    : '';
                return `
                    <td class="slot-ocupado">
                        <strong>Ocupado (#${citaOcupada.folio})</strong>
                        <small style="display: block; font-size: 10.5px;">${citaOcupada.equipo} ${rango}</small>
                    </td>
                `;
            }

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

window.seleccionarHorarioCalendario = function(nombreExactoTecnico, fechaISO, hora) {
    const selectTec = document.getElementById('tecnico-asignado');
    const inputFecha = document.getElementById('fecha-cita');
    const selectHora = document.getElementById('hora-cita');

    if (selectTec) selectTec.value = nombreExactoTecnico;
    if (inputFecha) inputFecha.value = fechaISO;
    if (selectHora) selectHora.value = hora;

    selectTec?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

// =========================================================
// 2. ENTREGAS, RECORDATORIOS WHATSAPP Y RESGUARDO / ABANDONO
// =========================================================
async function cargarEquiposListos() {
    const tabla = document.getElementById('tablaEquiposEntrega');
    if (!tabla) return;

    const filtroResguardo = document.getElementById('filtroResguardoEntregas')?.value || 'activos';

    try {
        let query = supabaseClient.from('ordenes').select('*');

        if (filtroResguardo === 'abandonados') {
            query = query.eq('estatus', 'Abandonado');
        } else {
            query = query.or('estatus.eq.Listo para Entrega,estatus.eq.Listo,etapa_index.eq.5');
        }

        const { data: ordenes, error } = await query;
        if (error) throw error;

        let filtradas = ordenes || [];
        if (filtroResguardo === 'rezagados') {
            filtradas = filtradas.filter(o => calcularDiasEnEspera(o) >= 15);
        }

        if (filtradas.length === 0) {
            tabla.innerHTML = `
                <tr>
                    <td colspan="9" style="text-align: center; color: #94a3b8; padding: 18px;">
                        No hay equipos en esta categoría.
                    </td>
                </tr>
            `;
            return;
        }

        tabla.innerHTML = filtradas.map(orden => {
            const total = Number(orden.costo) || 0;
            const anticipo = Number(orden.anticipo) || 0;
            const restante = Math.max(0, total - anticipo);
            const dias = calcularDiasEnEspera(orden);
            const esAbandonado = (orden.estatus || '').toLowerCase() === 'abandonado';
            const badgePrio = renderBadgePrioridadRecep(orden.prioridad);

            let badgeTiempo = `<span class="badge-success">${dias} día${dias === 1 ? '' : 's'}</span>`;
            if (dias >= 30) {
                badgeTiempo = `<span class="badge-danger"><i class="fa-solid fa-clock"></i> ${dias} días • Almacenaje</span>`;
            } else if (dias >= 15) {
                badgeTiempo = `<span class="badge-pending"><i class="fa-solid fa-bell"></i> ${dias} días • Rezagado</span>`;
            }

            return `
                <tr>
                    <td class="mono-text" style="font-weight: 700; color: #0f172a;">
                        #${orden.folio}
                        ${badgePrio ? `<div style="margin-top:3px;">${badgePrio}</div>` : ''}
                    </td>
                    <td>
                        <strong>${orden.cliente_nombre || 'Cliente'}</strong>
                        <small style="display:block; color:#64748b; font-size:0.71rem;">${orden.cliente_telefono || 'Sin teléfono'}</small>
                    </td>
                    <td>${orden.equipo}</td>
                    <td>${badgeTiempo}</td>
                    <td class="mono-text" style="text-align: right;">$${total.toFixed(2)}</td>
                    <td class="mono-text" style="text-align: right; color: #059669; font-weight: 600;">$${anticipo.toFixed(2)}</td>
                    <td class="mono-text" style="text-align: right; color: #d97706; font-weight: 800;">$${restante.toFixed(2)}</td>
                    <td style="text-align: center;">
                        <button onclick="enviarRecordatorioWhatsApp('${orden.folio}')" class="btn-whatsapp-mini" title="Enviar mensaje por WhatsApp y registrar evidencia">
                            <i class="fa-brands fa-whatsapp"></i> Avisar
                        </button>
                    </td>
                    <td style="text-align: center;">
                        <div style="display: inline-flex; gap: 5px; align-items: center;">
                            <button onclick="cobrarYEntregar('${orden.folio}')" class="btn-custom-primary" style="background: #16a34a; font-size: 11px; padding: 5px 9px;">
                                <i class="fa-solid fa-hand-holding-dollar"></i> Cobrar $${restante.toFixed(2)}
                            </button>
                            ${!esAbandonado && dias >= 30
                                ? `<button onclick="abrirModalAbandono('${orden.folio}')" class="btn-abandono-mini" title="Mover equipo a estatus de abandono">
                                     <i class="fa-solid fa-box-archive"></i> Abandono
                                   </button>`
                                : ''
                            }
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

    } catch (err) {
        console.error('Error al obtener equipos listos:', err);
    }
}

window.enviarRecordatorioWhatsApp = async function(folio) {
    const orden = listaOrdenesRecep.find(o => String(o.folio) === String(folio));
    if (!orden) return;

    const telLimpio = String(orden.cliente_telefono || '').replace(/\D/g, '');
    if (!telLimpio) {
        mostrarToastRecepcion('Sin teléfono', 'Esta orden no tiene un número de WhatsApp registrado.');
        return;
    }

    const telefonoMX = telLimpio.length === 10 ? `52${telLimpio}` : telLimpio;
    const total = Number(orden.costo) || 0;
    const anticipo = Number(orden.anticipo) || 0;
    const restante = Math.max(0, total - anticipo);
    const dias = calcularDiasEnEspera(orden);
    const linkRastreo = `${URL_PORTAL_CLIENTE}?folio=${encodeURIComponent(orden.folio)}`;

    const avisoAlmacenaje = dias >= 30
        ? ` Te recordamos que al cumplir 30 días en espera aplica cargo por almacenaje conforme a las políticas de tu ticket.`
        : '';

    const mensaje = `Hola ${orden.cliente_nombre || ''}, te saludamos de *RepairFlow*. Tu equipo *${orden.equipo}* (Folio *#${orden.folio}*) está listo para entrega. Tu saldo restante es de *$${restante.toFixed(2)} MXN*.${avisoAlmacenaje} Consulta el detalle de tu orden aquí: ${linkRastreo} ¡Te esperamos en recepción!`;

    const recepcionista = localStorage.getItem('userName') || 'Recepción';
    await supabaseClient
        .from('historial_orden')
        .insert([{
            folio: String(folio),
            usuario: recepcionista,
            accion: 'Recordatorio de Entrega (WhatsApp)',
            detalle: `Notificación enviada al ${orden.cliente_telefono} (${dias} días en espera) • Saldo restante: $${restante.toFixed(2)}`
        }]);

    mostrarToastRecepcion('Recordatorio registrado', `Abriendo WhatsApp para ${orden.cliente_nombre} (#${folio})...`);
    window.open(`https://wa.me/${telefonoMX}?text=${encodeURIComponent(mensaje)}`, '_blank');
};

window.abrirModalAbandono = function(folio) {
    const orden = listaOrdenesRecep.find(o => String(o.folio) === String(folio));
    if (!orden) return;

    folioAbandonoActivo = String(orden.folio);
    document.getElementById('abandonoModalFolio').textContent = `#${folioAbandonoActivo}`;
    document.getElementById('abandonoModalEquipo').textContent = orden.equipo || 'Equipo';
    document.getElementById('abandonoModalCliente').textContent = orden.cliente_nombre || 'Cliente';
    document.getElementById('notasAbandonoModal').value = '';

    document.getElementById('modalAbandonoCaja').style.display = 'flex';
};

window.cerrarModalAbandono = function() {
    const modal = document.getElementById('modalAbandonoCaja');
    if (modal) modal.style.display = 'none';
};

function inicializarModalAbandono() {
    const modal = document.getElementById('modalAbandonoCaja');
    const btnConfirmar = document.getElementById('btnConfirmarAbandono');

    modal?.addEventListener('click', (e) => {
        if (e.target === modal) cerrarModalAbandono();
    });

    btnConfirmar?.addEventListener('click', async () => {
        const nota = document.getElementById('notasAbandonoModal').value.trim();
        if (!nota) {
            mostrarToastRecepcion('Falta nota', 'Indica la evidencia de notificación y ubicación de resguardo.');
            return;
        }

        const { error } = await supabaseClient
            .from('ordenes')
            .update({ estatus: 'Abandonado' })
            .eq('folio', folioAbandonoActivo);

        if (error) {
            mostrarToastRecepcion('Error', error.message);
            return;
        }

        const recepcionista = localStorage.getItem('userName') || 'Recepción';
        await supabaseClient
            .from('historial_orden')
            .insert([{
                folio: folioAbandonoActivo,
                usuario: recepcionista,
                accion: 'Equipo Declarado en Abandono',
                detalle: nota
            }]);

        cerrarModalAbandono();
        mostrarToastRecepcion(`Folio #${folioAbandonoActivo} en Abandono`, 'Trasladado a almacén de resguardo con bitácora registrada.');
        await cargarTecnicosYAgenda();
        await cargarEquiposListos();
    });
}

// 3. Procesar el cobro y entrega de un equipo
async function cobrarYEntregar(folio) {
    const ordenActual = listaOrdenesRecep.find(o => String(o.folio) === String(folio));
    const costoTotal = ordenActual ? (Number(ordenActual.costo) || 0) : 0;
    const anticipoPrev = ordenActual ? (Number(ordenActual.anticipo) || 0) : 0;
    const saldoPendiente = Math.max(0, costoTotal - anticipoPrev);

    if (!confirm(`¿Confirmar cobro del saldo restante ($${saldoPendiente.toFixed(2)}) y entrega del folio #${folio}?`)) return;

    try {
        const { error } = await supabaseClient
            .from('ordenes')
            .update({
                estatus: 'Entregado',
                anticipo: Math.max(costoTotal, anticipoPrev)
            })
            .eq('folio', folio);

        if (!error) {
            const recepcionista = localStorage.getItem('userName') || 'Recepción';
            await supabaseClient
                .from('historial_orden')
                .insert([{
                    folio: String(folio),
                    usuario: recepcionista,
                    accion: 'Orden Entregada y Liquidada',
                    detalle: `Cobro final: $${saldoPendiente.toFixed(2)} • Total liquidado: $${costoTotal.toFixed(2)}`
                }]);

            mostrarToastRecepcion(`¡Folio #${folio} entregado!`, `Saldo liquidado: $${saldoPendiente.toFixed(2)}`);
            await cargarEquiposListos();
            await cargarTecnicosYAgenda();
        } else {
            mostrarToastRecepcion('Error al entregar', error.message);
        }
    } catch (err) {
        console.error('Error al entregar equipo:', err);
    }
}

// 4. Manejar el guardado de nueva recepción y generación de ticket térmico 80mm + QR + Talón
function inicializarFormulario() {
    const form = document.getElementById('form-nueva-recepcion');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const hoyLocal = formatearFechaLocalISORecep(new Date());
        const tecnicoSeleccionado = document.getElementById('tecnico-asignado').value;
        const fechaCita = document.getElementById('fecha-cita')?.value || hoyLocal;
        const horaCita = document.getElementById('hora-cita')?.value || '09:00';
        const metodoPago = document.getElementById('metodo-pago')?.value || 'Efectivo';
        const prioridadOrden = document.getElementById('prioridad-orden')?.value || 'normal';

        if (tecnicoSeleccionado) {
            const citaMin = horaAMinutosRecep(horaCita);

            const hayChoque = listaOrdenesRecep.some(o => {
                const mismoTec = o.tecnico && o.tecnico.toLowerCase().includes(tecnicoSeleccionado.toLowerCase());
                const mismaFecha = (o.fecha_cita || o.fecha) === fechaCita;
                const estLower = (o.estatus || '').toLowerCase();
                const activa = estLower !== 'entregado' && estLower !== 'abandonado';
                if (!mismoTec || !mismaFecha || !activa || !o.hora_cita) return false;

                const iniMin = horaAMinutosRecep(o.hora_cita);
                const finMin = o.hora_fin ? horaAMinutosRecep(o.hora_fin) : (iniMin + 60);

                return citaMin >= iniMin && citaMin < finMin;
            });

            if (hayChoque) {
                const confirmarChoque = confirm(
                    `⚠️ ${tecnicoSeleccionado} ya tiene un equipo programado el ${fechaCita} en el bloque de las ${horaCita}.\n¿Deseas asignarlo de todas formas?`
                );
                if (!confirmarChoque) return;
            }
        }

        const nuevoFolio = String(Math.floor(100000 + Math.random() * 900000));
        const costoVal = parseFloat(document.getElementById('costo-estimado').value) || 0;
        const anticipoVal = parseFloat(document.getElementById('anticipo').value) || 0;
        const restanteVal = Math.max(0, costoVal - anticipoVal);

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
            prioridad: prioridadOrden,
            costo: costoVal,
            anticipo: anticipoVal,
            metodo_pago: metodoPago,
            tecnico: tecnicoSeleccionado,
            fecha_cita: fechaCita,
            hora_cita: horaCita,
            estatus: 'Recibido',
            etapa_index: 0,
            fecha: hoyLocal
        };

        try {
            const { error } = await supabaseClient
                .from('ordenes')
                .insert([nuevaOrden]);

            if (error) throw error;

            const etiquetaPrioridad = prioridadOrden === 'urgente'
                ? ' • PRIORIDAD URGENTE'
                : (prioridadOrden === 'garantia' ? ' • GARANTÍA' : '');

            const recepcionista = localStorage.getItem('userName') || 'Recepción';
            await supabaseClient
                .from('historial_orden')
                .insert([{
                    folio: nuevoFolio,
                    usuario: recepcionista,
                    accion: 'Orden Recepcionada',
                    detalle: `${nuevaOrden.tipo_dispositivo} ${nuevaOrden.equipo}${etiquetaPrioridad} • Total: $${costoVal.toFixed(2)} • Anticipo: $${anticipoVal.toFixed(2)} • Resta: $${restanteVal.toFixed(2)} (${metodoPago})`
                }]);

            // Llenar comprobante principal
            document.getElementById('ticketFolio').innerText = `#${nuevoFolio}`;
            
            const elBadgeTicket = document.getElementById('ticketPrioridadBadge');
            if (elBadgeTicket) {
                if (prioridadOrden === 'urgente') {
                    elBadgeTicket.style.display = 'inline-block';
                    elBadgeTicket.innerText = 'SERVICIO URGENTE';
                } else if (prioridadOrden === 'garantia') {
                    elBadgeTicket.style.display = 'inline-block';
                    elBadgeTicket.innerText = 'SERVICIO DE GARANTÍA';
                } else {
                    elBadgeTicket.style.display = 'none';
                }
            }

            document.getElementById('ticketFecha').innerText = new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
            document.getElementById('ticketCliente').innerText = nuevaOrden.cliente_nombre;
            document.getElementById('ticketTelefono').innerText = nuevaOrden.cliente_telefono;
            document.getElementById('ticketEquipo').innerText = `${nuevaOrden.tipo_dispositivo} ${nuevaOrden.equipo}`;

            const rowSerie = document.getElementById('rowTicketSerie');
            if (rowSerie) {
                if (nuevaOrden.serie_imei) {
                    rowSerie.style.display = 'block';
                    document.getElementById('ticketSerie').innerText = nuevaOrden.serie_imei;
                } else {
                    rowSerie.style.display = 'none';
                }
            }

            document.getElementById('ticketFalla').innerText = nuevaOrden.falla;

            const rowObs = document.getElementById('rowTicketObs');
            if (rowObs) {
                if (nuevaOrden.diagnostico) {
                    rowObs.style.display = 'block';
                    document.getElementById('ticketObservaciones').innerText = nuevaOrden.diagnostico;
                } else {
                    rowObs.style.display = 'none';
                }
            }
            
            const elTicketCita = document.getElementById('ticketCita');
            if (elTicketCita) elTicketCita.innerText = `${fechaCita} ${horaCita}`;
            
            document.getElementById('ticketCosto').innerText = costoVal.toFixed(2);
            const elTicketMetodo = document.getElementById('ticketMetodo');
            if (elTicketMetodo) elTicketMetodo.innerText = metodoPago;
            document.getElementById('ticketAnticipo').innerText = anticipoVal.toFixed(2);
            const elTicketRestante = document.getElementById('ticketRestante');
            if (elTicketRestante) elTicketRestante.innerText = restanteVal.toFixed(2);

            // Generar QR apuntando directo a tu URL oficial en Vercel
            const urlSeguimiento = `${URL_PORTAL_CLIENTE}?folio=${encodeURIComponent(nuevoFolio)}`;
            const qrImg = document.getElementById('ticketQrImg');
            if (qrImg) {
                qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(urlSeguimiento)}`;
            }

            // Llenar talón recortable para pegar en el equipo
            document.getElementById('talonFolio').innerText = `#${nuevoFolio}`;
            document.getElementById('talonPrioridad').innerText = prioridadOrden.toUpperCase();
            document.getElementById('talonCliente').innerText = nuevaOrden.cliente_nombre;
            document.getElementById('talonEquipo').innerText = `${nuevaOrden.tipo_dispositivo} ${nuevaOrden.equipo}`;
            document.getElementById('talonFalla').innerText = nuevaOrden.falla;

            document.getElementById('modalTicket').style.display = 'flex';
            form.reset();

            const hoyRestaurado = formatearFechaLocalISORecep(new Date());
            if (document.getElementById('fecha-cita')) document.getElementById('fecha-cita').value = hoyRestaurado;
            await cargarTecnicosYAgenda();

        } catch (err) {
            console.error('Error al registrar la recepción:', err.message || err);
            mostrarToastRecepcion('Error al registrar', err.message || 'Verifica los datos.');
        }
    });
}

// =========================================================
// 5. ARQUEO Y CORTE DE CAJA DESDE RECEPCIÓN
// =========================================================
async function sincronizarCortesLocalesASupabase() {
    if (typeof supabaseClient === 'undefined') return;

    const locales = JSON.parse(localStorage.getItem('repairflow_cortes_caja') || '[]');
    if (locales.length === 0) return;

    const { data: remotos, error: errSelect } = await supabaseClient
        .from('cortes_caja')
        .select('fecha, responsable, efectivo_contado');

    if (errSelect) return;

    const pendientes = locales.filter(loc => {
        const tsLoc = new Date(loc.fecha).getTime();
        return !(remotos || []).some(rem => {
            const tsRem = new Date(rem.fecha).getTime();
            const mismaFecha = Math.abs(tsLoc - tsRem) < 5000;
            const mismoResp = (rem.responsable || '').trim() === (loc.responsable || '').trim();
            const mismoMonto = Math.abs((Number(rem.efectivo_contado) || 0) - (Number(loc.efectivo_contado) || 0)) < 0.01;
            return mismaFecha && mismoResp && mismoMonto;
        });
    });

    if (pendientes.length > 0) {
        const registrosLimpios = pendientes.map(c => ({
            fecha: c.fecha,
            responsable: c.responsable || 'Recepción',
            efectivo_esperado: Number(c.efectivo_esperado) || 0,
            efectivo_contado: Number(c.efectivo_contado) || 0,
            diferencia: Number(c.diferencia) || 0,
            cobros_digitales: Number(c.cobros_digitales) || 0,
            total_dia: Number(c.total_dia) || 0,
            observaciones: c.observaciones || 'Sin observaciones'
        }));

        const { error: errSync } = await supabaseClient
            .from('cortes_caja')
            .insert(registrosLimpios);

        if (!errSync) {
            localStorage.removeItem('repairflow_cortes_caja');
        } else {
            console.error('Error al sincronizar cortes pendientes:', errSync.message);
        }
    } else {
        localStorage.removeItem('repairflow_cortes_caja');
    }
}

function inicializarCorteCajaRecepcion() {
    const formCorte = document.getElementById('formCorteRecepcion');
    if (!formCorte) return;

    formCorte.addEventListener('submit', async (e) => {
        e.preventDefault();

        const montoContado = parseFloat(document.getElementById('rec-monto-efectivo').value) || 0;
        const turno = document.getElementById('rec-turno').value;
        const observaciones = document.getElementById('rec-observaciones-corte').value.trim();
        const recepcionista = localStorage.getItem('userName') || 'Recepción';

        if (!confirm(`¿Confirmar cierre de caja por $${montoContado.toFixed(2)} MXN (${turno})?`)) {
            return;
        }

        let efectivoEsperado = 0;
        let cobrosDigitales = 0;

        try {
            const { data: ordenes } = await supabaseClient.from('ordenes').select('*');
            (ordenes || []).forEach(o => {
                const est = (o.estatus || '').toLowerCase();
                const fin = est === 'entregado' || est === 'listo para entrega' || est === 'listo' || Number(o.etapa_index) === 5;
                const ant = Number(o.anticipo) || 0;
                const cos = Number(o.costo) || 0;
                const cobrado = fin ? Math.max(cos, ant) : ant;
                const metodo = (o.metodo_pago || '').toLowerCase();

                if (cobrado > 0) {
                    if (metodo.includes('tarjeta') || metodo.includes('transfer') || metodo.includes('digital')) {
                        cobrosDigitales += cobrado;
                    } else if (metodo.includes('efectivo')) {
                        efectivoEsperado += cobrado;
                    } else {
                        if (fin && cos > ant) {
                            efectivoEsperado += ant;
                            cobrosDigitales += (cos - ant);
                        } else {
                            efectivoEsperado += cobrado;
                        }
                    }
                }
            });
        } catch (errCalc) {
            console.error('Error al calcular efectivo esperado:', errCalc);
        }

        const diferencia = montoContado - efectivoEsperado;
        const registroCorte = {
            fecha: new Date().toISOString(),
            responsable: `${recepcionista} (${turno})`,
            efectivo_esperado: efectivoEsperado,
            efectivo_contado: montoContado,
            diferencia: diferencia,
            cobros_digitales: cobrosDigitales,
            total_dia: efectivoEsperado + cobrosDigitales,
            observaciones: observaciones || 'Sin observaciones'
        };

        const { error } = await supabaseClient
            .from('cortes_caja')
            .insert([registroCorte]);

        if (error) {
            console.error('Error al guardar corte en Supabase:', error);
            mostrarToastRecepcion('Error al guardar en base de datos', error.message);
            return;
        }

        mostrarToastRecepcion('¡Corte guardado en Base de Datos!', `Efectivo reportado: $${montoContado.toFixed(2)} MXN`);
        formCorte.reset();
        await cargarHistorialCortesRecepcion();
    });
}

async function cargarHistorialCortesRecepcion() {
    const tbody = document.getElementById('tablaCortesRecepcion');
    if (!tbody) return;

    await sincronizarCortesLocalesASupabase();

    const { data, error } = await supabaseClient
        .from('cortes_caja')
        .select('*')
        .order('fecha', { ascending: false })
        .limit(15);

    if (error) {
        console.error('Error al leer cortes_caja:', error);
        tbody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align: center; color: #dc2626; padding: 18px;">
                    Error al cargar historial: ${error.message}
                </td>
            </tr>
        `;
        return;
    }

    const registros = data || [];

    if (registros.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align: center; color: #94a3b8; padding: 18px;">
                    Aún no se han realizado cortes de caja registrados.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = registros.map(c => `
        <tr>
            <td style="font-family: 'JetBrains Mono', monospace;">${new Date(c.fecha).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</td>
            <td style="font-weight: 600; color: #0f172a;">${c.responsable || 'Recepción'}</td>
            <td style="font-family: 'JetBrains Mono', monospace;"><strong>$${(Number(c.efectivo_contado) || 0).toFixed(2)}</strong></td>
            <td>${c.observaciones || 'Sin observaciones'}</td>
            <td><span class="badge-success"><i class="fa-solid fa-check"></i> Guardado en BD</span></td>
        </tr>
    `).join('');
}