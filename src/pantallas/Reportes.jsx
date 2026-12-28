import React, { useEffect, useState } from 'react';
import { rpc } from '../lib/conexion';
import { Campo, Error, useAccion } from '../componentes/ui';
import { diaChile } from '../lib/formato';
import { descargarReporte } from '../lib/exportar';

const n = (x) => x.toLocaleString('es-CL');

function Barras({ titulo, filas = [], nota, max = 12 }) {
  const [todo, setTodo] = useState(false);
  const tope = Math.max(1, ...filas.map((f) => f.n));
  return (
    <section className="panel pila junta">
      <h2>{titulo}</h2>{nota && <p className="suave chico">{nota}</p>}
      {!filas.length && <p className="suave">Sin datos en estas fechas.</p>}
      <ul className="barras">{(todo ? filas : filas.slice(0, max)).map((f, i) => (
        <li key={i}><span>{f.nombre}</span><span className="pista"><i style={{ width: `calc((100% - 3.5rem) * ${f.n / tope})` }} /><span className="num">{n(f.n)}</span></span></li>))}</ul>
      {filas.length > max && <div><button className="enlace" onClick={() => setTodo(!todo)}>{todo ? 'Ver menos' : `Ver las ${filas.length}`}</button></div>}
    </section>
  );
}

function Columnas({ titulo, filas, cada = 1 }) {
  const tope = Math.max(1, ...filas.map((f) => f.n));
  return (
    <section className="panel pila junta">
      <h2>{titulo}</h2>
      <div aria-hidden="true">
        <div className="columnas">{filas.map((f) => (
          <div key={f.nombre}><span className="globo num">{f.largo || f.nombre}: {n(f.n)}</span>{f.n > 0 && filas.length <= 16 && <small className="num">{n(f.n)}</small>}<i style={{ height: `${(f.n / tope) * 82}%` }} /></div>))}</div>
        <div className="ejes num">{filas.map((f, i) => <span key={f.nombre}>{i % cada ? '' : f.nombre}</span>)}</div>
      </div>
      <details><summary className="suave chico">Ver como tabla</summary><table><tbody>{filas.filter((f) => f.n).map((f) => <tr key={f.nombre}><td className="num">{f.largo || f.nombre}</td><td className="num">{n(f.n)}</td></tr>)}</tbody></table></details>
    </section>
  );
}

// Rellena con cero los días y horas sin atenciones, para no esconder huecos.
function porDia(filas = [], desde, hasta) {
  const m = Object.fromEntries(filas.map((f) => [f.nombre, f.n])); const r = [];
  for (const d = new Date(`${desde}T12:00Z`); d.toISOString().slice(0, 10) <= hasta && r.length < 400; d.setUTCDate(d.getUTCDate() + 1)) {
    const k = d.toISOString().slice(0, 10); r.push({ nombre: `${k.slice(8)}/${k.slice(5, 7)}`, largo: `${k.slice(8)}/${k.slice(5, 7)}/${k.slice(0, 4)}`, n: m[k] || 0 });
  }
  return r;
}
function porHora(filas = []) {
  const m = Object.fromEntries(filas.map((f) => [Number(f.nombre), f.n])); const hs = Object.keys(m).map(Number);
  const de = Math.min(9, ...hs), a = Math.max(18, ...hs);
  return Array.from({ length: a - de + 1 }, (_, i) => ({ nombre: String(de + i), largo: `${de + i}:00 a ${de + i}:59`, n: m[de + i] || 0 }));
}

export default function Reportes() {
  const [desde, setDesde] = useState(diaChile(-13));
  const [hasta, setHasta] = useState(diaChile());
  const [r, setR] = useState(null);
  const { error, setError, ejecutar, ocupado } = useAccion();
  const valido = desde && hasta && desde <= hasta;
  function cargar() {
    if (!valido) { setError('Revisa las fechas: "Desde" debe ser anterior a "Hasta".'); return; }
    ejecutar(async () => setR({ ...(await rpc('reporte', { p_desde: desde, p_hasta: hasta })), desde, hasta }));
  }
  useEffect(cargar, []);
  const dias = r && porDia(r.series.dia, r.desde, r.hasta);
  return (
    <main><div className="pila">
      <h1>Reportes</h1>
      <form className="fila" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); cargar(); }}>
        <Campo titulo="Desde"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>
        <Campo titulo="Hasta"><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>
        <button className="btn primario" disabled={ocupado}>Actualizar</button>
        {r && <button type="button" className="btn" disabled={ocupado} onClick={() => ejecutar(() => descargarReporte(r))}>Descargar reporte en Excel</button>}
      </form>
      <p className="suave chico">El reporte trae los totales. Para el detalle de cada atención, usa Exportar en Todas las atenciones.</p>
      <Error>{error}</Error>
      {r && <>
        <div className="cifras">
          {[[r.atenciones, 'atenciones'], [r.personas, 'personas únicas'], [r.derivadas, 'casos derivados'], [r.pendientes, 'casos pendientes'], [r.especial, 'personas a admisión especial']].map(([v, t]) => <div key={t}><b>{n(v)}</b>{t}</div>)}
        </div>
        <div className="graficos">
          <Columnas titulo="Atenciones por día" filas={dias} cada={Math.ceil(dias.length / 10)} />
          <Columnas titulo="Atenciones por hora del día" filas={porHora(r.series.hora)} />
          <Barras titulo="Temáticas más consultadas" nota="Una atención puede tener varias temáticas." filas={r.series.tematica} />
          <Barras titulo="Carreras más mencionadas" filas={r.series.carrera} />
          <Barras titulo="Menciones por campus o sede" filas={r.series.sede} />
          <Barras titulo="Admisión especial por vía" nota="Personas únicas." filas={r.series.via} />
          <Barras titulo="Atenciones por promotor/a" filas={r.series.promotor} max={20} />
          <section className="panel pila junta"><h2>Derivaciones por destino</h2>
            {r.series.destino ? <table><thead><tr><th>Destino</th><th>Derivadas</th><th>Pendientes</th></tr></thead><tbody>{r.series.destino.map((d) => <tr key={d.nombre}><td>{d.nombre}</td><td className="num">{n(d.n)}</td><td className="num">{n(d.pendientes)}</td></tr>)}</tbody></table> : <p className="suave">Sin derivaciones en estas fechas.</p>}
          </section>
        </div>
      </>}
    </div></main>
  );
}
