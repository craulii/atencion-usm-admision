// Función de Vercel. Crea cuentas y cambia contraseñas, que es lo único que
// necesita la llave de servicio. Esa llave nunca llega al navegador.
import { createClient } from '@supabase/supabase-js';
import { aCorreo, usuarioValido, CLAVE_MIN } from '../src/lib/usuario.js';

const responder = (estado, cuerpo) => Response.json(cuerpo, { status: estado });

export async function POST(request) {
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: servicio } = process.env;
  if (!url || !anon || !servicio) return responder(500, { error: 'Falta SUPABASE_SERVICE_ROLE_KEY en las variables de Vercel.' });

  const autorizacion = request.headers.get('authorization') || '';
  const sinSesion = { auth: { persistSession: false, autoRefreshToken: false } };
  // "yo" actúa con la sesión de quien llama: la base decide si es Coordinación.
  const yo = createClient(url, anon, { ...sinSesion, global: { headers: { Authorization: autorizacion } } });
  const admin = createClient(url, servicio, sinSesion);

  const { data: sesion, error: sinAcceso } = await yo.rpc('sesion');
  if (sinAcceso || sesion.usuario.rol !== 'coordinacion') return responder(403, { error: 'Solo Coordinación puede administrar usuarios.' });

  const { accion, datos, id, clave } = await request.json().catch(() => ({}));
  if (typeof clave !== 'string' || clave.length < CLAVE_MIN) {
    return responder(400, { error: `La contraseña debe tener al menos ${CLAVE_MIN} caracteres.` });
  }

  if (accion === 'crear') {
    const usuario = String(datos?.usuario || '').trim().toLowerCase();
    if (!usuarioValido(usuario)) return responder(400, { error: 'El usuario debe tener entre 3 y 30 letras, números, puntos o guiones.' });
    const { data, error } = await admin.auth.admin.createUser({ email: aCorreo(usuario), password: clave, email_confirm: true });
    if (error) return responder(400, { error: error.code === 'email_exists' ? 'Ese usuario ya existe.' : error.message });
    const { error: malPerfil } = await yo.rpc('guardar_usuario', { p: { ...datos, usuario, id: data.user.id, activo: true } });
    if (malPerfil) {
      await admin.auth.admin.deleteUser(data.user.id);
      return responder(400, { error: malPerfil.message });
    }
    return responder(200, { id: data.user.id });
  }

  if (accion === 'clave') {
    const { error } = await admin.auth.admin.updateUserById(id, { password: clave });
    if (error) return responder(400, { error: error.message });
    await yo.rpc('auditar_clave', { p_id: id });
    return responder(200, {});
  }
  return responder(400, { error: 'Acción desconocida.' });
}
