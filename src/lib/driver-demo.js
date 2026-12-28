// Modo demo: el MISMO esquema SQL de producción corriendo dentro del navegador
// (PGlite). Los datos son inventados y se borran al recargar.
import { PGlite } from '@electric-sql/pglite';
import base from '../../tests/base-local.sql?raw';
import esquema from '../../supabase/migrations/20261228210000_esquema.sql?raw';
import catalogos from '../../supabase/migrations/20261228210100_catalogos.sql?raw';
import cambioClave from '../../supabase/migrations/20261228220000_cambio_de_clave.sql?raw';
import { diaChile } from './formato';

export const configurado = true;
export const esDemo = true;
let actual = null;
let cola = Promise.resolve();

// En el .html único, el motor viene incrustado (comprimido) en la misma página.
async function incrustado(id) {
  const el = document.getElementById(id);
  const bytes = Uint8Array.from(atob(el.textContent.trim()), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
async function abrir() {
  if (!document.getElementById('pg-motor')) return PGlite.create();
  const [motor, inicio, datos] = await Promise.all(['pg-motor', 'pg-inicio', 'pg-datos'].map(incrustado));
  return PGlite.create({
    pgliteWasmModule: await WebAssembly.compile(motor), initdbWasmModule: await WebAssembly.compile(inicio),
    fsBundle: new Blob([datos]),
  });
}

function llamar(db, uid, nombre, args = {}) {
  const claves = Object.keys(args);
  const sql = `select public.${nombre}(${claves.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid || '']);
    await tx.exec('set local role authenticated');
    return (await tx.query(sql, claves.map((k) => args[k]))).rows[0].r;
  });
}

// Usuarios de prueba fijos, uno o más por rol. Existen solo en la demo.
const CLAVE_PRUEBA = 'demo';
const USUARIOS = [
  ['coordinacion', 'Carla Coordinación', 'coordinacion'],
  ['promotor', 'Pablo Promotor', 'promotor'],
  ['promotor2', 'Paula Promotora', 'promotor'],
  ['asistente', 'Andrea Asistente', 'receptor', 'Asistente social'],
  ['admision', 'Agustín Admisión', 'receptor', 'Equipo de Admisión (ejemplo)'],
  ['debaja', 'Débora De Baja', 'promotor', null, false],
];
export const usuariosPrueba = [
  ['coordinacion', 'Coordinación', 've y administra todo'],
  ['promotor', 'Promotor', 'registra atenciones'],
  ['promotor2', 'Otra promotora', 'para comparar entre promotores'],
  ['asistente', 'Asistente social', 'resuelve sus casos derivados'],
  ['admision', 'Equipo de Admisión', 'resuelve sus casos derivados'],
  ['debaja', 'Usuaria de baja', 'no puede entrar'],
].map(([usuario, rol, detalle]) => ({ usuario, clave: CLAVE_PRUEBA, rol, detalle }));

async function preparar() {
  const db = await abrir();
  await db.exec(base); await db.exec(esquema); await db.exec(catalogos); await db.exec(cambioClave);
  await db.exec("insert into public.catalogo (tipo, nombre, orden) values ('destino', 'Equipo de Admisión (ejemplo)', 2)");
  const ids = {};
  for (const [usuario, nombre, rol, unidad = null, activo = true] of USUARIOS) {
    const { rows } = await db.query('insert into auth.users (email, clave) values ($1, $2) returning id', [usuario, CLAVE_PRUEBA]);
    ids[usuario] = rows[0].id;
    await db.query(`insert into public.perfiles (id, usuario, nombre, rol, destino_id, activo) values ($1, $2, $3, $4,
      (select id from public.catalogo where tipo = 'destino' and nombre = $5), $6)`, [rows[0].id, usuario, nombre, rol, unidad, activo]);
  }
  await sembrar(db, ids);
  return db;
}

// Atenciones inventadas de los últimos días, creadas con las funciones reales.
async function sembrar(db, ids) {
  const { catalogo } = await llamar(db, ids.promotor, 'sesion');
  const de = (tipo) => catalogo.filter((c) => c.tipo === tipo).map((c) => c.id);
  const [canales, temas, vias, destinos, carreras] = ['canal', 'tematica', 'via', 'destino', 'carrera'].map(de);
  let s = 7; const azar = (n) => { s = (s * 16807) % 2147483647; return s % n; };
  const varios = (xs, n) => [...new Set(Array.from({ length: n }, () => xs[azar(xs.length)]))];
  const nombres = ['Ana', 'Benjamín', 'Catalina', 'Diego', 'Elisa', 'Felipe', 'Gabriela', 'Hugo'];
  const apellidos = ['Ejemplo', 'Muestra', 'Prueba', 'Ficticia', 'Demo'];
  const dv = (n) => { let t = 0, m = 2; for (const d of String(n).split('').reverse()) { t += d * m; m = m === 7 ? 2 : m + 1; } const r = 11 - (t % 11); return r === 11 ? '0' : r === 10 ? 'K' : String(r); };
  for (let i = 0; i < 46; i++) {
    const n = 1000001 + (i % 34) * 1111; // RUT fuera del rango de postulantes reales
    const quien = i % 3 ? ids.promotor : ids.promotor2;
    const { persona } = await llamar(db, quien, 'buscar_persona', { p_tipo: 'RUT', p_documento: `${n}-${dv(n)}` });
    const esp = ['No', 'Sí', 'No', 'No sabe'][azar(4)];
    const derivada = azar(4) === 0;
    const id = crypto.randomUUID();
    await llamar(db, quien, 'guardar_atencion', {
      p_persona: persona || { tipo_documento: 'RUT', documento: `${n}-${dv(n)}`, nombres: nombres[i % 8], apellidos: `${apellidos[i % 5]} ${apellidos[(i + 2) % 5]}`,
        correo: `persona${i}@ejemplo.cl`, telefono: '+56 9 0000 0000', tipo_consultante: i % 6 ? 'Postulante' : 'Apoderado/a' },
      p_atencion: { id, canal_id: canales[azar(4)], tematicas: varios(temas, 1 + azar(5)), carreras: varios(carreras, azar(4)),
        admision_especial: esp, vias: esp === 'Sí' ? varios(vias, 1 + azar(2)) : [], derivada, destino_id: derivada ? destinos[azar(destinos.length)] : null,
        motivo_derivacion: derivada ? 'Necesita respuesta de la unidad' : '', comentarios: azar(2) ? 'Comentario de ejemplo de la demo.' : '',
        estado: !derivada && azar(8) === 0 ? 'Requiere seguimiento' : 'Resuelta' },
      p_confirmar_duplicado: true,
    });
    const dia = i < 38 ? diaChile(-1 - (i % 9)) : diaChile();
    const hora = i < 38 ? `${String(9 + azar(9)).padStart(2, '0')}:${String(azar(60)).padStart(2, '0')}` : null;
    if (hora) await db.query("update public.atenciones set creado_en = ($1::timestamp at time zone 'America/Santiago') where id = $2", [`${dia} ${hora}`, id]);
    else await db.query("update public.atenciones set creado_en = now() - interval '15 minutes' where id = $1", [id]);
  }
}

const lista = preparar();
const turno = (f) => { const r = cola.then(f); cola = r.catch(() => {}); return r; };

export const rpc = async (nombre, args) => {
  const db = await lista;
  try { return await turno(() => llamar(db, actual, nombre, args)); }
  catch (e) { const err = new Error(e.message); err.codigo = e.code; err.pista = e.hint; throw err; }
};
export async function entrar(usuario, clave) {
  const db = await lista;
  const { rows } = await db.query('select id from auth.users where email = $1 and clave = $2', [usuario.trim().toLowerCase(), clave]);
  if (!rows[0]) throw new Error('Usuario o contraseña incorrectos.');
  actual = rows[0].id;
}
export const salir = async () => { actual = null; };
export const haySesion = async () => Boolean(actual);
export const cambiarMiClave = async (clave) => { await (await lista).query('update auth.users set clave = $1 where id = $2', [clave, actual]); };
export async function crearUsuario(datos, clave) {
  const db = await lista;
  const { rows } = await db.query('insert into auth.users (email, clave) values ($1, $2) on conflict do nothing returning id', [datos.usuario, clave]);
  if (!rows[0]) throw new Error('Ese usuario ya existe.');
  try { await rpc('guardar_usuario', { p: { ...datos, id: rows[0].id, activo: true } }); }
  catch (e) { await db.query('delete from auth.users where id = $1', [rows[0].id]); throw e; }
}
export async function cambiarClave(id, clave) {
  await rpc('auditar_clave', { p_id: id });
  await (await lista).query('update auth.users set clave = $1 where id = $2', [clave, id]);
}
