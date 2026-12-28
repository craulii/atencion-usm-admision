# Centro de Atención Admisión USM

Registro de atenciones a postulantes: ficha por RUT, temáticas, carreras, admisión especial, derivaciones, reportes y exportación. Tercer software para Admisión, con el mismo stack del tótem (React + Vite + Supabase + Vercel).

## Probarlo sin configurar nada

```
npm install
npm run demo
```

Usa datos inventados que se borran al recargar. Usuarios de prueba, todos con contraseña `demo`: `coordinacion`, `promotor`, `promotor2`, `finanzas`, `bienestar` y `debaja` (sin acceso, para ver el bloqueo). Están fijos en `src/lib/driver-demo.js` y no existen en producción. La demo corre el mismo SQL de producción dentro del navegador.

Cada push a `main` publica esta misma demo en GitHub Pages: https://craulii.github.io/atencion-usm-admision/. Pages solo sirve para mostrarla; el sistema real va en Vercel.

## Dejarlo en producción

1. **Supabase**: crea un proyecto nuevo, separado del tótem. En SQL Editor corre `supabase/01_esquema.sql` y luego `supabase/02_catalogos.sql`.
2. En **Authentication**, desactiva los registros públicos (*Allow new users to sign up*). En *Rate Limits*, sube el límite de inicios de sesión por IP (100 basta): todo el Centro sale a internet por la misma IP.
3. Copia `.env.example` a `.env.local` y llena los tres valores (Project Settings > API).
4. Crea la primera cuenta de Coordinación. Muestra la contraseña una sola vez:
   ```
   npm run crear-admin -- usuario "Nombre Apellido"
   ```
5. **Vercel**: importa el repositorio y agrega las mismas tres variables. `SUPABASE_SERVICE_ROLE_KEY` es secreta: nunca le pongas el prefijo `VITE_`.
6. Entra con esa cuenta. El resto de los usuarios se crea en Administración > Usuarios.

Usa un plan de Supabase con respaldo diario (Pro). El gratuito no lo incluye y pausa el proyecto si pasa una semana sin uso.

## Quién puede qué

| | Promotor/a | Coordinación | Receptor |
|---|---|---|---|
| Buscar por RUT, registrar, ver historial de la persona | sí | sí | no |
| Editar atenciones | propias, mismo día | todas | no |
| Anular con motivo | no | sí | no |
| Marcar casos como resueltos | no | sí | los de su unidad |
| Ver todas, reportes, exportar, administrar | no | sí | no |

## Mantención (sin tocar código)

Todo esto lo hace Coordinación en **Administración**:

- **Listas**: agregar, editar, ordenar, desactivar o pegar una lista completa desde Excel. Lo desactivado se sigue viendo en las atenciones antiguas.
- **Usuarios**: crear, dar de baja, cambiar rol y generar contraseña nueva.
- **Ajustes**: minutos del aviso de duplicado, cierre por inactividad, máximo de carreras y aviso de privacidad.
- **Registro de cambios**: últimas 200 acciones. El detalle de una atención muestra su historial completo.

## Dónde está cada cosa

```
supabase/01_esquema.sql   tablas, permisos y reglas de negocio (lo importante vive aquí)
supabase/02_catalogos.sql listas iniciales
api/usuarios.js           crear cuentas y cambiar contraseñas (función de Vercel)
src/pantallas/            una por pantalla; Listado sirve para mías, todas y pendientes
src/componentes/          formulario, detalle y piezas comunes
src/lib/driver-*.js       conexión real y conexión de la demo
```

Las tablas están cerradas: el navegador solo puede llamar a las funciones de la sección "API" del esquema, que revisan el rol en cada llamada. Para cambiar una regla, edita la función, corre `npm test` y pega la versión nueva en el SQL Editor con `create or replace function`.

## Pruebas

- `npm test`: reglas de negocio y permisos sobre un Postgres en memoria.
- `npm run e2e`: recorrido con navegador. Requiere Chrome y `npm run demo` corriendo.

## Pendiente de Admisión

| Pregunta abierta | Cómo quedó mientras tanto |
|---|---|
| Lista de temáticas | 20 provisorias, inventadas para partir. Reemplazar en Listas |
| Destinos de derivación y correos | Finanzas, Bienestar y Coordinación de Admisión, sin correo |
| Canales | Los cinco de la especificación |
| Vías de admisión especial | Las 16 publicadas en usm.cl. Confirmar vigencia 2027 |
| Oferta de carreras | 46 de la tabla DEMRE 2027 de usm.cl y 31 técnicas de ingreso directo. No están las vespertinas |
| Apoderados: qué RUT se registra | El del postulante. La ficha lo recuerda |
| Máximo de carreras | Sin máximo, se cambia en Ajustes |
| Cuenta Microsoft USM | No incluida: usuario y contraseña. Supabase lo permite si TI entrega las credenciales |
| Conexión con CRM | No incluida |
| Tiempo de conservación de los datos | Sin definir. No hay borrado automático |

Antes de abrir: validar aviso de privacidad, conservación de datos y alojamiento con el área legal y TI de la USM.
