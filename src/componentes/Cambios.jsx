import React, { useEffect, useState } from 'react';
import { rpc } from '../lib/conexion';
import { Error, useAccion } from './ui';
import { fechaHora } from '../lib/formato';

const ACCIONES = {
  persona_creada: 'Creó una ficha', persona_editada: 'Editó una ficha', atencion_creada: 'Registró una atención', atencion_editada: 'Editó una atención',
  atencion_anulada: 'Anuló una atención', caso_resuelto: 'Resolvió un caso', exportacion: 'Exportó datos', catalogo_guardado: 'Cambió una lista',
  catalogo_importado: 'Importó una lista', catalogo_ordenado: 'Reordenó una lista', config_guardada: 'Cambió los ajustes', usuario_guardado: 'Guardó un usuario', clave_cambiada: 'Cambió una contraseña',
};
const NOMBRES = {
  canal: 'canal', tematicas: 'temáticas', carreras: 'carreras', admision_especial: 'admisión especial', vias: 'vías', comentarios: 'comentarios', derivada: 'derivación',
  destino: 'destino', motivo_derivacion: 'motivo', estado: 'estado', nombres: 'nombres', apellidos: 'apellidos', correo: 'correo', telefono: 'teléfono', tipo_consultante: 'tipo de consultante',
};
const legible = (v) => (Array.isArray(v) ? v.map((x) => x.nombre).join(', ') : v === true ? 'Sí' : v === false ? 'No' : v) || 'vacío';

function resumen({ accion, detalle: d }) {
  if (accion === 'atencion_anulada') return `Motivo: ${d.motivo}`;
  if (accion === 'caso_resuelto') return d.nota || '';
  if (accion === 'exportacion') return `${d.filas} filas`;
  if (accion === 'catalogo_importado') return `${d.filas} valores`;
  if (accion === 'catalogo_guardado') return d.despues?.nombre || '';
  if (accion === 'usuario_guardado') return d.nombre || '';
  if (d.antes && d.despues) {
    return Object.keys(NOMBRES).filter((k) => JSON.stringify(d.antes[k]) !== JSON.stringify(d.despues[k]))
      .map((k) => `${NOMBRES[k]}: ${legible(d.antes[k])} → ${legible(d.despues[k])}`).join('\n');
  }
  return '';
}

export default function Cambios({ registro = null }) {
  const [filas, setFilas] = useState(null);
  const { error, ejecutar } = useAccion();
  useEffect(() => { ejecutar(async () => setFilas(await rpc('historial', { p_registro: registro }))); }, [registro]);
  if (!filas) return <><p className="suave">Cargando…</p><Error>{error}</Error></>;
  return (
    <div className="tabla"><table>
      <thead><tr><th>Fecha</th><th>Quién</th><th>Acción</th><th>Detalle</th></tr></thead>
      <tbody>{filas.map((x) => <tr key={x.id}><td className="angosta num">{fechaHora(x.creado_en)}</td><td>{x.usuario || 'Sistema'}</td><td>{ACCIONES[x.accion] || x.accion}</td><td style={{ whiteSpace: 'pre-line' }}>{resumen(x)}</td></tr>)}</tbody>
    </table></div>
  );
}
