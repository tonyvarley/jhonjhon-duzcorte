# JHONJHON DUZCORTE — site premium com agendamento

Site da barbearia do Jhon Jhon (Jacarecanga, Fortaleza): vitrine de serviços
com preços, agendamento online e área do barbeiro pra ver a agenda.
HTML + CSS + JS puro, sem build. Animações com GSAP + ScrollTrigger e
rolagem suave com Lenis (via CDN, com fallback: se o CDN falhar, o site
funciona do mesmo jeito, só sem as animações).

## Como abrir
- **Jeito rápido:** abra o `index.html` no navegador. Funciona, mas o ideal é servir a pasta:
- **Jeito certo (recomendado):** dentro desta pasta, rode `python3 -m http.server 8000`
  e abra `http://localhost:8000` no navegador (ou no celular, pelo IP do PC na mesma rede).

## Estrutura
```
index.html        página única do site
css/style.css     visual completo (paleta e fontes no :root)
js/data.js        DADOS EDITÁVEIS: WhatsApp, horário, serviços, preços, depoimentos
js/main.js        lógica: animações, detalhe, agendamento, área do barbeiro
assets/           logo.jpg (já colocada) + fotos (ver IMAGENS.md)
supabase/         INSTALAR-TUDO.sql — banco + travas (rodar no projeto voxellab-3d)
GUIA-PASSO-A-PASSO.md  como ligar a agenda real, um passo de cada vez
IMAGENS.md        lista de fotos que faltam, com nome e tamanho de cada uma
```
Os links de CSS/JS levam `?v=4`. A cada alteração publicada, aumente o
número (`?v=5`, `?v=6`...) no `index.html` pra ninguém ver versão antiga em cache.

## Agendamento — como funciona
Fluxo do cliente: serviço → dia (próximos 14 dias, domingo fechado) →
horário livre → nome + WhatsApp → confirma, vê o sucesso e cai no WhatsApp
do Jhon Jhon com a mensagem pronta.

Horário real da casa (blocos em `js/data.js`): **seg–sex 9h–12h e 14h–19h;
sáb 9h–12h30 e 14h–19h**; domingo fechado. O serviço precisa caber inteiro
num bloco — não atravessa a pausa do almoço nem passa das 19h (ex.: serviço
de 1h na semana começa no máximo 11h de manhã; no sábado, 11h30; à tarde,
18h). Serviço de 15 min ocupa um intervalo de 30 min na grade.

### Fica salvo? O Jhon Jhon consegue ver?
Depende do modo:

- **Modo demonstração (como está hoje, sem Supabase configurado):**
  o agendamento fica salvo **só no navegador de quem agendou**. Serve pra
  mostrar o site funcionando, mas o Jhon Jhon **não** vê o que o cliente
  marcou no celular dele, e o horário ocupado só some naquele aparelho.
- **Com o Supabase ligado (passo a passo abaixo):** o cliente agenda no
  celular dele e **fica salvo online, no banco**. O Jhon Jhon entra com o
  login dele de **qualquer aparelho** e vê a agenda completa (nome,
  serviço, hora, WhatsApp do cliente). E o horário marcado **some pra
  todo mundo** — outro cliente nem consegue escolher. Se duas pessoas
  tentarem o mesmo horário no mesmo segundo, o próprio banco barra a
  segunda. Nome e WhatsApp dos clientes ficam protegidos: quem visita o
  site só enxerga quais horários estão ocupados, nunca quem marcou.

## Área do barbeiro
Botão "Área do barbeiro" no topo (e no rodapé). Login de demonstração:
- **Usuário:** `jhonjhon`
- **Senha:** `1234`

Duas abas:
- **Agenda:** os agendamentos por dia, com cliente, serviço, hora e
  WhatsApp clicável; concluir, cancelar e bloquear horário manualmente.
- **Serviços e fotos:** o dono edita preço, duração, foto (upload do
  celular, com prévia) e ativo/inativo de cada corte. Salva e o site
  atualiza na hora. No modo demonstração, as edições ficam neste
  navegador; com o banco ligado, salvam de verdade (foto vai pra pasta
  `barbearia-fotos` do Storage).

O login `jhonjhon`/`1234` é só do modo demonstração. Com o Supabase
ligado, o login é o do dono criado no Auth — `jhonjhon@barbeiro.com` —
e o site confere o papel: login válido mas sem papel "barbearia"
(ex.: o da VoxelLab) não abre a agenda.

## O que é provisório (confirmar com o Jhon Jhon)
Tudo centralizado em `js/data.js`, troca em segundos:
- **WhatsApp `85 98694-5077`** — veio do Instagram dele; confirmar se é o número de agendamento.
- **Depoimentos** — textos de exemplo ("Cliente da casa"); trocar por avaliações reais.
- **Fotos dos serviços** — placeholders elegantes até chegarem as fotos reais (ver `IMAGENS.md`).

## Ligar a agenda real (Supabase dentro do projeto voxellab-3d)
O banco da barbearia mora **dentro do projeto voxellab-3d** que já existe
(limite de 2 projetos gratuitos), separado da loja por travas de papel:
tabelas `barbearia_*`, pasta de fotos `barbearia-fotos`, login do dono
`jhonjhon@barbeiro.com` só abre a barbearia e o login da gestão
`voxel@lab.com` só abre a VoxelLab. O catálogo público continua igual.

**Siga o [GUIA-PASSO-A-PASSO.md](GUIA-PASSO-A-PASSO.md)** — ele cobre, um
passo de cada vez: criar o login do dono no Auth, desativar cadastro
público, rodar `supabase/INSTALAR-TUDO.sql` (e-mails já preenchidos),
colar a chave anon em `js/data.js` (a URL já está preenchida) e os
testes de segurança obrigatórios. Não use o `supabase/schema.sql`
antigo — ele é só um aviso apontando pro arquivo certo.

## Como publicar de graça (GitHub Pages)
1. Criar um repositório no GitHub (ex.: `jhonjhon-duzcorte`).
2. Subir **todo o conteúdo desta pasta** pra raiz do repositório.
3. No repositório: Settings → Pages → Branch `main`, pasta `/ (root)` → Save.
4. Em 1–2 minutos o site fica no ar em `https://SEU-USUARIO.github.io/jhonjhon-duzcorte/`.
5. Depois é só colocar esse link na bio do Instagram `@jhonjhon_duzcorte`
   (substituindo o Linktree) — de preferência já com o Supabase ligado,
pra agenda valer de verdade desde o primeiro dia.

## Dados reais usados
Nome JHONJHON DUZCORTE · Instagram @jhonjhon_duzcorte (+1,1 mil seguidores,
segunda a sábado) · Tv. Isaura, 170 — Jacarecanga, Fortaleza · só o Jhon Jhon
de barbeiro (agenda única) · 9 serviços com preços e durações enviados pelo Tony.
