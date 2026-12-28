-- Quien recibe una contraseña creada por Coordinación debe cambiarla al entrar.
-- Se guarda una huella de la contraseña entregada: mientras la actual siga siendo
-- esa misma, la base no deja hacer nada más. No depende de lo que diga el navegador.

alter table public.perfiles add column clave_inicial text;

create function interno.huella_clave(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select md5(encrypted_password) from auth.users where id = p_id
$$;
revoke all on function interno.huella_clave(uuid) from public, anon, authenticated;

create function interno.debe_cambiar(p public.perfiles) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p.clave_inicial = interno.huella_clave(p.id), false)
$$;
revoke all on function interno.debe_cambiar(public.perfiles) from public, anon, authenticated;

create or replace function interno.exigir(variadic p_roles text[]) returns public.perfiles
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
  if interno.debe_cambiar(v) then
    raise exception 'Antes de continuar, cambia la contraseña que te entregaron.' using errcode = '42501', hint = 'cambiar_clave';
  end if;
  return v;
end $$;

create or replace function public.sesion() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare yo public.perfiles;
begin
  select * into yo from public.perfiles where id = auth.uid() and activo;
  if yo.id is null then
    raise exception 'Tu usuario no tiene acceso. Habla con Coordinación.' using errcode = '42501';
  end if;
  if interno.debe_cambiar(yo) then
    return jsonb_build_object('usuario', jsonb_build_object('nombre', yo.nombre, 'debe_cambiar', true), 'catalogo', '[]'::jsonb, 'config', '{}'::jsonb);
  end if;
  return jsonb_build_object(
    'usuario', to_jsonb(yo) - 'clave_inicial' || jsonb_build_object('destino', (select nombre from public.catalogo where id = yo.destino_id)),
    'catalogo', (select coalesce(jsonb_agg(to_jsonb(c) order by c.tipo, c.orden, c.nombre, c.detalle), '[]') from public.catalogo c),
    'config', (select jsonb_object_agg(clave, valor) from public.configuracion));
end $$;

create or replace function public.listar_usuarios() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform interno.exigir('coordinacion');
  return (select jsonb_agg(to_jsonb(p) - 'clave_inicial'
      || jsonb_build_object('destino', c.nombre, 'debe_cambiar', interno.debe_cambiar(p)) order by p.activo desc, p.nombre)
    from public.perfiles p left join public.catalogo c on c.id = p.destino_id);
end $$;

create or replace function public.guardar_usuario(p jsonb) returns void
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
  insert into public.perfiles (id, usuario, nombre, rol, destino_id, activo, clave_inicial)
  values (v_id, p->>'usuario', trim(p->>'nombre'), p->>'rol', v_destino, coalesce((p->>'activo')::boolean, true), interno.huella_clave(v_id))
  on conflict (id) do update set nombre = excluded.nombre, rol = excluded.rol,
    destino_id = excluded.destino_id, activo = excluded.activo;
  perform interno.auditar('usuario_guardado', v_id::text, p - 'debe_cambiar');
end $$;

-- La llama /api/usuarios justo después de generar una contraseña nueva.
create or replace function public.auditar_clave(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.exigir('coordinacion');
  update public.perfiles set clave_inicial = interno.huella_clave(id) where id = p_id;
  perform interno.auditar('clave_cambiada', p_id::text);
end $$;
