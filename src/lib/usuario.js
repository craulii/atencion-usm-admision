// Supabase Auth pide un correo. Los promotores entran con usuario, así que por
// dentro se usa uno ficticio que nunca recibe mensajes.
export const aCorreo = (usuario) => `${usuario.trim().toLowerCase()}@usuarios.invalid`;
export const usuarioValido = (u) => /^[a-z0-9][a-z0-9._-]{2,29}$/.test(u);
export const CLAVE_MIN = 10;
