# Centro de Atención Admisión USM

Registro de atenciones a postulantes: ficha por RUT, temáticas, carreras, admisión especial, derivaciones, reportes y exportación. Tercer software para Admisión, con el mismo stack del tótem (React + Vite + Supabase + Vercel).

> **Esta es la rama `demo`.** Corre sin servidor, con datos inventados que se borran al recargar: `npm install` y `npm run dev`. Usuarios de prueba, todos con contraseña `demo`: `coordinacion`, `promotor`, `promotor2`, `asistente`, `admision` y `debaja` (sin acceso, para ver el bloqueo). La versión final está en `main`.

## Ramas y despliegue automático

| Rama | Qué es | Dónde se publica |
|---|---|---|
| `main` | Versión final | Vercel (la página) y Supabase (las tablas), con cada push |
| `demo` | La misma app con datos inventados, sin servidor | GitHub Pages: https://craulii.github.io/atencion-usm-admision/ |

El estado de cada despliegue se ve junto al commit en GitHub.

Para llevar cambios de `main` a la demo: `git checkout demo && git merge main && git push`.

## Cómo está conectado

1. **Supabase**, Project Settings > Integrations: GitHub conectado a este repositorio, carpeta `.`, rama de producción `main`, con *Deploy to production* activo. Aplica los archivos nuevos de `supabase/migrations/`.
2. **Vercel**: proyecto importado desde este repositorio. Las llaves las entrega Supabase (Integrations > Vercel); no se copian a mano ni van en el repositorio.
3. En **Authentication**, los registros públicos están desactivados. En *Rate Limits*, el límite de inicios de sesión por IP debe ser holgado (100): todo el Centro sale a internet por la misma IP.
4. Los usuarios se crean en Administración > Usuarios, y los destinos que son personas en Administración > Listas. No guardes nombres ni contraseñas en este repositorio: es público.

Usa un plan de Supabase con respaldo diario (Pro) cuando haya datos reales. El gratuito no lo incluye y pausa el proyecto si pasa una semana sin uso.

## Trabajar en local

Copia `.env.example` a `.env.local` con las llaves de una base **de pruebas** y corre `npm install` y `npm run dev`. `npm run crear-admin -- usuario "Nombre Apellido"` crea la primera cuenta de Coordinación en esa base.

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
- **Usuarios**: crear uno o pegar una lista (nombre; usuario; rol), dar de baja, cambiar rol y generar contraseña nueva. Cada cuenta parte con una contraseña única que hay que cambiar en el primer ingreso.
- **Ajustes**: minutos del aviso de duplicado, cierre por inactividad, máximo de carreras y aviso de privacidad.
- **Registro de cambios**: últimas 200 acciones. El detalle de una atención muestra su historial completo.

## Dónde está cada cosa

```
supabase/migrations/      tablas, permisos, reglas de negocio y listas iniciales (lo importante vive aquí)
api/usuarios.js           crear cuentas y cambiar contraseñas (función de Vercel)
src/pantallas/            una por pantalla; Listado sirve para mías, todas y pendientes
src/componentes/          formulario, detalle y piezas comunes
src/lib/conexion.js       llamadas a Supabase
```

Las tablas están cerradas: el navegador solo puede llamar a las funciones de la sección "API" del esquema, que revisan el rol en cada llamada. Para cambiar una regla, agrega un archivo en `supabase/migrations/` con `create or replace function`, corre `npm test` y haz push.

## Pruebas

- `npm test`: reglas de negocio y permisos sobre un Postgres en memoria.
- `npm run e2e`: recorrido con navegador contra una base de pruebas (requiere Chrome).

## Pendiente de Admisión

| Pregunta abierta | Cómo quedó mientras tanto |
|---|---|
| Canales | Los cinco de la especificación |
| Vías de admisión especial | Las 16 publicadas en usm.cl. Confirmar vigencia 2027 |
| Oferta de carreras | 46 de la tabla DEMRE 2027 de usm.cl y 31 técnicas de ingreso directo. No están las vespertinas |
| Apoderados: qué RUT se registra | El del postulante. La ficha lo recuerda |
| Máximo de carreras | Sin máximo, se cambia en Ajustes |
| Cuenta Microsoft USM | No incluida: usuario y contraseña. Supabase lo permite si TI entrega las credenciales |
| Conexión con CRM | No incluida |
| Tiempo de conservación de los datos | Sin definir. No hay borrado automático |

