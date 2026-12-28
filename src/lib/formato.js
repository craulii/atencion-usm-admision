const TZ = 'America/Santiago';
export const fechaHora = (t) => new Date(t).toLocaleString('es-CL', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const hora = (t) => new Date(t).toLocaleTimeString('es-CL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
// Fecha de Chile en formato YYYY-MM-DD, con desfase opcional en días.
export function diaChile(desfase = 0) {
  const d = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: TZ }) + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + desfase);
  return d.toISOString().slice(0, 10);
}
export const haceDias = (n) => (n <= 0 ? 'hoy' : n === 1 ? 'hace 1 día' : `hace ${n} días`);
export const plural = (n, uno, varios) => `${n.toLocaleString('es-CL')} ${n === 1 ? uno : varios}`;
export const conSede = (c) => (c.detalle ? `${c.nombre} (${c.detalle})` : c.nombre);
