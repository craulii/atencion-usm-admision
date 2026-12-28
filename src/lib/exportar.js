import { fechaHora } from './formato';

const lista = (xs, f) => xs.map(f).join('; ');
const COLUMNAS = [
  ['Fecha y hora', (a) => fechaHora(a.creado_en), 18],
  ['Promotor/a', (a) => a.promotor, 22],
  ['Tipo de documento', (a) => a.persona.tipo_documento, 12],
  ['Documento', (a) => a.persona.documento, 14],
  ['Nombres', (a) => a.persona.nombres, 20],
  ['Apellidos', (a) => a.persona.apellidos, 20],
  ['Correo', (a) => a.persona.correo || '', 26],
  ['Teléfono', (a) => a.persona.telefono || '', 18],
  ['Tipo de consultante', (a) => a.persona.tipo_consultante, 20],
  ['Canal', (a) => a.canal, 12],
  ['Temáticas', (a) => lista(a.tematicas, (t) => t.nombre), 45],
  ['Carreras (en orden de preferencia)', (a) => lista(a.carreras, (c) => (c.detalle ? `${c.nombre} (${c.detalle})` : c.nombre)), 45],
  ['Admisión especial', (a) => a.admision_especial, 12],
  ['Vías de admisión especial', (a) => lista(a.vias, (v) => v.nombre), 30],
  ['Comentarios', (a) => a.comentarios, 50],
  ['¿Se derivó?', (a) => (a.derivada ? 'Sí' : 'No'), 10],
  ['Derivado a', (a) => a.destino || '', 22],
  ['Motivo de la derivación', (a) => a.motivo_derivacion, 30],
  ['Estado', (a) => (a.anulada ? 'Anulada' : a.estado), 18],
  ['Motivo de anulación', (a) => a.motivo_anulacion || '', 24],
  ['Resolución', (a) => a.nota_resolucion || '', 30],
];

// Separador ";" y BOM: así Excel en español lo abre bien con doble clic.
// El apóstrofo evita que un comentario que parte con "=" se ejecute como fórmula.
export function aCsv(filas) {
  const celda = (v) => {
    const s = /^[=+\-@\t\r]/.test(v) && !/^\+56 9 \d{4} \d{4}$/.test(v) ? `'${v}` : v;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return '\ufeff' + [COLUMNAS.map(([t]) => celda(t)), ...filas.map((a) => COLUMNAS.map(([, f]) => celda(f(a))))]
    .map((r) => r.join(';')).join('\r\n');
}

export async function aExcel(filas) {
  const { default: escribir } = await import('write-excel-file/universal-single-thread');
  const columns = COLUMNAS.map(([titulo, f, width]) => ({
    header: { value: titulo, fontWeight: 'bold', backgroundColor: '#005E91', textColor: '#FFFFFF' },
    value: f, type: String, width,
  }));
  return escribir(filas, { columns, sheet: 'Atenciones', stickyRowsCount: 1 }).toBlob();
}

export async function descargarCuentas(cuentas) {
  const { default: escribir } = await import('write-excel-file/universal-single-thread');
  const col = (titulo, k, width) => ({ header: { value: titulo, fontWeight: 'bold' }, value: (c) => c[k], type: String, width });
  bajar(await escribir(cuentas, { columns: [col('Nombre', 'nombre', 36), col('Usuario', 'usuario', 26), col('Contraseña', 'clave', 18)], sheet: 'Cuentas' }).toBlob(), 'cuentas_centro_de_atencion.xlsx');
}

// Resumen del reporte: una hoja por indicador, con las mismas cifras de la pantalla.
export async function descargarReporte(r) {
  const { default: escribir } = await import('write-excel-file/universal-single-thread');
  const encabezado = (value) => ({ value, fontWeight: 'bold', backgroundColor: '#005E91', textColor: '#FFFFFF' });
  const hoja = (sheet, titulos, filas) => ({
    sheet, stickyRowsCount: 1, data: [titulos.map(encabezado), ...filas], columns: titulos.map((_, i) => ({ width: i ? 16 : 58 })),
  });
  const s = (serie) => (r.series[serie] || []).map((f) => [f.nombre, f.n]);
  bajar(await escribir([
    hoja('Resumen', ['Indicador', 'Total'], [['Desde', r.desde], ['Hasta', r.hasta], ['Atenciones', r.atenciones], ['Personas únicas', r.personas],
      ['Casos derivados', r.derivadas], ['Casos pendientes', r.pendientes], ['Personas a admisión especial', r.especial]]),
    hoja('Por día', ['Día', 'Atenciones'], s('dia')),
    hoja('Por hora', ['Hora del día', 'Atenciones'], s('hora').map(([h, n]) => [`${h}:00 a ${h}:59`, n])),
    hoja('Temáticas', ['Temática', 'Atenciones'], s('tematica')),
    hoja('Carreras', ['Carrera', 'Menciones'], s('carrera')),
    hoja('Campus y sedes', ['Campus o sede', 'Menciones'], s('sede')),
    hoja('Admisión especial', ['Vía', 'Personas únicas'], s('via')),
    hoja('Promotores', ['Promotor/a', 'Atenciones'], s('promotor')),
    hoja('Derivaciones', ['Destino', 'Derivadas', 'Pendientes'], (r.series.destino || []).map((f) => [f.nombre, f.n, f.pendientes])),
  ]).toBlob(), `reporte_${r.desde}_a_${r.hasta}.xlsx`);
}

export async function descargar(filas, formato, nombre) {
  const blob = formato === 'csv' ? new Blob([aCsv(filas)], { type: 'text/csv;charset=utf-8' }) : await aExcel(filas);
  bajar(blob, `${nombre}.${formato}`);
}

function bajar(blob, archivo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = archivo;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
