import React, { useEffect, useRef, useState } from 'react';
import { rpc } from '../lib/conexion';
import { Campo, Error, Espera, Estado, Lista, useAccion, useSesion } from '../componentes/ui';
import Detalle from '../componentes/Detalle';
import { mostrarDocumento } from '../lib/documento';
import { conSede, diaChile, fechaHora, plural } from '../lib/formato';
import { descargar } from '../lib/exportar';

// Un solo listado para las tres vistas: 'mias', 'todas' y 'pendientes'.
const TITULOS = { mias: 'Mis atenciones', todas: 'Todas las atenciones', pendientes: 'Casos pendientes' };
const VACIO = {
  mias: 'No tienes atenciones con estos filtros.', todas: 'No hay atenciones con estos filtros.', pendientes: 'No hay casos pendientes.',
};
const inicio = (vista, usuario) => (vista === 'pendientes' ? { estado: 'Pendientes', orden: 'antiguas' }
  : { desde: vista === 'mias' ? diaChile() : diaChile(-6), hasta: diaChile(), ...(vista === 'mias' ? { promotor_id: usuario.id } : {}) });

export default function Listado({ vista }) {
  const { usuario, catalogo, avisar } = useSesion();
  const [f, setF] = useState(() => inicio(vista, usuario));
  const [pagina, setPagina] = useState(0);
  const [datos, setDatos] = useState(null);
  const [usuarios, setUsuarios] = useState([]);
  const [abierta, setAbierta] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const exporta = useAccion();
  const turno = useRef(0);
  const coord = usuario.rol === 'coordinacion';
  const pon = (c) => { setF((x) => ({ ...x, ...c })); setPagina(0); };
  const opciones = (tipo) => catalogo.filter((c) => c.tipo === tipo).map((c) => [c.id, conSede(c) + (c.activo ? '' : ' (desactivada)')]);

  async function cargar() {
    const yo = ++turno.current; // si llega tarde una búsqueda vieja, se ignora
    setCargando(true); setError('');
    try { const r = await rpc('listar_atenciones', { p_filtros: f, p_pagina: pagina }); if (yo === turno.current) setDatos(r); }
    catch (e) { if (yo === turno.current) setError(e.message); }
    finally { if (yo === turno.current) setCargando(false); }
  }
  useEffect(() => { const t = setTimeout(cargar, f.texto ? 300 : 0); return () => clearTimeout(t); }, [f, pagina]);
  useEffect(() => { if (coord) rpc('listar_usuarios').then(setUsuarios, () => {}); }, []);

  const exportar = (formato) => exporta.ejecutar(async () => {
    const filas = await rpc('exportar_atenciones', { p_filtros: f });
    if (!filas.length) throw new window.Error('No hay atenciones con estos filtros.');
    await descargar(filas, formato, `atenciones_${f.desde || 'inicio'}_a_${f.hasta || diaChile()}`);
    avisar(`${plural(filas.length, 'atención exportada', 'atenciones exportadas')}. El archivo tiene datos personales: guárdalo en un lugar seguro.`);
  });
  const paginas = datos ? Math.ceil(datos.total / 50) : 0;
  const pendientes = vista === 'pendientes';

  return (
    <main><div className="pila">
      <div className="fila sep"><h1>{pendientes && usuario.rol === 'receptor' ? `Casos derivados a ${usuario.destino}` : TITULOS[vista]}</h1>
        {vista === 'todas' && <div className="fila"><button className="btn" disabled={exporta.ocupado} onClick={() => exportar('xlsx')}>Exportar a Excel</button><button className="btn" disabled={exporta.ocupado} onClick={() => exportar('csv')}>Exportar a CSV</button></div>}
      </div>
      <Error>{exporta.error}</Error>
      <div className="filtros">
        <Campo titulo="Nombre o documento"><input type="search" value={f.texto || ''} onChange={(e) => pon({ texto: e.target.value })} /></Campo>
        {!pendientes && <><Campo titulo="Desde"><input type="date" value={f.desde || ''} onChange={(e) => pon({ desde: e.target.value || null })} /></Campo>
          <Campo titulo="Hasta"><input type="date" value={f.hasta || ''} onChange={(e) => pon({ hasta: e.target.value || null })} /></Campo></>}
        {vista === 'todas' && <Lista titulo="Promotor/a" todas="Todos" valor={f.promotor_id} opciones={usuarios.filter((u) => u.rol !== 'receptor').map((u) => [u.id, u.nombre])} onCambio={(v) => pon({ promotor_id: v })} />}
        {usuario.rol !== 'receptor' && <Lista titulo="Temática" valor={f.tematica_id} opciones={opciones('tematica')} onCambio={(v) => pon({ tematica_id: v })} />}
        {vista === 'todas' && <><Lista titulo="Carrera" valor={f.carrera_id} opciones={opciones('carrera')} onCambio={(v) => pon({ carrera_id: v })} />
          <Lista titulo="Admisión especial" valor={f.admision_especial} opciones={['Sí', 'No', 'No sabe'].map((x) => [x, x])} onCambio={(v) => pon({ admision_especial: v })} /></>}
        {!pendientes && <Lista titulo="Estado" todas="Todas las vigentes" valor={f.estado} opciones={['Resuelta', 'Derivada', 'Requiere seguimiento', ...(coord ? ['Anulada'] : [])].map((x) => [x, x])} onCambio={(v) => pon({ estado: v })} />}
        {pendientes && coord && <><Lista titulo="Derivado a" todas="Todos" valor={f.destino_id} opciones={opciones('destino')} onCambio={(v) => pon({ destino_id: v })} />
          <Lista titulo="Estado" todas="Todos los pendientes" valor={f.estado === 'Pendientes' ? null : f.estado} opciones={['Derivada', 'Requiere seguimiento'].map((x) => [x, x])} onCambio={(v) => pon({ estado: v || 'Pendientes' })} /></>}
      </div>
      <Error>{error}</Error>
      {error && <button className="btn" onClick={cargar}>Reintentar</button>}
      {datos && <p className="suave" aria-live="polite">{cargando ? 'Actualizando…' : plural(datos.total, pendientes ? 'caso' : 'atención', pendientes ? 'casos' : 'atenciones')}</p>}
      {datos?.filas.length === 0 && <div className="panel vacio">{VACIO[vista]}</div>}
      {datos?.filas.length > 0 && (
        <div className="tabla"><table>
          <thead><tr><th>{pendientes ? 'Espera' : 'Fecha'}</th><th>Persona</th><th>Temáticas</th>{vista !== 'mias' && <th>Promotor/a</th>}{pendientes && <th>Derivado a</th>}<th>Estado</th><th><span className="oculto">Abrir</span></th></tr></thead>
          <tbody>{datos.filas.map((a) => (
            <tr key={a.id} className="clic" onClick={() => setAbierta(a)}>
              <td className="angosta num">{pendientes ? <Espera a={a} /> : fechaHora(a.creado_en)}</td>
              <td><b>{a.persona.nombres} {a.persona.apellidos}</b><br /><span className="suave num">{mostrarDocumento(a.persona.tipo_documento, a.persona.documento)}</span></td>
              <td>{a.tematicas.slice(0, 3).map((t) => t.nombre).join(', ')}{a.tematicas.length > 3 && ` y ${a.tematicas.length - 3} más`}</td>
              {vista !== 'mias' && <td>{a.promotor}</td>}
              {pendientes && <td>{a.destino || 'Sin derivar'}{a.motivo_derivacion && <><br /><span className="suave">{a.motivo_derivacion}</span></>}</td>}
              <td><Estado a={a} /></td>
              <td><button className="btn mini" onClick={(e) => { e.stopPropagation(); setAbierta(a); }} aria-label={`Abrir atención de ${a.persona.nombres} ${a.persona.apellidos}`}>Abrir</button></td>
            </tr>))}</tbody>
        </table></div>
      )}
      {paginas > 1 && <div className="fila"><button className="btn mini" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</button><span className="num">Página {pagina + 1} de {paginas}</span><button className="btn mini" disabled={pagina + 1 >= paginas} onClick={() => setPagina(pagina + 1)}>Siguiente</button></div>}
      {abierta && <Detalle a={abierta} onCerrar={() => setAbierta(null)} onCambio={() => { setAbierta(null); cargar(); }} />}
    </div></main>
  );
}
