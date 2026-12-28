// Supabase Auth pide un correo. Los promotores entran con usuario, así que por
// dentro se usa uno ficticio que nunca recibe mensajes.
export const aCorreo = (usuario) => `${usuario.trim().toLowerCase()}@usuarios.invalid`;
export const usuarioValido = (u) => /^[a-z0-9][a-z0-9._-]{2,29}$/.test(u);
export const CLAVE_MIN = 10;

// Sin letras ni números que se confundan al dictarla.
export function claveAleatoria() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(12)), (x) => abc[x % abc.length]).join('');
}

// "Juan Ignacio Pérez Soto" -> juan.perez. Con 4 palabras o más, el apellido es la penúltima.
export function proponerUsuario(nombre, ocupados) {
  const p = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\b(de la|de los|del|de|san|la) /g, (x) => x.replace(/ /g, '')).replace(/[^a-z ]/g, '').split(/ +/).filter(Boolean);
  const base = (p.length < 2 ? p.join('') : `${p[0]}.${p[p.length <= 3 ? 1 : p.length - 2]}`).slice(0, 27);
  let u = base; let n = 2;
  while (ocupados.has(u)) u = `${base}${n++}`;
  return u;
}

// Una persona por línea: "Nombre completo" o "Nombre completo; usuario".
export function leerEquipo(texto, existentes) {
  const ocupados = new Set(existentes);
  return texto.split('\n').map((l) => l.split(/\t|;/).map((x) => x.trim().replace(/\s+/g, ' '))).filter(([n]) => n).map(([nombre, propio]) => {
    const usuario = propio ? propio.toLowerCase() : proponerUsuario(nombre, ocupados);
    const error = !usuarioValido(usuario) ? 'Usuario no válido' : ocupados.has(usuario) ? 'Usuario repetido' : '';
    ocupados.add(usuario);
    return { nombre, usuario, error };
  });
}
