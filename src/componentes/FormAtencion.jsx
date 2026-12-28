import React, { useRef, useState } from 'react';
import { Campo, Chips, Error, useCatalogo, useSesion } from './ui';
import { conSede } from '../lib/formato';

export const formVacio = () => ({
  id: crypto.randomUUID(), canal_id: null, tematicas: [], carreras: [], admision_especial: null, vias: [],
  comentarios: '', derivada: null, destino_id: null, motivo_derivacion: '', estado: 'Resuelta',
});
export const formDesde = (a) => ({
  id: a.id, version: a.version, canal_id: a.canal_id, tematicas: a.tematicas.map((t) => t.id), carreras: a.carreras.map((c) => c.id),
  admision_especial: a.admision_especial, vias: a.vias.map((v) => v.id), comentarios: a.comentarios, derivada: a.derivada,
  destino_id: a.destino_id, motivo_derivacion: a.motivo_derivacion, estado: a.estado,
});

export function revisar(f) {
  const e = {};
  if (!f.canal_id) e.canal = 'Elige el canal.';
  if (!f.tematicas.length) e.tematicas = 'Marca al menos una temática.';
  if (!f.admision_especial) e.especial = 'Indica si postula a admisión especial.';
  else if (f.admision_especial === 'Sí' && !f.vias.length) e.especial = 'Elige al menos una vía.';
  if (f.derivada === null) e.derivada = 'Indica si el caso se derivó.';
  else if (f.derivada && !f.destino_id) e.derivada = 'Elige a quién se derivó.';
  return e;
}

const sinTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const calza = (texto, busca) => sinTildes(busca).split(/\s+/).every((p) => sinTildes(texto).includes(p));

function Seccion({ titulo, obligatorio, error, children }) {
  return (
    <fieldset className="seccion" data-error={error ? '' : undefined}>
      <legend className="oculto">{titulo}</legend>
      <h3 aria-hidden="true">{titulo}<span className="oblig">{obligatorio ? 'obligatorio' : 'opcional'}</span></h3>
      {children}
      <Error>{error}</Error>
    </fieldset>
  );
}

function Tematicas({ valor, onCambio }) {
  const todas = useCatalogo('tematica', valor);
  const [busca, setBusca] = useState('');
  const visibles = todas.filter((t) => calza(t.nombre, busca));
  function enter(e) {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (!busca || !visibles[0]) return;
    const v = visibles[0].id;
    onCambio(valor.includes(v) ? valor.filter((x) => x !== v) : [...valor, v]);
    setBusca('');
  }
  return (
    <>
      <input className="entrada" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={enter}
        placeholder="Filtrar temáticas (Enter marca la primera)" aria-label="Filtrar temáticas" />
      <Chips nombre="tematicas" multiple opciones={visibles.map((t) => [t.id, t.nombre])} valor={valor} onCambio={onCambio} />
      {!visibles.length && <p className="suave">Ninguna temática calza con "{busca}".</p>}
      <p className="suave chico" aria-live="polite">{valor.length === 1 ? '1 marcada' : `${valor.length} marcadas`}</p>
    </>
  );
}

function Carreras({ valor, onCambio }) {
  const { config } = useSesion();
  const todas = useCatalogo('carrera', valor);
  const max = Number(config.max_carreras);
  const lleno = max > 0 && valor.length >= max;
  const [busca, setBusca] = useState('');
  const [i, setI] = useState(0);
  const caja = useRef();
  const opciones = busca.trim() ? todas.filter((c) => !valor.includes(c.id) && calza(conSede(c), busca)).slice(0, 40) : [];
  const elegir = (c) => { onCambio([...valor, c.id]); setBusca(''); setI(0); caja.current.focus(); };
  const mover = (k, d) => { const v = [...valor]; [v[k], v[k + d]] = [v[k + d], v[k]]; onCambio(v); };
  function teclas(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(0, Math.min(opciones.length - 1, n + (e.key === 'ArrowDown' ? 1 : -1)))); }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (opciones[i]) elegir(opciones[i]); }
    if (e.key === 'Escape' && busca) { e.preventDefault(); e.stopPropagation(); setBusca(''); }
  }
  return (
    <>
      <div className="sugerencias">
        <input ref={caja} className="entrada" role="combobox" aria-expanded={opciones.length > 0} aria-controls="lista-carreras"
          aria-activedescendant={opciones[i] ? `carrera-${opciones[i].id}` : undefined} aria-label="Buscar carrera o sede" autoComplete="off"
          placeholder={lleno ? `Ya agregaste el máximo de ${max}` : 'Buscar por carrera o sede, por ejemplo: informática joaquín'} disabled={lleno}
          value={busca} onChange={(e) => { setBusca(e.target.value); setI(0); }} onKeyDown={teclas} onBlur={() => setBusca('')} />
        {opciones.length > 0 && (
          <ul id="lista-carreras" role="listbox">
            {opciones.map((c, k) => (
              <li key={c.id} id={`carrera-${c.id}`} role="option" aria-selected={k === i} onMouseEnter={() => setI(k)}
                ref={(el) => { if (k === i) el?.scrollIntoView({ block: 'nearest' }); }}
                onMouseDown={(e) => { e.preventDefault(); elegir(c); }}>{conSede(c)}</li>
            ))}
          </ul>
        )}
      </div>
      {busca.trim() && !opciones.length && <p className="suave">Ninguna carrera calza con "{busca}".</p>}
      {valor.length > 0 && (
        <ol className="preferencias">
          {valor.map((id, k) => {
            const nombre = conSede(todas.find((c) => c.id === id));
            return (
              <li key={id}>
                <b>{k + 1}.ª</b><span>{nombre}</span>
                <button type="button" className="btn mini" disabled={k === 0} aria-label={`Subir ${nombre}`} onClick={() => mover(k, -1)}>↑</button>
                <button type="button" className="btn mini" disabled={k === valor.length - 1} aria-label={`Bajar ${nombre}`} onClick={() => mover(k, 1)}>↓</button>
                <button type="button" className="btn mini" aria-label={`Quitar ${nombre}`} onClick={() => onCambio(valor.filter((x) => x !== id))}>Quitar</button>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

// Formulario de la atención. Lo usan el registro nuevo y la edición.
export default function FormAtencion({ f, setF, errores }) {
  const pon = (c) => setF((x) => ({ ...x, ...c }));
  const canales = useCatalogo('canal', [f.canal_id]);
  const vias = useCatalogo('via', f.vias);
  const destinos = useCatalogo('destino', [f.destino_id]);
  return (
    <div>
      <Seccion titulo="Canal" obligatorio error={errores.canal}>
        <Chips nombre="canal" opciones={canales.map((c) => [c.id, c.nombre])} valor={f.canal_id} onCambio={(canal_id) => pon({ canal_id })} />
      </Seccion>
      <Seccion titulo="Temáticas consultadas" obligatorio error={errores.tematicas}>
        <Tematicas valor={f.tematicas} onCambio={(tematicas) => pon({ tematicas })} />
      </Seccion>
      <Seccion titulo="Carreras de interés, en orden de preferencia">
        <Carreras valor={f.carreras} onCambio={(carreras) => pon({ carreras })} />
      </Seccion>
      <Seccion titulo="¿Postula a admisión especial USM?" obligatorio error={errores.especial}>
        <Chips nombre="especial" opciones={[['Sí', 'Sí'], ['No', 'No'], ['No sabe', 'No sabe']]} valor={f.admision_especial}
          onCambio={(v) => pon({ admision_especial: v, vias: v === 'Sí' ? f.vias : [] })} />
        {f.admision_especial === 'Sí' && (
          <><p>¿Por qué vía?</p><Chips nombre="vias" multiple opciones={vias.map((v) => [v.id, v.nombre])} valor={f.vias} onCambio={(v) => pon({ vias: v })} /></>
        )}
      </Seccion>
      <Seccion titulo="Comentarios">
        <Campo titulo="Qué se respondió y qué quedó pendiente" ayuda={`${f.comentarios.length.toLocaleString('es-CL')} de 2.000 caracteres`}>
          <textarea rows={3} maxLength={2000} value={f.comentarios} onChange={(e) => pon({ comentarios: e.target.value })} />
        </Campo>
      </Seccion>
      <Seccion titulo="¿Se derivó el caso?" obligatorio error={errores.derivada}>
        <Chips nombre="derivada" opciones={[[true, 'Sí'], [false, 'No']]} valor={f.derivada}
          onCambio={(d) => pon(d ? { derivada: true, estado: 'Derivada' } : { derivada: false, destino_id: null, motivo_derivacion: '', estado: f.derivada ? 'Resuelta' : f.estado })} />
        {f.derivada === true && (
          <div className="dos">
            <Campo titulo="Derivado a">
              <select value={f.destino_id ?? ''} onChange={(e) => pon({ destino_id: Number(e.target.value) || null })}>
                <option value="">Elige persona o unidad</option>
                {destinos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
              </select>
            </Campo>
            <Campo titulo="Motivo (opcional)">
              <input maxLength={200} value={f.motivo_derivacion} onChange={(e) => pon({ motivo_derivacion: e.target.value })} />
            </Campo>
          </div>
        )}
        {f.derivada === false && (
          <><p>El caso queda como:</p><Chips nombre="estado" opciones={[['Resuelta', 'Resuelta'], ['Requiere seguimiento', 'Requiere seguimiento']]} valor={f.estado} onCambio={(estado) => pon({ estado })} /></>
        )}
      </Seccion>
    </div>
  );
}
