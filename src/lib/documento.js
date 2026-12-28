// Validación en pantalla. La que manda es la de la base (interno.normalizar_documento).
export function normalizarRut(texto) {
  const c = String(texto).replace(/[\s.-]/g, '').toUpperCase();
  if (!/^\d{6,8}[\dK]$/.test(c)) return null;
  const cuerpo = c.slice(0, -1).replace(/^0+/, '');
  let suma = 0, mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * mult;
    mult = mult === 7 ? 2 : mult + 1;
  }
  const r = 11 - (suma % 11);
  const dv = r === 11 ? '0' : r === 10 ? 'K' : String(r);
  return dv === c.slice(-1) ? `${cuerpo}-${dv}` : null;
}

// 12345678-9 -> 12.345.678-9 (solo para mostrar)
export function mostrarDocumento(tipo, doc) {
  if (tipo !== 'RUT') return doc;
  const [cuerpo, dv] = doc.split('-');
  return `${cuerpo.replace(/\B(?=(\d{3})+$)/g, '.')}-${dv}`;
}

export const correoValido = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

// Celular chileno -> +56 9 XXXX XXXX. Otros números quedan como se escribieron.
export function ordenarTelefono(v) {
  const m = v.replace(/\D/g, '').match(/^(?:56)?9(\d{4})(\d{4})$/);
  return m ? `+56 9 ${m[1]} ${m[2]}` : v.trim();
}
