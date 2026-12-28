import React, { useEffect, useState } from 'react';
import { rpc, crearUsuario, cambiarClave } from '../lib/conexion';
import { Campo, Error, Ventana, useAccion, useSesion } from '../componentes/ui';
import Cambios from '../componentes/Cambios';
import { plural } from '../lib/formato';
import { claveAleatoria, leerEquipo } from '../lib/usuario';
import { descargarCuentas } from '../lib/exportar';

const LISTAS = { tematica: 'Temáticas', carrera: 'Carreras', via: 'Vías de admisión especial', destino: 'Destinos de derivación', canal: 'Canales' };
const DETALLE = { carrera: 'Campus o sede', destino: 'Correo (opcional)' };
const ROLES = { promotor: 'Promotor/a', coordinacion: 'Coordinación', receptor: 'Receptor de derivaciones' };

function Listas() {
  const { catalogo, recargar, avisar } = useSesion();
  const [tipo, setTipo] = useState('tematica');
  const [busca, setBusca] = useState('');
  const [edita, setEdita] = useState(null);
  const [pegar, setPegar] = useState(null);
  const { ocupado, error, setError, ejecutar } = useAccion();
  const todos = catalogo.filter((c) => c.tipo === tipo);
  const filas = todos.filter((c) => `${c.nombre} ${c.detalle}`.toLowerCase().includes(busca.toLowerCase()));
  const hacer = (fn, args, msg) => ejecutar(async () => { await rpc(fn, args); await recargar(); setEdita(null); setPegar(null); avisar(msg); });
  function mover(c, d) {
    const ids = todos.map((x) => x.id); const i = ids.indexOf(c.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    hacer('ordenar_catalogo', { p_ids: ids }, 'Orden guardado');
  }
  const lineas = (pegar?.texto || '').split('\n').map((l) => l.trim()).filter(Boolean)
    .map((l) => { const [nombre, detalle = ''] = l.split(/\t|;/).map((x) => x.trim()); return { nombre, detalle }; });
  return (
    <div className="pila">
      <div className="pestanas">{Object.entries(LISTAS).map(([k, t]) => <button key={k} aria-current={k === tipo || undefined} onClick={() => { setTipo(k); setBusca(''); setError(''); }}>{t}</button>)}</div>
      <div className="fila">
        <input className="entrada" style={{ width: 260 }} type="search" placeholder="Buscar en la lista" aria-label="Buscar en la lista" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="btn primario" onClick={() => { setError(''); setEdita({ tipo, nombre: '', detalle: '' }); }}>Agregar</button>
        <button className="btn" onClick={() => { setError(''); setPegar({ texto: '', reemplazar: false }); }}>Pegar una lista</button>
      </div>
      {!edita && !pegar && <Error>{error}</Error>}
      <div className="tabla"><table>
        <thead><tr><th>Nombre</th>{DETALLE[tipo] && <th>{DETALLE[tipo].replace(' (opcional)', '')}</th>}<th>En el formulario</th><th>Acciones</th></tr></thead>
        <tbody>{filas.map((c) => (
          <tr key={c.id} className={c.activo ? '' : 'apagada'}>
            <td>{c.nombre}</td>{DETALLE[tipo] && <td>{c.detalle}</td>}<td>{c.activo ? 'Visible' : 'Desactivada'}</td>
            <td><div className="fila">
              <button className="btn mini" onClick={() => { setError(''); setEdita(c); }}>Editar</button>
              <button className="btn mini" disabled={ocupado} onClick={() => hacer('guardar_catalogo', { p: { ...c, activo: !c.activo } }, c.activo ? 'Valor desactivado' : 'Valor activado')}>{c.activo ? 'Desactivar' : 'Activar'}</button>
              {!busca && <><button className="btn mini" disabled={ocupado || c === todos[0]} aria-label={`Subir ${c.nombre}`} onClick={() => mover(c, -1)}>↑</button><button className="btn mini" disabled={ocupado || c === todos.at(-1)} aria-label={`Bajar ${c.nombre}`} onClick={() => mover(c, 1)}>↓</button></>}
            </div></td>
          </tr>))}</tbody>
      </table></div>
      {edita && (
        <Ventana chica titulo={edita.id ? 'Editar valor' : `Agregar a ${LISTAS[tipo].toLowerCase()}`} onCerrar={() => setEdita(null)}>
          <form className="pila" onSubmit={(e) => { e.preventDefault(); hacer('guardar_catalogo', { p: edita }, 'Lista actualizada'); }}>
            <Campo titulo="Nombre" ayuda={edita.id ? 'El nombre nuevo también se verá en las atenciones antiguas.' : null}><input autoFocus required maxLength={150} value={edita.nombre} onChange={(e) => setEdita({ ...edita, nombre: e.target.value })} /></Campo>
            {DETALLE[tipo] && <Campo titulo={DETALLE[tipo]}><input maxLength={150} value={edita.detalle} onChange={(e) => setEdita({ ...edita, detalle: e.target.value })} /></Campo>}
            <Error>{error}</Error><div><button className="btn primario" disabled={ocupado}>Guardar</button></div>
          </form>
        </Ventana>
      )}
      {pegar && (
        <Ventana chica titulo={`Pegar ${LISTAS[tipo].toLowerCase()}`} onCerrar={() => setPegar(null)}>
          <div className="pila">
            <Campo titulo="Un valor por línea" ayuda={DETALLE[tipo] ? `También puedes copiar dos columnas desde Excel: nombre y ${DETALLE[tipo].replace(' (opcional)', '').toLowerCase()}.` : 'Puedes copiar una columna desde Excel.'}>
              <textarea autoFocus rows={9} value={pegar.texto} onChange={(e) => setPegar({ ...pegar, texto: e.target.value })} />
            </Campo>
            <label className="fila" style={{ flexWrap: 'nowrap' }}><input type="checkbox" checked={pegar.reemplazar} onChange={(e) => setPegar({ ...pegar, reemplazar: e.target.checked })} />Desactivar los valores que no estén en esta lista</label>
            <Error>{error}</Error>
            <div><button className="btn primario" disabled={ocupado || !lineas.length} onClick={() => hacer('importar_catalogo', { p_tipo: tipo, p_filas: lineas, p_reemplazar: pegar.reemplazar }, 'Lista actualizada')}>{lineas.length ? `Importar ${plural(lineas.length, 'valor', 'valores')}` : 'Importar'}</button></div>
          </div>
        </Ventana>
      )}
    </div>
  );
}

// Alta de un equipo completo. Si una cuenta falla, sigue con las demás.
function CrearVarios({ existentes, onCerrar, onListo }) {
  const [texto, setTexto] = useState('');
  const [avance, setAvance] = useState(null); // { hechas, total }
  const [fin, setFin] = useState(null); // { cuentas, fallas }
  const { catalogo } = useSesion();
  const gente = leerEquipo(texto, existentes, catalogo.filter((c) => c.tipo === 'destino' && c.activo));
  const malas = gente.filter((g) => g.error).length;
  async function crear() {
    const cuentas = []; const fallas = [];
    for (const g of gente) {
      setAvance({ hechas: cuentas.length + fallas.length, total: gente.length });
      const clave = claveAleatoria();
      try { await crearUsuario({ nombre: g.nombre, usuario: g.usuario, rol: g.rol, destino_id: g.destino_id }, clave); cuentas.push({ ...g, clave }); }
      catch (e) { fallas.push({ ...g, error: e.message }); }
    }
    setFin({ cuentas, fallas }); setAvance(null); onListo();
  }
  const cerrar = () => { if (!avance) onCerrar(); };
  if (fin) {
    return (
      <Ventana chica titulo="Cuentas creadas" onCerrar={cerrar}>
        <div className="pila">
          <p>{plural(fin.cuentas.length, 'cuenta creada', 'cuentas creadas')}. Descarga las contraseñas ahora: al cerrar no se vuelven a mostrar.</p>
          {fin.cuentas.length > 0 && <div><button className="btn primario" onClick={() => descargarCuentas(fin.cuentas)}>Descargar usuarios y contraseñas</button></div>}
          {fin.fallas.length > 0 && <div className="aviso rojo"><b>No se crearon:</b><ul>{fin.fallas.map((x) => <li key={x.usuario}>{x.nombre}: {x.error}</li>)}</ul></div>}
          <p className="suave chico">Entrega a cada persona solo la suya y borra el archivo después. Al entrar por primera vez, el sistema les pide cambiarla.</p>
        </div>
      </Ventana>
    );
  }
  return (
    <Ventana titulo="Crear varias cuentas" onCerrar={cerrar}>
      <div className="pila">
        <Campo titulo="Un nombre completo por línea" ayuda="Puedes copiar la columna desde Excel. Quedan como promotores y el usuario se propone solo. Para cambiarlo, escribe: Nombre Apellido; usuario; rol (promotor, coordinación o receptor)">
          <textarea autoFocus rows={7} disabled={Boolean(avance)} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </Campo>
        {gente.length > 0 && <div className="tabla" style={{ maxHeight: 280, overflowY: 'auto' }}><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th></tr></thead><tbody>{gente.map((g, i) => <tr key={i}><td>{g.nombre}</td><td>{g.usuario} {g.error && <span className="error">{g.error}</span>}</td><td>{ROLES[g.rol]}</td></tr>)}</tbody></table></div>}
        <div className="fila"><button className="btn primario" disabled={!gente.length || malas > 0 || Boolean(avance)} onClick={crear}>{avance ? `Creando ${avance.hechas + 1} de ${avance.total}…` : gente.length ? `Crear ${plural(gente.length, 'cuenta', 'cuentas')}` : 'Crear cuentas'}</button>{malas > 0 && <Error>Corrige los usuarios marcados.</Error>}</div>
      </div>
    </Ventana>
  );
}

function Usuarios() {
  const { catalogo, usuario: yo, avisar } = useSesion();
  const [filas, setFilas] = useState([]);
  const [u, setU] = useState(null);
  const [varios, setVarios] = useState(false);
  const [entrega, setEntrega] = useState(null); // contraseña recién creada, se muestra una vez
  const { ocupado, error, setError, ejecutar } = useAccion();
  const cargar = async () => setFilas(await rpc('listar_usuarios'));
  useEffect(() => { ejecutar(cargar); }, []);
  function guardar(e) {
    e.preventDefault();
    ejecutar(async () => {
      if (u.id) { await rpc('guardar_usuario', { p: u }); avisar('Usuario guardado'); } else {
        const clave = claveAleatoria(); const datos = { ...u, usuario: u.usuario.trim().toLowerCase() };
        await crearUsuario(datos, clave); setEntrega({ usuario: datos.usuario, clave });
      }
      setU(null); await cargar();
    });
  }
  const nuevaClave = () => ejecutar(async () => { const clave = claveAleatoria(); await cambiarClave(u.id, clave); setU(null); setEntrega({ usuario: u.usuario, clave }); });
  return (
    <div className="pila">
      <div className="fila"><button className="btn primario" onClick={() => { setError(''); setU({ usuario: '', nombre: '', rol: 'promotor', destino_id: null, activo: true }); }}>Crear usuario</button><button className="btn" onClick={() => setVarios(true)}>Crear varias cuentas</button></div>
      {varios && <CrearVarios existentes={filas.map((x) => x.usuario)} onCerrar={() => setVarios(false)} onListo={cargar} />}
      {!u && <Error>{error}</Error>}
      <div className="tabla"><table>
        <thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Acceso</th><th><span className="oculto">Acciones</span></th></tr></thead>
        <tbody>{filas.map((x) => <tr key={x.id} className={x.activo ? '' : 'apagada'}><td>{x.nombre}</td><td>{x.usuario}</td><td>{ROLES[x.rol]}{x.destino && ` (${x.destino})`}</td><td>{!x.activo ? 'De baja' : x.debe_cambiar ? 'Aún no entra' : 'Activo'}</td><td><button className="btn mini" onClick={() => { setError(''); setU(x); }} aria-label={`Editar a ${x.nombre}`}>Editar</button></td></tr>)}</tbody>
      </table></div>
      {u && (
        <Ventana chica titulo={u.id ? `Editar a ${u.nombre}` : 'Crear usuario'} onCerrar={() => setU(null)}>
          <form className="pila" onSubmit={guardar}>
            <Campo titulo="Nombre completo"><input autoFocus required maxLength={100} value={u.nombre} onChange={(e) => setU({ ...u, nombre: e.target.value })} /></Campo>
            {!u.id && <Campo titulo="Usuario" ayuda="Para entrar al sistema. Por ejemplo: ana.perez"><input required pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,29}" title="Entre 3 y 30 letras sin tilde, números, puntos o guiones" autoCapitalize="none" value={u.usuario} onChange={(e) => setU({ ...u, usuario: e.target.value })} /></Campo>}
            <Campo titulo="Rol"><select value={u.rol} disabled={u.id === yo.id} onChange={(e) => setU({ ...u, rol: e.target.value })}>{Object.entries(ROLES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
            {u.rol === 'receptor' && <Campo titulo="Recibe los casos derivados a"><select required value={u.destino_id ?? ''} onChange={(e) => setU({ ...u, destino_id: Number(e.target.value) || null })}><option value="">Elige persona o unidad</option>{catalogo.filter((c) => c.tipo === 'destino' && (c.activo || c.id === u.destino_id)).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></Campo>}
            {u.id && u.id !== yo.id && <label className="fila"><input type="checkbox" checked={u.activo} onChange={(e) => setU({ ...u, activo: e.target.checked })} />Puede entrar al sistema</label>}
            <Error>{error}</Error>
            <div className="fila"><button className="btn primario" disabled={ocupado}>{u.id ? 'Guardar' : 'Crear usuario'}</button>{u.id && u.id !== yo.id && <button type="button" className="btn" disabled={ocupado} onClick={nuevaClave}>Generar contraseña nueva</button>}</div>
          </form>
        </Ventana>
      )}
      {entrega && (
        <Ventana chica titulo="Contraseña lista" onCerrar={() => setEntrega(null)}>
          <div className="pila"><p>Entrégala en persona o por un medio privado. No se vuelve a mostrar, y el sistema pedirá cambiarla al entrar.</p>
            <dl className="datos"><dt>Usuario</dt><dd><b>{entrega.usuario}</b></dd><dt>Contraseña</dt><dd><b style={{ fontSize: '1.2rem', userSelect: 'all' }}>{entrega.clave}</b></dd></dl></div>
        </Ventana>
      )}
    </div>
  );
}

function Ajustes() {
  const { config, recargar, avisar } = useSesion();
  const [c, setC] = useState(config);
  const { ocupado, error, ejecutar } = useAccion();
  const numero = (k, titulo, ayuda, min, max) => <Campo titulo={titulo} ayuda={ayuda}><input type="number" required min={min} max={max} style={{ width: 120 }} value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></Campo>;
  return (
    <form className="panel pila" style={{ maxWidth: 640 }} onSubmit={(e) => { e.preventDefault(); ejecutar(async () => { await rpc('guardar_config', { p: c }); await recargar(); avisar('Ajustes guardados'); }); }}>
      {numero('minutos_duplicado', 'Aviso de posible duplicado (minutos)', 'Avisa si el mismo RUT tiene otra atención hace menos de este tiempo. 0 lo apaga.', 0, 240)}
      {numero('minutos_inactividad', 'Cierre por inactividad (minutos)', 'La sesión se cierra sola si nadie usa el equipo.', 5, 240)}
      {numero('max_carreras', 'Máximo de carreras por atención', '0 significa sin máximo.', 0, 50)}
      <Campo titulo="Aviso de privacidad al crear una ficha" ayuda="Valida este texto con el área legal de la USM."><textarea rows={3} maxLength={600} value={c.aviso_privacidad} onChange={(e) => setC({ ...c, aviso_privacidad: e.target.value })} /></Campo>
      <Error>{error}</Error><div><button className="btn primario" disabled={ocupado}>Guardar ajustes</button></div>
    </form>
  );
}

const SECCIONES = { listas: ['Listas', Listas], usuarios: ['Usuarios', Usuarios], ajustes: ['Ajustes', Ajustes], cambios: ['Registro de cambios', Cambios] };
export default function Administracion() {
  const [s, setS] = useState('listas');
  const Cuerpo = SECCIONES[s][1];
  return (
    <main><div className="pila">
      <h1>Administración</h1>
      <div className="fila">{Object.entries(SECCIONES).map(([k, [t]]) => <button key={k} className={`btn ${k === s ? 'primario' : ''}`} aria-pressed={k === s} onClick={() => setS(k)}>{t}</button>)}</div>
      <Cuerpo />
    </div></main>
  );
}
