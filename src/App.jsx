import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as conexion from './lib/conexion';
import { Campo, Contexto, Error, Ventana, useAccion } from './componentes/ui';
import { CLAVE_MIN } from './lib/usuario';
import Atencion from './pantallas/Atencion';
import Listado from './pantallas/Listado';
import Reportes from './pantallas/Reportes';
import Administracion from './pantallas/Administracion';

const PANTALLAS = {
  atencion: ['Atención', ['promotor', 'coordinacion'], () => <Atencion />],
  mias: ['Mis atenciones', ['promotor', 'coordinacion'], () => <Listado key="mias" vista="mias" />],
  todas: ['Todas las atenciones', ['coordinacion'], () => <Listado key="todas" vista="todas" />],
  pendientes: ['Casos pendientes', ['coordinacion', 'receptor'], () => <Listado key="pendientes" vista="pendientes" />],
  reportes: ['Reportes', ['coordinacion'], () => <Reportes />],
  administracion: ['Administración', ['coordinacion'], () => <Administracion />],
};
const logo = `${import.meta.env.BASE_URL}usm-blanco.png`;

function Ingreso({ onEntrar, mensaje }) {
  const [usuario, setUsuario] = useState(''); const [clave, setClave] = useState('');
  const { ocupado, error, ejecutar } = useAccion();
  const entrar = (u, c) => ejecutar(async () => { await conexion.entrar(u, c); await onEntrar(); });
  return (
    <div className="ingreso">
      <div className="lado"><img src={logo} alt="Universidad Técnica Federico Santa María" /></div>
      <form className="pila" onSubmit={(e) => { e.preventDefault(); entrar(usuario, clave); }}>
        <div><h1>Centro de Atención</h1><p className="suave" style={{ paddingLeft: '1rem' }}>Admisión 2027</p></div>
        {mensaje && <p className="aviso" role="status">{mensaje}</p>}
        <Campo titulo="Usuario"><input required autoFocus autoComplete="username" autoCapitalize="none" value={usuario} onChange={(e) => setUsuario(e.target.value)} /></Campo>
        <Campo titulo="Contraseña"><input required type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} /></Campo>
        <Error>{error}</Error>
        <button className="btn primario" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
        {conexion.esDemo ? (
          <div className="aviso ambar pila junta">
            <p className="chico"><b>Demo con datos inventados</b> que se borran al recargar. Entra con un clic, o escribe el usuario con la contraseña <b>demo</b>.</p>
            <ul className="pruebas">{conexion.usuariosPrueba.map((u) => (
              <li key={u.usuario}><button type="button" className="btn mini" disabled={ocupado} onClick={() => entrar(u.usuario, u.clave)}>{u.usuario}</button><span className="chico"><b>{u.rol}</b>, {u.detalle}</span></li>))}</ul>
          </div>)
          : <p className="suave chico">¿Olvidaste tu contraseña? Pide una nueva a Coordinación.</p>}
      </form>
    </div>
  );
}

function FormClave({ onListo }) {
  const [clave, setClave] = useState(''); const [otra, setOtra] = useState('');
  const { ocupado, error, setError, ejecutar } = useAccion();
  return (
    <form className="pila" onSubmit={(e) => { e.preventDefault(); if (clave !== otra) { setError('Las contraseñas no coinciden.'); return; } ejecutar(async () => { await conexion.cambiarMiClave(clave); await onListo(); }); }}>
      <Campo titulo="Contraseña nueva" ayuda={`Al menos ${CLAVE_MIN} caracteres.`}><input autoFocus required minLength={CLAVE_MIN} type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} /></Campo>
      <Campo titulo="Repítela"><input required type="password" autoComplete="new-password" value={otra} onChange={(e) => setOtra(e.target.value)} /></Campo>
      <Error>{error}</Error><div><button className="btn primario" disabled={ocupado}>Cambiar contraseña</button></div>
    </form>
  );
}

// Cierra la sesión si nadie usa el equipo. Avisa un minuto antes.
function Inactividad({ minutos, onVencer }) {
  const ultimo = useRef(Date.now()); const [aviso, setAviso] = useState(false);
  useEffect(() => {
    const uso = () => { if (Date.now() - ultimo.current < minutos * 60000) { ultimo.current = Date.now(); setAviso(false); } };
    const eventos = ['pointerdown', 'keydown', 'wheel'];
    eventos.forEach((e) => window.addEventListener(e, uso, { passive: true }));
    const reloj = setInterval(() => {
      const resto = minutos * 60000 - (Date.now() - ultimo.current);
      if (resto <= 0) onVencer(); else setAviso(resto <= 60000);
    }, 1000);
    return () => { eventos.forEach((e) => window.removeEventListener(e, uso)); clearInterval(reloj); };
  }, [minutos]);
  return aviso ? <Ventana chica titulo="¿Sigues ahí?" onCerrar={() => {}}><p>La sesión se cerrará en menos de un minuto. Presiona cualquier tecla o haz clic para continuar.</p></Ventana> : null;
}

export default function App() {
  const [sesion, setSesion] = useState(undefined); // undefined = cargando, null = sin sesión
  const [mensaje, setMensaje] = useState('');
  const [pantalla, setPantalla] = useState(() => location.hash.slice(1));
  const [brindis, setBrindis] = useState(null);
  const [menu, setMenu] = useState(false); const [miClave, setMiClave] = useState(false);
  const [pendiente, setPendiente] = useState(null);
  const sucio = useRef(false); const cuenta = useRef();
  const setSucio = useCallback((v) => { sucio.current = v; }, []);

  const recargar = async () => setSesion(await conexion.rpc('sesion'));
  const avisar = (texto) => setBrindis({ texto, t: Date.now() });
  async function salir(motivo = '') { sucio.current = false; await conexion.salir(); setMensaje(motivo); setMenu(false); setSesion(null); setPendiente(null); setPantalla(''); history.replaceState(null, '', location.pathname); }
  async function abrir() {
    try { await recargar(); setMensaje(''); } catch (e) { await conexion.salir(); throw e; }
  }

  useEffect(() => {
    if (!conexion.configurado) return undefined;
    conexion.haySesion().then((hay) => (hay ? recargar() : setSesion(null))).catch((e) => { setMensaje(e.message); setSesion(null); });
    const antes = (e) => { if (sucio.current) e.preventDefault(); };
    const fuera = (e) => { if (!cuenta.current?.contains(e.target)) setMenu(false); };
    window.addEventListener('beforeunload', antes); window.addEventListener('pointerdown', fuera);
    return () => { window.removeEventListener('beforeunload', antes); window.removeEventListener('pointerdown', fuera); };
  }, []);
  useEffect(() => { if (!brindis) return undefined; const t = setTimeout(() => setBrindis(null), 5000); return () => clearTimeout(t); }, [brindis]);

  if (!conexion.configurado) return <main><div className="aviso rojo"><h2>Falta conectar la base de datos</h2><p>Conecta Supabase con Vercel (ver README) y vuelve a publicar.</p></div></main>;
  if (sesion === undefined) return <p className="vacio" role="status">Cargando…</p>;
  if (!sesion) return <Ingreso onEntrar={abrir} mensaje={mensaje} />;

  const { usuario, catalogo, config } = sesion;
  if (usuario.debe_cambiar) {
    return (
      <div className="ingreso">
        <div className="lado"><img src={logo} alt="Universidad Técnica Federico Santa María" /></div>
        <div className="caja pila">
          <h1>Elige tu contraseña</h1>
          <p>Hola, {usuario.nombre}. La que te entregaron sirve solo para este primer ingreso.</p>
          <FormClave onListo={recargar} />
          <div><button className="enlace" onClick={() => salir()}>Salir sin cambiarla</button></div>
        </div>
      </div>
    );
  }
  const permitidas = Object.keys(PANTALLAS).filter((k) => PANTALLAS[k][1].includes(usuario.rol));
  const actual = permitidas.includes(pantalla) ? pantalla : permitidas[0];
  const ir = (k) => { if (k === actual) return; const f = () => { sucio.current = false; setPantalla(k); history.replaceState(null, '', `#${k}`); }; if (sucio.current) setPendiente(() => f); else f(); };

  return (
    <Contexto.Provider value={{ usuario, catalogo, config, recargar, avisar, setSucio }}>
      {conexion.esDemo && <div className="demo">Demo con datos inventados. No ingreses datos reales.</div>}
      <header className="barra">
        <img src={logo} alt="Universidad Técnica Federico Santa María" />
        <nav aria-label="Principal">{permitidas.map((k) => <button key={k} aria-current={k === actual ? 'page' : undefined} onClick={() => ir(k)}>{PANTALLAS[k][0]}</button>)}</nav>
        <div className="cuenta" ref={cuenta} onKeyDown={(e) => { if (e.key === 'Escape') setMenu(false); }}>
          <button className="btn mini" aria-expanded={menu} onClick={() => setMenu(!menu)}>{usuario.nombre}</button>
          {menu && <div className="menu pila junta"><button className="enlace" onClick={() => { setMenu(false); setMiClave(true); }}>Cambiar mi contraseña</button><button className="enlace" onClick={() => (sucio.current ? setPendiente(() => () => salir()) : salir())}>Cerrar sesión</button></div>}
        </div>
      </header>
      {PANTALLAS[actual][2]()}
      {miClave && <Ventana chica titulo="Cambiar mi contraseña" onCerrar={() => setMiClave(false)}><FormClave onListo={() => { avisar('Contraseña cambiada'); setMiClave(false); }} /></Ventana>}
      {pendiente && <Ventana chica titulo="Hay una atención sin guardar" onCerrar={() => setPendiente(null)}><div className="pila"><p>Si continúas, se pierde lo que escribiste.</p><div className="fila"><button className="btn primario" onClick={() => setPendiente(null)}>Seguir con esta atención</button><button className="btn peligro" onClick={() => { setPendiente(null); pendiente(); }}>Descartarla</button></div></div></Ventana>}
      <Inactividad minutos={Number(config.minutos_inactividad)} onVencer={() => salir('La sesión se cerró por inactividad.')} />
      <div role="status">{brindis && <div className="brindis">{brindis.texto}</div>}</div>
    </Contexto.Provider>
  );
}
