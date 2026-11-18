let cacheRefacciones = [];
let cacheTecnicos = [];
let folioEnGestion = null;
let folioCambioTecnico = null;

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

            // Refrescar métricas en vivo al cambiar de pestaña
            if (targetTab === 'tab-tecnicos') {
                await cargarTecnicosTaller();
                await cargarOrdenesAsignadas();
            } else if (targetTab === 'tab-admin') {
                await cargarPanelGeneralAdmin();
                await cargarStockCriticoAdmin();
            }
        });
    });

    // --- 2. ACCIONES SECUNDARIAS DE BOTONES ---
    const btnReporteComisiones = document.getElementById('btnReporteComisiones');
    if (btnReporteComisiones) {
        btnReporteComisiones.addEventListener('click', () => {
            alert('Generando reporte consolidado de comisiones de técnicos e ingenieros...');
        });
    }

    // Delegación de eventos para botones de acción en las tablas ("Gestionar", "Editar", "Cambiar Téc.")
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
    inicializarFormularioCorte();
    inicializarFormularioConfig();

    // --- 4. CARGAR DATOS EN TIEMPO REAL DESDE SUPABASE ---
    await cargarPanelGeneralAdmin();
    await cargarStockCriticoAdmin();
    await cargarInventarioCompleto();
    await cargarTecnicosTaller();
    await cargarOrdenesAsignadas();
});

// Helper para identificar si una orden ya está finalizada o entregada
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

// --- REGISTRO DE NUEVAS ÓRDENES DE TRABAJO CON FOLIO SECUENCIAL ---
function inicializarFormularioRecepcion(activateTab) {
    const formRecepcion = document.getElementById('form-nueva-recepcion');
    if (!formRecepcion) return;

    formRecepcion.addEventListener('submit', async (e) => {
        e.preventDefault();

        if (typeof supabaseClient === 'undefined') {
            alert('El cliente de Supabase no se encuentra activo.');
            return;
        }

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
            activateTab('tab-admin');

        } catch (err) {
            console.error('Error al generar folio secuencial:', err);
            alert('Ocurrió un error al procesar la orden.');
        }
    });
}

// --- CONSULTAR Y MOSTRAR ÓRDENES EN PANEL ADMIN ---
async function cargarPanelGeneralAdmin() {
    const tbody = document.getElementById('tablaOrdenesActivasAdmin');
    const metricIngresos = document.getElementById('adminIngresosDia');
    const metricCobradas = document.getElementById('adminReparacionesCobradas');
    const metricEquipos = document.getElementById('adminEquiposTaller');

    if (typeof supabaseClient === 'undefined') return;

    const { data: ordenes, error } = await supabaseClient
        .from('ordenes')
        .select('*');

    if (error || !ordenes || ordenes.length === 0) {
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

    if (metricEquipos) metricEquipos.textContent = ordenes.length;
    
    const totalCobrado = ordenes.reduce((acc, o) => acc + (o.anticipo || 0), 0);
    if (metricIngresos) metricIngresos.textContent = `$${totalCobrado.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
    if (metricCobradas) metricCobradas.textContent = `${ordenes.length} reparaciones activas`;

    if (tbody) {
        tbody.innerHTML = '';
        ordenes.forEach(orden => {
            const finalizada = esOrdenFinalizada(orden);
            const claseEstatus = finalizada ? 'status status-ready' : 'status status-process';

            tbody.innerHTML += `
                <tr>
                    <td><strong>#${orden.folio}</strong></td>
                    <td>${orden.equipo}</td>
                    <td>${orden.falla || orden.diagnostico || 'Sin reporte'}</td>
                    <td>${orden.tecnico ? orden.tecnico : 'Sin Asignar'}</td>
                    <td>$${(orden.costo || 0).toFixed(2)}</td>
                    <td><span class="${claseEstatus}">${orden.estatus || 'En Proceso'}</span></td>
                    <td><button class="btn-action">Gestionar</button></td>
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
                    <small>Quedan: ${item.stock} pza${item.stock === 1 ? '' : 's'}.</small>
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
            ? `<small style="display:block; color:#64748b; font-size:0.74rem;">Prov: ${item.proveedor}</small>`
            : '';

        tbody.innerHTML += `
            <tr>
                <td><strong>${item.sku || 'N/A'}</strong></td>
                <td>
                    ${item.nombre || item.descripcion}
                    ${etiquetaProveedor}
                </td>
                <td>${item.categoria || 'General'}</td>
                <td>${item.compatibilidad || 'Universal'}</td>
                <td><strong>${item.stock} pza${item.stock === 1 ? '' : 's'}.</strong></td>
                <td>$${(item.precio_compra || 0).toFixed(2)}</td>
                <td>$${(item.precio_venta || 0).toFixed(2)}</td>
                <td>${estatusBadge}</td>
                <td><button class="btn-action" data-id="${item.id}">Editar</button></td>
            </tr>
        `;
    });
}

// --- FILTROS DE INVENTARIO (BUSCADOR, CATEGORÍA Y PROVEEDOR) ---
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

// --- REGISTRO Y EDICIÓN DE REFACCIONES EN SUPABASE ---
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

// --- GESTIÓN AVANZADA DE ORDEN (HISTORIAL, REFACCIONES Y ENTREGA) ---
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

    // Acción 1: Registrar refacción utilizada y descontar stock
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

    // Acción 2: Confirmar entrega al cliente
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
                    <span style="color:#64748b; font-size:0.75rem;">${fechaFormateada}</span>
                </div>
                <div style="color:#334155; margin-top:2px;">${ev.detalle || ''}</div>
                <small style="color:#0d9488;">Modificado por: ${ev.usuario}</small>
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

    // Asegurar que la lista de técnicos esté cargada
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

// --- MOSTRAR TÉCNICOS E INGENIEROS Y ACTUALIZAR CONTADORES ---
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

    // Consultar todas las órdenes para calcular métricas reales
    const { data: ordenes } = await supabaseClient
        .from('ordenes')
        .select('tecnico, estatus, etapa_index, fecha');

    const listaOrdenes = ordenes || [];

    // Órdenes activas (aún no finalizadas ni entregadas)
    const totalAsignadasGlobal = listaOrdenes.filter(o => o.tecnico && !esOrdenFinalizada(o)).length;
    // Órdenes finalizadas / entregadas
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

        // Filtrar órdenes asignadas a este técnico/ingeniero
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
                        <h4>${tec.nombre} <small style="font-weight: 500; color: #0f766e;">(${etiquetaRol})</small></h4>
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
                    <button class="btn-secondary" style="width: 100%;" onclick="document.getElementById('tablaCargaTrabajo').scrollIntoView({ behavior: 'smooth' })">Reasignar Carga</button>
                </div>
            </div>
        `;

        contenedor.innerHTML += tarjetaHTML;
    });
}

// --- MOSTRAR ÓRDENES ASIGNADAS EN PESTAÑA TÉCNICOS ---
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
                <td><strong>#${orden.folio}</strong></td>
                <td>${orden.equipo}</td>
                <td>${orden.diagnostico || orden.falla || 'Diagnóstico pendiente'}</td>
                <td>${orden.tecnico ? orden.tecnico : 'Sin Asignar'}</td>
                <td>${orden.fecha || 'Hoy'}</td>
                <td><span class="${claseEstatus}">${orden.estatus || 'En Proceso'}</span></td>
                <td><button class="btn-action">Cambiar Téc.</button></td>
            </tr>
        `;
    });
}

// --- EVENTO CORTE DE CAJA ---
function inicializarFormularioCorte() {
    const formCorte = document.getElementById('formCorteCaja');
    if (!formCorte) return;

    formCorte.addEventListener('submit', (e) => {
        e.preventDefault();
        const monto = parseFloat(document.getElementById('monto-efectivo').value) || 0;
        alert(`Corte de caja generado exitosamente con un total contado de: $${monto.toFixed(2)} MXN`);
        formCorte.reset();
    });
}

// --- EVENTO CONFIGURACIÓN ---
function inicializarFormularioConfig() {
    const formConfig = document.getElementById('formConfigTaller');
    if (!formConfig) return;

    formConfig.addEventListener('submit', (e) => {
        e.preventDefault();
        alert('Configuración y datos del taller actualizados correctamente.');
    });
}