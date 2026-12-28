// Recorrido completo con un navegador de verdad.
//   Demo:  npm run demo   y en otra terminal:  npm run e2e
//   Real:  URL=http://localhost:5173 ADMIN=usuario CLAVE=... npm run e2e   (solo contra una base de pruebas)
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { URL: base = 'http://localhost:5173', ADMIN, CLAVE, FOTOS, CHROME = 'chrome' } = process.env;
const real = Boolean(ADMIN);
const nav = await chromium.launch({ channel: CHROME, args: ['--no-sandbox'] });
const fallas = [];
async function pagina(tam = { width: 1366, height: 850 }) {
  const c = await nav.newContext({ viewport: tam, acceptDownloads: true, timezoneId: 'America/Santiago', locale: 'es-CL' });
  const p = await c.newPage();
  p.on('pageerror', (e) => fallas.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 40/.test(m.text())) fallas.push(m.text()); });
  return p;
}
const foto = (p, n, o) => FOTOS && p.screenshot({ path: `${FOTOS}/${n}.png`, ...o });
const paso = (t) => console.log('ok -', t);
async function entrar(p, u, c) {
  // Sin recargar: en la demo, recargar borra los datos.
  await p.getByLabel('Usuario').fill(u); await p.getByLabel('Contraseña').fill(c);
  await p.getByRole('button', { name: 'Entrar' }).click();
}
async function primerIngreso(p, x) {
  await entrar(p, x.u, x.c); await p.getByText('Elige tu contraseña').waitFor();
  x.c = 'clave-propia-123'; await p.getByLabel('Contraseña nueva').fill(x.c); await p.getByLabel('Repítela').fill(x.c); await foto(p, '02-primer-ingreso');
  await p.getByRole('button', { name: 'Cambiar contraseña' }).click();
}
const ir = (p, t) => p.getByRole('navigation', { name: 'Principal' }).getByRole('button', { name: t }).click();
const salir = async (p, nombre) => { await p.locator('.cuenta > button').click(); await p.getByRole('button', { name: 'Cerrar sesión' }).click(); await p.getByLabel('Usuario').waitFor(); };
const rut = (n) => { let t = 0, m = 2; for (const d of String(n).split('').reverse()) { t += d * m; m = m === 7 ? 2 : m + 1; } const r = 11 - (t % 11); return `${n}-${r === 11 ? 0 : r === 10 ? 'K' : r}`; };
const chip = (p, seccion, t) => p.getByRole('group', { name: seccion }).getByLabel(t, { exact: true });
const semilla = 2000000 + (Date.now() % 700000);

const p = await pagina();
await p.goto(base); await p.getByLabel('Usuario').waitFor(); await foto(p, '01-ingreso');
if (!real) {
  for (const [u, texto] of [['promotor', 'Ingresa el RUT para comenzar'], ['promotor2', 'Ingresa el RUT para comenzar'], ['asistente', 'Casos derivados a Asistente social'], ['admision', 'Casos derivados a Equipo de Admisión'], ['coordinacion', 'Ingresa el RUT para comenzar']]) {
    await p.getByRole('button', { name: u, exact: true }).click(); await p.getByText(texto).waitFor(); await salir(p);
  }
  await p.getByRole('button', { name: 'debaja', exact: true }).click(); await p.getByText('Tu usuario no tiene acceso').waitFor(); paso('usuarios de prueba de todos los roles');
}
await entrar(p, real ? ADMIN : 'coordinacion', 'mala'); await p.getByText('Usuario o contraseña incorrectos.').waitFor();
await p.getByLabel('Contraseña').fill(real ? CLAVE : 'demo'); await p.getByRole('button', { name: 'Entrar' }).click();
await p.getByText('Ingresa el RUT para comenzar').waitFor(); paso('ingreso correcto e incorrecto');

// Coordinación crea cuentas
const suf = String(semilla).slice(-4);
async function crear(nombre, usuario, rol, destino) {
  await p.getByRole('button', { name: 'Crear usuario' }).first().click();
  const v = p.getByRole('dialog');
  await v.getByLabel('Nombre completo').fill(nombre); await v.getByLabel('Usuario').fill(usuario); await v.getByLabel('Rol').selectOption(rol);
  if (destino) await v.getByLabel('Recibe los casos').selectOption({ label: destino });
  await v.getByRole('button', { name: 'Crear usuario' }).click();
  await p.getByText('Contraseña lista').waitFor();
  const clave = await p.getByRole('dialog').locator('dd b').nth(1).textContent();
  await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); return clave;
}
await ir(p, 'Administración'); await foto(p, '08-listas'); await p.getByRole('button', { name: 'Usuarios' }).click();
const promo = { u: `promo${suf}`, c: await crear('Petra Prueba', `promo${suf}`, 'promotor') };
const recep = { u: `recep${suf}`, c: await crear('Rita Receptora', `recep${suf}`, 'receptor', 'Asistente social') };
await foto(p, '09-usuarios'); paso('Coordinación crea promotor y receptor');

await p.getByRole('button', { name: 'Crear varias cuentas' }).click();
await p.getByLabel('Un nombre completo por línea').fill(Array.from({ length: 26 }, (_, i) => `Persona${'abcdefghijklmnopqrstuvwxyz'[i]} Equipo${suf} Prueba; eq${suf}${i}${i === 0 ? '; coordinación' : ''}`).join('\n')); await foto(p, '09-varios');
await p.getByRole('button', { name: 'Crear 26 cuentas' }).click(); await p.getByText('26 cuentas creadas').waitFor();
const [cuentas] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Descargar usuarios' }).click()]); assert.equal(cuentas.suggestedFilename(), 'cuentas_centro_de_atencion.xlsx');
await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); assert.equal(await p.getByRole('cell', { name: new RegExp(`^eq${suf}`) }).count(), 26); await p.getByRole('row', { name: new RegExp(`eq${suf}0 Coordinación`) }).waitFor(); paso('crea 26 promotores de una vez');

// Catálogo: pegar lista
await p.getByRole('button', { name: 'Listas' }).click(); await p.getByRole('button', { name: 'Pegar una lista' }).click();
await p.getByLabel('Un valor por línea').fill(`Tema pegado ${suf}\nOtro tema ${suf}`); await p.getByRole('button', { name: 'Importar 2 valores' }).click();
await p.getByText('Lista actualizada').waitFor(); await p.getByRole('cell', { name: `Tema pegado ${suf}`, exact: true }).waitFor(); paso('pegar una lista en el catálogo');

await salir(p); await primerIngreso(p, promo); await p.getByText('Ingresa el RUT para comenzar').waitFor(); paso('primer ingreso obliga a cambiar la contraseña');
assert.deepEqual(await p.getByRole('navigation', { name: 'Principal' }).getByRole('button').allTextContents(), ['Atención', 'Mis atenciones']);
await foto(p, '02-atencion-vacia'); paso('promotor ve solo sus dos pantallas');

// Flujo completo solo con teclado
const buscador = p.getByLabel('RUT de la persona');
await buscador.fill('12345678-9'); await p.keyboard.press('Enter'); await p.getByText('El RUT no es válido').waitFor();
const doc = rut(semilla);
await buscador.fill(doc.replace('-', '')); await p.keyboard.press('Enter'); await p.getByText('Persona nueva').waitFor();
await p.waitForFunction(() => document.activeElement?.hasAttribute('data-nombres'));
await p.keyboard.type('Martina'); await p.keyboard.press('Tab'); await p.keyboard.type('Ejemplo Prueba'); await p.keyboard.press('Tab');
await p.keyboard.type('martina@ejemplo.cl'); await p.keyboard.press('Tab'); await p.keyboard.type('987654321'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
assert.equal(await p.getByLabel('Teléfono o WhatsApp').inputValue(), '+56 9 8765 4321');
await p.keyboard.press('Control+Enter'); await p.getByText('Falta completar 4 datos').waitFor(); await p.waitForTimeout(100); await foto(p, '03-errores', { fullPage: true });
await chip(p, 'Canal', 'Presencial').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Tab');
for (const t of ['paes', 'mujeres', 'aranceles', 'mallas', 'campus', `pegado ${suf}`]) { await p.keyboard.type(t); await p.keyboard.press('Enter'); }
await p.getByText('6 marcadas').waitFor();
const carreras = p.getByLabel('Buscar carrera o sede');
for (const t of ['telematica joaquin', 'informatica casa', 'plan comun joaquin']) { await carreras.fill(t); await p.keyboard.press('Enter'); }
await p.getByRole('button', { name: 'Subir Ingeniería Civil Plan Común (San Joaquín)' }).click();
await chip(p, '¿Postula a admisión especial USM?', 'Sí').check(); await p.getByLabel('Mujeres Líderes').check();
await p.getByLabel('Qué se respondió').fill('=2+2 Se explicó el proceso; queda pendiente la beca');
await chip(p, '¿Se derivó el caso?', 'Sí').check(); await p.getByLabel('Derivado a').selectOption({ label: 'Asistente social' }); await p.getByLabel('Motivo (opcional)').fill('Consulta por residencia');
assert.equal(await p.locator('main .error').count(), 0); await foto(p, '04-formulario', { fullPage: true });
await p.keyboard.press('Control+Enter'); await p.getByText('Atención de Martina Ejemplo Prueba guardada como derivada').waitFor();
await p.waitForFunction(() => document.activeElement?.placeholder === '12.345.678-5'); assert.equal(await buscador.inputValue(), '');
paso('registra una atención completa y queda listo para la siguiente');

// Vuelve la misma persona: historial, aviso de pendiente y de duplicado
await buscador.fill(doc); await p.keyboard.press('Enter'); await p.getByText('Caso derivado a Asistente social').waitFor(); await p.getByText('1 atención anterior').waitFor();
await p.getByLabel('Correo (opcional)').fill('nuevo@ejemplo.cl'); await p.getByRole('button', { name: 'Guardar solo los datos de contacto' }).click(); await p.getByText('Datos de contacto actualizados').waitFor();
await chip(p, 'Canal', 'WhatsApp').check(); await p.getByLabel('Vías de Admisión Especial', { exact: true }).check(); await chip(p, '¿Postula a admisión especial USM?', 'No').check(); await chip(p, '¿Se derivó el caso?', 'No').check();
await foto(p, '05-persona-existente');
await ir(p, 'Mis atenciones'); await p.getByText('Hay una atención sin guardar').waitFor(); await p.getByRole('button', { name: 'Seguir con esta atención' }).click();
await p.getByRole('button', { name: 'Guardar y nueva atención' }).click(); await p.getByText('Posible duplicado').waitFor(); await foto(p, '06-duplicado');
await p.getByRole('button', { name: 'Sí, guardar otra' }).click(); await p.getByText('Ingresa el RUT para comenzar').waitFor(); await p.getByText('guardada como resuelta').waitFor(); paso('historial, contacto, aviso de duplicado y de cambios sin guardar');

// Se corta la red al guardar: no se pierde ni se duplica
if (real) {
  await buscador.fill(doc); await p.keyboard.press('Enter'); await p.getByText('2 atenciones anteriores').waitFor();
  await chip(p, 'Canal', 'Correo').check(); await p.getByLabel('Vías de Admisión Especial', { exact: true }).check(); await chip(p, '¿Postula a admisión especial USM?', 'No').check(); await chip(p, '¿Se derivó el caso?', 'No').check();
  let cortes = 0; await p.route('**/rpc/guardar_atencion', async (r) => { if (r.request().method() === 'POST' && JSON.parse(r.request().postData()).p_confirmar_duplicado && !cortes++) { await r.fetch(); await r.abort(); } else await r.continue(); });
  await p.getByRole('button', { name: 'Guardar y nueva atención' }).click(); await p.getByRole('button', { name: 'Sí, guardar otra' }).click();
  await p.getByText('No hay conexión con el servidor').waitFor(); await p.unroute('**/rpc/guardar_atencion');
  fallas.length = 0;
  await p.getByRole('button', { name: 'Guardar y nueva atención' }).click(); await p.getByText('Ingresa el RUT para comenzar').waitFor(); await p.getByText('guardada como resuelta').waitFor();
  await buscador.fill(doc); await p.keyboard.press('Enter'); await p.getByText('3 atenciones anteriores').waitFor(); await p.getByRole('button', { name: 'Nueva atención', exact: true }).click(); paso('corte de red al guardar: reintenta sin duplicar');
}

await ir(p, 'Mis atenciones'); await p.getByRole('button', { name: /Abrir atención de Martina/ }).last().click();
await p.getByRole('button', { name: 'Editar' }).click(); await p.getByRole('checkbox', { name: 'Resultados, Listas de Espera y Matrícula' }).check(); await p.getByRole('button', { name: 'Guardar cambios' }).click(); await p.getByText('Cambios guardados').waitFor();
await foto(p, '07-mis-atenciones'); paso('promotor edita su atención del día'); await salir(p);

await primerIngreso(p, recep); await p.getByRole('heading', { name: 'Casos derivados a Asistente social' }).waitFor();
await p.getByLabel('Nombre o documento').fill(doc); await p.getByText('1 caso', { exact: true }).waitFor();
await p.getByRole('button', { name: /Abrir atención de Martina/ }).click(); await foto(p, '10-receptor'); await p.getByRole('button', { name: 'Marcar como resuelta' }).click();
await p.getByLabel('Cómo se resolvió').fill('Se contactó por correo'); await p.getByRole('button', { name: 'Marcar como resuelta' }).click(); await p.getByText('Caso marcado como resuelto').waitFor(); paso('receptor resuelve su caso'); await salir(p);

await entrar(p, real ? ADMIN : 'coordinacion', real ? CLAVE : 'demo'); await p.getByText('Ingresa el RUT').waitFor();
await ir(p, 'Todas las atenciones'); await p.getByLabel('Nombre o documento').fill(doc); await p.getByText(real ? '3 atenciones' : '2 atenciones', { exact: true }).waitFor(); await foto(p, '11-todas');
const baja = async (b) => { const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: b }).click()]); return d; };
const csv = readFileSync(await (await baja('Exportar a CSV')).path(), 'utf8');
assert.ok(csv.startsWith('\ufeff"Fecha y hora"')); assert.ok(csv.includes(`"'=2+2 Se explicó`)); assert.ok(csv.includes('"Ingeniería Civil Telemática (San Joaquín); Ingeniería Civil Plan Común (San Joaquín); Ingeniería Civil Informática (Casa Central Valparaíso)"'));
assert.equal(csv.split('\r\n').length, real ? 4 : 3);
const x = await baja('Exportar a Excel'); assert.match(x.suggestedFilename(), /^atenciones_.*\.xlsx$/); if (FOTOS) await x.saveAs(`${FOTOS}/exportado.xlsx`);
paso('exporta a CSV y Excel con filtros');
await p.getByRole('button', { name: /Abrir atención de Martina/ }).first().click(); await p.getByRole('button', { name: 'Anular' }).click();
await p.getByLabel('Motivo de la anulación').fill('Prueba'); await p.getByRole('button', { name: 'Anular atención' }).click(); await p.getByText('Atención anulada').waitFor();
await p.getByRole('button', { name: /Abrir atención de Martina/ }).last().click(); await p.getByRole('button', { name: 'Ver cambios' }).click(); await p.getByText('Resolvió un caso').waitFor(); await p.getByText('Editó una atención').first().waitFor(); await foto(p, '12-cambios'); await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); paso('anula con motivo y muestra el historial de cambios');
await ir(p, 'Casos pendientes'); await p.getByRole('heading', { name: 'Casos pendientes' }).waitFor(); await p.waitForTimeout(500); await foto(p, '13-pendientes');
await ir(p, 'Reportes'); await p.getByText('Temáticas más consultadas').waitFor(); await foto(p, '14-reportes', { fullPage: true });
const rep = await baja('Descargar reporte en Excel'); assert.match(rep.suggestedFilename(), /^reporte_.*\.xlsx$/); if (FOTOS) await rep.saveAs(`${FOTOS}/reporte.xlsx`); paso('descarga el reporte en Excel');
await ir(p, 'Administración'); await p.getByRole('button', { name: 'Ajustes' }).click(); await p.getByRole('button', { name: 'Guardar ajustes' }).click(); await p.getByText('Ajustes guardados').waitFor(); await p.getByRole('button', { name: 'Registro de cambios' }).click(); await p.getByText('Exportó datos').first().waitFor(); await foto(p, '15-registro');

// Baja de un usuario: pierde el acceso
await p.getByRole('button', { name: 'Usuarios' }).click(); await p.getByRole('row', { name: promo.u }).getByRole('button').click(); await p.getByLabel('Puede entrar al sistema').uncheck(); await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await p.getByText('Usuario guardado').waitFor();
await p.getByRole('row', { name: recep.u }).getByRole('button').click(); await p.getByRole('button', { name: 'Generar contraseña nueva' }).click(); await p.getByText('Contraseña lista').waitFor(); await p.getByRole('button', { name: 'Cerrar', exact: true }).click();
await salir(p); await entrar(p, promo.u, promo.c); await p.getByText('Tu usuario no tiene acceso').waitFor();
await p.getByLabel('Usuario').fill(recep.u); await p.getByLabel('Contraseña').fill(recep.c); await p.getByRole('button', { name: 'Entrar' }).click(); await p.getByText('Usuario o contraseña incorrectos.').waitFor(); paso('baja de usuario y cambio de contraseña');

// Tablet y teléfono: sin desborde horizontal
for (const [n, t] of [['tablet', { width: 820, height: 1180 }], ['telefono', { width: 390, height: 844 }]]) {
  await p.setViewportSize(t); await entrar(p, real ? ADMIN : 'coordinacion', real ? CLAVE : 'demo'); await p.getByText('Ingresa el RUT').waitFor();
  await buscador.fill(rut(real ? semilla : 1000001)); await p.keyboard.press('Enter'); await p.getByRole('group', { name: 'Canal' }).waitFor(); await foto(p, `16-${n}`, { fullPage: true });
  for (const s of ['', 'Todas las atenciones', 'Reportes', 'Administración']) { if (s) await ir(p, s); await p.waitForTimeout(400); const d = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(d <= 0, `${n} ${s}: se desborda ${d}px`); }
  await salir(p);
}
paso('tablet y teléfono sin desborde');
assert.deepEqual(fallas, []); paso('sin errores en la consola');
await nav.close();
