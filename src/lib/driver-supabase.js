// Conexión real: Supabase Auth + funciones de la base + /api/usuarios (Vercel).
import { createClient } from '@supabase/supabase-js';
import { aCorreo } from './usuario';

const url = import.meta.env.VITE_SUPABASE_URL;
const llave = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configurado = Boolean(url && llave);
export const esDemo = false;
export const usuariosPrueba = [];

// sessionStorage: al cerrar la pestaña se cierra la sesión (equipos compartidos).
const sb = configurado && createClient(url, llave, { auth: { storage: window.sessionStorage } });

const SIN_RED = 'No hay conexión con el servidor. Revisa internet y vuelve a intentar.';
function traducir(e) {
  const err = new Error(/fetch|network|load failed/i.test(e.message) ? SIN_RED : e.message);
  err.codigo = e.code; err.pista = e.hint;
  return err;
}

export async function rpc(nombre, args) {
  const { data, error } = await sb.rpc(nombre, args);
  if (error) {
    if (error.code === 'PGRST301' || error.code === 'PGRST303') error.message = 'Tu sesión venció. Vuelve a entrar.';
    throw traducir(error);
  }
  return data;
}

export async function entrar(usuario, clave) {
  const { error } = await sb.auth.signInWithPassword({ email: aCorreo(usuario), password: clave });
  if (!error) return;
  if (error.code === 'invalid_credentials') throw new Error('Usuario o contraseña incorrectos.');
  if (error.status === 429) throw new Error('Demasiados intentos seguidos. Espera un minuto.');
  throw traducir(error);
}
export const salir = () => sb.auth.signOut({ scope: 'local' });
export const haySesion = async () => Boolean((await sb.auth.getSession()).data.session);

export async function cambiarMiClave(clave) {
  const { error } = await sb.auth.updateUser({ password: clave });
  if (error?.code === 'same_password') throw new Error('La contraseña nueva debe ser distinta a la actual.');
  if (error) throw traducir(error);
}

async function cuentas(cuerpo) {
  const { data } = await sb.auth.getSession();
  let r;
  try {
    r = await fetch('/api/usuarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}` },
      body: JSON.stringify(cuerpo),
    });
  } catch { throw new Error(SIN_RED); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'No se pudo completar. Revisa que /api/usuarios esté configurado en Vercel.');
}
export const crearUsuario = (datos, clave) => cuentas({ accion: 'crear', datos, clave });
export const cambiarClave = (id, clave) => cuentas({ accion: 'clave', id, clave });
