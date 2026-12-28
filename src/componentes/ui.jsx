import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { fechaHora, haceDias, conSede } from '../lib/formato';
import { mostrarDocumento } from '../lib/documento';

// Sesión compartida: usuario, catálogo, config, avisar(texto), recargar(), setSucio(bool).
export const Contexto = createContext(null);
export const useSesion = () => useContext(Contexto);

// Opciones de una lista. Las desactivadas solo aparecen si ya estaban elegidas.
export function useCatalogo(tipo, elegidas = []) {
  const { catalogo } = useSesion();
  return catalogo.filter((c) => c.tipo === tipo && (c.activo || elegidas.includes(c.id)));
}

// Ejecuta algo del servidor mostrando "ocupado" y el error en la misma pantalla.
export function useAccion() {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const enCurso = useRef(false);
  async function ejecutar(f) {
    if (enCurso.current) return;
    enCurso.current = true; setOcupado(true); setError('');
    try { return await f(); } catch (e) { setError(e.message); } finally { enCurso.current = false; setOcupado(false); }
  }
  return { ocupado, error, setError, ejecutar };
}

const ESTADOS = { Resuelta: ['r', '✓'], Derivada: ['d', '↗'], 'Requiere seguimiento': ['s', '◷'], Anulada: ['a', '✕'] };
export function Estado({ a }) {
  const nombre = a.anulada ? 'Anulada' : a.estado;
  const [clase, simbolo] = ESTADOS[nombre];
  return <span className={`estado ${clase}`}><span aria-hidden="true">{simbolo}</span>{nombre}</span>;
}

export const Error = ({ children }) => (children ? <p className="error" role="alert">{children}</p> : null);

export function Campo({ titulo, error, children, ayuda }) {
  return (
    <label className="campo">
      <span>{titulo}</span>
      {children}
      {ayuda && <span className="suave chico">{ayuda}</span>}
      {error && <span className="error">{error}</span>}
    </label>
  );
}

export function Lista({ titulo, valor, opciones, todas = 'Todas', onCambio }) {
  return (
    <Campo titulo={titulo}>
      <select value={valor ?? ''} onChange={(e) => onCambio(e.target.value || null)}>
        <option value="">{todas}</option>
        {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </Campo>
  );
}

// Casillas o radios visibles todos a la vez. Tab recorre, Espacio o Enter marca.
export function Chips({ nombre, opciones, valor, multiple, onCambio }) {
  const marcada = (v) => (multiple ? valor.includes(v) : valor === v);
  const cambiar = (v) => onCambio(multiple ? (marcada(v) ? valor.filter((x) => x !== v) : [...valor, v]) : v);
  return (
    <div className="chips">
      {opciones.map(([v, t]) => (
        <label key={String(v)} className="chip">
          <input type={multiple ? 'checkbox' : 'radio'} name={nombre} checked={marcada(v)} onChange={() => cambiar(v)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); cambiar(v); } }} />
          {t}
        </label>
      ))}
    </div>
  );
}

export function Ventana({ titulo, onCerrar, chica, children }) {
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  return (
    <dialog ref={ref} className={chica ? 'chica' : ''} aria-label={titulo} onCancel={(e) => { e.preventDefault(); onCerrar(); }}>
      <header><h2>{titulo}</h2><button className="btn mini" onClick={onCerrar}>Cerrar</button></header>
      <div>{children}</div>
    </dialog>
  );
}

// Datos completos de una atención, en orden de lectura.
export function DatosAtencion({ a, conPersona = true }) {
  const p = a.persona;
  const filas = [
    ...(conPersona && p ? [
      ['Persona', `${p.nombres} ${p.apellidos}`],
      [p.tipo_documento === 'RUT' ? 'RUT' : 'Documento', mostrarDocumento(p.tipo_documento, p.documento)],
      ['Contacto', [p.correo, p.telefono].filter(Boolean).join('\n') || 'Sin datos de contacto'],
      ['Tipo de consultante', p.tipo_consultante],
    ] : []),
    ['Fecha', fechaHora(a.creado_en)], ['Promotor/a', a.promotor], ['Canal', a.canal],
    ['Temáticas', a.tematicas.map((t) => t.nombre).join('\n')],
    ['Carreras', a.carreras.map((c, i) => `${i + 1}.ª ${conSede(c)}`).join('\n')],
    ['Admisión especial', a.vias.length ? `Sí\n${a.vias.map((v) => v.nombre).join('\n')}` : a.admision_especial],
    ['Comentarios', a.comentarios],
    ['Derivado a', a.destino], ['Motivo', a.motivo_derivacion],
    ['Resolución', a.resuelta_en && `${fechaHora(a.resuelta_en)}, ${a.resuelta_por}${a.nota_resolucion ? `\n${a.nota_resolucion}` : ''}`],
    ['Motivo de anulación', a.motivo_anulacion],
  ].filter(([, v]) => v);
  return <dl className="datos">{filas.map(([t, v]) => <React.Fragment key={t}><dt>{t}</dt><dd>{v}</dd></React.Fragment>)}</dl>;
}

export const Espera = ({ a }) => <span className="num">{haceDias(a.dias)}</span>;
