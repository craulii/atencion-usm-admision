// Corre el esquema real en un Postgres en memoria y prueba las reglas de la especificación.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const leer = (r) => readFileSync(new URL(r, import.meta.url), 'utf8');
let db, id = {}, cat;

async function como(quien, fn, args = {}) {
  const k = Object.keys(args);
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [id[quien] || '']);
    await tx.exec('set local role authenticated');
    return (await tx.query(`select public.${fn}(${k.map((c, i) => `${c} => $${i + 1}`).join(',')}) r`, k.map((c) => args[c]))).rows[0].r;
  });
}
const uno = (tipo, n = 0) => cat.filter((c) => c.tipo === tipo)[n].id;
const persona = (o = {}) => ({ tipo_documento: 'RUT', documento: '12.345.678-5', nombres: 'Ana', apellidos: 'Prueba', tipo_consultante: 'Postulante', ...o });
const atencion = (o = {}) => ({ id: crypto.randomUUID(), canal_id: uno('canal'), tematicas: [uno('tematica')], carreras: [], vias: [], admision_especial: 'No', derivada: false, comentarios: '', ...o });
const guardar = (quien, a, p = persona(), extra = {}) => como(quien, 'guardar_atencion', { p_persona: p, p_atencion: a, p_confirmar_duplicado: true, ...extra });
const ver = async (idA) => (await como('coord', 'listar_atenciones', { p_filtros: { estado: 'Todas' } })).filas.find((f) => f.id === idA);
let rutLibre = 5000000;
function rutNuevo() {
  const n = rutLibre++; let t = 0, m = 2;
  for (const d of String(n).split('').reverse()) { t += d * m; m = m === 7 ? 2 : m + 1; }
  const r = 11 - (t % 11); return `${n}-${r === 11 ? 0 : r === 10 ? 'K' : r}`;
}

before(async () => {
  db = await PGlite.create();
  for (const f of ['./base-local.sql', '../supabase/migrations/20261228210000_esquema.sql', '../supabase/migrations/20261228210100_catalogos.sql', '../supabase/migrations/20261228220000_cambio_de_clave.sql']) await db.exec(leer(f));
  await db.exec("insert into catalogo (tipo, nombre, orden) values ('destino', 'Finanzas', 2), ('destino', 'Bienestar', 3)");
  for (const [u, rol] of [['coord', 'coordinacion'], ['p1', 'promotor'], ['p2', 'promotor'], ['fin', 'receptor'], ['bien', 'receptor']]) {
    id[u] = (await db.query('insert into auth.users (email) values ($1) returning id', [u])).rows[0].id;
    await db.query(`insert into perfiles (id, usuario, nombre, rol, destino_id) values ($1,$2,$2,$3,
      case $2 when 'fin' then (select id from catalogo where nombre='Finanzas') when 'bien' then (select id from catalogo where nombre='Bienestar') end)`, [id[u], u, rol]);
  }
  cat = (await como('p1', 'sesion')).catalogo;
});

test('sin sesión, sin perfil o dado de baja no se accede a nada', async () => {
  await assert.rejects(como('nadie', 'sesion'), /no tiene acceso/);
  await db.query('update perfiles set activo = false where id = $1', [id.p2]);
  await assert.rejects(como('p2', 'buscar_persona', { p_tipo: 'RUT', p_documento: '12345678-5' }), /no tiene acceso/);
  await db.query('update perfiles set activo = true where id = $1', [id.p2]);
});

test('las tablas y ayudantes internos están cerrados para el navegador', async () => {
  for (const t of ['perfiles', 'catalogo', 'personas', 'atenciones', 'atencion_tematicas', 'atencion_vias', 'atencion_carreras', 'configuracion', 'auditoria']) {
    for (const rol of ['anon', 'authenticated']) {
      await assert.rejects(db.transaction(async (tx) => { await tx.exec(`set local role ${rol}`); await tx.query(`select * from public.${t}`); }), /permission denied/, `${rol} lee ${t}`);
    }
  }
  await assert.rejects(db.transaction(async (tx) => { await tx.exec('set local role anon'); await tx.query('select public.sesion()'); }), /permission denied/);
  await assert.rejects(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query("select interno.auditar('x','y')"); }), /permission denied/);
});

test('RUT: normaliza, valida y no duplica personas', async () => {
  await guardar('p1', atencion());
  const a = await como('p2', 'buscar_persona', { p_tipo: 'RUT', p_documento: '123456785' });
  assert.equal(a.documento, '12345678-5');
  assert.equal(a.persona.nombres, 'Ana');
  assert.equal(a.atenciones.length, 1);
  await assert.rejects(como('p1', 'buscar_persona', { p_tipo: 'RUT', p_documento: '12345678-9' }), /no es válido/);
  await assert.rejects(guardar('p1', atencion(), persona({ documento: '12345678-5' })), /acaba de crear esta ficha/);
  await guardar('p1', atencion(), persona({ tipo_documento: 'OTRO', documento: 'ab 123' }));
  assert.equal((await como('p1', 'buscar_persona', { p_tipo: 'OTRO', p_documento: 'AB123' })).persona.documento, 'AB123');
});

test('campos obligatorios de la atención', async () => {
  const mal = (o, re) => assert.rejects(guardar('p1', atencion(o), persona({ documento: rutNuevo() })), re);
  await mal({ canal_id: null }, /canal/);
  await mal({ tematicas: [] }, /al menos una temática/);
  await mal({ admision_especial: 'Sí' }, /al menos una vía/);
  await mal({ admision_especial: null }, /admisión especial/);
  await mal({ derivada: true }, /a quién se derivó/);
  await mal({ derivada: null }, /si el caso se derivó/);
  await mal({ tematicas: [uno('carrera')] }, /ya no está disponible/);
  await mal({ comentarios: 'x'.repeat(2001) }, /violates check/);
});

test('estado automático, muchas temáticas y carreras en orden', async () => {
  const tem = cat.filter((c) => c.tipo === 'tematica').map((c) => c.id);
  const car = [uno('carrera', 9), uno('carrera', 2), uno('carrera', 5)];
  const d = atencion({ tematicas: tem, carreras: car, derivada: true, destino_id: uno('destino'), estado: 'Resuelta' });
  assert.equal((await guardar('p1', d, persona({ documento: rutNuevo() }))).estado, 'Derivada');
  const v = await ver(d.id);
  assert.equal(v.tematicas.length, tem.length);
  assert.deepEqual(v.carreras.map((c) => c.id), car);
  assert.equal((await guardar('p1', atencion({ estado: 'Requiere seguimiento' }), persona({ documento: rutNuevo() }))).estado, 'Requiere seguimiento');
  assert.equal((await guardar('p1', atencion(), persona({ documento: rutNuevo() }))).estado, 'Resuelta');
});

test('avisa posible duplicado y reintentar el mismo guardado no duplica', async () => {
  const p = persona({ documento: rutNuevo() });
  const a = atencion();
  const args = { p_persona: p, p_atencion: a };
  await como('p1', 'guardar_atencion', args);
  assert.equal((await como('p1', 'guardar_atencion', args)).id, a.id);
  const { persona: ficha, atenciones } = await como('p1', 'buscar_persona', { p_tipo: 'RUT', p_documento: p.documento });
  assert.equal(atenciones.length, 1);
  const otra = { p_persona: ficha, p_atencion: atencion() };
  assert.equal((await como('p2', 'guardar_atencion', otra)).duplicada, true);
  assert.ok((await como('p2', 'guardar_atencion', { ...otra, p_confirmar_duplicado: true })).id);
});

test('promotor edita solo lo suyo y del día; Coordinación edita todo', async () => {
  const a = atencion(); await guardar('p1', a, persona({ documento: rutNuevo() }));
  const editar = (q, o) => como(q, 'guardar_atencion', { p_persona: null, p_atencion: { ...a, version: 1, ...o }, p_editar: true });
  await assert.rejects(editar('p2', {}), /tus atenciones del mismo día/);
  await editar('p1', { comentarios: 'corregido' });
  await assert.rejects(editar('p1', {}), /Alguien más cambió/);
  await db.query("update atenciones set creado_en = now() - interval '1 day' where id = $1", [a.id]);
  await assert.rejects(editar('p1', { version: 2 }), /mismo día/);
  await editar('coord', { version: 2, comentarios: 'por coordinación' });
  const h = await como('coord', 'historial', { p_registro: a.id });
  assert.deepEqual(h.map((x) => [x.accion, x.usuario]), [['atencion_editada', 'coord'], ['atencion_editada', 'p1'], ['atencion_creada', 'p1']]);
  assert.equal(h[1].detalle.despues.comentarios, 'corregido');
});

test('dos personas con la misma ficha abierta no se pisan', async () => {
  const doc = rutNuevo(); await guardar('p1', atencion(), persona({ documento: doc }));
  const { persona: f } = await como('p1', 'buscar_persona', { p_tipo: 'RUT', p_documento: doc });
  await como('p1', 'guardar_persona', { p_persona: { ...f, correo: 'uno@x.cl' } });
  await assert.rejects(como('p2', 'guardar_persona', { p_persona: { ...f, correo: 'dos@x.cl' } }), /cambió esta ficha/);
  await guardar('p2', atencion(), { ...f, correo: 'uno@x.cl' }); // mismos datos: no hay conflicto
});

test('anular exige motivo, es de Coordinación y no borra', async () => {
  const a = atencion(); await guardar('p1', a, persona({ documento: rutNuevo() }));
  await assert.rejects(como('p1', 'anular_atencion', { p_id: a.id, p_motivo: 'x' }), /rol no permite/);
  await assert.rejects(como('coord', 'anular_atencion', { p_id: a.id, p_motivo: ' ' }), /motivo/);
  await como('coord', 'anular_atencion', { p_id: a.id, p_motivo: 'registro de prueba' });
  assert.equal((await ver(a.id)).anulada, true);
  assert.ok(!(await como('coord', 'listar_atenciones')).filas.some((f) => f.id === a.id));
});

test('receptor ve y resuelve solo los casos de su unidad', async () => {
  const a = atencion({ derivada: true, destino_id: cat.find((c) => c.nombre === 'Finanzas').id });
  await guardar('p1', a, persona({ documento: rutNuevo() }));
  const casos = (q) => como(q, 'listar_atenciones', { p_filtros: { estado: 'Pendientes' } });
  assert.ok((await casos('fin')).filas.some((f) => f.id === a.id));
  assert.ok(!(await casos('bien')).filas.some((f) => f.id === a.id));
  await assert.rejects(como('bien', 'resolver_caso', { p_id: a.id }), /no está disponible/);
  await assert.rejects(como('fin', 'buscar_persona', { p_tipo: 'RUT', p_documento: '12345678-5' }), /rol no permite/);
  await como('fin', 'resolver_caso', { p_id: a.id, p_nota: 'listo' });
  // corregir otro dato no reabre el caso
  await como('coord', 'guardar_atencion', { p_persona: null, p_atencion: { ...a, version: 2, comentarios: 'ok' }, p_editar: true });
  const v = await ver(a.id); assert.equal(v.estado, 'Resuelta'); assert.equal(v.nota_resolucion, 'listo');
});

test('promotor solo lista lo propio, y no exporta, reporta ni administra', async () => {
  const { filas } = await como('p2', 'listar_atenciones', { p_filtros: { promotor_id: id.p1 } });
  assert.equal(filas.length, 0);
  for (const [f, a] of [['exportar_atenciones', {}], ['reporte', { p_desde: '2026-01-01', p_hasta: '2027-01-01' }], ['historial', {}],
    ['guardar_catalogo', { p: { tipo: 'canal', nombre: 'x' } }], ['importar_catalogo', { p_tipo: 'canal', p_filas: [{ nombre: 'x' }] }],
    ['ordenar_catalogo', { p_ids: [] }], ['guardar_config', { p: {} }], ['listar_usuarios', {}], ['guardar_usuario', { p: {} }], ['auditar_clave', { p_id: id.p1 }]]) {
    await assert.rejects(como('p1', f, a), /rol no permite/, f);
    await assert.rejects(como('fin', f, a), /rol no permite/, f);
  }
});

test('catálogo desactivado: no se puede elegir, pero se conserva en lo antiguo', async () => {
  await como('coord', 'guardar_catalogo', { p: { tipo: 'tematica', nombre: 'Temporal' } });
  const t = (await como('coord', 'sesion')).catalogo.find((c) => c.nombre === 'Temporal');
  const a = atencion({ tematicas: [t.id] }); await guardar('p1', a, persona({ documento: rutNuevo() }));
  await como('coord', 'guardar_catalogo', { p: { id: t.id, nombre: 'Temporal', activo: false } });
  await assert.rejects(guardar('p1', atencion({ tematicas: [t.id] }), persona({ documento: rutNuevo() })), /ya no está disponible/);
  await como('p1', 'guardar_atencion', { p_persona: null, p_atencion: { ...a, version: 1 }, p_editar: true });
  assert.equal((await ver(a.id)).tematicas[0].nombre, 'Temporal');
});

test('importar una lista completa reemplaza sin borrar', async () => {
  const antes = cat.filter((c) => c.tipo === 'destino').length;
  await como('coord', 'importar_catalogo', { p_tipo: 'destino', p_filas: [{ nombre: 'Finanzas' }, { nombre: 'Matrícula', detalle: 'm@usm.cl' }], p_reemplazar: true });
  const d = (await como('coord', 'sesion')).catalogo.filter((c) => c.tipo === 'destino');
  assert.equal(d.length, antes + 1);
  assert.deepEqual(d.filter((c) => c.activo).map((c) => c.nombre), ['Finanzas', 'Matrícula']);
  await assert.rejects(como('coord', 'importar_catalogo', { p_tipo: 'destino', p_filas: [] , p_reemplazar: true }), /vacía/);
});

test('exportar respeta filtros y queda registrado; el reporte cuadra', async () => {
  const filas = await como('coord', 'exportar_atenciones', { p_filtros: { estado: 'Derivada' } });
  assert.ok(filas.length && filas.every((f) => f.estado === 'Derivada'));
  assert.equal((await como('coord', 'historial'))[0].accion, 'exportacion');
  const r = await como('coord', 'reporte', { p_desde: '2020-01-01', p_hasta: '2099-01-01' });
  const { total } = await como('coord', 'listar_atenciones');
  assert.equal(r.atenciones, total);
  assert.equal(r.series.dia.reduce((s, x) => s + x.n, 0), total);
  assert.equal(r.series.promotor.reduce((s, x) => s + x.n, 0), total);
  assert.ok(r.personas <= total);
});

test('Coordinación no puede quitarse su propio acceso', async () => {
  await assert.rejects(como('coord', 'guardar_usuario', { p: { id: id.coord, usuario: 'coord', nombre: 'c', rol: 'promotor', activo: true } }), /propio acceso/);
});

test('contraseña entregada por Coordinación: hay que cambiarla antes de usar el sistema', async () => {
  id.nueva = (await db.query("insert into auth.users (email, clave) values ('nueva', 'entregada') returning id")).rows[0].id;
  await como('coord', 'guardar_usuario', { p: { id: id.nueva, usuario: 'nueva', nombre: 'Nueva', rol: 'promotor' } });
  const antes = await como('nueva', 'sesion');
  assert.deepEqual([antes.usuario.debe_cambiar, antes.catalogo.length], [true, 0]);
  const buscar = () => como('nueva', 'buscar_persona', { p_tipo: 'RUT', p_documento: '12345678-5' });
  await assert.rejects(buscar(), /cambia la contraseña/);
  await assert.rejects(guardar('nueva', atencion(), persona({ documento: rutNuevo() })), /cambia la contraseña/);
  // editar sus datos no la libera; cambiar la contraseña sí
  await como('coord', 'guardar_usuario', { p: { id: id.nueva, usuario: 'nueva', nombre: 'Nueva 2', rol: 'promotor', activo: true } });
  await assert.rejects(buscar(), /cambia la contraseña/);
  await db.query("update auth.users set clave = 'propia' where id = $1", [id.nueva]);
  assert.equal((await como('nueva', 'sesion')).usuario.debe_cambiar, undefined);
  await buscar();
  // si Coordinación genera otra, vuelve a pedir el cambio
  await db.query("update auth.users set clave = 'otra' where id = $1", [id.nueva]);
  await como('coord', 'auditar_clave', { p_id: id.nueva });
  await assert.rejects(buscar(), /cambia la contraseña/);
  const lista = await como('coord', 'listar_usuarios');
  assert.ok(lista.every((u) => !('clave_inicial' in u)));
  assert.equal(lista.find((u) => u.usuario === 'nueva').debe_cambiar, true);
});
