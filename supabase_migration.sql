-- =====================================================================
-- CondMarket — supabase_migration.sql
-- Idempotente: pode ser executado várias vezes no SQL Editor do Supabase.
-- Tudo roda em uma única transação (se algo falhar, nada é aplicado).
--
-- O que esta migração faz
--   1. Adiciona apenas os campos necessários (condominios, vendedores, vendedores_fotos).
--   2. Cria funções auxiliares de papel (super_admin | condominio | vendedor).
--   3. Cria triggers de proteção (colunas sensíveis, limite de fotos, limpeza ao excluir).
--   4. Cria RPCs públicas/autenticadas (catálogo por link, convite, ativação, perfis).
--   5. Substitui TODAS as políticas de RLS das 5 tabelas por políticas coerentes com os papéis.
--   6. Cria o bucket público `vendedores-fotos` e suas políticas de Storage.
--
-- ATENÇÃO
--   * A etapa 5 REMOVE as políticas antigas dessas 5 tabelas (o app anterior usava
--     escrita anônima). Sem isso, políticas permissivas antigas anulariam a segurança.
--   * O primeiro super_admin precisa ser criado manualmente (ver bloco no FINAL do arquivo).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. CAMPOS NOVOS
-- ---------------------------------------------------------------------

-- condominios -----------------------------------------------------------
alter table public.condominios
  add column if not exists tipo_estrutura text not null default 'blocos_aptos',
  add column if not exists qtd_blocos int2 not null default 1,
  add column if not exists qtd_unidades int2 not null default 100,
  add column if not exists config_unidades jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_condominios_tipo_estrutura') then
    alter table public.condominios
      add constraint ck_condominios_tipo_estrutura check (tipo_estrutura in ('blocos_aptos', 'casas'));
  end if;
end $$;

-- codigo_acesso: gerado automaticamente (16 hex) e único
alter table public.condominios
  alter column codigo_acesso set default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);

update public.condominios
   set codigo_acesso = substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)
 where codigo_acesso is null or btrim(codigo_acesso) = '';

do $$
begin
  create unique index if not exists uq_condominios_codigo_acesso on public.condominios (codigo_acesso);
exception when unique_violation then
  raise warning 'uq_condominios_codigo_acesso NÃO criado: existem codigo_acesso duplicados. Corrija e rode de novo.';
end $$;

-- vendedores ------------------------------------------------------------
-- status_cadastro: vendedores já existentes (legados) entram como 'ativo'; novos nascem 'pendente'.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'vendedores' and column_name = 'status_cadastro') then
    alter table public.vendedores add column status_cadastro text;
    update public.vendedores set status_cadastro = 'ativo';
    alter table public.vendedores alter column status_cadastro set default 'pendente';
    alter table public.vendedores alter column status_cadastro set not null;
  end if;
end $$;

alter table public.vendedores
  add column if not exists user_id uuid references auth.users (id) on delete set null,
  add column if not exists email_convite text,
  add column if not exists termo_aceito boolean not null default false,
  add column if not exists termo_aceito_em timestamptz,
  add column if not exists aberto boolean not null default true;   -- loja aberta/fechada (controlada pelo lojista)

-- O pré-cadastro feito pelo condomínio ainda não tem nome da loja nem WhatsApp
alter table public.vendedores alter column nome_loja drop not null;
alter table public.vendedores alter column whatsapp drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_vendedores_status_cadastro') then
    alter table public.vendedores
      add constraint ck_vendedores_status_cadastro check (status_cadastro in ('pendente', 'ativo'));
  end if;
end $$;

-- 1 vendedor ativo por unidade dentro do mesmo condomínio
do $$
begin
  create unique index if not exists uq_vendedores_unidade_ativa
    on public.vendedores (condominio_id, lower(btrim(bloco_ap)))
    where ativo and bloco_ap is not null;
exception when unique_violation then
  raise warning 'uq_vendedores_unidade_ativa NÃO criado: já existem 2+ vendedores ativos na mesma unidade. Desative os duplicados e rode de novo.';
end $$;

-- 1 e-mail de convite = 1 loja (o e-mail vira o login do lojista)
do $$
begin
  create unique index if not exists uq_vendedores_email_convite
    on public.vendedores (lower(btrim(email_convite)))
    where email_convite is not null;
exception when unique_violation then
  raise warning 'uq_vendedores_email_convite NÃO criado: e-mails de convite duplicados.';
end $$;

create index if not exists ix_vendedores_condominio on public.vendedores (condominio_id);
create index if not exists ix_vendedores_user on public.vendedores (user_id);

-- vendedores_fotos ------------------------------------------------------
alter table public.vendedores_fotos
  add column if not exists id uuid default gen_random_uuid();
alter table public.vendedores_fotos alter column id set default gen_random_uuid();
update public.vendedores_fotos set id = gen_random_uuid() where id is null;
alter table public.vendedores_fotos alter column criado_em set default now();

do $$
begin
  if not exists (select 1 from pg_index where indrelid = 'public.vendedores_fotos'::regclass and indisprimary) then
    alter table public.vendedores_fotos add primary key (id);
  else
    create unique index if not exists uq_vendedores_fotos_id on public.vendedores_fotos (id);
  end if;
end $$;

do $$
begin
  create unique index if not exists uq_vendedores_fotos_slot on public.vendedores_fotos (vendedor_id, tipo, ordem);
exception when unique_violation then
  raise warning 'uq_vendedores_fotos_slot NÃO criado: há fotos duplicadas no mesmo slot (vendedor/tipo/ordem).';
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ck_vendedores_fotos_tipo') then
    alter table public.vendedores_fotos
      add constraint ck_vendedores_fotos_tipo check (tipo in ('perfil', 'vitrine')) not valid;
  end if;
end $$;

create index if not exists ix_vendedores_fotos_vendedor on public.vendedores_fotos (vendedor_id);
create index if not exists ix_produtos_vendedor on public.produtos (vendedor_id);

-- ---------------------------------------------------------------------
-- 2. FUNÇÕES AUXILIARES DE PAPEL
-- (SECURITY DEFINER para consultar `perfis_acesso` sem recursão de RLS)
-- ---------------------------------------------------------------------

create or replace function public.papel_atual()
returns text language sql stable security definer set search_path = public as $$
  select p.papel from public.perfis_acesso p where p.user_id = auth.uid() limit 1
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.papel = 'super_admin' from public.perfis_acesso p where p.user_id = auth.uid() limit 1), false)
$$;

create or replace function public.condominio_atual()
returns uuid language sql stable security definer set search_path = public as $$
  select p.condominio_id from public.perfis_acesso p where p.user_id = auth.uid() and p.papel = 'condominio' limit 1
$$;

create or replace function public.vendedor_atual()
returns uuid language sql stable security definer set search_path = public as $$
  select p.vendedor_id from public.perfis_acesso p where p.user_id = auth.uid() and p.papel = 'vendedor' limit 1
$$;

-- Condomínio "do usuário": do perfil condominio OU do vendedor logado
create or replace function public.condominio_do_usuario()
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p.condominio_id from public.perfis_acesso p where p.user_id = auth.uid() limit 1),
    (select v.condominio_id from public.vendedores v
       where v.id = (select p.vendedor_id from public.perfis_acesso p where p.user_id = auth.uid() limit 1))
  )
$$;

create or replace function public.condominio_do_vendedor(p_vendedor uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select v.condominio_id from public.vendedores v where v.id = p_vendedor
$$;

-- O usuário logado é o condomínio dono deste vendedor?
create or replace function public.condominio_gere_vendedor(p_vendedor uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.papel_atual() = 'condominio'
     and public.condominio_do_vendedor(p_vendedor) is not distinct from public.condominio_atual()
     and public.condominio_atual() is not null
$$;

-- Storage: a 1ª pasta do caminho é o id do vendedor
create or replace function public.storage_pode_escrever(p_pasta text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_pasta ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and (public.is_super_admin() or public.vendedor_atual() = p_pasta::uuid)
$$;

create or replace function public.storage_pode_excluir(p_pasta text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.storage_pode_escrever(p_pasta)
      or (p_pasta ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          and public.condominio_gere_vendedor(p_pasta::uuid))
$$;

-- ---------------------------------------------------------------------
-- 3. TRIGGERS DE PROTEÇÃO
-- Só valem para chamadas vindas do app (role `authenticated`; por isso os guards são
-- SECURITY INVOKER: em SECURITY DEFINER o current_user seria o dono). SQL Editor,
-- service_role e funções SECURITY DEFINER (ex.: ativar_cadastro) passam direto.
-- ---------------------------------------------------------------------

create or replace function public.trg_vendedores_guard()
returns trigger language plpgsql set search_path = public as $$
declare v_papel text;
begin
  if current_user <> 'authenticated' then return new; end if;
  v_papel := public.papel_atual();
  if v_papel = 'super_admin' then return new; end if;

  if tg_op = 'INSERT' then
    if v_papel = 'condominio' then
      new.condominio_id    := public.condominio_atual();
      new.user_id          := null;
      new.status_cadastro  := 'pendente';
      new.termo_aceito     := false;
      new.termo_aceito_em  := null;
    end if;
  else
    if v_papel = 'condominio' then
      new.condominio_id   := old.condominio_id;
      new.user_id         := old.user_id;
      new.status_cadastro := old.status_cadastro;
      new.termo_aceito    := old.termo_aceito;
      new.termo_aceito_em := old.termo_aceito_em;
      if old.status_cadastro = 'ativo' then new.email_convite := old.email_convite; end if;
    elsif v_papel = 'vendedor' then
      -- O lojista só edita os dados da própria loja (nome, descrição, WhatsApp, foto, aberto)
      new.condominio_id   := old.condominio_id;
      new.bloco_ap        := old.bloco_ap;
      new.email_convite   := old.email_convite;
      new.plano           := old.plano;
      new.max_fotos       := old.max_fotos;
      new.ativo           := old.ativo;
      new.user_id         := old.user_id;
      new.status_cadastro := old.status_cadastro;
      new.termo_aceito    := old.termo_aceito;
      new.termo_aceito_em := old.termo_aceito_em;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_vendedores_guard on public.vendedores;
create trigger trg_vendedores_guard before insert or update on public.vendedores
  for each row execute function public.trg_vendedores_guard();

create or replace function public.trg_condominios_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user <> 'authenticated' or public.is_super_admin() then return new; end if;
  -- O condomínio só altera a estrutura de unidades
  new.nome          := old.nome;
  new.codigo_pin    := old.codigo_pin;
  new.codigo_acesso := old.codigo_acesso;
  new.criado_em     := old.criado_em;
  return new;
end $$;

drop trigger if exists trg_condominios_guard on public.condominios;
create trigger trg_condominios_guard before update on public.condominios
  for each row execute function public.trg_condominios_guard();

create or replace function public.trg_produtos_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user <> 'authenticated' or public.is_super_admin() then return new; end if;
  -- O lojista só publica na própria loja / condomínio
  new.vendedor_id   := public.vendedor_atual();
  new.condominio_id := public.condominio_do_vendedor(new.vendedor_id);
  return new;
end $$;

drop trigger if exists trg_produtos_guard on public.produtos;
create trigger trg_produtos_guard before insert or update on public.produtos
  for each row execute function public.trg_produtos_guard();

create or replace function public.trg_fotos_guard()
returns trigger language plpgsql set search_path = public as $$
declare v_max int; v_qtd int;
begin
  if current_user <> 'authenticated' then return new; end if;
  if new.tipo not in ('perfil', 'vitrine') then
    raise exception 'tipo_foto_invalido' using errcode = '23514';
  end if;
  if new.tipo = 'vitrine' and (tg_op = 'INSERT' or new.ordem is distinct from old.ordem) then
    if new.ordem is null or new.ordem < 1 or new.ordem > 3 then
      raise exception 'ordem_foto_invalida' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'INSERT' and new.tipo = 'vitrine' then
    select coalesce(v.max_fotos, 3) into v_max from public.vendedores v where v.id = new.vendedor_id;
    select count(*) into v_qtd from public.vendedores_fotos f
     where f.vendedor_id = new.vendedor_id and f.tipo = 'vitrine';
    if v_qtd >= coalesce(v_max, 3) then
      raise exception 'limite_fotos_atingido' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_fotos_guard on public.vendedores_fotos;
create trigger trg_fotos_guard before insert or update on public.vendedores_fotos
  for each row execute function public.trg_fotos_guard();

-- Ao excluir um vendedor, remove o que depende dele (produtos, fotos e o perfil de acesso)
create or replace function public.trg_vendedores_before_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.produtos          where vendedor_id = old.id;
  delete from public.vendedores_fotos  where vendedor_id = old.id;
  delete from public.perfis_acesso            where vendedor_id = old.id and papel = 'vendedor';
  return old;
end $$;

drop trigger if exists trg_vendedores_before_delete on public.vendedores;
create trigger trg_vendedores_before_delete before delete on public.vendedores
  for each row execute function public.trg_vendedores_before_delete();

-- ---------------------------------------------------------------------
-- 4. RPCs
-- ---------------------------------------------------------------------

-- Catálogo público: tudo que o morador precisa, a partir do codigo_acesso.
-- O anon NÃO lê tabelas diretamente, então não consegue listar outros condomínios.
create or replace function public.catalogo_publico(p_codigo text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c record;
begin
  select co.id, co.nome into c
    from public.condominios co
   where co.codigo_acesso = btrim(p_codigo)
   limit 1;
  if not found then return null; end if;

  return jsonb_build_object(
    'condominio', jsonb_build_object('id', c.id, 'nome', c.nome),
    'vendedores', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id,
               'nome_loja', v.nome_loja,
               'bloco_ap', v.bloco_ap,
               'descricao', v.descricao,
               'foto_url', v.foto_url,
               'whatsapp', v.whatsapp,
               'plano', v.plano,
               'aberto', v.aberto,
               'fotos', coalesce((
                 select jsonb_agg(jsonb_build_object('tipo', f.tipo, 'ordem', f.ordem, 'foto_url', f.foto_url)
                                  order by f.tipo, f.ordem)
                   from public.vendedores_fotos f where f.vendedor_id = v.id), '[]'::jsonb)
             ) order by v.criado_em)
        from public.vendedores v
       where v.condominio_id = c.id and v.ativo and v.status_cadastro = 'ativo'
    ), '[]'::jsonb),
    'produtos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'vendedor_id', p.vendedor_id,
               'titulo', p.titulo,
               'descricao', p.descricao,
               'preco', p.preco,
               'categoria', p.categoria,
               'destaque', p.destaque
             ) order by p.criado_em desc)
        from public.produtos p
        join public.vendedores v on v.id = p.vendedor_id
       where v.condominio_id = c.id and p.ativo and v.ativo and v.status_cadastro = 'ativo'
    ), '[]'::jsonb)
  );
end $$;

-- PIN -> codigo_acesso (para a tela "digite o PIN" quando não há ?c= na URL)
create or replace function public.resolver_pin(p_pin text)
returns text language sql stable security definer set search_path = public as $$
  select co.codigo_acesso from public.condominios co where co.codigo_pin = btrim(p_pin) limit 1
$$;

-- Existe convite pendente para este e-mail? (usado antes de enviar o link de ativação)
create or replace function public.convite_pendente(p_email text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.vendedores v
     where v.status_cadastro = 'pendente' and v.user_id is null
       and lower(btrim(v.email_convite)) = lower(btrim(p_email))
  )
$$;

-- Dados do convite do usuário logado (e-mail precisa estar confirmado)
create or replace function public.meu_convite()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare uid uuid := auth.uid(); mail text; r record;
begin
  if uid is null then return null; end if;
  select lower(u.email) into mail from auth.users u where u.id = uid and u.email_confirmed_at is not null;
  if mail is null then return null; end if;

  select v.id, v.email_convite, v.bloco_ap, v.nome_loja, v.descricao, v.whatsapp, c.nome as condominio_nome
    into r
    from public.vendedores v
    join public.condominios c on c.id = v.condominio_id
   where v.status_cadastro = 'pendente' and v.user_id is null
     and lower(btrim(v.email_convite)) = mail
   limit 1;
  if not found then return null; end if;

  return jsonb_build_object(
    'vendedor_id', r.id, 'email', r.email_convite, 'bloco_ap', r.bloco_ap,
    'nome_loja', r.nome_loja, 'descricao', r.descricao, 'whatsapp', r.whatsapp,
    'condominio_nome', r.condominio_nome
  );
end $$;

-- Conclui o cadastro do lojista: vincula o usuário ao pré-cadastro, grava o aceite
-- do termo e cria o perfil `vendedor`. Só funciona para quem foi pré-cadastrado.
create or replace function public.ativar_cadastro(
  p_nome_loja text, p_descricao text, p_whatsapp text, p_aceite boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  uid uuid := auth.uid(); mail text; vid uuid;
  wa text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
begin
  if uid is null then raise exception 'nao_autenticado' using errcode = '28000'; end if;
  select lower(u.email) into mail from auth.users u where u.id = uid and u.email_confirmed_at is not null;
  if mail is null then raise exception 'email_nao_confirmado' using errcode = '28000'; end if;

  if coalesce(p_aceite, false) is not true then raise exception 'termo_obrigatorio' using errcode = '23514'; end if;
  if btrim(coalesce(p_nome_loja, '')) = '' then raise exception 'nome_loja_obrigatorio' using errcode = '23514'; end if;
  if wa !~ '^55[0-9]{10,11}$' then raise exception 'whatsapp_invalido' using errcode = '23514'; end if;
  if exists (select 1 from public.perfis_acesso p where p.user_id = uid) then
    raise exception 'perfil_ja_existe' using errcode = '23505';
  end if;

  select v.id into vid from public.vendedores v
   where v.status_cadastro = 'pendente' and v.user_id is null
     and lower(btrim(v.email_convite)) = mail
   limit 1 for update;
  if vid is null then raise exception 'convite_nao_encontrado' using errcode = 'P0002'; end if;

  update public.vendedores
     set user_id = uid,
         nome_loja = btrim(p_nome_loja),
         descricao = nullif(btrim(coalesce(p_descricao, '')), ''),
         whatsapp = wa,
         status_cadastro = 'ativo',
         termo_aceito = true,
         termo_aceito_em = now()
   where id = vid;

  insert into public.perfis_acesso (user_id, papel, condominio_id, vendedor_id)
  select uid, 'vendedor', v.condominio_id, v.id from public.vendedores v where v.id = vid;
end $$;

-- Super admin: lista perfis com o e-mail do usuário
create or replace function public.admin_listar_perfis()
returns table (user_id uuid, email text, papel text, condominio_id uuid, vendedor_id uuid, criado_em timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_super_admin() then raise exception 'acesso_negado' using errcode = '42501'; end if;
  return query
    select p.user_id, u.email::text, p.papel, p.condominio_id, p.vendedor_id, p.criado_em
      from public.perfis_acesso p
      left join auth.users u on u.id = p.user_id
     order by p.criado_em;
end $$;

-- Super admin: vincula um usuário (já existente no Auth) a um papel
create or replace function public.admin_vincular_perfil(
  p_email text, p_papel text, p_condominio_id uuid default null)
returns void language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if not public.is_super_admin() then raise exception 'acesso_negado' using errcode = '42501'; end if;
  if p_papel not in ('super_admin', 'condominio') then
    raise exception 'papel_invalido' using errcode = '23514';
  end if;
  if p_papel = 'condominio' and p_condominio_id is null then
    raise exception 'condominio_obrigatorio' using errcode = '23514';
  end if;

  select u.id into uid from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  if uid is null then raise exception 'usuario_nao_encontrado' using errcode = 'P0002'; end if;

  insert into public.perfis_acesso (user_id, papel, condominio_id, vendedor_id)
  values (uid, p_papel, case when p_papel = 'condominio' then p_condominio_id end, null)
  on conflict (user_id) do update
     set papel = excluded.papel,
         condominio_id = excluded.condominio_id,
         vendedor_id = null;
end $$;

revoke all on function public.catalogo_publico(text), public.resolver_pin(text), public.convite_pendente(text),
  public.meu_convite(), public.ativar_cadastro(text, text, text, boolean),
  public.admin_listar_perfis(), public.admin_vincular_perfil(text, text, uuid) from public;

grant execute on function public.catalogo_publico(text), public.resolver_pin(text), public.convite_pendente(text)
  to anon, authenticated;
grant execute on function public.meu_convite(), public.ativar_cadastro(text, text, text, boolean),
  public.admin_listar_perfis(), public.admin_vincular_perfil(text, text, uuid) to authenticated;

grant execute on function public.papel_atual(), public.is_super_admin(), public.condominio_atual(),
  public.vendedor_atual(), public.condominio_do_usuario(), public.condominio_do_vendedor(uuid),
  public.condominio_gere_vendedor(uuid), public.storage_pode_escrever(text), public.storage_pode_excluir(text)
  to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. RLS
-- ---------------------------------------------------------------------

-- Remove TODAS as políticas antigas dessas tabelas (inclusive as permissivas do app anterior)
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname from pg_policies
     where schemaname = 'public'
       and tablename in ('condominios', 'perfis_acesso', 'vendedores', 'vendedores_fotos', 'produtos')
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

alter table public.condominios      enable row level security;
alter table public.perfis_acesso           enable row level security;
alter table public.vendedores       enable row level security;
alter table public.vendedores_fotos enable row level security;
alter table public.produtos         enable row level security;

-- anon não acessa tabelas diretamente: o catálogo público é servido pela RPC catalogo_publico
revoke all on public.condominios, public.perfis_acesso, public.vendedores, public.vendedores_fotos, public.produtos from anon;

-- condominios
create policy condominios_super_all on public.condominios
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy condominios_select_proprio on public.condominios
  for select to authenticated using (id = public.condominio_do_usuario());
create policy condominios_update_proprio on public.condominios
  for update to authenticated
  using (public.papel_atual() = 'condominio' and id = public.condominio_atual())
  with check (public.papel_atual() = 'condominio' and id = public.condominio_atual());

-- perfis_acesso (escrita só via RPC / super_admin)
create policy perfis_super_all on public.perfis_acesso
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy perfis_select_proprio on public.perfis_acesso
  for select to authenticated using (user_id = auth.uid());

-- vendedores
create policy vendedores_super_all on public.vendedores
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy vendedores_condominio_all on public.vendedores
  for all to authenticated
  using (public.papel_atual() = 'condominio' and condominio_id = public.condominio_atual())
  with check (public.papel_atual() = 'condominio' and condominio_id = public.condominio_atual());
create policy vendedores_select_proprio on public.vendedores
  for select to authenticated using (user_id = auth.uid());
create policy vendedores_update_proprio on public.vendedores
  for update to authenticated
  using (user_id = auth.uid() and public.papel_atual() = 'vendedor')
  with check (user_id = auth.uid() and public.papel_atual() = 'vendedor');

-- vendedores_fotos
create policy fotos_super_all on public.vendedores_fotos
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy fotos_condominio_select on public.vendedores_fotos
  for select to authenticated using (public.condominio_gere_vendedor(vendedor_id));
create policy fotos_condominio_delete on public.vendedores_fotos
  for delete to authenticated using (public.condominio_gere_vendedor(vendedor_id));
create policy fotos_vendedor_all on public.vendedores_fotos
  for all to authenticated
  using (public.papel_atual() = 'vendedor' and vendedor_id = public.vendedor_atual())
  with check (public.papel_atual() = 'vendedor' and vendedor_id = public.vendedor_atual());

-- produtos: o perfil `condominio` NÃO tem nenhuma política aqui (sem leitura nem escrita)
create policy produtos_super_all on public.produtos
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy produtos_vendedor_all on public.produtos
  for all to authenticated
  using (public.papel_atual() = 'vendedor' and vendedor_id = public.vendedor_atual())
  with check (public.papel_atual() = 'vendedor' and vendedor_id = public.vendedor_atual());

-- ---------------------------------------------------------------------
-- 6. STORAGE: bucket público `vendedores-fotos`
-- Caminho dos arquivos: <vendedor_id>/<tipo>-<ordem>-<timestamp>.<ext>
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vendedores-fotos', 'vendedores-fotos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
   set public = true,
       file_size_limit = excluded.file_size_limit,
       allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists vf_select on storage.objects;
drop policy if exists vf_insert on storage.objects;
drop policy if exists vf_update on storage.objects;
drop policy if exists vf_delete on storage.objects;

create policy vf_select on storage.objects
  for select to anon, authenticated using (bucket_id = 'vendedores-fotos');
create policy vf_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'vendedores-fotos' and public.storage_pode_escrever((storage.foldername(name))[1]));
create policy vf_update on storage.objects
  for update to authenticated
  using (bucket_id = 'vendedores-fotos' and public.storage_pode_escrever((storage.foldername(name))[1]))
  with check (bucket_id = 'vendedores-fotos' and public.storage_pode_escrever((storage.foldername(name))[1]));
create policy vf_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'vendedores-fotos' and public.storage_pode_excluir((storage.foldername(name))[1]));

commit;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- 7. PRIMEIRO SUPER ADMIN (executar UMA vez, manualmente)
-- 1) Authentication > Users > Add user (e-mail + senha, "Auto Confirm User").
-- 2) Troque o e-mail abaixo e execute:
--
--   insert into public.perfis_acesso (user_id, papel)
--   select id, 'super_admin' from auth.users where lower(email) = lower('SEU_EMAIL@exemplo.com')
--   on conflict (user_id) do update set papel = 'super_admin', condominio_id = null, vendedor_id = null;
--
-- 3) Authentication > URL Configuration: adicione em "Redirect URLs"
--      https://SEU-DOMINIO.vercel.app/cadastro.html
--      http://localhost:3000/cadastro.html   (se testar localmente)
-- ---------------------------------------------------------------------
