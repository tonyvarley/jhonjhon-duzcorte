# Guia passo a passo — ligar a agenda de verdade

Tony, é um passo de cada vez, na ordem. No fim, o cliente agenda pelo
site **sem criar login** (só nome, WhatsApp, dia, hora e corte), fica
salvo online, e só o Jhon Jhon — com o login dele — vê a agenda e
troca preço, tempo e foto dos cortes. A VoxelLab fica trancada só pro
seu login: o login dele não abre nada da sua loja.

**Os dois logins (já estão escritos no arquivo do banco):**
- Você (gestão VoxelLab): `voxel@lab.com`
- Jhon Jhon (dono da barbearia): `jhonjhon@barbeiro.com`

> ⚠️ **Guarde bem as duas senhas.** Esses e-mails são só nomes de login,
> não são caixas de e-mail de verdade — então "esqueci minha senha" por
> e-mail **não funciona**. Se alguém esquecer, você redefine a senha
> pelo painel do Supabase (Authentication → Users → clica no usuário →
> redefine a senha).

Se algo der errado em qualquer passo: **não apague nada**, tire um print
da tela e mande pra gente olhar junto.

---

## Passo 1 — Criar o login do Jhon Jhon no Supabase

> Já criou esse usuário? Confere em Authentication → Users se
> `jhonjhon@barbeiro.com` está na lista e pula pro passo 2.

1. Entre no [Supabase](https://supabase.com) e abra o projeto **voxellab-3d**
   (o mesmo da sua loja — é dentro dele que a barbearia vai morar,
   separada pelas travas).
2. No menu da esquerda, clique em **Authentication**.
3. Clique em **Users** e depois no botão **Add user**.
4. Escolha **Create new user**.
5. No campo de e-mail, escreva exatamente:
   `jhonjhon@barbeiro.com`
6. Crie uma senha pra ele (anota num lugar seguro — ver o aviso acima).
7. Ligue a opção **Auto Confirm User** (confirmar automaticamente).
8. Clique em **Create user**.

Pronto: o login dele existe. Ele ainda não abre nada — as travas vêm no
próximo passo. (O seu login `voxel@lab.com` já existe, é o da gestão.)

## Passo 2 — Desativar o cadastro público

Isso impede qualquer pessoa de criar conta por fora. Só existirão os
dois logins acima.

1. Ainda em **Authentication**, clique em **Sign In / Providers**.
2. Clique em **Email**.
3. Desligue a opção **Allow new users to sign up**.
4. Salve, se aparecer botão de salvar.

## Passo 3 — Rodar o arquivo que instala tudo

Este arquivo cria a agenda, os serviços, a pasta de fotos da barbearia
**e** as travas que separam o seu login do dele. Os e-mails já estão
preenchidos nele — não precisa trocar nada.

1. No menu da esquerda, clique em **SQL Editor**.
2. Clique em **New query**.
3. Abra o arquivo `supabase/INSTALAR-TUDO.sql` desta pasta, copie
   **todo** o conteúdo e cole na tela do Supabase.
4. Clique em **Run** (ou aperte Ctrl+Enter).
5. Tem que aparecer **Success** e, embaixo, uma tabelinha com:
   `papel_voxellab = 1`, `papel_barbearia = 1`, `servicos_cadastrados = 9`.

Se aparecer um erro começando com **"PARE:"**, leia a frase — ela diz
exatamente o que falta (quase sempre é o login do passo 1 que não foi
criado, ou e-mail digitado diferente). Nesse caso nada foi alterado:
corrige e roda o arquivo de novo, inteiro. Pode rodar quantas vezes
precisar, ele não apaga agendamento nem desfaz edição do Jhon Jhon.

## Passo 4 — Colar a chave no site

1. No Supabase, clique na **engrenagem (Settings)** no menu da esquerda.
2. Clique em **API**.
3. Copie a chave chamada **anon public** (é um texto bem longo).
   ⚠️ É a **anon public**, nunca a `service_role`.
4. Abra o arquivo `js/data.js` do site e ache esta linha:
   ```js
   supabaseAnonKey: "", // <-- COLE A CHAVE "anon public" AQUI
   ```
5. Cole a chave entre as aspas:
   ```js
   supabaseAnonKey: "cole-a-chave-aqui",
   ```
6. Salve o arquivo. (A URL do projeto já está preenchida na linha de cima.)

A partir daí o site sai do modo demonstração: agenda de verdade, salva
online. Quando publicar, suba o site atualizado pro GitHub Pages como
sempre (ver README.md).

## Passo 5 — Testes obrigatórios (não pule!)

Faça nesta ordem, são 5 minutinhos:

1. **Sua loja continua de pé:** abra o catálogo da VoxelLab — tem que
   abrir normal, com produtos e preços. Depois entre na gestão com o
   seu login `voxel@lab.com`, edite qualquer coisinha de um produto e
   salve — tem que salvar igual a antes.
2. **Cliente agenda sem login:** abra o site da barbearia (de preferência
   no celular ou numa janela anônima), escolha um corte, um dia, um
   horário, coloque nome e WhatsApp e confirme. Tem que aparecer
   "Horário reservado!".
3. **O dono vê:** no site da barbearia, clique em **Área do barbeiro**
   e entre com `jhonjhon@barbeiro.com` e a senha do passo 1. O
   agendamento de teste tem que estar lá, com nome e WhatsApp.
4. **Horário ocupado some:** volte pro site como cliente (janela anônima)
   e tente o mesmo dia: o horário que você marcou tem que aparecer
   ocupado/riscado.
5. **Troca de foto:** ainda logado como Jhon Jhon, vá na aba
   **Serviços e fotos**, escolha uma foto num corte, toque em **Salvar**
   e confira no site se a foto trocou. Aproveita e testa mudar um preço
   (depois volta pro preço certo e salva de novo).
6. **A trava mais importante:** tente entrar na **gestão da VoxelLab**
   com o login do Jhon Jhon (`jhonjhon@barbeiro.com`). Ele **não pode**
   ver nem editar seus produtos — a tela tem que ficar vazia ou negar o
   acesso. E o contrário também: seu login `voxel@lab.com` na Área do
   barbeiro do site tem que ser recusado com o aviso de que não é o dono.
   Se algum dos dois abrir o que não deve, **pare e mande print** antes
   de divulgar o site.
7. Por fim, cancele o agendamento de teste na agenda dele (botão
   **Cancelar**) pra liberar o horário.

Passou nos 7? Tá pronto pra colocar o link na bio do Instagram
`@jhonjhon_duzcorte`. ✂

---

## Resumo de quem pode o quê (pra você explicar pro Jhon Jhon)

- **Cliente:** entra no site, escolhe corte, dia e hora, coloca nome e
  WhatsApp e agenda. Sem login, sem cadastro.
- **Jhon Jhon** (`jhonjhon@barbeiro.com`): vê a agenda, conclui, cancela,
  bloqueia horário e, na aba **Serviços e fotos**, muda preço, tempo,
  foto e esconde/mostra serviço — tudo do celular, sem depender de você.
- **Você** (`voxel@lab.com`): sua gestão da VoxelLab continua só sua.
  O login dele não abre nada da loja, e o seu não abre a agenda dele.
