-- ============================================================
-- JHONJHON DUZCORTE + VOXELLAB — INSTALAR TUDO (um arquivo só)
-- ============================================================
-- ONDE RODAR: Supabase > projeto voxellab-3d > SQL Editor >
--             New query > colar este arquivo INTEIRO > Run.
--
-- Os DOIS e-mails de login já estão preenchidos no passo 1:
--   voxel@lab.com        = gestão VoxelLab (Tony)
--   jhonjhon@barbeiro.com = dono da barbearia (Jhon Jhon)
-- Antes de rodar, o login do Jhon Jhon precisa EXISTIR no
-- Authentication (o guia ensina a criar). Se não existir, o
-- script para com erro e NÃO aplica nada — de propósito, pra
-- não travar ninguém pra fora.
--
-- O QUE ESTE SCRIPT FAZ, nesta ordem:
--  1) Confere se os dois logins já existem no Authentication.
--     Se faltar algum, para sem mexer em nada.
--  2) Cria a tabela de papéis: quem é "voxellab" (Tony) e quem
--     é "barbearia" (Jhon Jhon).
--  3) TRAVAS DA VOXELLAB: produtos, vendas, config, filamentos
--     e fotos da loja passam a abrir SÓ pro login do Tony.
--     O catálogo público continua igual (só nome, descrição,
--     foto e preço, pela view de sempre).
--  4) BARBEARIA separada, tudo com prefixo barbearia_:
--     serviços (preço/foto editáveis pelo dono), agendamentos
--     (cliente agenda SEM login, mas não lê dados de ninguém),
--     horários ocupados públicos (só dia/hora) e pasta de fotos
--     própria. O login do Jhon Jhon só abre a barbearia; o do
--     Tony só abre a VoxelLab. Nada se mistura.
--  5) Cadastra os 9 serviços reais (se já existirem, não mexe —
--     pode rodar de novo sem apagar agendamento nem desfazer
--     edição de preço/foto que o dono já fez).
--
-- Pode rodar mais de uma vez sem quebrar. Se der erro, NÃO apague
-- nada: tire print da tela e mande pra quem te passou este arquivo.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- PASSO 1 — E-MAILS DOS DOIS LOGINS (já preenchidos, confira)
-- ------------------------------------------------------------
create temp table _emails_instalacao (email_tony text, email_jhonjhon text)
  on commit drop;

insert into _emails_instalacao values (
  'voxel@lab.com',         -- login da gestão VoxelLab (Tony)
  'jhonjhon@barbeiro.com'  -- login do dono da barbearia (Jhon Jhon)
);

-- Conferência: se algo estiver errado, para TUDO sem aplicar nada.
do $$
declare
  v_tony text;
  v_jhon text;
begin
  select email_tony, email_jhonjhon into v_tony, v_jhon from _emails_instalacao;

  if v_tony like 'TROQUE-%' or v_jhon like 'TROQUE-%'
     or v_tony not like '%@%' or v_jhon not like '%@%' then
    raise exception 'PARE: os e-mails do PASSO 1 estão vazios ou errados. Confira voxel@lab.com e jhonjhon@barbeiro.com. Nada foi alterado.';
  end if;

  if lower(v_tony) = lower(v_jhon) then
    raise exception 'PARE: os dois e-mails estão iguais. O Tony e o Jhon Jhon precisam de logins diferentes. Nada foi alterado.';
  end if;

  if not exists (select 1 from auth.users where lower(email) = lower(v_tony)) then
    raise exception 'PARE: não achei o login do Tony (%) no Authentication. Confira o e-mail digitado. Nada foi alterado.', v_tony;
  end if;

  if not exists (select 1 from auth.users where lower(email) = lower(v_jhon)) then
    raise exception 'PARE: o login do Jhon Jhon (%) ainda não existe. Crie ele antes em Authentication > Users > Add user, com esse e-mail exato e Auto Confirm ligado, depois rode este arquivo de novo. Nada foi alterado.', v_jhon;
  end if;
end $$;

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- PASSO 2 — PAPÉIS: quem abre o quê
-- ------------------------------------------------------------
create table if not exists public.app_papeis (
  user_id uuid not null references auth.users (id) on delete cascade,
  papel   text not null check (papel in ('voxellab', 'barbearia')),
  primary key (user_id, papel)
);

alter table public.app_papeis enable row level security;
-- Ninguém lê essa tabela direto pela API. Quem consulta é só a
-- função tem_papel() abaixo, por dentro do banco.
revoke all on public.app_papeis from anon, authenticated;

-- Este arquivo é a fonte da verdade dos papéis: limpa e recadastra
-- a partir dos e-mails do PASSO 1 (assim, trocar um e-mail e rodar
-- de novo tira o acesso do login antigo na hora).
delete from public.app_papeis where papel in ('voxellab', 'barbearia');

insert into public.app_papeis (user_id, papel)
select u.id, 'voxellab'
from auth.users u, _emails_instalacao e
where lower(u.email) = lower(e.email_tony);

insert into public.app_papeis (user_id, papel)
select u.id, 'barbearia'
from auth.users u, _emails_instalacao e
where lower(u.email) = lower(e.email_jhonjhon);

-- Pergunta que todas as travas fazem: "o login atual tem este papel?"
create or replace function public.tem_papel(p_papel text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.app_papeis
    where user_id = auth.uid()
      and papel = p_papel
  );
$$;

revoke all on function public.tem_papel(text) from public;
grant execute on function public.tem_papel(text) to anon, authenticated;

-- ------------------------------------------------------------
-- PASSO 3 — TRAVAS DA VOXELLAB (só o login do Tony)
-- Remove TODAS as políticas antigas dessas tabelas (inclusive as
-- genéricas "quem tá logado pode tudo") e cria as novas por papel.
-- ------------------------------------------------------------
do $$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('voxellab_produtos', 'voxellab_vendas',
                        'voxellab_config', 'voxellab_filamentos',
                        'voxellab_eventos')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

alter table public.voxellab_produtos    enable row level security;
alter table public.voxellab_vendas      enable row level security;
alter table public.voxellab_config      enable row level security;
alter table public.voxellab_filamentos  enable row level security;
alter table public.voxellab_eventos     enable row level security;

-- Visitante (anon) não encosta nas tabelas da loja. O catálogo
-- público lê só a view voxellab_catalogo_publico, como já era.
revoke all on public.voxellab_produtos   from anon;
revoke all on public.voxellab_vendas     from anon;
revoke all on public.voxellab_config     from anon;
revoke all on public.voxellab_filamentos from anon;
revoke all on public.voxellab_eventos    from anon;

grant select, insert, update, delete
  on public.voxellab_produtos, public.voxellab_vendas,
     public.voxellab_config, public.voxellab_filamentos
  to authenticated;

create policy "voxellab: so o Tony (produtos)"
  on public.voxellab_produtos for all to authenticated
  using (public.tem_papel('voxellab'))
  with check (public.tem_papel('voxellab'));

create policy "voxellab: so o Tony (vendas)"
  on public.voxellab_vendas for all to authenticated
  using (public.tem_papel('voxellab'))
  with check (public.tem_papel('voxellab'));

create policy "voxellab: so o Tony (config)"
  on public.voxellab_config for all to authenticated
  using (public.tem_papel('voxellab'))
  with check (public.tem_papel('voxellab'));

create policy "voxellab: so o Tony (filamentos)"
  on public.voxellab_filamentos for all to authenticated
  using (public.tem_papel('voxellab'))
  with check (public.tem_papel('voxellab'));

-- Estatísticas do catálogo: visitante só REGISTRA evento (como já
-- era); quem lê é só o Tony.
grant insert on public.voxellab_eventos to anon;
grant select on public.voxellab_eventos to authenticated;
grant usage, select on sequence public.voxellab_eventos_id_seq
  to anon, authenticated;

create policy "voxellab: catalogo registra evento"
  on public.voxellab_eventos for insert to anon
  with check (tipo in ('visita', 'peca_aberta', 'whatsapp', 'carrinho'));

create policy "voxellab: so o Tony le eventos"
  on public.voxellab_eventos for select to authenticated
  using (public.tem_papel('voxellab'));

-- Catálogo público continua lendo a view (nome, descrição, foto, preço).
grant select on public.voxellab_catalogo_publico to anon, authenticated;

-- ------------------------------------------------------------
-- PASSO 4 — FOTOS (Storage): cada um na sua pasta
-- Remove políticas antigas de foto que citem os dois buckets OU
-- que sejam genéricas de escrita (sem citar bucket nenhum — essas
-- abririam TODAS as pastas pra qualquer login, então precisam sair
-- e voltar escopadas, como abaixo). Políticas de outros buckets
-- com nome próprio não são tocadas.
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('voxellab-fotos', 'voxellab-fotos', true)
on conflict (id) do update set public = true;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('barbearia-fotos', 'barbearia-fotos', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

do $$
declare
  p record;
  v_texto text;
begin
  for p in
    select schemaname, tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
  loop
    v_texto := coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '');
    if v_texto ilike '%voxellab-fotos%'
       or v_texto ilike '%barbearia-fotos%'
       or (p.cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
           and v_texto not ilike '%bucket_id%') then
      execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    end if;
  end loop;
end $$;

-- Leitura das fotos é pública (catálogo e site da barbearia mostram).
create policy "fotos publicas: leitura"
  on storage.objects for select to public
  using (bucket_id in ('voxellab-fotos', 'barbearia-fotos'));

-- Enviar/trocar/apagar foto da loja: só o Tony.
create policy "voxellab: so o Tony envia foto"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'voxellab-fotos' and public.tem_papel('voxellab'));

create policy "voxellab: so o Tony altera foto"
  on storage.objects for update to authenticated
  using (bucket_id = 'voxellab-fotos' and public.tem_papel('voxellab'))
  with check (bucket_id = 'voxellab-fotos' and public.tem_papel('voxellab'));

create policy "voxellab: so o Tony apaga foto"
  on storage.objects for delete to authenticated
  using (bucket_id = 'voxellab-fotos' and public.tem_papel('voxellab'));

-- Enviar/trocar/apagar foto dos cortes: só o Jhon Jhon.
create policy "barbearia: so o dono envia foto"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'barbearia-fotos' and public.tem_papel('barbearia'));

create policy "barbearia: so o dono altera foto"
  on storage.objects for update to authenticated
  using (bucket_id = 'barbearia-fotos' and public.tem_papel('barbearia'))
  with check (bucket_id = 'barbearia-fotos' and public.tem_papel('barbearia'));

create policy "barbearia: so o dono apaga foto"
  on storage.objects for delete to authenticated
  using (bucket_id = 'barbearia-fotos' and public.tem_papel('barbearia'));

-- ------------------------------------------------------------
-- PASSO 5 — BARBEARIA: serviços (o dono edita preço, tempo e foto)
-- ------------------------------------------------------------
create table if not exists public.barbearia_servicos (
  id          text primary key,
  nome        text not null,
  secao       text not null,
  preco_cents integer not null check (preco_cents >= 0),
  duracao_min integer not null check (duracao_min between 5 and 240),
  descricao   text not null default '',
  destaques   jsonb not null default '[]'::jsonb,
  cor_clara   text not null default '#F7E3B0',
  cor_forte   text not null default '#F5B301',
  foto_url    text,
  ativo       boolean not null default true,
  ordem       integer not null default 0
);

alter table public.barbearia_servicos enable row level security;

do $$
declare
  p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'barbearia_servicos'
  loop
    execute format('drop policy %I on public.barbearia_servicos', p.policyname);
  end loop;
end $$;

revoke all on public.barbearia_servicos from anon, authenticated;
grant select on public.barbearia_servicos to anon;
grant select, insert, update, delete on public.barbearia_servicos to authenticated;

-- Visitante vê só serviço ativo. O dono, logado, vê todos (inclusive
-- os desativados, pra poder reativar no painel).
create policy "barbearia: visitante ve servico ativo"
  on public.barbearia_servicos for select to anon
  using (ativo = true);

create policy "barbearia: dono ve todos os servicos"
  on public.barbearia_servicos for select to authenticated
  using (ativo = true or public.tem_papel('barbearia'));

create policy "barbearia: so o dono cria servico"
  on public.barbearia_servicos for insert to authenticated
  with check (public.tem_papel('barbearia'));

create policy "barbearia: so o dono edita servico"
  on public.barbearia_servicos for update to authenticated
  using (public.tem_papel('barbearia'))
  with check (public.tem_papel('barbearia'));

create policy "barbearia: so o dono apaga servico"
  on public.barbearia_servicos for delete to authenticated
  using (public.tem_papel('barbearia'));

-- Os 9 serviços reais. "on conflict do nothing": rodar de novo NÃO
-- desfaz preço/foto que o dono já editou no painel.
insert into public.barbearia_servicos
  (id, nome, secao, preco_cents, duracao_min, descricao, destaques, cor_clara, cor_forte, ordem)
values
  ('corte-degrade-social', 'Corte Degradê / Social', 'na-regua', 3000, 30,
   'Degradê na medida ou social clássico, com a linha desenhada e o topo no seu estilo.',
   '["Degradê limpo, sem marca", "Acabamento na navalha", "Finalização com produto"]'::jsonb,
   '#F7E3B0', '#F5B301', 1),
  ('corte-barba', 'Corte + Barba', 'na-regua', 4000, 30,
   'O combo completo: corte alinhado e barba desenhada, pra sair da cadeira pronto pra qualquer rolê.',
   '["Corte + barba no mesmo horário", "Desenho da barba na régua", "Toalha e acabamento premium"]'::jsonb,
   '#E8DCC8', '#B07D2B', 2),
  ('corte-kids', 'Corte Kids', 'na-regua', 3500, 30,
   'Corte infantil com paciência e capricho, no estilo que a criançada pede e os pais aprovam.',
   '["Atendimento paciente", "Estilos atuais pra criançada", "Acabamento caprichado"]'::jsonb,
   '#FDE9C8', '#FF8A3D', 3),
  ('corte-nevou', 'Corte + Nevou', 'cor-e-estilo', 9000, 60,
   'O platinado que para o quarteirão: descoloração com cuidado, tom gelado e corte pra acompanhar.',
   '["Platinado uniforme", "Cuidado com o fio no processo", "Corte incluso no serviço"]'::jsonb,
   '#EAF2FA', '#7FB2E0', 4),
  ('corte-luzes', 'Corte + Luzes', 'cor-e-estilo', 8000, 60,
   'Luzes que dão movimento e contraste ao corte, do reflexo discreto ao bem marcado.',
   '["Contraste na medida", "Técnica que preserva o fio", "Corte incluso no serviço"]'::jsonb,
   '#FFF3D6', '#E0A526', 5),
  ('corte-colorimetria-vermelho', 'Corte + Colorimetria / Vermelho', 'cor-e-estilo', 9000, 60,
   'Vermelho vivo e uniforme, com colorimetria pensada pro seu tom e corte pra fechar o visual.',
   '["Vermelho intenso e uniforme", "Cor pensada pro seu estilo", "Corte incluso no serviço"]'::jsonb,
   '#FBD9D3', '#C62F1F', 6),
  ('corte-matizacao', 'Corte + Matização', 'cor-e-estilo', 3500, 30,
   'Matização pra tirar o amarelado e devolver o tom frio, com o corte renovado junto.',
   '["Tira o tom amarelado", "Devolve o brilho do loiro", "Corte incluso no serviço"]'::jsonb,
   '#E6E2F5', '#6C5BB5', 7),
  ('corte-pigmentacao', 'Corte + Pigmentação', 'acabamento', 4000, 30,
   'Corte com pigmentação pra desenhar a linha, preencher falhas e deixar o degradê ainda mais marcado.',
   '["Linha desenhada e marcada", "Preenche falhas do contorno", "Visual mais definido"]'::jsonb,
   '#E3E3E3', '#3A3A3A', 8),
  ('pigmentacao', 'Pigmentação', 'acabamento', 1500, 15,
   'Só o acabamento: pigmentação rápida pra renovar o desenho entre um corte e outro.',
   '["Rápido: 15 minutos", "Renova o desenho do corte", "Ideal entre cortes"]'::jsonb,
   '#F7E3B0', '#8A6A1F', 9)
on conflict (id) do nothing;

-- ------------------------------------------------------------
-- PASSO 6 — BARBEARIA: agendamentos
-- Cliente agenda SEM login (só nome + WhatsApp no site), mas não
-- lê, não altera e não apaga nada. Só o dono vê a agenda.
-- ------------------------------------------------------------
create table if not exists public.barbearia_agendamentos (
  id               uuid primary key default gen_random_uuid(),
  servico_id       text references public.barbearia_servicos (id),
  servico_nome     text not null,
  preco_cents      integer not null default 0 check (preco_cents >= 0),
  duracao_min      integer not null check (duracao_min between 5 and 240),
  data             date not null,
  hora_inicio      time not null,
  hora_fim         time not null check (hora_fim > hora_inicio),
  cliente_nome     text not null default '',
  cliente_whatsapp text not null default '',
  status           text not null default 'confirmado'
                   check (status in ('confirmado', 'cancelado', 'concluido', 'bloqueio')),
  criado_em        timestamptz not null default now(),

  -- Anti-choque: confirmados, concluídos e bloqueios não se sobrepõem,
  -- nem se duas pessoas clicarem no mesmo segundo. Cancelado libera.
  constraint barbearia_agendamentos_sem_choque
    exclude using gist (
      tsrange(data + hora_inicio, data + hora_fim) with &&
    )
    where (status in ('confirmado', 'concluido', 'bloqueio'))
);

create index if not exists barbearia_agendamentos_data_idx
  on public.barbearia_agendamentos (data, hora_inicio);

alter table public.barbearia_agendamentos enable row level security;

do $$
declare
  p record;
begin
  for p in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'barbearia_agendamentos'
  loop
    execute format('drop policy %I on public.barbearia_agendamentos', p.policyname);
  end loop;
end $$;

revoke all on public.barbearia_agendamentos from anon, authenticated;
grant insert on public.barbearia_agendamentos to anon;
grant select, insert, update on public.barbearia_agendamentos to authenticated;
-- Sem delete pra ninguém: cancelar muda o status e fica o histórico.

-- Cliente sem login: só cria agendamento confirmado, de serviço
-- ativo, com preço e duração iguais aos do serviço (não dá pra
-- inventar preço), nome e WhatsApp preenchidos e data razoável.
create policy "barbearia: cliente agenda sem login"
  on public.barbearia_agendamentos for insert to anon
  with check (
    status = 'confirmado'
    and length(trim(cliente_nome)) between 2 and 80
    and length(regexp_replace(cliente_whatsapp, '\D', '', 'g')) between 10 and 13
    and data >= (now() at time zone 'America/Sao_Paulo')::date
    and data <= (now() at time zone 'America/Sao_Paulo')::date + 60
    and exists (
      select 1 from public.barbearia_servicos s
      where s.id = servico_id
        and s.ativo = true
        and s.nome = servico_nome
        and s.preco_cents = preco_cents
        and s.duracao_min = duracao_min
        and hora_fim = hora_inicio + make_interval(mins => duracao_min)
    )
  );

-- Dono logado: vê a agenda inteira, bloqueia horário e
-- conclui/cancela. Login sem papel "barbearia" não vê nada.
create policy "barbearia: so o dono le a agenda"
  on public.barbearia_agendamentos for select to authenticated
  using (public.tem_papel('barbearia'));

create policy "barbearia: so o dono bloqueia ou agenda manual"
  on public.barbearia_agendamentos for insert to authenticated
  with check (
    public.tem_papel('barbearia')
    and status in ('bloqueio', 'confirmado')
  );

create policy "barbearia: so o dono conclui ou cancela"
  on public.barbearia_agendamentos for update to authenticated
  using (public.tem_papel('barbearia'))
  with check (
    public.tem_papel('barbearia')
    and status in ('confirmado', 'cancelado', 'concluido', 'bloqueio')
  );

-- Horários ocupados pro site bloquear a grade: só dia/hora/status,
-- NUNCA nome ou WhatsApp de cliente.
create or replace view public.barbearia_horarios_ocupados
  with (security_invoker = false) as
  select data, hora_inicio, hora_fim, status
  from public.barbearia_agendamentos
  where status in ('confirmado', 'concluido', 'bloqueio');

grant select on public.barbearia_horarios_ocupados to anon, authenticated;

-- ------------------------------------------------------------
-- CONFERÊNCIA (o resultado aparece embaixo do "Success")
-- Tem que mostrar: voxellab = 1 pessoa, barbearia = 1 pessoa,
-- servicos = 9.
-- ------------------------------------------------------------
select
  (select count(*) from public.app_papeis where papel = 'voxellab')  as papel_voxellab,
  (select count(*) from public.app_papeis where papel = 'barbearia') as papel_barbearia,
  (select count(*) from public.barbearia_servicos)                   as servicos_cadastrados;

notify pgrst, 'reload schema';

commit;

-- ============================================================
-- CONFERÊNCIAS EXTRAS (opcional, rodar depois, uma de cada vez)
-- ============================================================
-- Quem tem qual papel:
-- select u.email, p.papel from public.app_papeis p
--   join auth.users u on u.id = p.user_id order by p.papel;
--
-- Políticas das tabelas (não pode sobrar nenhuma genérica
-- "authenticated using true" em voxellab_* nem barbearia_*):
-- select tablename, policyname, roles, cmd, qual
--   from pg_policies
--  where schemaname = 'public'
--    and (tablename like 'voxellab_%' or tablename like 'barbearia_%')
--  order by tablename, policyname;
--
-- Serviços como o visitante vê:
-- select id, nome, preco_cents, duracao_min, ativo
--   from public.barbearia_servicos order by ordem;
