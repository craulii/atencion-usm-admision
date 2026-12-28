import test from 'node:test';
import assert from 'node:assert/strict';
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
