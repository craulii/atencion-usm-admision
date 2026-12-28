import test from 'node:test';
import assert from 'node:assert/strict';
import { leerEquipo } from '../src/lib/usuario.js';
import { normalizarRut, mostrarDocumento, ordenarTelefono, correoValido } from '../src/lib/documento.js';

test('RUT: normaliza y valida módulo 11', () => {
  assert.equal(normalizarRut('12.345.678-5'), '12345678-5');
  assert.equal(normalizarRut('123456785'), '12345678-5');
  assert.equal(normalizarRut('1000005-k'), '1000005-K');
  assert.equal(normalizarRut('12345678-9'), null);
  assert.equal(normalizarRut('hola'), null);
  assert.equal(mostrarDocumento('RUT', '12345678-5'), '12.345.678-5');
});
test('teléfono y correo', () => {
  assert.equal(ordenarTelefono('912345678'), '+56 9 1234 5678');
  assert.equal(ordenarTelefono('+56 9 1234 5678'), '+56 9 1234 5678');
  assert.equal(ordenarTelefono('32 2654000'), '32 2654000');
  assert.ok(correoValido('a@b.cl')); assert.ok(!correoValido('a@b'));
});
test('propone usuarios sin repetir', () => {
  const u = (t, ya = []) => leerEquipo(t, ya).map((x) => x.usuario + (x.error && '!'));
  assert.deepEqual(u('Ana Pérez Soto\nAna Pérez Díaz\nJuan Ignacio Núñez Rojas\nLuz De la Cruz Vera\nEva Luz San Martin Paz\n\nLeo Díaz'),
    ['ana.perez', 'ana.perez2', 'juan.nunez', 'luz.delacruz', 'eva.sanmartin', 'leo.diaz']);
  assert.deepEqual(u('Ana Pérez Soto; anita\nOtra Persona; anita\nX Y; ñ', ['ana.perez']), ['anita', 'anita!', 'ñ!']);
});
test('roles al crear varias cuentas', () => {
  const u = leerEquipo('Eva Soto; eva; Coordinación\nLía Paz; lia; receptor\nLeo Vera; leo; receptor\nIan Mora; ian; jefe', [], [{ id: 7, nombre: 'Lia Paz' }]);
  assert.deepEqual(u.map((x) => [x.rol, x.destino_id, x.error]), [['coordinacion', null, ''], ['receptor', 7, ''], ['receptor', null, 'No hay un destino con ese nombre'], [undefined, null, 'Rol no válido']]);
});
