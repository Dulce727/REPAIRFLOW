// Configuración de Supabase
const SUPABASE_URL = 'https://uqfyqlrjlbdceqvzelqa.supabase.co';
const SUPABASE_KEY = 'sb_publishable__pozxqq4r1_pJ6QhYzMBMA_309QG9Y6'; 

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

document.addEventListener('DOMContentLoaded', () => {
  const btnBuscar = document.getElementById('btnBuscar');
  const btnLimpiar = document.getElementById('btnLimpiar');
  const folioInput = document.getElementById('folioInput');
  const statusResult = document.getElementById('statusResult');

  // Flujo completo de estados del producto (índices 0 a 4)
  const estadosFlujo = [
    { etapa: '1. Recepción y Cotización', estado: 'Cotización Aprobada', clave: 'cotizacion' },
    { etapa: '2. Diagnóstico Técnico', estado: 'En Diagnóstico / Revisión', clave: 'diagnostico' },
    { etapa: '3. Reparación en Taller', estado: 'En Proceso de Reparación', clave: 'reparacion' },
    { etapa: '4. Pruebas de Calidad', estado: 'Pruebas Finales Completadas', clave: 'calidad' },
    { etapa: '5. Entrega a Cliente', estado: 'Listo para Entrega', clave: 'entrega' }
  ];

  // Acción del botón Limpiar
  btnLimpiar?.addEventListener('click', () => {
    folioInput.value = '';
    statusResult.style.display = 'none';
    document.getElementById('timelineTableBody').innerHTML = '';
    document.getElementById('resFolio').textContent = '-';
    document.getElementById('resEstado').textContent = '-';
    document.getElementById('resEquipo').textContent = '-';
    document.getElementById('resTecnico').textContent = '-';
    folioInput.focus();
  });

  btnBuscar.addEventListener('click', async () => {
    const folioRaw = folioInput.value.trim();
    const folioLimpio = folioRaw.replace(/[^0-9]/g, '');

    if (!folioLimpio) {
      alert('Por favor ingresa un número de folio válido (ej. 202940).');
      return;
    }

    btnBuscar.disabled = true;
    btnBuscar.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Buscando...';

    try {
      const { data: orden, error } = await supabaseClient
        .from('ordenes')
        .select('*')
        .or(`folio.eq.${folioLimpio},folio.eq.${folioRaw}`)
        .maybeSingle();

      if (error) {
        console.error('Error al consultar Supabase:', error);
        alert('Ocurrió un error al consultar la orden.');
        return;
      }

      if (!orden) {
        alert(`No se encontró ninguna orden registrada con el folio "${folioRaw}".`);
        statusResult.style.display = 'none';
        return;
      }

      // Convertir etapa_index (1..5 guardado por el técnico) a índice del arreglo (0..4)
      let etapaActualIndex = 0;
      if (typeof orden.etapa_index === 'number' && orden.etapa_index >= 1) {
        etapaActualIndex = Math.min(orden.etapa_index - 1, estadosFlujo.length - 1);
      }

      const yaEntregado = (orden.estatus || '').toLowerCase() === 'entregado';
      if (yaEntregado) {
        etapaActualIndex = estadosFlujo.length; // Marca todas las etapas como completadas
      }

      const estadoInfo = estadosFlujo[etapaActualIndex] || estadosFlujo[estadosFlujo.length - 1];

      // Actualizar la interfaz con los datos reales de la BD
      document.getElementById('resFolio').textContent = `#${orden.folio}`;
      document.getElementById('resEstado').textContent = yaEntregado
        ? 'Equipo Entregado'
        : (orden.estatus && orden.estatus !== 'Recibido' ? orden.estatus : estadoInfo.estado);
      document.getElementById('resEquipo').textContent = orden.equipo || 'Equipo no especificado';
      document.getElementById('resTecnico').textContent = orden.tecnico || 'Ing. Asignado';

      // Generar la tabla de estados dinámicamente
      const tbody = document.getElementById('timelineTableBody');
      tbody.innerHTML = '';

      estadosFlujo.forEach((item, index) => {
        const tr = document.createElement('tr');
        tr.style.borderBottom = '1px solid #f1f5f9';

        let statusBadge = '';
        if (index < etapaActualIndex || (index === estadosFlujo.length - 1 && etapaActualIndex === estadosFlujo.length - 1 && !yaEntregado)) {
          // Si llegó a la etapa 5 ("Listo para Entrega"), también se muestra en verde como completado/listo
          tr.style.backgroundColor = '#f0fdf4';
          statusBadge = '<span style="color: #16a34a; font-weight: 600;"><i class="fa-solid fa-circle-check"></i> Completado</span>';
        } else if (index === etapaActualIndex) {
          tr.style.backgroundColor = '#f0fdfa';
          statusBadge = '<span style="color: #0d9488; font-weight: 700;"><i class="fa-solid fa-spinner fa-spin"></i> En Curso (Actual)</span>';
        } else {
          tr.style.backgroundColor = '#ffffff';
          statusBadge = '<span style="color: #94a3b8;"><i class="fa-regular fa-circle"></i> Pendiente</span>';
        }

        tr.innerHTML = `
          <td style="padding: 8px 10px; color: #1e293b; font-weight: 500;">${item.etapa}</td>
          <td style="padding: 8px 10px; color: #64748b;">${item.estado}</td>
          <td style="padding: 8px 10px; text-align: center;">${statusBadge}</td>
        `;

        tbody.appendChild(tr);
      });

      statusResult.style.display = 'block';

    } catch (err) {
      console.error('Error de ejecución:', err);
      alert('Error de conexión con el servidor.');
    } finally {
      btnBuscar.disabled = false;
      btnBuscar.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i> Consultar Estado';
    }
  });

  folioInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      btnBuscar.click();
    }
  });
});