import React, { useEffect, useRef, useState } from 'react';
import { rpc } from '../lib/conexion';
import { Campo, DatosAtencion, Error, Estado, Ventana, useAccion, useSesion } from '../componentes/ui';
import FormAtencion, { formVacio, revisar } from '../componentes/FormAtencion';
import { normalizarRut, mostrarDocumento, correoValido, ordenarTelefono } from '../lib/documento';
import { fechaHora, haceDias, plural } from '../lib/formato';

const TIPOS = ['Postulante', 'Apoderado/a', 'Profesor/a u orientador/a', 'Otro'];
const DATOS = ['nombres', 'apellidos', 'correo', 'telefono', 'tipo_consultante'];
const fichaVacia = (tipo, documento) => ({ tipo_documento: tipo, documento, nombres: '', apellidos: '', correo: '', telefono: '', tipo_consultante: 'Postulante' });
const limpia = (p) => ({ ...p, correo: p.correo || '', telefono: p.telefono || '' });

export default function Atencion() {
  const { avisar, setSucio, config } = useSesion();
  const [tipo, setTipo] = useState('RUT');
  const [texto, setTexto] = useState('');
  const [caso, setCaso] = useState(null); // { original, persona, atenciones }
  const [f, setF] = useState(formVacio);
  const [intento, setIntento] = useState(false); // ya apretó Guardar: los errores se muestran y se van al corregir
  const [duplicada, setDuplicada] = useState(null);
  const [descartar, setDescartar] = useState(null); // acción a hacer si acepta perder lo escrito
  const buscador = useRef(); const inicial = useRef(f); const cuerpo = useRef();
  const busqueda = useAccion(); const guardado = useAccion(); const contacto = useAccion();

  const nueva = caso && !caso.original;
  const fichaCambiada = caso?.original && DATOS.some((k) => (caso.original[k] || '') !== caso.persona[k]);
  const sucio = Boolean(caso && (f !== inicial.current || fichaCambiada || (nueva && (caso.persona.nombres || caso.persona.apellidos))));
  useEffect(() => { setSucio(sucio); return () => setSucio(false); }, [sucio]);

  function limpiar(valor = '') {
    inicial.current = formVacio(); setF(inicial.current); setCaso(null); setIntento(false); setTexto(valor);
    guardado.setError(''); busqueda.setError(''); contacto.setError('');
    setTimeout(() => buscador.current?.focus());
  }
  const siNoPierde = (accion) => (sucio ? setDescartar(() => accion) : accion());

  async function traer(t, doc) {
    const r = await rpc('buscar_persona', { p_tipo: t, p_documento: doc });
    setCaso({ original: r.persona, persona: r.persona ? limpia(r.persona) : fichaVacia(t, r.documento), atenciones: r.atenciones });
    setTexto(mostrarDocumento(t, r.documento));
    return r;
  }
  function buscar(e) {
    e.preventDefault();
    const doc = tipo === 'RUT' ? normalizarRut(texto) : texto.trim();
    if (!doc) { busqueda.setError(tipo === 'RUT' ? 'El RUT no es válido. Revisa los números y el dígito verificador.' : 'Escribe el número de documento.'); return; }
    siNoPierde(() => busqueda.ejecutar(async () => {
      inicial.current = formVacio(); setF(inicial.current); setIntento(false); guardado.setError(''); contacto.setError('');
      const r = await traer(tipo, doc);
      setTimeout(() => cuerpo.current?.querySelector(r.persona ? 'input[name=canal]' : '[data-nombres]')?.focus());
    }));
  }

  // Si otra persona cambió la ficha, se vuelve a cargar sin perder el formulario.
  async function conFicha(accion) {
    try { return await accion(); } catch (e) {
      if (e.pista !== 'recargar_persona') throw e;
      await traer(caso.persona.tipo_documento, caso.persona.documento);
      throw new window.Error(`${e.message} Ya se cargaron los datos más recientes: revísalos y guarda de nuevo.`);
    }
  }
  const ponPersona = (c) => setCaso((x) => ({ ...x, persona: { ...x.persona, ...c } }));

  function revisarPersona() {
    const e = {}; const p = caso.persona;
    if (!p.nombres.trim()) e.nombres = 'Escribe los nombres.';
    if (!p.apellidos.trim()) e.apellidos = 'Escribe los apellidos.';
    if (p.correo.trim() && !correoValido(p.correo)) e.correo = 'Revisa el correo.';
    return e;
  }

  const problemas = caso ? { ...revisarPersona(), ...revisar(f) } : {};
  const faltan = Object.keys(problemas).length;
  const errores = intento ? problemas : {};

  function guardar(confirmar = false) {
    if (faltan) {
      setIntento(true); guardado.setError('');
      setTimeout(() => {
        const zona = cuerpo.current.querySelector('[aria-invalid=true], [data-error]');
        (zona?.matches('input') ? zona : zona?.querySelector('input:not(.entrada), select, input'))?.focus();
        zona?.scrollIntoView({ block: 'center' });
      });
      return;
    }
    guardado.ejecutar(async () => {
      const r = await conFicha(() => rpc('guardar_atencion', { p_persona: caso.persona, p_atencion: f, p_confirmar_duplicado: confirmar }));
      if (r.duplicada) { setDuplicada(r); return; }
      const quien = `${caso.persona.nombres} ${caso.persona.apellidos}`.trim();
      limpiar();
      avisar(`Atención de ${quien} guardada como ${r.estado.toLowerCase()}`);
    });
  }
  function guardarContacto() {
    if (Object.keys(revisarPersona()).length) { setIntento(true); return; }
    contacto.ejecutar(async () => {
      await conFicha(() => rpc('guardar_persona', { p_persona: caso.persona }));
      await traer(caso.persona.tipo_documento, caso.persona.documento);
      avisar('Datos de contacto actualizados');
    });
  }
  function atajo(e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && caso && !duplicada && !descartar) { e.preventDefault(); guardar(); }
  }

  const p = caso?.persona;
  const pendientes = caso?.atenciones.filter((a) => a.estado !== 'Resuelta') || [];
  const campo = (k, titulo, extra = {}) => (
    <Campo titulo={titulo} error={errores[k]}>
      <input value={p[k]} aria-invalid={Boolean(errores[k])} autoComplete="off" maxLength={120} onChange={(e) => ponPersona({ [k]: e.target.value })} {...extra} />
    </Campo>
  );

  return (
    <div onKeyDown={atajo}>
      <div className="buscador">
        <form onSubmit={buscar} noValidate>
          <Campo titulo="Documento">
            <select className="entrada" value={tipo} onChange={(e) => { setTipo(e.target.value); busqueda.setError(''); }}>
              <option value="RUT">RUT</option><option value="OTRO">Pasaporte u otro</option>
            </select>
          </Campo>
          <label className="campo doc">
            <span>{tipo === 'RUT' ? 'RUT de la persona' : 'Número de documento'}</span>
            <input ref={buscador} className="entrada" autoFocus autoComplete="off" value={texto} placeholder={tipo === 'RUT' ? '12.345.678-5' : 'AB123456'}
              aria-invalid={Boolean(busqueda.error)} onChange={(e) => { setTexto(e.target.value); busqueda.setError(''); }} />
          </label>
          <button className="btn" disabled={busqueda.ocupado}>{busqueda.ocupado ? 'Buscando…' : 'Buscar'}</button>
          <button type="button" className="btn claro" onClick={() => siNoPierde(() => limpiar())}>Nueva atención</button>
          <Error>{busqueda.error}</Error>
        </form>
      </div>
      <main ref={cuerpo}>
        <h1 className="oculto">Atención</h1>
        {!caso && <div className="vacio"><h2>Ingresa el RUT para comenzar</h2><p>Con o sin puntos y guion. Si la persona ya consultó, verás su historial.</p></div>}
        {caso && (
          <div className="atender">
            <div className="pila">
              {pendientes.map((a) => (
                <p key={a.id} className="aviso ambar"><b>{a.derivada ? `Caso derivado a ${a.destino}` : 'Caso que requiere seguimiento'}</b>, pendiente desde {a.dias > 0 ? haceDias(a.dias) : 'hoy'}.{a.motivo_derivacion && ` ${a.motivo_derivacion}.`}</p>
              ))}
              <section className="panel pila">
                <div>
                  <h2>{nueva ? 'Persona nueva' : `${caso.original.nombres} ${caso.original.apellidos}`}</h2>
                  <p className="suave num">{p.tipo_documento === 'RUT' ? 'RUT' : 'Documento'} {mostrarDocumento(p.tipo_documento, p.documento)}</p>
                </div>
                {nueva && config.aviso_privacidad && <p className="aviso chico">{config.aviso_privacidad}</p>}
                {campo('nombres', 'Nombres', { 'data-nombres': '' })}
                {campo('apellidos', 'Apellidos')}
                {campo('correo', 'Correo (opcional)', { type: 'email' })}
                {campo('telefono', 'Teléfono o WhatsApp (opcional)', { type: 'tel', placeholder: '+56 9 XXXX XXXX', onBlur: (e) => { const v = ordenarTelefono(e.target.value); if (v !== p.telefono) ponPersona({ telefono: v }); } })}
                <Campo titulo="Tipo de consultante" ayuda={p.tipo_consultante === 'Apoderado/a' ? 'El RUT y el nombre deben ser del postulante.' : null}>
                  <select value={p.tipo_consultante} onChange={(e) => ponPersona({ tipo_consultante: e.target.value })}>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select>
                </Campo>
                {fichaCambiada && <button className="btn" disabled={contacto.ocupado} onClick={guardarContacto}>Guardar solo los datos de contacto</button>}
                <Error>{contacto.error}</Error>
              </section>
              {!nueva && (
                <section className="panel pila junta">
                  <h2>{plural(caso.atenciones.length, 'atención anterior', 'atenciones anteriores')}</h2>
                  <ul className="historial">
                    {caso.atenciones.map((a) => (
                      <li key={a.id} className="pila junta">
                        <div className="fila sep"><b className="num">{fechaHora(a.creado_en)}</b><Estado a={a} /></div>
                        <p>{a.tematicas.map((t) => t.nombre).join(', ')}</p>
                        <details><summary className="suave chico">{a.promotor}. Ver detalle</summary><div style={{ paddingTop: '.6rem' }}><DatosAtencion a={a} conPersona={false} /></div></details>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <section className="panel" aria-label="Registro de la atención">
              <FormAtencion f={f} setF={setF} errores={errores} />
              <div className="pie pila junta">
                <Error>{intento && faltan > 0 ? `Falta completar ${plural(faltan, 'dato', 'datos')}, marcados en rojo.` : guardado.error}</Error>
                <div className="fila"><button className="btn primario" disabled={guardado.ocupado} onClick={() => guardar()}>{guardado.ocupado ? 'Guardando…' : 'Guardar y nueva atención'}</button><span className="suave chico">o Ctrl + Enter</span></div>
              </div>
            </section>
          </div>
        )}
      </main>
      {duplicada && (
        <Ventana chica titulo="Posible duplicado" onCerrar={() => setDuplicada(null)}>
          <div className="pila">
            <p>{duplicada.promotor} registró una atención para este RUT {duplicada.minutos < 1 ? 'hace menos de un minuto' : `hace ${plural(duplicada.minutos, 'minuto', 'minutos')}`}. ¿Es una consulta distinta?</p>
            <div className="fila"><button className="btn primario" onClick={() => { setDuplicada(null); guardar(true); }}>Sí, guardar otra</button><button className="btn" onClick={() => { setDuplicada(null); limpiar(); }}>No, descartar esta</button></div>
          </div>
        </Ventana>
      )}
      {descartar && (
        <Ventana chica titulo="Hay una atención sin guardar" onCerrar={() => setDescartar(null)}>
          <div className="pila"><p>Si continúas, se pierde lo que escribiste.</p>
            <div className="fila"><button className="btn primario" onClick={() => setDescartar(null)}>Seguir con esta atención</button><button className="btn peligro" onClick={() => { setDescartar(null); descartar(); }}>Descartarla</button></div></div>
        </Ventana>
      )}
    </div>
  );
}
