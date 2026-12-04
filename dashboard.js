let cacheRefacciones = [];
let cacheTecnicos = [];
let cacheOrdenes = [];
let cacheCortesCaja = [];
let cacheActividades = [];
let folioEnGestion = null;
let folioCambioTecnico = null;
let chartIngresosInstancia = null;
let chartIngenierosInstancia = null;

let estadoFinanzasActual = {
    efectivoEsperado: 0,
    cobrosDigitales: 0,
    totalDia: 0,
    ordenesContadas: 0
};

document.addEventListener('DOMContentLoaded', async () => {

    // --- 0. MOSTRAR NOMBRE DEL USUARIO Y CERRAR SESIÓN ---
    const storedName = localStorage.getItem('userName');
    const userBadge = document.getElementById('userNameDisplay');
    if (userBadge && storedName) {
        userBadge.textContent = storedName;
    }

    const btnLogout = document.getElementById('btnLogout');
    if (btnLogout) {
        btnLogout.addEventListener('click', () => {
            localStorage.removeItem('userName');
            localStorage.removeItem('userRole');
        });
    }

    // --- 1. NAVEGACIÓN POR PESTAÑAS ---
    const navTabs = document.querySelectorAll('.sidebar-nav .nav-item, .nav-tab');
    const tabContents = document.querySelectorAll('.tab-content');

    function activateTab(targetTabId) {
        if (!targetTabId) return;

        navTabs.forEach(t => t.classList.remove('active'));
        tabContents.forEach(c => c.classList.remove('active'));

        const activeNav = document.querySelector(`[data-tab="${targetTabId}"]`);
        const activeContent = document.getElementById(targetTabId);

        if (activeNav) activeNav.classList.add('active');
        if (activeContent) activeContent.classList.add('active');
    }

    navTabs.forEach(tab => {
        tab.addEventListener('click', async (e) => {
            e.preventDefault();
            const targetTab = tab.getAttribute('data-tab');
            activateTab(targetTab);

            if (targetTab === 'tab-tecnicos') {
                await cargarTecnicosTaller();
                await cargarOrdenesAsignadas();
            } else if (targetTab === 'tab-admin') {
                await cargarPanelGeneralAdmin();
                await cargarStockCriticoAdmin();
            } else if (targetTab === 'tab-finanzas') {
                await cargarFinanzasDinamicas();
                await cargarHistorialCortes();
            }
        });
    });

    // --- 2. ACCIONES SECUNDARIAS DE BOTONES ---
    const btnReporteComisiones = document.getElementById('btnReporteComisiones');
    if (btnReporteComisiones) {
        btnReporteComisiones.addEventListener('click', () => {
            abrirModalReporteEjecutivo();
        });
    }

    const btnActualizarFinanzas = document.getElementById('btnActualizarFinanzas');
    if (btnActualizarFinanzas) {
        btnActualizarFinanzas.addEventListener('click', async () => {
            await cargarFinanzasDinamicas();
            await cargarHistorialCortes();
        });
    }

    // Delegación de eventos para botones de acción en las tablas
    document.addEventListener('click', async (e) => {
        if (e.target && e.target.classList.contains('btn-action')) {
            const textoBoton = e.target.textContent.trim();
            const tr = e.target.closest('tr');
            const primerColTexto = tr ? tr.querySelector('td:first-child')?.textContent.trim() : '';

            if (textoBoton === 'Gestionar') {
                const folioLimpio = primerColTexto.replace('#', '');
                if (folioLimpio) await abrirModalGestion(folioLimpio);
            } else if (textoBoton === 'Editar') {
                const idRefaccion = e.target.getAttribute('data-id');
                abrirModalEditarRefaccion(idRefaccion, primerColTexto);
            } else if (textoBoton === 'Cambiar Téc.') {
                const folioLimpio = primerColTexto.replace('#', '');
                if (folioLimpio) await abrirModalCambiarTecnico(folioLimpio);
            }
        }
    });

    // --- 3. INICIALIZAR EVENTOS DE FORMULARIOS, MODALES Y FILTROS ---
    inicializarFormularioRecepcion(activateTab);
    inicializarModalRefaccion();
    inicializarModalGestionOrden();
    inicializarModalCambiarTecnico();
    inicializarFiltrosInventario();
    inicializarFormularioConfig();
    inicializarSistemaReportesYExcel();

    // --- 4. CARGAR DATOS EN TIEMPO REAL DESDE SUPABASE ---
    await cargarPanelGeneralAdmin();
    await cargarStockCriticoAdmin();
    await cargarInventarioCompleto();
    await cargarTecnicosTaller();
    await cargarOrdenesAsignadas();
    await cargarFinanzasDinamicas();
    await cargarHistorialCortes();
});

function esOrdenFinalizada(orden) {
    const est = (orden.estatus || '').toLowerCase().trim();
    return (
        est === 'entregado' ||
        est === 'listo para entrega' ||
        est === 'completado' ||
        est === 'listo' ||
        Number(orden.etapa_index) === 5
    );
}

// --- REGISTRO DE NUEVAS ÓRDENES DE TRABAJO ---
function inicializarFormularioRecepcion(activateTab) {
    const formRecepcion = document.getElementById('form-nueva-recepcion');
    if (!formRecepcion) return;

    formRecepcion.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (typeof supabaseClient === 'undefined') return;

        try {
            const { data: ultimasOrdenes, error: errorConsulta } = await supabaseClient
                .from('ordenes')
                .select('folio')
                .order('id', { ascending: false })
                .limit(1);

            let nuevoFolio = "202941";
            if (!errorConsulta && ultimasOrdenes && ultimasOrdenes.length > 0) {
                const ultimoFolioNum = parseInt(ultimasOrdenes[0].folio, 10);
                if (!isNaN(ultimoFolioNum)) {
                    nuevoFolio = (ultimoFolioNum + 1).toString();
                }
            }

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
                tecnico: document.getElementById('tecnico-asignado').value,
                estatus: 'En Proceso',
                etapa_index: 1,
                fecha: new Date().toISOString().split('T')[0]
            };

            const { error: errorInsert } = await supabaseClient
                .from('ordenes')
                .insert([nuevaOrden]);

            if (errorInsert) {
                alert('Error al registrar la orden: ' + errorInsert.message);
                return;
            }

            const usuarioActual = localStorage.getItem('userName') || 'Administrador';
            await registrarEventoHistorial(
                nuevoFolio,
                usuarioActual,
                'Orden Creada',
                `Equipo recepcionado: ${nuevaOrden.equipo} (${nuevaOrden.falla})`
            );

            formRecepcion.reset();
            await cargarPanelGeneralAdmin();
            await cargarTecnicosTaller();
            await cargarOrdenesAsignadas();
            await cargarFinanzasDinamicas();
            activateTab('tab-admin');
        } catch (err) {
            console.error('Error al generar folio secuencial:', err);
        }
    });
}

// --- CONSULTAR Y MOSTRAR ÓRDENES EN PANEL ADMIN ---
async function cargarPanelGeneralAdmin() {
    const tbody = document.getElementById('tablaOrdenesActivasAdmin');
    const metricIngresos = document.getElementById('adminIngresosDia');
    const metricCobradas = document.getElementById('adminReparacionesCobradas');
    const metricEquipos = document.getElementById('adminEquiposTaller');
    const metricEfectividad = document.getElementById('adminEfectividad');

    if (typeof supabaseClient === 'undefined') return;

    const { data: ordenes, error } = await supabaseClient
        .from('ordenes')
        .select('*');

    if (error || !ordenes || ordenes.length === 0) {
        cacheOrdenes = [];
        if (metricIngresos) metricIngresos.textContent = '$0.00';
        if (metricCobradas) metricCobradas.textContent = '0 reparaciones cobradas';
        if (metricEquipos) metricEquipos.textContent = '0';

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align: center; color: #64748b; padding: 20px;">
                        No hay órdenes activas registradas en el laboratorio.
                    </td>
                </tr>
            `;
        }
        return;
    }

    cacheOrdenes = ordenes;

    if (metricEquipos) metricEquipos.textContent = ordenes.length;
    
    const totalCobrado = ordenes.reduce((acc, o) => {
        const ingresoOrden = esOrdenFinalizada(o)
            ? Math.max(Number(o.costo) || 0, Number(o.anticipo) || 0)
            : (Number(o.anticipo) || 0);
        return acc + ingresoOrden;
    }, 0);

    const completadas = ordenes.filter(o => esOrdenFinalizada(o)).length;
    const tasaEfectividad = ordenes.length > 0 ? Math.round((completadas / ordenes.length) * 100) : 100;

    if (metricIngresos) metricIngresos.textContent = `$${totalCobrado.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
    if (metricCobradas) metricCobradas.textContent = `${ordenes.length} reparaciones activas`;
    if (metricEfectividad) metricEfectividad.textContent = `${tasaEfectividad > 0 ? tasaEfectividad : 100}%`;

    if (tbody) {
        tbody.innerHTML = '';
        ordenes.forEach(orden => {
            const finalizada = esOrdenFinalizada(orden);
            const claseEstatus = finalizada ? 'status status-ready' : 'status status-process';

            tbody.innerHTML += `
                <tr>
                    <td><span class="folio-chip">#${orden.folio}</span></td>
                    <td style="font-weight: 600; color: #0f172a;">${orden.equipo}</td>
                    <td>${orden.falla || orden.diagnostico || 'Sin reporte'}</td>
                    <td>${orden.tecnico ? orden.tecnico : 'Sin Asignar'}</td>
                    <td class="mono-text">$${(orden.costo || 0).toFixed(2)}</td>
                    <td><span class="${claseEstatus}">${orden.estatus || 'En Proceso'}</span></td>
                    <td style="text-align: center;"><button class="btn-action">Gestionar</button></td>
                </tr>
            `;
        });
    }
}

// --- CONSULTAR STOCK CRÍTICO ---
async function cargarStockCriticoAdmin() {
    const lista = document.getElementById('listaStockCritico');
    const metricBajoStock = document.getElementById('adminBajoStock');

    if (typeof supabaseClient === 'undefined' || !lista) return;

    const { data: refacciones, error } = await supabaseClient
        .from('inventario')
        .select('*')
        .lte('stock', 3);

    if (error || !refacciones || refacciones.length === 0) {
        if (metricBajoStock) metricBajoStock.textContent = '0';
        lista.innerHTML = '<li style="justify-content: center; color: #64748b; padding: 15px;">No hay alertas de stock por el momento.</li>';
        return;
    }

    if (metricBajoStock) metricBajoStock.textContent = refacciones.length;

    lista.innerHTML = '';
    refacciones.forEach(item => {
        let etiqueta = '<span class="badge-tag tag-warning">Bajo</span>';
        if (item.stock === 0) {
            etiqueta = '<span class="badge-tag tag-danger">Agotado</span>';
        } else if (item.stock === 1) {
            etiqueta = '<span class="badge-tag tag-danger">Reordenar</span>';
        }

        lista.innerHTML += `
            <li>
                <div class="stock-info">
                    <strong>${item.nombre || item.descripcion}</strong>
                    <small class="mono-text">Quedan: ${item.stock} pza${item.stock === 1 ? '' : 's'}.</small>
                </div>
                ${etiqueta}
            </li>
        `;
    });
}

// --- CONSULTAR Y RENDERIZAR INVENTARIO ---
async function cargarInventarioCompleto() {
    const tbody = document.getElementById('tablaInventario');
    const metricTotal = document.getElementById('invTotalItems');
    const metricValor = document.getElementById('invValorStock');
    const metricBajo = document.getElementById('invStockBajo');
    const metricProv = document.getElementById('invTotalProveedores');

    if (!tbody || typeof supabaseClient === 'undefined') return;

    const { data: refacciones, error } = await supabaseClient
        .from('inventario')
        .select('*')
        .order('id', { ascending: true });

    if (error || !refacciones || refacciones.length === 0) {
        cacheRefacciones = [];
        if (metricTotal) metricTotal.textContent = '0';
        if (metricValor) metricValor.textContent = '$0.00';
        if (metricBajo) metricBajo.textContent = '0';
        if (metricProv) metricProv.textContent = '0';

        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align: center; color: #64748b; padding: 20px;">
                    No hay refacciones registradas en el inventario.
                </td>
            </tr>
        `;
        return;
    }

    cacheRefacciones = refacciones;
    sincronizarProveedoresEnFiltro(cacheRefacciones);

    const totalItems = refacciones.length;
    const valorStock = refacciones.reduce((acc, item) => acc + ((item.precio_compra || 0) * (item.stock || 0)), 0);
    const bajoStock = refacciones.filter(item => (item.stock || 0) <= 3).length;
    const proveedoresUnicos = new Set(
        refacciones.map(item => (item.proveedor || '').trim()).filter(Boolean)
    ).size;

    if (metricTotal) metricTotal.textContent = totalItems;
    if (metricValor) metricValor.textContent = `$${valorStock.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
    if (metricBajo) metricBajo.textContent = bajoStock;
    if (metricProv) metricProv.textContent = proveedoresUnicos || '0';

    renderizarTablaInventario(cacheRefacciones);
}

function sincronizarProveedoresEnFiltro(items) {
    const selectFiltro = document.getElementById('filtro-proveedor');
    if (!selectFiltro) return;

    const existentes = Array.from(selectFiltro.options).map(o => o.value.toLowerCase());
    items.forEach(item => {
        const prov = (item.proveedor || '').trim();
        if (prov && !existentes.includes(prov.toLowerCase())) {
            const opt = document.createElement('option');
            opt.value = prov;
            opt.textContent = prov;
            selectFiltro.appendChild(opt);
            existentes.push(prov.toLowerCase());
        }
    });
}

function renderizarTablaInventario(items) {
    const tbody = document.getElementById('tablaInventario');
    if (!tbody) return;

    if (items.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align: center; color: #64748b; padding: 20px;">
                    No se encontraron coincidencias.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = '';
    items.forEach(item => {
        let estatusBadge = '<span class="status status-ready">En Stock</span>';
        if (item.stock === 0) {
            estatusBadge = '<span class="badge-tag tag-danger">Agotado</span>';
        } else if (item.stock <= 3) {
            estatusBadge = '<span class="badge-tag tag-warning">Stock Bajo</span>';
        }

        const etiquetaProveedor = item.proveedor
            ? `<small style="display:block; color:#64748b; font-size:0.72rem;">Prov: ${item.proveedor}</small>`
            : '';

        tbody.innerHTML += `
            <tr>
                <td><span class="folio-chip">${item.sku || 'N/A'}</span></td>
                <td>
                    <strong>${item.nombre || item.descripcion}</strong>
                    ${etiquetaProveedor}
                </td>
                <td>${item.categoria || 'General'}</td>
                <td>${item.compatibilidad || 'Universal'}</td>
                <td class="mono-text"><strong>${item.stock} pza${item.stock === 1 ? '' : 's'}.</strong></td>
                <td class="mono-text">$${(item.precio_compra || 0).toFixed(2)}</td>
                <td class="mono-text">$${(item.precio_venta || 0).toFixed(2)}</td>
                <td>${estatusBadge}</td>
                <td><button class="btn-action" data-id="${item.id}">Editar</button></td>
            </tr>
        `;
    });
}

function inicializarFiltrosInventario() {
    const inputBuscar = document.getElementById('buscar-refaccion');
    const selectCat = document.getElementById('filtro-categoria');
    const selectProv = document.getElementById('filtro-proveedor');

    function aplicarFiltros() {
        const texto = inputBuscar ? inputBuscar.value.toLowerCase().trim() : '';
        const cat = selectCat ? selectCat.value.toLowerCase() : '';
        const prov = selectProv ? selectProv.value.toLowerCase() : '';

        const filtrados = cacheRefacciones.filter(item => {
            const coincideTexto = (item.nombre || '').toLowerCase().includes(texto) || 
                                  (item.sku || '').toLowerCase().includes(texto) ||
                                  (item.compatibilidad || '').toLowerCase().includes(texto);
            const coincideCat = cat === '' || (item.categoria || '').toLowerCase().includes(cat);
            const coincideProv = prov === '' || (item.proveedor || '').toLowerCase().includes(prov);

            return coincideTexto && coincideCat && coincideProv;
        });

        renderizarTablaInventario(filtrados);
    }

    if (inputBuscar) inputBuscar.addEventListener('input', aplicarFiltros);
    if (selectCat) selectCat.addEventListener('change', aplicarFiltros);
    if (selectProv) selectProv.addEventListener('change', aplicarFiltros);
}

// --- REGISTRO Y EDICIÓN DE REFACCIONES ---
function abrirModalEditarRefaccion(idRefaccion, skuTexto) {
    const pieza = cacheRefacciones.find(r =>
        (idRefaccion && String(r.id) === String(idRefaccion)) ||
        (skuTexto && (r.sku || '').trim() === skuTexto.trim())
    );

    if (!pieza) {
        alert('No se pudieron cargar los datos de esta refacción.');
        return;
    }

    const modal = document.getElementById('modalRefaccion');
    const titulo = document.getElementById('tituloModalRefaccion');
    const btnGuardar = document.getElementById('btnGuardarRefaccion');
    const inputId = document.getElementById('ref-id-editar');

    if (titulo) titulo.textContent = `Editar Refacción (${pieza.sku || 'Sin SKU'})`;
    if (btnGuardar) btnGuardar.textContent = 'Actualizar Refacción';
    if (inputId) inputId.value = pieza.id;

    document.getElementById('ref-sku').value = pieza.sku || '';
    document.getElementById('ref-nombre').value = pieza.nombre || pieza.descripcion || '';
    document.getElementById('ref-categoria').value = pieza.categoria || '';
    const selectProv = document.getElementById('ref-proveedor');
    if (selectProv) selectProv.value = pieza.proveedor || '';
    document.getElementById('ref-compatibilidad').value = pieza.compatibilidad || '';
    document.getElementById('ref-stock').value = pieza.stock ?? 0;
    document.getElementById('ref-precio-compra').value = pieza.precio_compra ?? 0;
    document.getElementById('ref-precio-venta').value = pieza.precio_venta ?? 0;

    if (modal) modal.style.display = 'flex';
}

function inicializarModalRefaccion() {
    const modal = document.getElementById('modalRefaccion');
    const btnAbrir = document.getElementById('btnAbrirModalRefaccion');
    const btnCerrar = document.getElementById('btnCerrarModalRefaccion');
    const form = document.getElementById('formNuevaRefaccion');

    if (btnAbrir && modal) {
        btnAbrir.addEventListener('click', () => {
            if (form) form.reset();
            const inputId = document.getElementById('ref-id-editar');
            const titulo = document.getElementById('tituloModalRefaccion');
            const btnGuardar = document.getElementById('btnGuardarRefaccion');

            if (inputId) inputId.value = '';
            if (titulo) titulo.textContent = '+ Agregar Nueva Refacción';
            if (btnGuardar) btnGuardar.textContent = 'Guardar Refacción';

            modal.style.display = 'flex';
        });
    }

    if (btnCerrar && modal) {
        btnCerrar.addEventListener('click', () => {
            modal.style.display = 'none';
            if (form) form.reset();
            const inputId = document.getElementById('ref-id-editar');
            if (inputId) inputId.value = '';
        });
    }

    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const idEditar = document.getElementById('ref-id-editar')?.value.trim();

            const datosRefaccion = {
                sku: document.getElementById('ref-sku').value.trim(),
                nombre: document.getElementById('ref-nombre').value.trim(),
                categoria: document.getElementById('ref-categoria').value.trim(),
                proveedor: document.getElementById('ref-proveedor')?.value.trim() || '',
                compatibilidad: document.getElementById('ref-compatibilidad').value.trim(),
                stock: parseInt(document.getElementById('ref-stock').value, 10) || 0,
                precio_compra: parseFloat(document.getElementById('ref-precio-compra').value) || 0,
                precio_venta: parseFloat(document.getElementById('ref-precio-venta').value) || 0
            };

            let error = null;

            if (idEditar) {
                const res = await supabaseClient
                    .from('inventario')
                    .update(datosRefaccion)
                    .eq('id', idEditar);
                error = res.error;
            } else {
                const res = await supabaseClient
                    .from('inventario')
                    .insert([datosRefaccion]);
                error = res.error;
            }

            if (error) {
                alert('Error al guardar la refacción: ' + error.message);
            } else {
                alert(idEditar ? '¡Refacción actualizada correctamente!' : '¡Refacción guardada exitosamente!');
                form.reset();
                const inputId = document.getElementById('ref-id-editar');
                if (inputId) inputId.value = '';
                modal.style.display = 'none';
                await cargarInventarioCompleto();
                await cargarStockCriticoAdmin();
            }
        });
    }
}

// --- GESTIÓN AVANZADA DE ORDEN ---
function inicializarModalGestionOrden() {
    const modal = document.getElementById('modalGestionarOrden');
    const btnCerrarX = document.getElementById('btnCerrarModalGestion');
    const btnCancelar = document.getElementById('btnCancelarGestion');
    const btnAsignarPieza = document.getElementById('btnAgregarRefaccionOrden');
    const btnConfirmarEntrega = document.getElementById('btnConfirmarEntregaOrden');

    const cerrar = () => {
        if (modal) modal.style.display = 'none';
        folioEnGestion = null;
    };

    if (btnCerrarX) btnCerrarX.addEventListener('click', cerrar);
    if (btnCancelar) btnCancelar.addEventListener('click', cerrar);

    if (btnAsignarPieza) {
        btnAsignarPieza.addEventListener('click', async () => {
            if (!folioEnGestion) return;

            const select = document.getElementById('selectRefaccionOrden');
            const idRefaccion = select.value;
            const cantidad = parseInt(document.getElementById('cantidadRefaccionOrden').value, 10) || 1;

            if (!idRefaccion) {
                alert('Selecciona una refacción primero.');
                return;
            }

            const pieza = cacheRefacciones.find(r => String(r.id) === String(idRefaccion));
            if (!pieza) return;

            if ((pieza.stock || 0) < cantidad) {
                alert(`Stock insuficiente. Solo quedan ${pieza.stock || 0} unidades de "${pieza.nombre}".`);
                return;
            }

            const usuarioActual = localStorage.getItem('userName') || 'Administrador';
            const nuevoStock = (pieza.stock || 0) - cantidad;

            const { error: errInv } = await supabaseClient
                .from('inventario')
                .update({ stock: nuevoStock })
                .eq('id', pieza.id);

            if (errInv) {
                alert('Error al descontar del inventario: ' + errInv.message);
                return;
            }

            await registrarEventoHistorial(
                folioEnGestion,
                usuarioActual,
                'Refacción Utilizada',
                `${cantidad}x ${pieza.nombre} (SKU: ${pieza.sku || 'N/A'})`
            );

            alert(`Se asignó ${cantidad}x "${pieza.nombre}" y se actualizó el inventario.`);
            document.getElementById('cantidadRefaccionOrden').value = 1;

            await cargarInventarioCompleto();
            await cargarStockCriticoAdmin();
            llenarSelectorRefaccionesModal();
            await cargarHistorialDeOrden(folioEnGestion);
        });
    }

    if (btnConfirmarEntrega) {
        btnConfirmarEntrega.addEventListener('click', async () => {
            if (!folioEnGestion) return;
            if (!confirm(`¿Confirmar que el equipo del folio #${folioEnGestion} ya fue entregado al cliente?`)) return;

            const usuarioActual = localStorage.getItem('userName') || 'Administrador';

            const { error } = await supabaseClient
                .from('ordenes')
                .update({
                    estatus: 'Entregado',
                    etapa_index: 5
                })
                .eq('folio', folioEnGestion);

            if (error) {
                alert('Error al confirmar entrega: ' + error.message);
                return;
            }

            await registrarEventoHistorial(
                folioEnGestion,
                usuarioActual,
                'Entrega Confirmada',
                'Reparación finalizada y equipo entregado al cliente.'
            );

            alert(`¡Orden #${folioEnGestion} marcada como Entregada!`);
            cerrar();
            await cargarPanelGeneralAdmin();
            await cargarTecnicosTaller();
            await cargarOrdenesAsignadas();
            await cargarFinanzasDinamicas();
        });
    }
}

async function abrirModalGestion(folio) {
    folioEnGestion = folio;
    const modal = document.getElementById('modalGestionarOrden');
    const titulo = document.getElementById('gestionFolioTitulo');
    const infoEquipo = document.getElementById('gestionInfoEquipo');
    const btnEntrega = document.getElementById('btnConfirmarEntregaOrden');

    if (titulo) titulo.textContent = `#${folio}`;
    if (infoEquipo) infoEquipo.textContent = 'Cargando datos de la orden...';
    if (modal) modal.style.display = 'flex';

    const { data: orden } = await supabaseClient
        .from('ordenes')
        .select('*')
        .eq('folio', folio)
        .maybeSingle();

    if (orden && infoEquipo) {
        infoEquipo.textContent = `${orden.equipo} • Cliente: ${orden.cliente_nombre || 'Sin nombre'} • Estatus: ${orden.estatus}`;
        if (btnEntrega) {
            const yaEntregado = (orden.estatus || '').toLowerCase() === 'entregado';
            btnEntrega.disabled = yaEntregado;
            btnEntrega.textContent = yaEntregado ? 'Equipo Ya Entregado' : 'Confirmar Entrega y Finalizar';
            btnEntrega.style.opacity = yaEntregado ? '0.6' : '1';
        }
    }

    llenarSelectorRefaccionesModal();
    await cargarHistorialDeOrden(folio);
}

function llenarSelectorRefaccionesModal() {
    const select = document.getElementById('selectRefaccionOrden');
    if (!select) return;

    select.innerHTML = '<option value="">Selecciona una refacción del inventario...</option>';
    cacheRefacciones.forEach(ref => {
        const opt = document.createElement('option');
        opt.value = ref.id;
        opt.textContent = `${ref.nombre} (Stock: ${ref.stock || 0} pzas)`;
        if ((ref.stock || 0) <= 0) opt.disabled = true;
        select.appendChild(opt);
    });
}

async function cargarHistorialDeOrden(folio) {
    const contenedor = document.getElementById('listaHistorialOrden');
    if (!contenedor) return;

    contenedor.innerHTML = '<p style="color:#94a3b8; text-align:center; margin:10px 0;">Cargando historial...</p>';

    const { data: eventos, error } = await supabaseClient
        .from('historial_orden')
        .select('*')
        .eq('folio', folio)
        .order('created_at', { ascending: false });

    if (error || !eventos || eventos.length === 0) {
        contenedor.innerHTML = '<p style="color:#94a3b8; text-align:center; margin:10px 0;">Aún no hay movimientos registrados para esta orden.</p>';
        return;
    }

    contenedor.innerHTML = eventos.map(ev => {
        const fechaFormateada = new Date(ev.created_at).toLocaleString('es-MX', {
            dateStyle: 'short',
            timeStyle: 'short'
        });
        return `
            <div style="border-bottom:1px solid #f1f5f9; padding:8px 4px;">
                <div style="display:flex; justify-content:space-between; color:#0f172a;">
                    <strong>${ev.accion}</strong>
                    <span class="mono-text" style="color:#64748b; font-size:0.74rem;">${fechaFormateada}</span>
                </div>
                <div style="color:#334155; margin-top:2px;">${ev.detalle || ''}</div>
                <small style="color:#1e40af; font-weight:600;">Modificado por: ${ev.usuario}</small>
            </div>
        `;
    }).join('');
}

async function registrarEventoHistorial(folio, usuario, accion, detalle) {
    await supabaseClient
        .from('historial_orden')
        .insert([{ folio, usuario, accion, detalle }]);
}

// --- MODAL Y LÓGICA PARA CAMBIAR TÉCNICO RESPONSABLE ---
function inicializarModalCambiarTecnico() {
    const modal = document.getElementById('modalCambiarTecnico');
    const btnCerrarX = document.getElementById('btnCerrarModalCambiarTec');
    const btnCancelar = document.getElementById('btnCancelarCambiarTec');
    const btnGuardar = document.getElementById('btnGuardarNuevoTecnico');

    const cerrar = () => {
        if (modal) modal.style.display = 'none';
        folioCambioTecnico = null;
    };

    if (btnCerrarX) btnCerrarX.addEventListener('click', cerrar);
    if (btnCancelar) btnCancelar.addEventListener('click', cerrar);

    if (btnGuardar) {
        btnGuardar.addEventListener('click', async () => {
            if (!folioCambioTecnico) return;

            const nuevoTecnico = document.getElementById('selectNuevoTecnico').value;
            if (!nuevoTecnico) {
                alert('Selecciona un técnico o ingeniero de la lista.');
                return;
            }

            const usuarioActual = localStorage.getItem('userName') || 'Administrador';

            const { error } = await supabaseClient
                .from('ordenes')
                .update({ tecnico: nuevoTecnico })
                .eq('folio', folioCambioTecnico);

            if (error) {
                alert('Error al reasignar técnico: ' + error.message);
                return;
            }

            await registrarEventoHistorial(
                folioCambioTecnico,
                usuarioActual,
                'Técnico Reasignado',
                `Nueva asignación: ${nuevoTecnico}`
            );

            alert(`¡Orden #${folioCambioTecnico} asignada a ${nuevoTecnico}!`);
            cerrar();

            await cargarPanelGeneralAdmin();
            await cargarTecnicosTaller();
            await cargarOrdenesAsignadas();
        });
    }
}

async function abrirModalCambiarTecnico(folio) {
    folioCambioTecnico = folio;
    const modal = document.getElementById('modalCambiarTecnico');
    const tituloFolio = document.getElementById('cambiarTecFolio');
    const infoEquipo = document.getElementById('cambiarTecInfoEquipo');
    const selectTec = document.getElementById('selectNuevoTecnico');

    if (tituloFolio) tituloFolio.textContent = `#${folio}`;
    if (infoEquipo) infoEquipo.textContent = 'Cargando orden...';
    if (modal) modal.style.display = 'flex';

    if (!cacheTecnicos || cacheTecnicos.length === 0) {
        const { data: tecnicos } = await supabaseClient
            .from('usuarios')
            .select('*')
            .or('rol.ilike.%tecnico%,rol.ilike.%ingeniero%');
        cacheTecnicos = tecnicos || [];
    }

    const { data: orden } = await supabaseClient
        .from('ordenes')
        .select('*')
        .eq('folio', folio)
        .maybeSingle();

    if (orden && infoEquipo) {
        infoEquipo.textContent = `Equipo: ${orden.equipo} • Responsable actual: ${orden.tecnico || 'Sin asignar'}`;
    }

    if (selectTec) {
        selectTec.innerHTML = '<option value="">Selecciona un técnico o ingeniero...</option>';
        cacheTecnicos.forEach(tec => {
            const esIngeniero = (tec.rol || '').toLowerCase().includes('ingeniero');
            const prefijo = esIngeniero ? 'Ing.' : 'Téc.';
            const nombreCompleto = `${prefijo} ${tec.nombre}`;
            const opt = document.createElement('option');
            opt.value = nombreCompleto;
            opt.textContent = nombreCompleto;

            if (orden && orden.tecnico && orden.tecnico.toLowerCase().includes(tec.nombre.toLowerCase())) {
                opt.selected = true;
            }
            selectTec.appendChild(opt);
        });
    }
}

// --- MOSTRAR TÉCNICOS E INGENIEROS ---
async function cargarTecnicosTaller() {
    const contenedor = document.getElementById('contenedorTecnicos');
    const selectRecepcion = document.getElementById('tecnico-asignado');

    if (typeof supabaseClient === 'undefined') return;

    const { data: tecnicos, error } = await supabaseClient
        .from('usuarios')
        .select('*')
        .or('rol.ilike.%tecnico%,rol.ilike.%ingeniero%');

    if (error) {
        if (contenedor) contenedor.innerHTML = '<p>Error al cargar técnicos e ingenieros.</p>';
        return;
    }

    cacheTecnicos = tecnicos || [];

    const { data: ordenes } = await supabaseClient
        .from('ordenes')
        .select('*');

    const listaOrdenes = ordenes || [];
    cacheOrdenes = listaOrdenes;

    const totalAsignadasGlobal = listaOrdenes.filter(o => o.tecnico && !esOrdenFinalizada(o)).length;
    const totalCompletadasGlobal = listaOrdenes.filter(o => esOrdenFinalizada(o)).length;

    const metricTecnicos = document.getElementById('numTecnicosActivos');
    const metricAsignadas = document.getElementById('numOrdenesAsignadas');
    const metricCompletadas = document.getElementById('numCompletadasHoy');
    const metricEficiencia = document.getElementById('numEficienciaGlobal');

    if (metricTecnicos) metricTecnicos.textContent = cacheTecnicos.length;
    if (metricAsignadas) metricAsignadas.textContent = totalAsignadasGlobal;
    if (metricCompletadas) metricCompletadas.textContent = totalCompletadasGlobal;
    if (metricEficiencia) metricEficiencia.textContent = '100%';

    if (selectRecepcion) {
        selectRecepcion.innerHTML = '<option value="">Asignar más tarde...</option>';
        cacheTecnicos.forEach(tec => {
            const esIngeniero = (tec.rol || '').toLowerCase().includes('ingeniero');
            const prefijo = esIngeniero ? 'Ing.' : 'Téc.';
            const opt = document.createElement('option');
            opt.value = `${prefijo} ${tec.nombre}`;
            opt.textContent = `${prefijo} ${tec.nombre}`;
            selectRecepcion.appendChild(opt);
        });
    }

    if (!contenedor) return;
    contenedor.innerHTML = '';

    if (cacheTecnicos.length === 0) {
        contenedor.innerHTML = '<p style="grid-column: 1/-1; text-align: center; color: #64748b; padding: 20px;">No hay técnicos ni ingenieros registrados en la base de datos.</p>';
        return;
    }

    cacheTecnicos.forEach(tec => {
        const partes = tec.nombre.trim().split(' ');
        const iniciales = partes.length > 1 
            ? (partes[0][0] + partes[1][0]).toUpperCase() 
            : tec.nombre.substring(0, 2).toUpperCase();

        const esIngeniero = (tec.rol || '').toLowerCase().includes('ingeniero');
        const etiquetaRol = esIngeniero ? 'Ingeniero' : 'Técnico';

        const ordenesDelUsuario = listaOrdenes.filter(o => 
            o.tecnico && o.tecnico.toLowerCase().includes(tec.nombre.toLowerCase())
        );

        const asignadosCount = ordenesDelUsuario.filter(o => !esOrdenFinalizada(o)).length;
        const terminadosCount = ordenesDelUsuario.filter(o => esOrdenFinalizada(o)).length;

        const tarjetaHTML = `
            <div class="tech-card">
                <div class="tech-header">
                    <div class="tech-avatar">${iniciales}</div>
                    <div>
                        <h4>${tec.nombre} <small style="font-weight: 600; color: #1e40af;">(${etiquetaRol})</small></h4>
                        <span class="tech-role">${tec.correo}</span>
                    </div>
                    <span class="status status-ready" style="margin-left: auto;">Disponible</span>
                </div>
                <div class="tech-stats">
                    <div class="stat-item">
                        <span class="stat-value">${asignadosCount}</span>
                        <span class="stat-label">Asignados</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-value">${terminadosCount}</span>
                        <span class="stat-label">Terminados hoy</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-value">100%</span>
                        <span class="stat-label">Efectividad</span>
                    </div>
                </div>
                <div class="tech-actions">
                    <button class="btn-secondary" style="width: 100%; justify-content: center;" onclick="document.getElementById('tablaCargaTrabajo').scrollIntoView({ behavior: 'smooth' })">Reasignar Carga</button>
                </div>
            </div>
        `;

        contenedor.innerHTML += tarjetaHTML;
    });
}

async function cargarOrdenesAsignadas() {
    const tbody = document.getElementById('tablaCargaTrabajo');
    if (!tbody || typeof supabaseClient === 'undefined') return;

    const { data: ordenes, error } = await supabaseClient
        .from('ordenes')
        .select('*');

    if (error || !ordenes || ordenes.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; color: #64748b; padding: 20px;">
                    No hay órdenes de trabajo asignadas actualmente.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = '';
    ordenes.forEach(orden => {
        const finalizada = esOrdenFinalizada(orden);
        const claseEstatus = finalizada ? 'status status-ready' : 'status status-process';

        tbody.innerHTML += `
            <tr>
                <td><span class="folio-chip">#${orden.folio}</span></td>
                <td style="font-weight: 600; color: #0f172a;">${orden.equipo}</td>
                <td>${orden.diagnostico || orden.falla || 'Diagnóstico pendiente'}</td>
                <td>${orden.tecnico ? orden.tecnico : 'Sin Asignar'}</td>
                <td class="mono-text">${orden.fecha || 'Hoy'}</td>
                <td><span class="${claseEstatus}">${orden.estatus || 'En Proceso'}</span></td>
                <td><button class="btn-action">Cambiar Téc.</button></td>
            </tr>
        `;
    });
}

// =========================================================
// FINANZAS Y AUDITORÍA DE CORTES DE CAJA
// =========================================================
async function cargarFinanzasDinamicas() {
    const elEfectivo = document.getElementById('finanzasEfectivo');
    const elDigital = document.getElementById('finanzasDigital');
    const elTotal = document.getElementById('finanzasTotal');
    const subEfectivo = document.getElementById('finanzasSubEfectivo');
    const subDigital = document.getElementById('finanzasSubDigital');
    const subTotal = document.getElementById('finanzasSubTotal');

    if (typeof supabaseClient === 'undefined') return;

    const { data: ordenes, error } = await supabaseClient
        .from('ordenes')
        .select('*');

    const lista = (!error && ordenes) ? ordenes : [];
    cacheOrdenes = lista;

    let efectivo = 0;
    let digital = 0;
    let ordenesConIngreso = 0;

    lista.forEach(o => {
        const finalizada = esOrdenFinalizada(o);
        const anticipo = Number(o.anticipo) || 0;
        const costo = Number(o.costo) || 0;
        const montoCobrado = finalizada ? Math.max(costo, anticipo) : anticipo;

        if (montoCobrado > 0) {
            ordenesConIngreso++;
            const metodo = (o.metodo_pago || '').toLowerCase();

            if (metodo.includes('tarjeta') || metodo.includes('transfer') || metodo.includes('digital')) {
                digital += montoCobrado;
            } else if (metodo.includes('efectivo')) {
                efectivo += montoCobrado;
            } else {
                if (finalizada && costo > anticipo) {
                    efectivo += anticipo;
                    digital += (costo - anticipo);
                } else {
                    efectivo += montoCobrado;
                }
            }
        }
    });

    const total = efectivo + digital;

    estadoFinanzasActual = {
        efectivoEsperado: efectivo,
        cobrosDigitales: digital,
        totalDia: total,
        ordenesContadas: ordenesConIngreso
    };

    if (elEfectivo) elEfectivo.textContent = `$${efectivo.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN`;
    if (elDigital) elDigital.textContent = `$${digital.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN`;
    if (elTotal) elTotal.textContent = `$${total.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN`;

    if (subEfectivo) subEfectivo.textContent = 'Anticipos y cobros directos en mostrador';
    if (subDigital) subDigital.textContent = 'Liquidaciones con tarjeta y transferencia';
    if (subTotal) subTotal.textContent = `${ordenesConIngreso} orden${ordenesConIngreso === 1 ? '' : 'es'} con movimiento financiero`;
}

async function cargarHistorialCortes() {
    const tbody = document.getElementById('tablaHistorialCortes');
    let registros = [];

    if (typeof supabaseClient !== 'undefined') {
        try {
            const { data, error } = await supabaseClient
                .from('cortes_caja')
                .select('*')
                .order('fecha', { ascending: false })
                .limit(50);
            if (!error && data && data.length > 0) {
                registros = data;
            }
        } catch (_) {}
    }

    if (registros.length === 0) {
        registros = JSON.parse(localStorage.getItem('repairflow_cortes_caja') || '[]');
    }

    cacheCortesCaja = registros;

    if (!tbody) return;

    if (registros.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; color: #64748b; padding: 20px;">
                    Aún no se han recibido cierres de caja desde el módulo de Recepción.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = registros.map(c => {
        const fechaTxt = new Date(c.fecha).toLocaleString('es-MX', {
            dateStyle: 'short',
            timeStyle: 'short'
        });
        const dif = Number(c.diferencia) || 0;
        let badgeDif = `<span class="status status-ready">$0.00</span>`;
        if (dif > 0.009) {
            badgeDif = `<span class="status status-process">+$${dif.toFixed(2)}</span>`;
        } else if (dif < -0.009) {
            badgeDif = `<span class="badge-tag tag-danger">-$${Math.abs(dif).toFixed(2)}</span>`;
        }

        return `
            <tr>
                <td class="mono-text">${fechaTxt}</td>
                <td style="font-weight: 600; color: #0f172a;">${c.responsable || 'Recepción'}</td>
                <td class="mono-text">$${(Number(c.efectivo_esperado) || 0).toFixed(2)}</td>
                <td class="mono-text"><strong>$${(Number(c.efectivo_contado) || 0).toFixed(2)}</strong></td>
                <td>${badgeDif}</td>
                <td class="mono-text" style="color: #1e40af; font-weight: 700;">$${(Number(c.total_dia) || 0).toFixed(2)}</td>
                <td>${c.observaciones || '-'}</td>
            </tr>
        `;
    }).join('');
}

function inicializarFormularioConfig() {
    const formConfig = document.getElementById('formConfigTaller');
    if (!formConfig) return;

    formConfig.addEventListener('submit', (e) => {
        e.preventDefault();
        alert('Configuración y datos del taller actualizados correctamente.');
    });
}

// =========================================================
// SISTEMA DE REPORTES EJECUTIVOS (B/N FORMAL) Y EXCEL DETALLADO
// =========================================================
function inicializarSistemaReportesYExcel() {
    const btnAbrirReporte = document.getElementById('btnAbrirReporteEjecutivo');
    const btnCerrarReporte = document.getElementById('btnCerrarModalReporte');
    const modalReporte = document.getElementById('modalReporteEjecutivo');
    const selectPeriodo = document.getElementById('filtroPeriodoReporte');

    const btnExcelRapido = document.getElementById('btnExportarExcelRapido');
    const btnExcelFinanzas = document.getElementById('btnExportarExcelFinanzas');
    const btnExcelDesdeReporte = document.getElementById('btnDescargarExcelDesdeReporte');

    if (btnAbrirReporte) {
        btnAbrirReporte.addEventListener('click', () => abrirModalReporteEjecutivo());
    }

    if (btnCerrarReporte && modalReporte) {
        btnCerrarReporte.addEventListener('click', () => {
            modalReporte.style.display = 'none';
        });
    }

    if (selectPeriodo) {
        selectPeriodo.addEventListener('change', () => {
            renderizarDatosReporteEjecutivo(selectPeriodo.value);
        });
    }

    const dispararDescargaExcel = async () => {
        const periodo = selectPeriodo ? selectPeriodo.value : 'todo';
        await generarYDescargarExcelProfesional(periodo);
    };

    if (btnExcelRapido) btnExcelRapido.addEventListener('click', dispararDescargaExcel);
    if (btnExcelFinanzas) btnExcelFinanzas.addEventListener('click', dispararDescargaExcel);
    if (btnExcelDesdeReporte) btnExcelDesdeReporte.addEventListener('click', dispararDescargaExcel);
}

async function cargarBitacoraActividades() {
    if (typeof supabaseClient === 'undefined') return [];
    const { data, error } = await supabaseClient
        .from('historial_orden')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
    cacheActividades = (!error && data) ? data : [];
    return cacheActividades;
}

function filtrarPorPeriodo(lista, campoFecha, periodo) {
    if (periodo === 'todo') return lista;
    const ahora = new Date();
    const hoyStr = ahora.toISOString().split('T')[0];

    return lista.filter(item => {
        const raw = item[campoFecha];
        if (!raw) return true;
        const fechaItem = new Date(raw);
        if (isNaN(fechaItem.getTime())) return true;

        if (periodo === 'hoy') {
            return String(raw).startsWith(hoyStr);
        } else if (periodo === 'semana') {
            const hace7 = new Date(ahora);
            hace7.setDate(ahora.getDate() - 7);
            return fechaItem >= hace7;
        } else if (periodo === 'mes') {
            const hace30 = new Date(ahora);
            hace30.setDate(ahora.getDate() - 30);
            return fechaItem >= hace30;
        }
        return true;
    });
}

async function abrirModalReporteEjecutivo() {
    const modal = document.getElementById('modalReporteEjecutivo');
    const fechaLabel = document.getElementById('reporteFechaGeneracion');
    const ahoraTexto = new Date().toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' });

    if (fechaLabel) fechaLabel.textContent = `Generado el ${ahoraTexto}`;
    if (document.getElementById('printFechaTexto')) document.getElementById('printFechaTexto').textContent = ahoraTexto;
    if (document.getElementById('printUsuarioTexto')) {
        document.getElementById('printUsuarioTexto').textContent = localStorage.getItem('userName') || 'Administración General';
    }

    const nombreTaller = document.getElementById('cfg-nombre')?.value || 'RepairFlow Taller Central';
    const rfcTaller = document.getElementById('cfg-rfc')?.value || 'DPR240315XX1';
    const telTaller = document.getElementById('cfg-telefono')?.value || '+52 (664) 123-4567';
    if (document.getElementById('printEmpresaInfo')) {
        document.getElementById('printEmpresaInfo').textContent = `${nombreTaller} • RFC: ${rfcTaller} • Tel: ${telTaller}`;
    }

    if (modal) modal.style.display = 'flex';

    await cargarPanelGeneralAdmin();
    await cargarInventarioCompleto();
    await cargarTecnicosTaller();
    await cargarFinanzasDinamicas();
    await cargarHistorialCortes();
    await cargarBitacoraActividades();

    const periodo = document.getElementById('filtroPeriodoReporte')?.value || 'todo';
    renderizarDatosReporteEjecutivo(periodo);
}

function calcularEstadisticasIngenieros(ordenesFiltradas) {
    const mapa = {};

    cacheTecnicos.forEach(t => {
        const esIng = (t.rol || '').toLowerCase().includes('ingeniero');
        mapa[t.nombre.toLowerCase()] = {
            nombre: t.nombre,
            rol: esIng ? 'Ingeniero' : 'Técnico',
            asignadas: 0,
            finalizadas: 0,
            enProceso: 0,
            ingresos: 0,
            efectividad: 0
        };
    });

    ordenesFiltradas.forEach(o => {
        const tecRaw = (o.tecnico || '').trim();
        if (!tecRaw || tecRaw.toLowerCase() === 'sin asignar') return;

        const keyMatch = Object.keys(mapa).find(k => tecRaw.toLowerCase().includes(k));
        const key = keyMatch || tecRaw.toLowerCase();

        if (!mapa[key]) {
            mapa[key] = {
                nombre: tecRaw,
                rol: tecRaw.startsWith('Ing.') ? 'Ingeniero' : 'Técnico',
                asignadas: 0,
                finalizadas: 0,
                enProceso: 0,
                ingresos: 0,
                efectividad: 0
            };
        }

        const fin = esOrdenFinalizada(o);
        const monto = fin ? Math.max(Number(o.costo) || 0, Number(o.anticipo) || 0) : (Number(o.anticipo) || 0);

        mapa[key].asignadas++;
        if (fin) mapa[key].finalizadas++;
        else mapa[key].enProceso++;
        mapa[key].ingresos += monto;
    });

    const ranking = Object.values(mapa).map(item => {
        item.efectividad = item.asignadas > 0 ? Math.round((item.finalizadas / item.asignadas) * 100) : 0;
        return item;
    });

    ranking.sort((a, b) => (b.efectividad - a.efectividad) || (b.finalizadas - a.finalizadas) || (b.ingresos - a.ingresos));
    return ranking;
}

function renderizarDatosReporteEjecutivo(periodo) {
    const etiquetaPeriodo = {
        todo: 'Histórico Completo',
        hoy: 'Diario (Hoy)',
        semana: 'Semanal (Últimos 7 días)',
        mes: 'Mensual (Últimos 30 días)'
    }[periodo] || 'Histórico Completo';

    if (document.getElementById('printPeriodoTexto')) {
        document.getElementById('printPeriodoTexto').textContent = etiquetaPeriodo;
    }

    const ordenes = filtrarPorPeriodo(cacheOrdenes, 'fecha', periodo);
    const cortes = filtrarPorPeriodo(cacheCortesCaja, 'fecha', periodo);
    const actividades = filtrarPorPeriodo(cacheActividades, 'created_at', periodo);

    // 1. KPIs Financieros y Operativos
    let efectivo = 0;
    let digital = 0;
    let montoCotizadoTotal = 0;

    ordenes.forEach(o => {
        const fin = esOrdenFinalizada(o);
        const ant = Number(o.anticipo) || 0;
        const cos = Number(o.costo) || 0;
        const cobrado = fin ? Math.max(cos, ant) : ant;
        montoCotizadoTotal += cos;

        if (fin && cos > ant) {
            efectivo += ant;
            digital += (cos - ant);
        } else {
            efectivo += cobrado;
        }
    });

    const totalIngresos = efectivo + digital;
    const saldoPorCobrar = Math.max(montoCotizadoTotal - totalIngresos, 0);
    const finalizadasCount = ordenes.filter(o => esOrdenFinalizada(o)).length;
    const enProcesoCount = ordenes.length - finalizadasCount;
    const efectividadGlobal = ordenes.length > 0 ? Math.round((finalizadasCount / ordenes.length) * 100) : 0;

    const rankingIng = calcularEstadisticasIngenieros(ordenes);
    const topIng = rankingIng.length > 0 ? rankingIng[0] : null;

    const valorInv = cacheRefacciones.reduce((acc, r) => acc + ((Number(r.precio_compra) || 0) * (Number(r.stock) || 0)), 0);
    const valorVentaInv = cacheRefacciones.reduce((acc, r) => acc + ((Number(r.precio_venta) || 0) * (Number(r.stock) || 0)), 0);
    const bajoStockCount = cacheRefacciones.filter(r => (Number(r.stock) || 0) <= 3).length;

    document.getElementById('repIngresosTotales').textContent = `$${totalIngresos.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
    document.getElementById('repDesglosePagos').textContent = `Efectivo: $${efectivo.toFixed(2)} | Digital: $${digital.toFixed(2)}`;
    document.getElementById('repEfectividadGlobal').textContent = `${efectividadGlobal}%`;
    document.getElementById('repOrdenesResumen').textContent = `${finalizadasCount} finalizadas de ${ordenes.length} órdenes`;

    if (topIng && topIng.asignadas > 0) {
        document.getElementById('repTopIngeniero').textContent = topIng.nombre;
        document.getElementById('repTopIngenieroDetalle').textContent = `${topIng.efectividad}% efectividad (${topIng.finalizadas}/${topIng.asignadas} equipos)`;
    } else {
        document.getElementById('repTopIngeniero').textContent = 'Sin asignaciones';
        document.getElementById('repTopIngenieroDetalle').textContent = '0 equipos registrados';
    }

    document.getElementById('repValorInventario').textContent = `$${valorInv.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
    document.getElementById('repAlertasStockDetalle').textContent = `${bajoStockCount} refacción(es) en stock crítico`;

    // 2. Redacción Narrativa Ejecutiva Formal (se imprime impecable en Blanco y Negro)
    const boxNarrativa = document.getElementById('reporteResumenNarrativo');
    if (boxNarrativa) {
        const textoTopIng = (topIng && topIng.asignadas > 0)
            ? `El miembro del equipo técnico con mayor índice de efectividad durante este corte es <strong>${topIng.nombre}</strong> (${topIng.rol}), alcanzando un <strong>${topIng.efectividad}%</strong> de cumplimiento (${topIng.finalizadas} de ${topIng.asignadas} órdenes asignadas finalizadas y $${topIng.ingresos.toLocaleString('es-MX', { minimumFractionDigits: 2 })} generados).`
            : `Actualmente no se registran órdenes concluidas asignadas a un ingeniero específico en este periodo.`;

        boxNarrativa.innerHTML = `
            <div style="font-weight: 800; text-transform: uppercase; font-size: 0.78rem; margin-bottom: 6px; letter-spacing: 0.03em;">
                Resumen Ejecutivo y Dictamen Operativo (${etiquetaPeriodo})
            </div>
            <p style="margin: 0 0 6px 0;">
                Durante el periodo evaluado, el laboratorio registró un ingreso cobrado acumulado de <strong>$${totalIngresos.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</strong>, integrado por <strong>$${efectivo.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</strong> en efectivo de mostrador y <strong>$${digital.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</strong> mediante transferencias o terminal bancaria. Adicionalmente, existen <strong>$${saldoPorCobrar.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</strong> pendientes por liquidar correspondientes a equipos actualmente en mesa de reparación.
            </p>
            <p style="margin: 0 0 6px 0;">
                En materia operativa, se contabilizan <strong>${ordenes.length} órdenes de servicio</strong> en total, de las cuales <strong>${finalizadasCount}</strong> han sido finalizadas o entregadas y <strong>${enProcesoCount}</strong> permanecen en diagnóstico o reparación activa, representando una tasa de efectividad global del <strong>${efectividadGlobal}%</strong>. ${textoTopIng}
            </p>
            <p style="margin: 0;">
                Respecto al almacén de refacciones, el capital invertido en inventario asciende a <strong>$${valorInv.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</strong> (con un valor comercial proyectado de <strong>$${valorVentaInv.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</strong>) distribuido en <strong>${cacheRefacciones.length} SKUs</strong>. Se detectan <strong>${bajoStockCount} refacción(es)</strong> en nivel crítico o agotado que requieren orden de reabastecimiento inmediata, así como <strong>${cortes.length} cierre(s) de caja</strong> auditados en el periodo.
            </p>
        `;
    }

    // 3. Tabla Ranking de Ingenieros
    const tbodyIng = document.getElementById('tablaReporteIngenieros');
    if (tbodyIng) {
        tbodyIng.innerHTML = rankingIng.length === 0
            ? '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:14px;">Sin datos de ingenieros en este periodo.</td></tr>'
            : rankingIng.map((ing, idx) => `
                <tr>
                    <td style="font-weight:700; color:#0f172a;">${idx === 0 && ing.asignadas > 0 ? '★ ' : ''}${ing.nombre}</td>
                    <td>${ing.rol}</td>
                    <td class="mono-text">${ing.asignadas}</td>
                    <td class="mono-text" style="color:#15803d; font-weight:700;">${ing.finalizadas}</td>
                    <td class="mono-text">${ing.enProceso}</td>
                    <td class="mono-text">$${ing.ingresos.toFixed(2)}</td>
                    <td><span class="status ${ing.efectividad >= 70 ? 'status-ready' : 'status-process'}">${ing.efectividad}%</span></td>
                </tr>
            `).join('');
    }

    // 4. Tabla Cortes de Caja
    const tbodyCortes = document.getElementById('tablaReporteCortes');
    if (tbodyCortes) {
        tbodyCortes.innerHTML = cortes.length === 0
            ? '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:14px;">Sin cortes de caja en el periodo.</td></tr>'
            : cortes.slice(0, 10).map(c => {
                const dif = Number(c.diferencia) || 0;
                return `
                    <tr>
                        <td class="mono-text">${new Date(c.fecha).toLocaleDateString('es-MX')}</td>
                        <td>${c.responsable || 'Recepción'}</td>
                        <td class="mono-text">$${(Number(c.efectivo_contado) || 0).toFixed(2)}</td>
                        <td class="mono-text" style="color:${dif < 0 ? '#dc2626' : '#15803d'}; font-weight:700;">${dif >= 0 ? '+' : ''}$${dif.toFixed(2)}</td>
                    </tr>
                `;
            }).join('');
    }

    // 5. Tabla Stock Crítico
    const tbodyStock = document.getElementById('tablaReporteStock');
    if (tbodyStock) {
        const criticos = cacheRefacciones.filter(r => (Number(r.stock) || 0) <= 5);
        tbodyStock.innerHTML = criticos.length === 0
            ? '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:14px;">Todo el inventario cuenta con stock óptimo.</td></tr>'
            : criticos.slice(0, 10).map(r => `
                <tr>
                    <td><span class="folio-chip">${r.sku || 'N/A'}</span></td>
                    <td>${r.nombre}</td>
                    <td class="mono-text" style="color:${r.stock <= 3 ? '#dc2626' : '#0f172a'}; font-weight:700;">${r.stock} pzas</td>
                    <td class="mono-text">$${((Number(r.precio_compra) || 0) * (Number(r.stock) || 0)).toFixed(2)}</td>
                </tr>
            `).join('');
    }

    // 6. Tabla Detalle de Órdenes del Periodo
    const tbodyOrdenesDet = document.getElementById('tablaReporteOrdenesDetalle');
    if (tbodyOrdenesDet) {
        tbodyOrdenesDet.innerHTML = ordenes.length === 0
            ? '<tr><td colspan="8" style="text-align:center;color:#64748b;padding:14px;">No hay órdenes en este periodo.</td></tr>'
            : ordenes.map(o => `
                <tr>
                    <td><span class="folio-chip">#${o.folio}</span></td>
                    <td class="mono-text">${o.fecha || '-'}</td>
                    <td>${o.cliente_nombre || 'Sin nombre'}</td>
                    <td style="font-weight:600;">${o.equipo}</td>
                    <td>${o.tecnico || 'Sin asignar'}</td>
                    <td class="mono-text">$${(Number(o.anticipo) || 0).toFixed(2)}</td>
                    <td class="mono-text">$${(Number(o.costo) || 0).toFixed(2)}</td>
                    <td><span class="status ${esOrdenFinalizada(o) ? 'status-ready' : 'status-process'}">${o.estatus || 'En Proceso'}</span></td>
                </tr>
            `).join('');
    }

    // 7. Tabla Bitácora de Actividades
    const tbodyAct = document.getElementById('tablaReporteActividades');
    if (tbodyAct) {
        tbodyAct.innerHTML = actividades.length === 0
            ? '<tr><td colspan="5" style="text-align:center;color:#64748b;padding:14px;">No hay actividades registradas en este periodo.</td></tr>'
            : actividades.slice(0, 35).map(a => `
                <tr>
                    <td class="mono-text">${new Date(a.created_at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td><span class="folio-chip">#${a.folio}</span></td>
                    <td style="font-weight:600;">${a.usuario}</td>
                    <td><strong>${a.accion}</strong></td>
                    <td>${a.detalle || '-'}</td>
                </tr>
            `).join('');
    }

    // 8. Renderizar Gráficas con Chart.js (en pantalla)
    renderizarGraficasReporte(ordenes, rankingIng);
}

function renderizarGraficasReporte(ordenes, rankingIng) {
    if (typeof Chart === 'undefined') return;

    const ingresosPorFecha = {};
    ordenes.forEach(o => {
        const f = o.fecha || 'Sin fecha';
        const fin = esOrdenFinalizada(o);
        const monto = fin ? Math.max(Number(o.costo) || 0, Number(o.anticipo) || 0) : (Number(o.anticipo) || 0);
        ingresosPorFecha[f] = (ingresosPorFecha[f] || 0) + monto;
    });

    const fechasOrdenadas = Object.keys(ingresosPorFecha).sort();
    const valoresIngresos = fechasOrdenadas.map(f => ingresosPorFecha[f]);

    const ctxIng = document.getElementById('graficaIngresosReporte');
    if (ctxIng) {
        if (chartIngresosInstancia) chartIngresosInstancia.destroy();
        chartIngresosInstancia = new Chart(ctxIng, {
            type: 'bar',
            data: {
                labels: fechasOrdenadas.length > 0 ? fechasOrdenadas : ['Sin datos'],
                datasets: [{
                    label: 'Ingresos ($ MXN)',
                    data: valoresIngresos.length > 0 ? valoresIngresos : [0],
                    backgroundColor: '#1e40af',
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    y: { beginAtZero: true, grid: { color: '#f1f5f9' } },
                    x: { grid: { display: false } }
                }
            }
        });
    }

    const ctxEng = document.getElementById('graficaIngenierosReporte');
    if (ctxEng) {
        if (chartIngenierosInstancia) chartIngenierosInstancia.destroy();
        chartIngenierosInstancia = new Chart(ctxEng, {
            type: 'bar',
            data: {
                labels: rankingIng.length > 0 ? rankingIng.map(i => i.nombre) : ['Sin técnicos'],
                datasets: [
                    {
                        label: 'Finalizadas',
                        data: rankingIng.map(i => i.finalizadas),
                        backgroundColor: '#16a34a',
                        borderRadius: 5
                    },
                    {
                        label: 'En Proceso',
                        data: rankingIng.map(i => i.enProceso),
                        backgroundColor: '#3b82f6',
                        borderRadius: 5
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
                scales: {
                    y: { beginAtZero: true, ticks: { stepSize: 1 }, grid: { color: '#f1f5f9' } },
                    x: { grid: { display: false } }
                }
            }
        });
    }
}

// =========================================================
// GENERACIÓN DE EXCEL PROFESIONAL DETALLADO (.XLSX)
// =========================================================
async function generarYDescargarExcelProfesional(periodo = 'todo') {
    if (typeof XLSX === 'undefined') {
        alert('La librería de Excel aún se está cargando. Intenta nuevamente en un segundo.');
        return;
    }

    await cargarPanelGeneralAdmin();
    await cargarInventarioCompleto();
    await cargarTecnicosTaller();
    await cargarFinanzasDinamicas();
    await cargarHistorialCortes();
    await cargarBitacoraActividades();

    const ordenes = filtrarPorPeriodo(cacheOrdenes, 'fecha', periodo);
    const cortes = filtrarPorPeriodo(cacheCortesCaja, 'fecha', periodo);
    const actividades = filtrarPorPeriodo(cacheActividades, 'created_at', periodo);
    const rankingIng = calcularEstadisticasIngenieros(ordenes);

    // Paleta ejecutiva Azul Marino y Gris Pizarra
    const estiloTitulo = {
        font: { name: 'Calibri', sz: 15, bold: true, color: { rgb: 'FFFFFF' } },
        fill: { fgColor: { rgb: '0F172A' } },
        alignment: { horizontal: 'left', vertical: 'center' }
    };
    const estiloSubtitulo = {
        font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: '1E3A8A' } },
        fill: { fgColor: { rgb: 'EFF6FF' } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: { bottom: { style: 'thin', color: { rgb: 'BFDBFE' } } }
    };
    const estiloHeader = {
        font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
        fill: { fgColor: { rgb: '1E3A8A' } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: {
            top: { style: 'thin', color: { rgb: '0F172A' } },
            bottom: { style: 'medium', color: { rgb: '0F172A' } },
            left: { style: 'thin', color: { rgb: '3B82F6' } },
            right: { style: 'thin', color: { rgb: '3B82F6' } }
        }
    };
    const estiloCelda = {
        font: { name: 'Calibri', sz: 10, color: { rgb: '0F172A' } },
        alignment: { vertical: 'center', wrapText: true },
        border: {
            top: { style: 'thin', color: { rgb: 'CBD5E1' } },
            bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
            left: { style: 'thin', color: { rgb: 'CBD5E1' } },
            right: { style: 'thin', color: { rgb: 'CBD5E1' } }
        }
    };
    const estiloCeldaZebra = {
        ...estiloCelda,
        fill: { fgColor: { rgb: 'F8FAFC' } }
    };
    const estiloCentro = {
        ...estiloCelda,
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
    };
    const estiloCentroZebra = {
        ...estiloCeldaZebra,
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
    };
    const estiloCentroBold = {
        ...estiloCentro,
        font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '0F172A' } }
    };
    const estiloCentroBoldZebra = {
        ...estiloCentroZebra,
        font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '0F172A' } }
    };
    const estiloMoneda = {
        ...estiloCelda,
        numFmt: '$#,##0.00',
        alignment: { horizontal: 'right', vertical: 'center' }
    };
    const estiloMonedaZebra = {
        ...estiloCeldaZebra,
        numFmt: '$#,##0.00',
        alignment: { horizontal: 'right', vertical: 'center' }
    };
    const estiloMonedaCentro = {
        ...estiloCelda,
        font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '1E3A8A' } },
        numFmt: '$#,##0.00',
        alignment: { horizontal: 'center', vertical: 'center' }
    };
    const estiloMonedaCentroZebra = {
        ...estiloCeldaZebra,
        font: { name: 'Calibri', sz: 10.5, bold: true, color: { rgb: '1E3A8A' } },
        numFmt: '$#,##0.00',
        alignment: { horizontal: 'center', vertical: 'center' }
    };
    const estiloTotal = {
        font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: '0F172A' } },
        fill: { fgColor: { rgb: 'DBEAFE' } },
        numFmt: '$#,##0.00',
        alignment: { horizontal: 'center', vertical: 'center' },
        border: {
            top: { style: 'medium', color: { rgb: '1E3A8A' } },
            bottom: { style: 'double', color: { rgb: '1E3A8A' } },
            left: { style: 'thin', color: { rgb: '93C5FD' } },
            right: { style: 'thin', color: { rgb: '93C5FD' } }
        }
    };

    function crearHojaEstilizada(tituloHoja, subtituloHoja, encabezados, filas, opts = {}) {
        const {
            columnasMoneda = [],
            columnasCentro = [],
            filaTotales = null,
            anchos = []
        } = opts;

        const aoa = [
            [tituloHoja],
            [subtituloHoja],
            [],
            encabezados,
            ...filas
        ];
        if (filaTotales) aoa.push(filaTotales);

        const ws = XLSX.utils.aoa_to_sheet(aoa);
        const totalCols = encabezados.length;

        ws['!merges'] = [
            { s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(totalCols - 1, 1) } },
            { s: { r: 1, c: 0 }, e: { r: 1, c: Math.max(totalCols - 1, 1) } }
        ];

        for (let c = 0; c < totalCols; c++) {
            const ref0 = XLSX.utils.encode_cell({ r: 0, c });
            const ref1 = XLSX.utils.encode_cell({ r: 1, c });
            if (!ws[ref0]) ws[ref0] = { v: '' };
            if (!ws[ref1]) ws[ref1] = { v: '' };
            ws[ref0].s = estiloTitulo;
            ws[ref1].s = estiloSubtitulo;
        }

        for (let c = 0; c < totalCols; c++) {
            const refH = XLSX.utils.encode_cell({ r: 3, c });
            if (ws[refH]) ws[refH].s = estiloHeader;
        }

        const alturasFilas = [{ hpt: 30 }, { hpt: 22 }, { hpt: 10 }, { hpt: 26 }];

        filas.forEach((_, idx) => {
            const r = 4 + idx;
            const esPar = idx % 2 === 1;
            alturasFilas.push({ hpt: 22 });

            for (let c = 0; c < totalCols; c++) {
                const refC = XLSX.utils.encode_cell({ r, c });
                if (!ws[refC]) ws[refC] = { v: '' };

                if (columnasMoneda.includes(c) && columnasCentro.includes(c)) {
                    ws[refC].s = esPar ? estiloMonedaCentroZebra : estiloMonedaCentro;
                } else if (columnasMoneda.includes(c)) {
                    ws[refC].s = esPar ? estiloMonedaZebra : estiloMoneda;
                } else if (columnasCentro.includes(c)) {
                    ws[refC].s = esPar ? estiloCentroZebra : estiloCentro;
                } else {
                    ws[refC].s = esPar ? estiloCeldaZebra : estiloCelda;
                }
            }
        });

        if (filaTotales) {
            alturasFilas.push({ hpt: 25 });
            const rTot = 4 + filas.length;
            for (let c = 0; c < totalCols; c++) {
                const refT = XLSX.utils.encode_cell({ r: rTot, c });
                if (!ws[refT]) ws[refT] = { v: '' };
                ws[refT].s = estiloTotal;
            }
        }

        ws['!rows'] = alturasFilas;
        if (anchos.length > 0) {
            ws['!cols'] = anchos.map(wch => ({ wch }));
        }

        return ws;
    }

    const wb = XLSX.utils.book_new();
    const fechaGen = new Date().toLocaleString('es-MX');
    const usuarioEmisor = localStorage.getItem('userName') || 'Administración General';
    const nombreTaller = document.getElementById('cfg-nombre')?.value || 'RepairFlow Taller Central';
    const rfcTaller = document.getElementById('cfg-rfc')?.value || 'DPR240315XX1';

    const etiquetaPeriodo = {
        todo: 'Histórico Completo',
        hoy: 'Diario (Hoy)',
        semana: 'Semanal (Últimos 7 días)',
        mes: 'Mensual (Últimos 30 días)'
    }[periodo] || 'Histórico Completo';

    // Cálculos detallados globales
    const totalOrdenes = ordenes.length;
    const finalizadas = ordenes.filter(o => esOrdenFinalizada(o)).length;
    const enProceso = totalOrdenes - finalizadas;
    const efectividad = totalOrdenes > 0 ? Math.round((finalizadas / totalOrdenes) * 100) : 0;

    const totalCotizado = ordenes.reduce((a, o) => a + (Number(o.costo) || 0), 0);
    const totalCobrado = estadoFinanzasActual.totalDia;
    const saldoPorCobrar = Math.max(totalCotizado - totalCobrado, 0);
    const ticketPromedio = totalOrdenes > 0 ? (totalCotizado / totalOrdenes) : 0;

    const totalPiezasStock = cacheRefacciones.reduce((a, r) => a + (Number(r.stock) || 0), 0);
    const valorInventarioTotal = cacheRefacciones.reduce((acc, r) => acc + ((Number(r.precio_compra) || 0) * (Number(r.stock) || 0)), 0);
    const valorVentaInventario = cacheRefacciones.reduce((acc, r) => acc + ((Number(r.precio_venta) || 0) * (Number(r.stock) || 0)), 0);
    const utilidadProyectadaInv = Math.max(valorVentaInventario - valorInventarioTotal, 0);
    const skusCriticos = cacheRefacciones.filter(r => (Number(r.stock) || 0) <= 3).length;

    // =========================================================
    // HOJA 1: RESUMEN EJECUTIVO (Con columna Valor / Monto en medio y centrada)
    // =========================================================
    const filasResumen = [
        ['General', 'Periodo de Evaluación Analizado', etiquetaPeriodo, 'Corte temporal aplicado al reporte'],
        ['General', 'Emitido por / Responsable', usuarioEmisor, `${nombreTaller} (RFC: ${rfcTaller})`],
        ['Finanzas', 'Efectivo Esperado en Caja (Mostrador)', estadoFinanzasActual.efectivoEsperado, 'Anticipos y liquidaciones cobradas en efectivo'],
        ['Finanzas', 'Cobros Digitales / Tarjeta / Transferencia', estadoFinanzasActual.cobrosDigitales, 'Ingresos acreditados en terminal bancaria o cuenta'],
        ['Finanzas', 'Ingreso Total Cobrado Acumulado', totalCobrado, 'Suma real recaudada en el periodo'],
        ['Finanzas', 'Monto Total Cotizado en Órdenes', totalCotizado, 'Valor comercial total de las órdenes registradas'],
        ['Finanzas', 'Saldo Pendiente por Liquidar en Taller', saldoPorCobrar, 'Remanente a cobrar contra entrega de equipos'],
        ['Finanzas', 'Ticket Promedio por Servicio', ticketPromedio, 'Ingreso promedio estimado por orden de reparación'],
        ['Operaciones', 'Total de Órdenes Registradas', totalOrdenes, `${finalizadas} finalizadas / ${enProceso} en proceso`],
        ['Operaciones', 'Efectividad Global del Taller (%)', `${efectividad}%`, 'Porcentaje de órdenes completadas y entregadas'],
        ['Ingeniería', 'Ingeniero con Mayor Efectividad', rankingIng[0] && rankingIng[0].asignadas > 0 ? `${rankingIng[0].nombre} (${rankingIng[0].efectividad}%)` : 'Sin asignaciones', rankingIng[0] ? `${rankingIng[0].finalizadas} de ${rankingIng[0].asignadas} equipos finalizados` : 'Sin datos'],
        ['Inventario', 'Unidades Físicas en Almacén', `${totalPiezasStock} piezas`, `Distribuidas en ${cacheRefacciones.length} SKUs registrados`],
        ['Inventario', 'Valor de Inventario (Costo Adquisición)', valorInventarioTotal, 'Capital invertido actualmente en refacciones'],
        ['Inventario', 'Valor Comercial de Inventario (Venta)', valorVentaInventario, 'Proyección de venta al público / taller'],
        ['Inventario', 'Utilidad Bruta Proyectada en Stock', utilidadProyectadaInv, 'Diferencia entre precio venta taller y costo compra'],
        ['Inventario', 'Alertas de Stock Crítico / Agotado', `${skusCriticos} SKUs`, 'Refacciones con 3 o menos unidades disponibles']
    ];

    const wsResumen = crearHojaEstilizada(
        `REPAIRFLOW - REPORTE EJECUTIVO INTEGRAL (${nombreTaller.toUpperCase()})`,
        `Digital Processes S.A. de C.V. • RFC: ${rfcTaller} • Generado el ${fechaGen}`,
        ['Área', 'Indicador Clave (KPI)', 'Valor / Monto', 'Detalle Operativo y Alcance'],
        filasResumen,
        {
            columnasCentro: [0, 2], // Columna "Valor / Monto" (índice 2) totalmente centrada en medio
            anchos: [16, 40, 28, 52]
        }
    );

    // Aplicar negrita y formato moneda centrado en la columna C (Valor / Monto)
    const filasMonedaResumen = [2, 3, 4, 5, 6, 7, 12, 13, 14];
    filasResumen.forEach((_, idx) => {
        const ref = XLSX.utils.encode_cell({ r: 4 + idx, c: 2 });
        const esPar = idx % 2 === 1;
        if (wsResumen[ref]) {
            if (filasMonedaResumen.includes(idx)) {
                wsResumen[ref].s = esPar ? estiloMonedaCentroZebra : estiloMonedaCentro;
            } else {
                wsResumen[ref].s = esPar ? estiloCentroBoldZebra : estiloCentroBold;
            }
        }
    });
    XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen Ejecutivo');

    // =========================================================
    // HOJA 2: FINANZAS Y CORTES DE CAJA
    // =========================================================
    const filasCortes = cortes.map(c => {
        const dif = Number(c.diferencia) || 0;
        const estadoArqueo = Math.abs(dif) < 0.01 ? 'CUADRADA' : (dif > 0 ? 'SOBRANTE' : 'FALTANTE');
        return [
            new Date(c.fecha).toLocaleString('es-MX'),
            c.responsable || 'Recepción',
            Number(c.efectivo_esperado) || 0,
            Number(c.efectivo_contado) || 0,
            dif,
            estadoArqueo,
            Number(c.cobros_digitales) || 0,
            Number(c.total_dia) || 0,
            c.observaciones || 'Sin observaciones'
        ];
    });
    const sumEsperado = cortes.reduce((a, c) => a + (Number(c.efectivo_esperado) || 0), 0);
    const sumContado = cortes.reduce((a, c) => a + (Number(c.efectivo_contado) || 0), 0);
    const sumDif = cortes.reduce((a, c) => a + (Number(c.diferencia) || 0), 0);
    const sumDigital = cortes.reduce((a, c) => a + (Number(c.cobros_digitales) || 0), 0);
    const sumTotalCortes = cortes.reduce((a, c) => a + (Number(c.total_dia) || 0), 0);

    const wsFinanzas = crearHojaEstilizada(
        'AUDITORÍA FINANCIERA Y CORTES DE CAJA POR TURNO',
        `Control de arqueos realizados en mostrador • Periodo: ${etiquetaPeriodo} • Generado: ${fechaGen}`,
        ['Fecha y Hora', 'Responsable / Turno', 'Efectivo Esperado', 'Efectivo Contado', 'Diferencia', 'Dictamen', 'Cobros Digitales', 'Total Día', 'Observaciones'],
        filasCortes.length > 0 ? filasCortes : [['Sin registros', '-', 0, 0, 0, '-', 0, 0, 'No hay cortes de caja registrados en este periodo']],
        {
            columnasMoneda: [2, 3, 4, 6, 7],
            columnasCentro: [0, 2, 3, 4, 5, 6, 7],
            filaTotales: filasCortes.length > 0 ? ['TOTALES', `${cortes.length} cortes`, sumEsperado, sumContado, sumDif, '', sumDigital, sumTotalCortes, ''] : null,
            anchos: [21, 24, 18, 18, 16, 14, 18, 18, 38]
        }
    );
    XLSX.utils.book_append_sheet(wb, wsFinanzas, 'Finanzas y Cortes');

    // =========================================================
    // HOJA 3: INGENIEROS Y EFECTIVIDAD
    // =========================================================
    const filasIng = rankingIng.map((i, idx) => {
        const partIngresos = totalCobrado > 0 ? `${Math.round((i.ingresos / totalCobrado) * 100)}%` : '0%';
        return [
            idx + 1,
            i.nombre,
            i.rol,
            i.asignadas,
            i.finalizadas,
            i.enProceso,
            `${i.efectividad}%`,
            i.ingresos,
            partIngresos
        ];
    });
    const totalIngresosIng = rankingIng.reduce((a, i) => a + i.ingresos, 0);

    const wsIngenieros = crearHojaEstilizada(
        'RENDIMIENTO Y EFECTIVIDAD POR INGENIERO / TÉCNICO',
        `Evaluación de productividad y generación de ingresos • Periodo: ${etiquetaPeriodo}`,
        ['Ranking', 'Ingeniero / Técnico', 'Cargo', 'Asignadas', 'Finalizadas', 'En Proceso', '% Efectividad', 'Ingresos Generados', '% Participación'],
        filasIng.length > 0 ? filasIng : [[1, 'Sin personal asignado', '-', 0, 0, 0, '0%', 0, '0%']],
        {
            columnasMoneda: [7],
            columnasCentro: [0, 2, 3, 4, 5, 6, 7, 8],
            filaTotales: filasIng.length > 0 ? ['', 'TOTAL TALLER', '', totalOrdenes, finalizadas, enProceso, `${efectividad}%`, totalIngresosIng, '100%'] : null,
            anchos: [11, 28, 14, 13, 13, 13, 15, 20, 16]
        }
    );
    XLSX.utils.book_append_sheet(wb, wsIngenieros, 'Ingenieros y Efectividad');

    // =========================================================
    // HOJA 4: INVENTARIO Y STOCK DE REFACCIONES
    // =========================================================
    const filasInv = cacheRefacciones.map(r => {
        const stock = Number(r.stock) || 0;
        const pCompra = Number(r.precio_compra) || 0;
        const pVenta = Number(r.precio_venta) || 0;
        const margenUnit = Math.max(pVenta - pCompra, 0);
        const estado = stock === 0 ? 'AGOTADO' : (stock <= 3 ? 'STOCK BAJO' : 'ÓPTIMO');
        return [
            r.sku || 'N/A',
            r.nombre || r.descripcion || '',
            r.categoria || 'General',
            r.proveedor || 'Sin proveedor',
            r.compatibilidad || 'Universal',
            stock,
            pCompra,
            pVenta,
            margenUnit,
            stock * pCompra,
            estado
        ];
    });

    const wsInv = crearHojaEstilizada(
        'INVENTARIO GENERAL, COSTOS Y VALORIZACIÓN DE STOCK',
        `Control de existencias, proveedores y márgenes por refacción • Generado: ${fechaGen}`,
        ['SKU', 'Descripción de Pieza', 'Categoría', 'Proveedor', 'Compatibilidad', 'Stock', 'P. Compra', 'P. Venta', 'Margen Unit.', 'Valor en Stock', 'Estatus'],
        filasInv.length > 0 ? filasInv : [['N/A', 'Sin refacciones', '-', '-', '-', 0, 0, 0, 0, 0, '-']],
        {
            columnasMoneda: [6, 7, 8, 9],
            columnasCentro: [0, 2, 5, 6, 7, 8, 9, 10],
            filaTotales: filasInv.length > 0 ? ['', 'TOTAL ALMACÉN', '', '', '', totalPiezasStock, '', '', '', valorInventarioTotal, `${skusCriticos} alertas`] : null,
            anchos: [16, 32, 16, 22, 22, 11, 14, 14, 14, 16, 14]
        }
    );
    XLSX.utils.book_append_sheet(wb, wsInv, 'Inventario y Stock');

    // =========================================================
    // HOJA 5: DETALLE DE ÓRDENES DE SERVICIO
    // =========================================================
    const filasOrdenes = ordenes.map(o => {
        const costo = Number(o.costo) || 0;
        const anticipo = Number(o.anticipo) || 0;
        const pagadoReal = esOrdenFinalizada(o) ? Math.max(costo, anticipo) : anticipo;
        const pendiente = Math.max(costo - pagadoReal, 0);
        return [
            `#${o.folio}`,
            o.fecha || '',
            o.cliente_nombre || 'Sin nombre',
            o.cliente_telefono || '-',
            o.equipo || '',
            o.falla || o.diagnostico || '',
            o.tecnico || 'Sin asignar',
            pagadoReal,
            pendiente,
            costo,
            o.estatus || 'En Proceso'
        ];
    });

    const wsOrdenes = crearHojaEstilizada(
        'DETALLE OPERATIVO DE ÓRDENES DE SERVICIO',
        `Desglose completo de equipos, técnicos y saldos • Periodo: ${etiquetaPeriodo}`,
        ['Folio', 'Fecha', 'Cliente', 'Teléfono', 'Dispositivo', 'Falla / Diagnóstico', 'Ingeniero', 'Monto Pagado', 'Saldo Pendiente', 'Costo Total', 'Estatus'],
        filasOrdenes.length > 0 ? filasOrdenes : [['-', '-', 'Sin órdenes', '-', '-', '-', '-', 0, 0, 0, '-']],
        {
            columnasMoneda: [7, 8, 9],
            columnasCentro: [0, 1, 3, 7, 8, 9, 10],
            filaTotales: filasOrdenes.length > 0 ? ['TOTALES', `${totalOrdenes} órd.`, '', '', '', '', '', totalCobrado, saldoPorCobrar, totalCotizado, ''] : null,
            anchos: [12, 13, 22, 15, 22, 32, 20, 16, 16, 16, 18]
        }
    );
    XLSX.utils.book_append_sheet(wb, wsOrdenes, 'Órdenes de Servicio');

    // =========================================================
    // HOJA 6: BITÁCORA DETALLADA DE ACTIVIDADES
    // =========================================================
    const filasBitacora = actividades.map(a => [
        new Date(a.created_at).toLocaleString('es-MX'),
        `#${a.folio}`,
        a.usuario || 'Sistema',
        a.accion || '-',
        a.detalle || '-'
    ]);

    const wsBitacora = crearHojaEstilizada(
        'BITÁCORA DE AUDITORÍA Y ACTIVIDADES DEL TALLER',
        `Registro cronológico de movimientos realizados por el personal • Periodo: ${etiquetaPeriodo}`,
        ['Fecha y Hora', 'Folio Orden', 'Usuario Responsable', 'Actividad / Acción', 'Detalle del Movimiento'],
        filasBitacora.length > 0 ? filasBitacora : [['-', '-', '-', 'Sin actividades registradas', '-']],
        {
            columnasCentro: [0, 1],
            anchos: [22, 14, 24, 24, 54]
        }
    );
    XLSX.utils.book_append_sheet(wb, wsBitacora, 'Bitácora de Actividades');

    const fechaArchivo = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Reporte_Ejecutivo_RepairFlow_${fechaArchivo}.xlsx`);
}