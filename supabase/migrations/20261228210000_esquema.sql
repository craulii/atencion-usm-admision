-- Centro de Atención Admisión USM: esquema completo.
-- Supabase aplica los archivos de esta carpeta, en orden, con cada push a main.
-- No edites uno ya aplicado: crea otro archivo con fecha posterior.
--
-- Idea general: las tablas quedan cerradas (RLS sin políticas) y el navegador
-- solo puede llamar a las funciones de la sección "API". Ahí viven los permisos
-- por rol y las reglas de negocio, así que no se pueden saltar desde el cliente.

create schema if not exists interno;

-- TABLAS ---------------------------------------------------------------------

create table public.perfiles (
  id         uuid primary key references auth.users(id),
  usuario    text not null unique,
  nombre     text not null,
  rol        text not null check (rol in ('promotor', 'coordinacion', 'receptor')),
  destino_id bigint,                       -- solo receptores: unidad a la que pertenecen
  activo     boolean not null default true,
  creado_en  timestamptz not null default now()
);

-- Todas las listas administrables viven en una sola tabla, separadas por tipo.
create table public.catalogo (
  id      bigint generated always as identity primary key,
  tipo    text not null check (tipo in ('canal', 'tematica', 'carrera', 'via', 'destino')),
  nombre  text not null check (length(trim(nombre)) > 0),
  detalle text not null default '',        -- carrera: campus o sede. destino: correo
  orden   integer not null default 0,
  activo  boolean not null default true,
  unique (tipo, nombre, detalle)
);

alter table public.perfiles
  add constraint perfiles_destino_fk foreign key (destino_id) references public.catalogo(id),
  add constraint perfiles_receptor_con_destino check (rol <> 'receptor' or destino_id is not null);

create table public.personas (
  id               uuid primary key default gen_random_uuid(),
  tipo_documento   text not null check (tipo_documento in ('RUT', 'OTRO')),
  documento        text not null,
  nombres          text not null check (length(trim(nombres)) > 0),
  apellidos        text not null check (length(trim(apellidos)) > 0),
  correo           text,
  telefono         text,
  tipo_consultante text not null check (tipo_consultante in ('Postulante', 'Apoderado/a', 'Profesor/a u orientador/a', 'Otro')),
  version          integer not null default 1,
  creado_por       uuid references public.perfiles(id),
  creado_en        timestamptz not null default now(),
  unique (tipo_documento, documento)
);

create table public.atenciones (
  id                 uuid primary key,     -- lo genera el navegador: reintentar no duplica
  persona_id         uuid not null references public.personas(id),
  promotor_id        uuid not null references public.perfiles(id),
  canal_id           bigint not null references public.catalogo(id),
  admision_especial  text not null check (admision_especial in ('Sí', 'No', 'No sabe')),
  comentarios        text not null default '' check (length(comentarios) <= 2000),
  derivada           boolean not null,
  destino_id         bigint references public.catalogo(id),
  motivo_derivacion  text not null default '' check (length(motivo_derivacion) <= 200),
  estado             text not null check (estado in ('Resuelta', 'Derivada', 'Requiere seguimiento')),
  nota_resolucion    text,
  resuelta_en        timestamptz,
  resuelta_por       uuid references public.perfiles(id),
  anulada            boolean not null default false,
  motivo_anulacion   text,
  version            integer not null default 1,
  creado_en          timestamptz not null default now(),
  check (derivada = (destino_id is not null)),
  check (not anulada or length(trim(motivo_anulacion)) > 0)
);
create index on public.atenciones (persona_id, creado_en desc);
create index on public.atenciones (promotor_id, creado_en desc);
create index on public.atenciones (creado_en desc);

create table public.atencion_tematicas (
  atencion_id uuid references public.atenciones(id),
  catalogo_id bigint references public.catalogo(id),
  primary key (atencion_id, catalogo_id)
);
create table public.atencion_vias (
  atencion_id uuid references public.atenciones(id),
  catalogo_id bigint references public.catalogo(id),
  primary key (atencion_id, catalogo_id)
);
create table public.atencion_carreras (
  atencion_id uuid references public.atenciones(id),
  catalogo_id bigint references public.catalogo(id),
  preferencia integer not null,
  primary key (atencion_id, catalogo_id)
);

create table public.configuracion (
  clave text primary key,
  valor text not null
);
insert into public.configuracion values
  ('minutos_duplicado', '10'),
  ('minutos_inactividad', '30'),
  ('max_carreras', '0'),
  ('aviso_privacidad', 'Informa a la persona: sus datos se usan solo para atender su consulta de Admisión USM y hacer seguimiento del caso.');

create table public.auditoria (
  id          bigint generated always as identity primary key,
  usuario_id  uuid,
  accion      text not null,
  registro    text,
  detalle     jsonb not null default '{}',
  creado_en   timestamptz not null default now()
);
create index on public.auditoria (registro);

-- TODO CERRADO ---------------------------------------------------------------

alter table public.perfiles           enable row level security;
alter table public.catalogo           enable row level security;
alter table public.personas           enable row level security;
alter table public.atenciones         enable row level security;
alter table public.atencion_tematicas enable row level security;
alter table public.atencion_vias      enable row level security;
alter table public.atencion_carreras  enable row level security;
alter table public.configuracion      enable row level security;
alter table public.auditoria          enable row level security;

revoke all on public.perfiles, public.catalogo, public.personas, public.atenciones,
  public.atencion_tematicas, public.atencion_vias, public.atencion_carreras,
  public.configuracion, public.auditoria from anon, authenticated;
-- Solo para scripts/crear-admin.mjs, que crea la primera cuenta.
grant select, insert on public.perfiles to service_role;

-- AYUDANTES INTERNOS (no se exponen) -------------------------------------------

-- Rol del usuario conectado. Corta la llamada si no tiene acceso o está de baja.
create function interno.exigir(variadic p_roles text[]) returns public.perfiles
language plpgsql stable security definer set search_path = '' as $$
declare v public.perfiles;
begin
  select * into v from public.perfiles where id = auth.uid() and activo;
  if v.id is null then
    raise exception 'Tu usuario no tiene acceso. Habla con Coordinación.' using errcode = '42501';
  end if;
  if not (v.rol = any (p_roles)) then
    raise exception 'Tu rol no permite hacer esto.' using errcode = '42501';
  end if;
  return v;
end $$;

create function interno.auditar(p_accion text, p_registro text, p_detalle jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.auditoria (usuario_id, accion, registro, detalle)
  values (auth.uid(), p_accion, p_registro, coalesce(p_detalle, '{}'));
$$;

create function interno.dia(p timestamptz) returns date
language sql stable set search_path = '' as $$ select (p at time zone 'America/Santiago')::date $$;

create function interno.config_num(p_clave text) returns integer
language sql stable security definer set search_path = '' as $$
  select valor::integer from public.configuracion where clave = p_clave
$$;

-- RUT -> 12345678-9, o error si el dígito verificador no calza (módulo 11).
create function interno.normalizar_documento(p_tipo text, p_doc text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  c text; cuerpo text; suma integer := 0; mult integer := 2; i integer; r integer;
begin
  if p_tipo = 'OTRO' then
    c := upper(regexp_replace(coalesce(p_doc, ''), '\s', '', 'g'));
    if length(c) < 3 or length(c) > 30 then
      raise exception 'El número de documento debe tener entre 3 y 30 caracteres.';
    end if;
    return c;
  end if;
  c := upper(regexp_replace(coalesce(p_doc, ''), '[\s.\-]', '', 'g'));
  if c !~ '^[0-9]{6,8}[0-9K]$' then
    raise exception 'El RUT no es válido. Revisa los números y el dígito verificador.';
  end if;
  cuerpo := ltrim(left(c, -1), '0');
  for i in reverse length(cuerpo)..1 loop
    suma := suma + substr(cuerpo, i, 1)::integer * mult;
    mult := case when mult = 7 then 2 else mult + 1 end;
  end loop;
  r := 11 - suma % 11;
  if right(c, 1) <> (case r when 11 then '0' when 10 then 'K' else r::text end) then
    raise exception 'El RUT no es válido. Revisa los números y el dígito verificador.';
  end if;
  return cuerpo || '-' || right(c, 1);
end $$;

-- jsonb ["1","2"] o [1,2] -> bigint[], sin repetidos y respetando el orden.
create function interno.ids(p jsonb) returns bigint[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(v order by o), '{}') from (
    select e.v::bigint as v, min(e.o) as o
    from jsonb_array_elements_text(coalesce(nullif(p, 'null'), '[]')) with ordinality as e(v, o)
    group by e.v::bigint
  ) t
$$;

-- Exige que cada id sea del tipo correcto y esté activo. Al editar se aceptan
-- los valores desactivados que la atención ya tenía (p_previos).
create function interno.exigir_catalogo(p_tipo text, p_ids bigint[], p_previos bigint[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from unnest(p_ids) x
    left join public.catalogo c on c.id = x and c.tipo = p_tipo
    where c.id is null or not (c.activo or x = any (p_previos))
  ) then
    raise exception 'Hay una opción de la lista (%) que ya no está disponible. Actualiza la página.', p_tipo;
  end if;
end $$;

-- Una atención completa como json, tal como la usa la pantalla y la exportación.
create function interno.atencion_json(a public.atenciones) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'creado_en', a.creado_en, 'version', a.version,
    'promotor_id', a.promotor_id, 'promotor', (select nombre from public.perfiles where id = a.promotor_id),
    'canal_id', a.canal_id, 'canal', (select nombre from public.catalogo where id = a.canal_id),
    'admision_especial', a.admision_especial, 'comentarios', a.comentarios,
    'derivada', a.derivada, 'destino_id', a.destino_id,
    'destino', (select nombre from public.catalogo where id = a.destino_id),
    'motivo_derivacion', a.motivo_derivacion, 'estado', a.estado,
    'nota_resolucion', a.nota_resolucion, 'resuelta_en', a.resuelta_en,
    'resuelta_por', (select nombre from public.perfiles where id = a.resuelta_por),
    'anulada', a.anulada, 'motivo_anulacion', a.motivo_anulacion,
    'dias', interno.dia(now()) - interno.dia(a.creado_en),
    'es_de_hoy', interno.dia(now()) = interno.dia(a.creado_en),
    'tematicas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) order by c.orden, c.nombre)
      from public.atencion_tematicas t join public.catalogo c on c.id = t.catalogo_id where t.atencion_id = a.id), '[]'),
    'vias', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) order by c.orden, c.nombre)
      from public.atencion_vias t join public.catalogo c on c.id = t.catalogo_id where t.atencion_id = a.id), '[]'),
    'carreras', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'detalle', c.detalle) order by t.preferencia)
      from public.atencion_carreras t join public.catalogo c on c.id = t.catalogo_id where t.atencion_id = a.id), '[]'),
    'persona', (select to_jsonb(p) - 'creado_por' from public.personas p where p.id = a.persona_id)
  )
$$;

-- Atenciones que calzan con los filtros Y que el usuario puede ver según su rol.
create function interno.filtrar(p_yo public.perfiles, f jsonb) returns setof public.atenciones
language sql stable security definer set search_path = '' as $$
  select a.* from public.atenciones a
  join public.personas p on p.id = a.persona_id
  where (case p_yo.rol
           when 'coordinacion' then true
           when 'promotor' then a.promotor_id = p_yo.id
           else a.derivada and a.destino_id = p_yo.destino_id and not a.anulada
         end)
    and (f->>'desde' is null or interno.dia(a.creado_en) >= (f->>'desde')::date)
    and (f->>'hasta' is null or interno.dia(a.creado_en) <= (f->>'hasta')::date)
    and (f->>'promotor_id' is null or a.promotor_id = (f->>'promotor_id')::uuid)
    and (f->>'destino_id' is null or a.destino_id = (f->>'destino_id')::bigint)
    and (f->>'admision_especial' is null or a.admision_especial = f->>'admision_especial')
    and (f->>'tematica_id' is null or exists (select 1 from public.atencion_tematicas t
          where t.atencion_id = a.id and t.catalogo_id = (f->>'tematica_id')::bigint))
    and (f->>'carrera_id' is null or exists (select 1 from public.atencion_carreras t
          where t.atencion_id = a.id and t.catalogo_id = (f->>'carrera_id')::bigint))
    and (case coalesce(f->>'estado', '')
           when '' then not a.anulada
           when 'Pendientes' then not a.anulada and a.estado <> 'Resuelta'
           when 'Anulada' then a.anulada
           when 'Todas' then true
           else not a.anulada and a.estado = f->>'estado'
         end)
    and (coalesce(f->>'texto', '') = ''
         or strpos(lower(p.nombres || ' ' || p.apellidos), lower(f->>'texto')) > 0
         or strpos(p.documento, upper(replace(f->>'texto', '.', ''))) > 0)
$$;

-- Crea o actualiza la ficha. Devuelve el id de la persona.
create function interno.guardar_persona(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_antes public.personas; v_despues public.personas;
  v_correo text := lower(nullif(trim(p->>'correo'), ''));
  v_fono text := nullif(trim(p->>'telefono'), '');
begin
  if coalesce(trim(p->>'nombres'), '') = '' or coalesce(trim(p->>'apellidos'), '') = '' then
    raise exception 'Faltan los nombres o los apellidos.';
  end if;
  if coalesce(p->>'tipo_consultante', '') = '' then raise exception 'Falta el tipo de consultante.'; end if;
  if v_correo is not null and v_correo !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'El correo no tiene un formato válido.';
  end if;

  if v_id is null then
    begin
      insert into public.personas (tipo_documento, documento, nombres, apellidos, correo, telefono, tipo_consultante, creado_por)
      values (p->>'tipo_documento', interno.normalizar_documento(p->>'tipo_documento', p->>'documento'),
              trim(p->>'nombres'), trim(p->>'apellidos'), v_correo, v_fono, p->>'tipo_consultante', auth.uid())
      returning * into v_despues;
    exception when unique_violation then
      raise exception 'Otra persona del equipo acaba de crear esta ficha.' using errcode = 'P0409', hint = 'recargar_persona';
    end;
    perform interno.auditar('persona_creada', v_despues.id::text, jsonb_build_object('documento', v_despues.documento));
    return v_despues.id;
  end if;

  select * into v_antes from public.personas where id = v_id for update;
  if v_antes.id is null then raise exception 'La ficha no existe.'; end if;
  if (v_antes.nombres, v_antes.apellidos, v_antes.correo, v_antes.telefono, v_antes.tipo_consultante)
     is not distinct from
     (trim(p->>'nombres'), trim(p->>'apellidos'), v_correo, v_fono, p->>'tipo_consultante') then
    return v_id;
  end if;
  if v_antes.version <> (p->>'version')::integer then
    raise exception 'Otra persona del equipo cambió esta ficha mientras la tenías abierta.'
      using errcode = 'P0409', hint = 'recargar_persona';
  end if;
  update public.personas set nombres = trim(p->>'nombres'), apellidos = trim(p->>'apellidos'),
    correo = v_correo, telefono = v_fono, tipo_consultante = p->>'tipo_consultante', version = version + 1
    where id = v_id returning * into v_despues;
  perform interno.auditar('persona_editada', v_id::text,
    jsonb_build_object('antes', to_jsonb(v_antes) - 'creado_por', 'despues', to_jsonb(v_despues) - 'creado_por'));
  return v_id;
end $$;

-- API: lo único que puede llamar el navegador ------------------------------------

-- Datos de la sesión: quién soy, listas y configuración.
create function public.sesion() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare yo public.perfiles := interno.exigir('promotor', 'coordinacion', 'receptor');
begin
  return jsonb_build_object(
    'usuario', to_jsonb(yo) || jsonb_build_object('destino', (select nombre from public.catalogo where id = yo.destino_id)),
    'catalogo', (select coalesce(jsonb_agg(to_jsonb(c) order by c.tipo, c.orden, c.nombre, c.detalle), '[]') from public.catalogo c),
    'config', (select jsonb_object_agg(clave, valor) from public.configuracion));
end $$;

create function public.buscar_persona(p_tipo text, p_documento text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  yo public.perfiles := interno.exigir('promotor', 'coordinacion');
  v_doc text := interno.normalizar_documento(p_tipo, p_documento);
  v public.personas;
begin
  select * into v from public.personas where tipo_documento = p_tipo and documento = v_doc;
  return jsonb_build_object(
    'documento', v_doc,
    'persona', case when v.id is null then null else to_jsonb(v) - 'creado_por' end,
    'atenciones', (select coalesce(jsonb_agg(interno.atencion_json(a) - 'persona' order by a.creado_en desc), '[]')
                   from public.atenciones a where a.persona_id = v.id and not a.anulada));
end $$;

-- Actualiza los datos de contacto sin registrar una atención.
create function public.guardar_persona(p_persona jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir('promotor', 'coordinacion');
  if nullif(p_persona->>'id', '') is null then raise exception 'La ficha se crea al guardar la atención.'; end if;
  return interno.guardar_persona(p_persona);
end $$;

-- Registra o edita una atención (y la ficha) en una sola transacción.
create function public.guardar_atencion(p_persona jsonb, p_atencion jsonb, p_editar boolean default false, p_confirmar_duplicado boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo public.perfiles := interno.exigir('promotor', 'coordinacion');
  v_id uuid := (p_atencion->>'id')::uuid;
  v_antes public.atenciones; v_previa public.atenciones; v public.atenciones;
  v_json_antes jsonb;
  v_persona uuid;
  v_tem bigint[] := interno.ids(p_atencion->'tematicas');
  v_car bigint[] := interno.ids(p_atencion->'carreras');
  v_vias bigint[] := interno.ids(p_atencion->'vias');
  v_canal bigint := nullif(p_atencion->>'canal_id', '')::bigint;
  v_destino bigint := nullif(p_atencion->>'destino_id', '')::bigint;
  v_esp text := p_atencion->>'admision_especial';
  v_der boolean := (p_atencion->>'derivada')::boolean;
  v_estado text;
  v_max integer := interno.config_num('max_carreras');
begin
  select * into v_antes from public.atenciones where id = v_id for update;

  if p_editar then
    if v_antes.id is null then raise exception 'La atención no existe.'; end if;
    if v_antes.anulada then raise exception 'La atención está anulada y no se puede editar.'; end if;
    if yo.rol = 'promotor' and (v_antes.promotor_id <> yo.id or interno.dia(v_antes.creado_en) <> interno.dia(now())) then
      raise exception 'Solo puedes editar tus atenciones del mismo día.' using errcode = '42501';
    end if;
    if v_antes.version <> (p_atencion->>'version')::integer then
      raise exception 'Alguien más cambió esta atención mientras la editabas. Ciérrala y vuelve a abrirla.' using errcode = 'P0409';
    end if;
    v_json_antes := interno.atencion_json(v_antes) - 'persona';
  elsif v_antes.id is not null then
    -- Reintento de un guardado que sí había llegado (se cortó la red a la vuelta).
    if v_antes.promotor_id <> yo.id then raise exception 'Identificador de atención en uso.'; end if;
    return jsonb_build_object('id', v_antes.id, 'estado', v_antes.estado);
  end if;

  if v_canal is null then raise exception 'Falta indicar el canal.'; end if;
  if cardinality(v_tem) = 0 then raise exception 'Marca al menos una temática.'; end if;
  if v_esp is null then raise exception 'Falta indicar si postula a admisión especial.'; end if;
  if v_esp = 'Sí' and cardinality(v_vias) = 0 then raise exception 'Elige al menos una vía de admisión especial.'; end if;
  if v_esp <> 'Sí' then v_vias := '{}'; end if;
  if v_der is null then raise exception 'Falta indicar si el caso se derivó.'; end if;
  if v_der and v_destino is null then raise exception 'Indica a quién se derivó el caso.'; end if;
  if not v_der then v_destino := null; end if;
  if v_max > 0 and cardinality(v_car) > v_max then raise exception 'El máximo es de % carreras de interés.', v_max; end if;

  perform interno.exigir_catalogo('canal', array[v_canal], array[v_antes.canal_id]);
  perform interno.exigir_catalogo('destino', array_remove(array[v_destino], null), array[v_antes.destino_id]);
  perform interno.exigir_catalogo('tematica', v_tem, array(select catalogo_id from public.atencion_tematicas where atencion_id = v_id));
  perform interno.exigir_catalogo('via', v_vias, array(select catalogo_id from public.atencion_vias where atencion_id = v_id));
  perform interno.exigir_catalogo('carrera', v_car, array(select catalogo_id from public.atencion_carreras where atencion_id = v_id));

  if v_der then
    -- Si el caso ya lo cerró su destino, corregir otro dato no lo reabre.
    v_estado := case when v_antes.derivada and v_antes.destino_id = v_destino then v_antes.estado else 'Derivada' end;
  else
    v_estado := coalesce(nullif(p_atencion->>'estado', 'Derivada'), 'Resuelta');
  end if;

  if p_editar then
    v_persona := v_antes.persona_id;
    update public.atenciones set canal_id = v_canal, admision_especial = v_esp,
      comentarios = trim(coalesce(p_atencion->>'comentarios', '')), derivada = v_der, destino_id = v_destino,
      motivo_derivacion = case when v_der then trim(coalesce(p_atencion->>'motivo_derivacion', '')) else '' end,
      estado = v_estado,
      nota_resolucion = case when v_estado = 'Resuelta' then nota_resolucion end,
      resuelta_en = case when v_estado = 'Resuelta' then resuelta_en end,
      resuelta_por = case when v_estado = 'Resuelta' then resuelta_por end,
      version = version + 1
      where id = v_id returning * into v;
    delete from public.atencion_tematicas where atencion_id = v_id;
    delete from public.atencion_vias where atencion_id = v_id;
    delete from public.atencion_carreras where atencion_id = v_id;
  else
    v_persona := interno.guardar_persona(p_persona);
    -- Bloquea la ficha un instante: dos guardados simultáneos sí se ven entre ellos.
    perform 1 from public.personas where id = v_persona for update;
    if not p_confirmar_duplicado then
      select * into v_previa from public.atenciones
        where persona_id = v_persona and not anulada
          and creado_en > now() - make_interval(mins => interno.config_num('minutos_duplicado'))
        order by creado_en desc limit 1;
      if v_previa.id is not null then
        return jsonb_build_object('duplicada', true,
          'minutos', floor(extract(epoch from now() - v_previa.creado_en) / 60),
          'promotor', (select nombre from public.perfiles where id = v_previa.promotor_id));
      end if;
    end if;
    insert into public.atenciones (id, persona_id, promotor_id, canal_id, admision_especial, comentarios,
      derivada, destino_id, motivo_derivacion, estado)
    values (v_id, v_persona, yo.id, v_canal, v_esp, trim(coalesce(p_atencion->>'comentarios', '')),
      v_der, v_destino, case when v_der then trim(coalesce(p_atencion->>'motivo_derivacion', '')) else '' end, v_estado)
    returning * into v;
  end if;

  insert into public.atencion_tematicas select v_id, unnest(v_tem);
  insert into public.atencion_vias select v_id, unnest(v_vias);
  insert into public.atencion_carreras select v_id, x, o from unnest(v_car) with ordinality as t(x, o);

  if p_editar then
    perform interno.auditar('atencion_editada', v_id::text,
      jsonb_build_object('antes', v_json_antes, 'despues', interno.atencion_json(v) - 'persona'));
  else
    perform interno.auditar('atencion_creada', v_id::text);
  end if;
  return jsonb_build_object('id', v_id, 'estado', v.estado);
end $$;

create function public.listar_atenciones(p_filtros jsonb default '{}', p_pagina integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare yo public.perfiles := interno.exigir('promotor', 'coordinacion', 'receptor');
begin
  return jsonb_build_object(
    'total', (select count(*) from interno.filtrar(yo, p_filtros)),
    'filas', (select coalesce(jsonb_agg(interno.atencion_json(t::public.atenciones) order by
                case when p_filtros->>'orden' = 'antiguas' then t.creado_en end asc, t.creado_en desc), '[]')
              from (select * from interno.filtrar(yo, p_filtros) x order by
                case when p_filtros->>'orden' = 'antiguas' then x.creado_en end asc, x.creado_en desc
                limit 50 offset greatest(p_pagina, 0) * 50) t));
end $$;

create function public.exportar_atenciones(p_filtros jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := interno.exigir('coordinacion'); v jsonb;
begin
  select coalesce(jsonb_agg(interno.atencion_json(a) order by a.creado_en), '[]') into v from interno.filtrar(yo, p_filtros) a;
  perform interno.auditar('exportacion', null, jsonb_build_object('filtros', p_filtros, 'filas', jsonb_array_length(v)));
  return v;
end $$;

create function public.anular_atencion(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir('coordinacion');
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la anulación.'; end if;
  update public.atenciones set anulada = true, motivo_anulacion = trim(p_motivo), version = version + 1
    where id = p_id and not anulada;
  if not found then raise exception 'La atención no existe o ya estaba anulada.'; end if;
  perform interno.auditar('atencion_anulada', p_id::text, jsonb_build_object('motivo', trim(p_motivo)));
end $$;

-- Cierra un caso derivado o en seguimiento. El receptor solo los de su unidad.
create function public.resolver_caso(p_id uuid, p_nota text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare yo public.perfiles := interno.exigir('coordinacion', 'receptor');
begin
  update public.atenciones set estado = 'Resuelta', nota_resolucion = nullif(trim(p_nota), ''),
    resuelta_en = now(), resuelta_por = yo.id, version = version + 1
    where id = p_id and not anulada and estado <> 'Resuelta'
      and (yo.rol = 'coordinacion' or (derivada and destino_id = yo.destino_id));
  if not found then raise exception 'El caso no está disponible o ya estaba resuelto.'; end if;
  perform interno.auditar('caso_resuelto', p_id::text, jsonb_build_object('nota', p_nota));
end $$;

create function public.reporte(p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  yo public.perfiles := interno.exigir('coordinacion');
  f jsonb := jsonb_build_object('desde', p_desde, 'hasta', p_hasta);
begin
  return (
    with a as materialized (select * from interno.filtrar(yo, f)),
    cuenta(serie, nombre, n, pendientes) as (
      select 'dia', interno.dia(creado_en)::text, count(*), null::bigint from a group by 2
      union all select 'hora', to_char(creado_en at time zone 'America/Santiago', 'HH24'), count(*), null from a group by 2
      union all select 'promotor', p.nombre, count(*), null from a join public.perfiles p on p.id = a.promotor_id group by p.id, p.nombre
      union all select 'tematica', c.nombre, count(*), null from a join public.atencion_tematicas t on t.atencion_id = a.id join public.catalogo c on c.id = t.catalogo_id group by c.id, c.nombre
      union all select 'carrera', c.nombre || case when c.detalle <> '' then ' (' || c.detalle || ')' else '' end, count(*), null from a join public.atencion_carreras t on t.atencion_id = a.id join public.catalogo c on c.id = t.catalogo_id group by c.id, c.nombre, c.detalle
      union all select 'sede', c.detalle, count(*), null from a join public.atencion_carreras t on t.atencion_id = a.id join public.catalogo c on c.id = t.catalogo_id group by c.detalle
      union all select 'via', c.nombre, count(distinct a.persona_id), null from a join public.atencion_vias t on t.atencion_id = a.id join public.catalogo c on c.id = t.catalogo_id group by c.id, c.nombre
      union all select 'destino', c.nombre, count(*), count(*) filter (where a.estado = 'Derivada') from a join public.catalogo c on c.id = a.destino_id group by c.id, c.nombre
    )
    select jsonb_build_object(
      'atenciones', (select count(*) from a),
      'personas', (select count(distinct persona_id) from a),
      'derivadas', (select count(*) from a where derivada),
      'pendientes', (select count(*) from a where estado <> 'Resuelta'),
      'especial', (select count(distinct persona_id) from a where admision_especial = 'Sí'),
      'series', (select coalesce(jsonb_object_agg(serie, filas), '{}') from (
        select serie, jsonb_agg(jsonb_build_object('nombre', nombre, 'n', n, 'pendientes', pendientes)
          order by case when serie in ('dia', 'hora') then nombre end, n desc, nombre) as filas
        from cuenta group by serie) s)));
end $$;

-- Historial de cambios: de una atención puntual o los últimos 200 del sistema.
create function public.historial(p_registro text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform interno.exigir('coordinacion');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'accion', x.accion, 'registro', x.registro,
      'detalle', x.detalle, 'creado_en', x.creado_en, 'usuario', p.nombre) order by x.id desc), '[]')
    from (select * from public.auditoria where p_registro is null or registro = p_registro order by id desc limit 200) x
    left join public.perfiles p on p.id = x.usuario_id);
end $$;

-- ADMINISTRACIÓN --------------------------------------------------------------

create function public.guardar_catalogo(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id bigint := nullif(p->>'id', '')::bigint; v_antes jsonb;
begin
  perform interno.exigir('coordinacion');
  if coalesce(trim(p->>'nombre'), '') = '' then raise exception 'Escribe un nombre.'; end if;
  if v_id is null then
    insert into public.catalogo (tipo, nombre, detalle, orden)
    values (p->>'tipo', trim(p->>'nombre'), trim(coalesce(p->>'detalle', '')),
            (select coalesce(max(orden), 0) + 1 from public.catalogo where tipo = p->>'tipo'))
    returning id into v_id;
  else
    select to_jsonb(c) into v_antes from public.catalogo c where id = v_id;
    update public.catalogo set nombre = trim(p->>'nombre'), detalle = trim(coalesce(p->>'detalle', '')),
      activo = coalesce((p->>'activo')::boolean, activo) where id = v_id;
  end if;
  perform interno.auditar('catalogo_guardado', v_id::text, jsonb_build_object('antes', v_antes, 'despues', p));
exception when unique_violation then
  raise exception 'Ese valor ya existe en la lista.';
end $$;

-- Pegar una lista completa: agrega lo nuevo y reactiva lo que ya existía.
create function public.importar_catalogo(p_tipo text, p_filas jsonb, p_reemplazar boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_base integer := 0;
begin
  perform interno.exigir('coordinacion');
  if jsonb_array_length(p_filas) = 0 then raise exception 'La lista está vacía.'; end if;
  if p_reemplazar then
    update public.catalogo set activo = false, orden = orden + 10000 where tipo = p_tipo and activo;
  else
    select coalesce(max(orden), 0) into v_base from public.catalogo where tipo = p_tipo;
  end if;
  insert into public.catalogo (tipo, nombre, detalle, orden)
  select p_tipo, trim(e.x->>'nombre'), trim(coalesce(e.x->>'detalle', '')), v_base + min(e.o)
  from jsonb_array_elements(p_filas) with ordinality as e(x, o)
  where coalesce(trim(e.x->>'nombre'), '') <> '' group by 2, 3
  on conflict (tipo, nombre, detalle) do update set activo = true,
    orden = case when p_reemplazar then excluded.orden else catalogo.orden end;
  get diagnostics v_n = row_count;
  perform interno.auditar('catalogo_importado', p_tipo, jsonb_build_object('filas', v_n, 'reemplaza', p_reemplazar));
  return v_n;
end $$;

create function public.ordenar_catalogo(p_ids jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir('coordinacion');
  update public.catalogo c set orden = t.o from unnest(interno.ids(p_ids)) with ordinality as t(x, o) where c.id = t.x;
  perform interno.auditar('catalogo_ordenado', null);
end $$;

create function public.guardar_config(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir('coordinacion');
  if (p->>'minutos_inactividad')::integer not between 5 and 240 then raise exception 'La inactividad debe estar entre 5 y 240 minutos.'; end if;
  if (p->>'minutos_duplicado')::integer not between 0 and 240 then raise exception 'El aviso de duplicado debe estar entre 0 y 240 minutos.'; end if;
  if (p->>'max_carreras')::integer not between 0 and 50 then raise exception 'El máximo de carreras debe estar entre 0 y 50.'; end if;
  update public.configuracion c set valor = p->>c.clave where p ? c.clave;
  perform interno.auditar('config_guardada', null, p);
end $$;

create function public.listar_usuarios() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform interno.exigir('coordinacion');
  return (select jsonb_agg(to_jsonb(p) || jsonb_build_object('destino', c.nombre) order by p.activo desc, p.nombre)
    from public.perfiles p left join public.catalogo c on c.id = p.destino_id);
end $$;

-- Alta (la cuenta ya fue creada por /api/usuarios) o edición de un usuario.
create function public.guardar_usuario(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  yo public.perfiles := interno.exigir('coordinacion');
  v_id uuid := (p->>'id')::uuid;
  v_destino bigint := case when p->>'rol' = 'receptor' then nullif(p->>'destino_id', '')::bigint end;
begin
  if coalesce(trim(p->>'nombre'), '') = '' then raise exception 'Escribe el nombre.'; end if;
  if p->>'rol' = 'receptor' then
    if v_destino is null then raise exception 'Elige la unidad que recibe las derivaciones.'; end if;
    perform interno.exigir_catalogo('destino', array[v_destino], array(select destino_id from public.perfiles where id = v_id));
  end if;
  if v_id = yo.id and (p->>'rol' <> 'coordinacion' or not (p->>'activo')::boolean) then
    raise exception 'No puedes quitarte tu propio acceso de Coordinación.';
  end if;
  insert into public.perfiles (id, usuario, nombre, rol, destino_id, activo)
  values (v_id, p->>'usuario', trim(p->>'nombre'), p->>'rol', v_destino, coalesce((p->>'activo')::boolean, true))
  on conflict (id) do update set nombre = excluded.nombre, rol = excluded.rol,
    destino_id = excluded.destino_id, activo = excluded.activo;
  perform interno.auditar('usuario_guardado', v_id::text, p);
end $$;

create function public.auditar_clave(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir('coordinacion');
  perform interno.auditar('clave_cambiada', p_id::text);
end $$;

-- PERMISOS DE LA API -----------------------------------------------------------

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'interno' or (n.nspname = 'public' and p.proname in (
             'sesion', 'buscar_persona', 'guardar_persona', 'guardar_atencion', 'listar_atenciones',
             'exportar_atenciones', 'anular_atencion', 'resolver_caso', 'reporte', 'historial', 'guardar_catalogo',
             'importar_catalogo', 'ordenar_catalogo', 'guardar_config', 'listar_usuarios', 'guardar_usuario', 'auditar_clave'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text not like 'interno.%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
revoke all on schema interno from public;
