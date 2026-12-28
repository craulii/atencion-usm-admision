import React, { useState } from 'react';
import { rpc } from '../lib/conexion';
import { Campo, DatosAtencion, Error, Estado, Ventana, useAccion, useSesion } from './ui';
import FormAtencion, { formDesde, revisar } from './FormAtencion';
import Cambios from './Cambios';

// Ventana de una atención: ver, editar, resolver, anular y revisar cambios.
export default function Detalle({ a, onCerrar, onCambio }) {
  const { usuario, avisar } = useSesion();
  const [modo, setModo] = useState('ver');
  const [f, setF] = useState(() => formDesde(a));
  const [intento, setIntento] = useState(false);
  const errores = intento ? revisar(f) : {};
  const [texto, setTexto] = useState('');
  const { ocupado, error, setError, ejecutar } = useAccion();
  const coord = usuario.rol === 'coordinacion';
  const editable = !a.anulada && (coord || (a.promotor_id === usuario.id && a.es_de_hoy));
  const resoluble = !a.anulada && a.estado !== 'Resuelta' && usuario.rol !== 'promotor';
  const ir = (m) => { setModo(m); setError(''); setTexto(''); };
  const hacer = (fn, args, mensaje) => ejecutar(async () => { await rpc(fn, args); avisar(mensaje); onCambio(); });

  function guardar() {
    if (Object.keys(revisar(f)).length) { setIntento(true); return; }
    hacer('guardar_atencion', { p_persona: null, p_atencion: f, p_editar: true }, 'Cambios guardados');
  }

  return (
    <Ventana titulo={modo === 'editar' ? 'Editar atención' : 'Detalle de la atención'} onCerrar={onCerrar}>
      {modo === 'editar' ? (
        <>
          <p className="suave">{a.persona.nombres} {a.persona.apellidos}</p><br />
          <FormAtencion f={f} setF={setF} errores={errores} />
          <div className="pie pila junta"><Error>{Object.keys(errores).length ? 'Falta completar datos, marcados en rojo.' : error}</Error>
            <div className="fila"><button className="btn primario" disabled={ocupado} onClick={guardar}>Guardar cambios</button><button className="btn" onClick={() => { setF(formDesde(a)); ir('ver'); }}>Cancelar</button></div></div>
        </>
      ) : (
        <div className="pila">
          <div><Estado a={a} /></div>
          <DatosAtencion a={a} />
          {modo === 'ver' && (
            <div className="fila">
              {resoluble && <button className="btn primario" onClick={() => ir('resolver')}>Marcar como resuelta</button>}
              {editable && <button className="btn" onClick={() => ir('editar')}>Editar</button>}
              {coord && <button className="btn" onClick={() => ir('cambios')}>Ver cambios</button>}
              {coord && !a.anulada && <button className="btn peligro" onClick={() => ir('anular')}>Anular</button>}
              {usuario.rol === 'promotor' && !editable && <p className="suave">Solo se puede editar el mismo día. Si hay un error, avisa a Coordinación.</p>}
            </div>
          )}
          {modo === 'resolver' && (
            <div className="panel pila">
              <Campo titulo="Cómo se resolvió (opcional)"><textarea autoFocus rows={2} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
              <Error>{error}</Error>
              <div className="fila"><button className="btn primario" disabled={ocupado} onClick={() => hacer('resolver_caso', { p_id: a.id, p_nota: texto }, 'Caso marcado como resuelto')}>Marcar como resuelta</button><button className="btn" onClick={() => ir('ver')}>Cancelar</button></div>
            </div>
          )}
          {modo === 'anular' && (
            <div className="panel pila">
              <p>La atención deja de contar en los listados y reportes, pero no se borra.</p>
              <Campo titulo="Motivo de la anulación"><input autoFocus maxLength={200} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
              <Error>{error}</Error>
              <div className="fila"><button className="btn peligro" disabled={ocupado || !texto.trim()} onClick={() => hacer('anular_atencion', { p_id: a.id, p_motivo: texto }, 'Atención anulada')}>Anular atención</button><button className="btn" onClick={() => ir('ver')}>Cancelar</button></div>
            </div>
          )}
          {modo === 'cambios' && <Cambios registro={a.id} />}
        </div>
      )}
    </Ventana>
  );
}
