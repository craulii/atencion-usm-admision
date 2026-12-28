// Crea la primera cuenta de Coordinación. Uso:
//   npm run crear-admin -- usuario "Nombre Apellido"
// Lee .env.local. Muestra una sola vez la contraseña generada.
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { leerEntorno } from '../src/lib/entorno.js';
import { aCorreo, usuarioValido } from '../src/lib/usuario.js';

try { process.loadEnvFile('.env.local'); } catch { /* también sirven variables ya exportadas */ }
const [usuario, nombre] = process.argv.slice(2);
const { url, secreta: servicio } = leerEntorno(process.env);
if (!usuarioValido(usuario || '') || !nombre) { console.error('Uso: npm run crear-admin -- usuario "Nombre Apellido"'); process.exit(1); }
if (!url || !servicio) { console.error('Faltan VITE_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env.local'); process.exit(1); }

const sb = createClient(url, servicio, { auth: { persistSession: false } });
const clave = randomBytes(9).toString('base64url');
const { data, error } = await sb.auth.admin.createUser({ email: aCorreo(usuario), password: clave, email_confirm: true });
if (error) { console.error('No se pudo crear la cuenta:', error.message); process.exit(1); }
const { error: e2 } = await sb.from('perfiles').insert({ id: data.user.id, usuario, nombre, rol: 'coordinacion' });
if (e2) { await sb.auth.admin.deleteUser(data.user.id); console.error('No se pudo crear el perfil:', e2.message); process.exit(1); }
console.log(`Listo.\n  usuario: ${usuario}\n  contraseña: ${clave}\nCámbiala al entrar (menú de tu nombre).`);
