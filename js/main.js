/* ============================================================
   JHONJHON DUZCORTE — lógica do site
   Cliente agenda SEM login (nome + WhatsApp, dia, hora, corte).
   Quem altera é o dono: login só dele vê a agenda e edita preço,
   duração, foto e ativo/inativo de cada serviço.
   Com a anon key em data.js: tudo no Supabase (projeto voxellab-3d,
   tabelas barbearia_* separadas da loja por travas de papel).
   Sem a chave: modo demonstração em localStorage.
   ============================================================ */
(function () {
  "use strict";
  var CFG = window.JJ.config;
  var SERVICOS = window.JJ.servicos.slice();
  var SECOES = window.JJ.secoes;
  var reduzMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var desktopFino = window.matchMedia("(hover:hover) and (pointer:fine)").matches;
  var temGSAP = typeof window.gsap !== "undefined";
  if (temGSAP && window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function preco(v) { return "R$ " + v.toFixed(2).replace(".", ","); }
  function duracaoTexto(min) { return min >= 60 ? (min / 60) + "h" : min + " min"; }
  function servicoPorId(id) { return SERVICOS.filter(function (s) { return s.id === id; })[0]; }
  // Pro cliente só existe serviço ativo; o painel do dono vê todos.
  function servicosAtivos() { return SERVICOS.filter(function (s) { return s.ativo !== false; }); }
  // Foto que o dono subiu no painel (banco/demo) ganha do placeholder.
  function imagemServico(s) { return s.fotoUrl || s.imagem; }
  function secaoPorId(id) { return SECOES.filter(function (s) { return s.id === id; })[0]; }

  var toastTimer;
  function toast(msg) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 3400);
  }

  /* ---------------- camada de dados ----------------
     Com supabaseUrl/supabaseAnonKey em data.js: agenda real online
     (REST do Supabase, sem SDK). Sem config: demonstração local
     (localStorage, vale só neste navegador). A UI não muda. */
  var DB_KEY = "jj_agendamentos_v1";
  var TOKEN_KEY = "jj_sb_token";
  var usandoSupabase = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  var SB_URL = (CFG.supabaseUrl || "").replace(/\/$/, "");

  function lerLocal() {
    try { return JSON.parse(localStorage.getItem(DB_KEY)) || []; } catch (e) { return []; }
  }
  function gravarLocal(lista) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(lista)); } catch (e) { /* sem espaço: ignora */ }
  }
  function tokenBarbeiro() {
    try { return sessionStorage.getItem(TOKEN_KEY); } catch (e) { return null; }
  }
  // status interno do site <-> status no banco
  var STATUS_PARA_BANCO = { agendado: "confirmado", concluido: "concluido", bloqueado: "bloqueio" };
  var STATUS_DO_BANCO = { confirmado: "agendado", concluido: "concluido", bloqueio: "bloqueado" };

  function sbFetch(caminho, opcoes) {
    opcoes = opcoes || {};
    var headers = {
      "apikey": CFG.supabaseAnonKey,
      "Authorization": "Bearer " + (tokenBarbeiro() || CFG.supabaseAnonKey),
      "Content-Type": "application/json"
    };
    if (opcoes.prefer) headers["Prefer"] = opcoes.prefer;
    return fetch(SB_URL + caminho, {
      method: opcoes.method || "GET",
      headers: headers,
      body: opcoes.body ? JSON.stringify(opcoes.body) : undefined
    }).then(function (resp) {
      if (resp.ok) {
        return resp.status === 204 ? null : resp.json().catch(function () { return null; });
      }
      return resp.json().catch(function () { return {}; }).then(function (corpo) {
        var erro = new Error((corpo && (corpo.message || corpo.msg)) || ("Erro " + resp.status));
        erro.status = resp.status;
        erro.codigo = corpo && corpo.code;
        // 23P01 = constraint anti-choque do banco: horário acabou de ser ocupado
        if (resp.status === 409 || erro.codigo === "23P01") erro.conflito = true;
        if (resp.status === 401) { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} }
        throw erro;
      });
    });
  }
  function linhaParaAgendamento(linha) {
    var inicio = String(linha.hora_inicio).slice(0, 5);
    var fim = String(linha.hora_fim).slice(0, 5);
    return {
      id: linha.id || null,
      servicoId: linha.servico_id || null,
      servicoNome: linha.servico_nome || "",
      preco: linha.preco_cents != null ? linha.preco_cents / 100 : (linha.preco != null ? Number(linha.preco) : 0),
      duracaoMin: linha.duracao_min || (minutosDe(fim) - minutosDe(inicio)),
      dataISO: linha.data,
      hora: inicio,
      clienteNome: linha.cliente_nome || "",
      clienteWhats: linha.cliente_whatsapp || "",
      status: STATUS_DO_BANCO[linha.status] || "agendado"
    };
  }

  function listarAgendamentos() {
    if (!usandoSupabase) return Promise.resolve(lerLocal());
    var desde = isoDe(new Date());
    // Barbeiro logado lê a tabela (com nome/WhatsApp); visitante lê só a
    // view pública de ocupados (sem dados pessoais).
    var caminho = tokenBarbeiro()
      ? "/rest/v1/barbearia_agendamentos?select=*&status=neq.cancelado&data=gte." + desde + "&order=data.asc,hora_inicio.asc"
      : "/rest/v1/barbearia_horarios_ocupados?select=data,hora_inicio,hora_fim,status&data=gte." + desde + "&order=data.asc,hora_inicio.asc";
    return sbFetch(caminho).then(function (linhas) {
      return (linhas || []).map(linhaParaAgendamento);
    });
  }
  function criarAgendamento(ag) {
    if (!usandoSupabase) {
      var lista = lerLocal();
      ag.id = "ag-" + Date.now() + "-" + Math.floor(Math.random() * 9999);
      ag.criadoEm = new Date().toISOString();
      lista.push(ag);
      gravarLocal(lista);
      return Promise.resolve(ag);
    }
    // return=minimal: cliente sem login não tem leitura da tabela,
    // então não pedimos a linha de volta.
    return sbFetch("/rest/v1/barbearia_agendamentos", {
      method: "POST",
      prefer: "return=minimal",
      body: {
        servico_id: ag.servicoId,
        servico_nome: ag.servicoNome,
        preco_cents: Math.round((ag.preco || 0) * 100),
        duracao_min: ag.duracaoMin,
        data: ag.dataISO,
        hora_inicio: ag.hora,
        hora_fim: horaDe(minutosDe(ag.hora) + ag.duracaoMin),
        cliente_nome: ag.clienteNome || "",
        cliente_whatsapp: ag.clienteWhats || "",
        status: STATUS_PARA_BANCO[ag.status] || "confirmado"
      }
    }).then(function () { return ag; });
  }
  function atualizarAgendamento(id, mudancas) {
    if (!usandoSupabase) {
      var lista = lerLocal();
      lista.forEach(function (a) { if (a.id === id) Object.assign(a, mudancas); });
      gravarLocal(lista);
      return Promise.resolve();
    }
    var corpo = {};
    if (mudancas.status) corpo.status = STATUS_PARA_BANCO[mudancas.status] || mudancas.status;
    return sbFetch("/rest/v1/barbearia_agendamentos?id=eq." + encodeURIComponent(id), {
      method: "PATCH", prefer: "return=minimal", body: corpo
    });
  }
  function removerAgendamento(id) {
    if (!usandoSupabase) {
      gravarLocal(lerLocal().filter(function (a) { return a.id !== id; }));
      return Promise.resolve();
    }
    // No banco, cancelar/desbloquear = status 'cancelado' (libera o
    // horário e mantém o histórico). Ninguém apaga linha.
    return sbFetch("/rest/v1/barbearia_agendamentos?id=eq." + encodeURIComponent(id), {
      method: "PATCH", prefer: "return=minimal", body: { status: "cancelado" }
    });
  }
  // Login do barbeiro no Supabase Auth (e-mail + senha).
  function loginSupabase(email, senha) {
    return fetch(SB_URL + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { "apikey": CFG.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: senha })
    }).then(function (resp) {
      return resp.json().catch(function () { return {}; }).then(function (corpo) {
        if (!resp.ok || !corpo.access_token) throw new Error("E-mail ou senha não conferem.");
        try { sessionStorage.setItem(TOKEN_KEY, corpo.access_token); } catch (e) {}
        return true;
      });
    });
  }

  /* ---------------- serviços: banco, demo e foto ----------------
     No Supabase, os serviços vêm de barbearia_servicos (o dono edita
     preço/duração/foto/ativo no painel e o site acompanha). Sem
     banco, valem os de data.js + edições de demonstração guardadas
     neste navegador. Se a busca falhar, o site usa os locais. */
  var SERVICOS_KEY = "jj_servicos_v1";
  function lerOverridesDemo() {
    try { return JSON.parse(localStorage.getItem(SERVICOS_KEY)) || {}; } catch (e) { return {}; }
  }
  function aplicarOverridesDemo() {
    var ov = lerOverridesDemo();
    SERVICOS.forEach(function (s) {
      var o = ov[s.id];
      if (!o) return;
      if (o.preco != null) s.preco = o.preco;
      if (o.duracaoMin != null) s.duracaoMin = o.duracaoMin;
      if (o.ativo != null) s.ativo = o.ativo;
      if (o.fotoUrl) s.fotoUrl = o.fotoUrl;
    });
  }
  function linhaParaServico(linha) {
    var local = window.JJ.servicos.filter(function (s) { return s.id === linha.id; })[0] || {};
    return {
      id: linha.id,
      nome: linha.nome,
      secao: linha.secao,
      preco: (linha.preco_cents || 0) / 100,
      duracaoMin: linha.duracao_min,
      descricao: linha.descricao || local.descricao || "",
      destaques: Array.isArray(linha.destaques) && linha.destaques.length
        ? linha.destaques : (local.destaques || []),
      cores: { clara: linha.cor_clara || "#F7E3B0", forte: linha.cor_forte || "#F5B301" },
      imagem: local.imagem || ("assets/" + linha.id + ".jpg"),
      imagemTamanho: local.imagemTamanho || "900 × 1100",
      fotoUrl: linha.foto_url || null,
      ativo: linha.ativo !== false,
      ordem: linha.ordem || 0
    };
  }
  function carregarServicos() {
    if (!usandoSupabase) { aplicarOverridesDemo(); return Promise.resolve(false); }
    return sbFetch("/rest/v1/barbearia_servicos?select=*&order=ordem.asc")
      .then(function (linhas) {
        if (!linhas || !linhas.length) return false;
        SERVICOS = linhas.map(linhaParaServico);
        return true;
      })
      .catch(function () { return false; }); // sem internet: fica o local
  }
  // Confere se o login atual é mesmo o do dono (papel barbearia).
  // Login válido mas de outra pessoa (ex.: o da VoxelLab) NÃO vê agenda.
  function verificarPapelBarbearia() {
    if (!usandoSupabase) return Promise.resolve(true);
    return sbFetch("/rest/v1/rpc/tem_papel", {
      method: "POST", body: { p_papel: "barbearia" }
    }).then(function (r) { return r === true; });
  }
  function subirFotoServico(servicoId, arquivo) {
    var ext = (arquivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    var caminho = servicoId + "-" + Date.now() + "." + ext;
    return fetch(SB_URL + "/storage/v1/object/barbearia-fotos/" + caminho, {
      method: "POST",
      headers: {
        "apikey": CFG.supabaseAnonKey,
        "Authorization": "Bearer " + (tokenBarbeiro() || CFG.supabaseAnonKey),
        "Content-Type": arquivo.type || "image/jpeg",
        "x-upsert": "true"
      },
      body: arquivo
    }).then(function (resp) {
      if (!resp.ok) {
        return resp.json().catch(function () { return {}; }).then(function (corpo) {
          throw new Error((corpo && (corpo.message || corpo.error)) ||
            "O banco recusou a foto (confere se é JPG/PNG/WebP de até 5 MB).");
        });
      }
      return SB_URL + "/storage/v1/object/public/barbearia-fotos/" + caminho;
    });
  }
  // Salva preço/duração/ativo (e foto, se trocou) de um serviço.
  // dados: {preco, duracaoMin, ativo, fotoUrl?} — fotoUrl já subida.
  function salvarServico(id, dados) {
    if (!usandoSupabase) {
      var ov = lerOverridesDemo();
      ov[id] = Object.assign({}, ov[id], dados);
      try { localStorage.setItem(SERVICOS_KEY, JSON.stringify(ov)); }
      catch (e) { return Promise.reject(new Error("Sem espaço neste navegador pra guardar a foto da demonstração. Tenta uma foto menor.")); }
      var s = servicoPorId(id);
      if (s) Object.assign(s, dados);
      return Promise.resolve();
    }
    var corpo = {
      preco_cents: Math.round(dados.preco * 100),
      duracao_min: dados.duracaoMin,
      ativo: dados.ativo
    };
    if (dados.fotoUrl) corpo.foto_url = dados.fotoUrl;
    // return=representation: se a trava barrar (login sem papel),
    // volta lista vazia e a gente avisa em vez de fingir que salvou.
    return sbFetch("/rest/v1/barbearia_servicos?id=eq." + encodeURIComponent(id), {
      method: "PATCH", prefer: "return=representation", body: corpo
    }).then(function (linhas) {
      if (!linhas || !linhas.length) {
        throw new Error("Esse login não tem permissão pra editar os serviços da barbearia.");
      }
      var s2 = servicoPorId(id);
      if (s2) Object.assign(s2, dados);
    });
  }
  // Foto da demonstração: comprime no navegador pra caber no
  // localStorage. Se não der pra comprimir, usa o arquivo como veio.
  function fotoParaDemo(arquivo) {
    return new Promise(function (resolve, reject) {
      var leitor = new FileReader();
      leitor.onerror = function () { reject(new Error("Não consegui ler essa foto.")); };
      leitor.onload = function () {
        var dataUrl = leitor.result;
        try {
          var img = new Image();
          var resolvido = false;
          function terminar(valor) { if (!resolvido) { resolvido = true; resolve(valor); } }
          setTimeout(function () { terminar(dataUrl); }, 2500); // nunca trava o salvar
          img.onerror = function () { terminar(dataUrl); };
          img.onload = function () {
            try {
              var max = 900;
              var escala = Math.min(1, max / Math.max(img.width, img.height));
              var canvas = document.createElement("canvas");
              canvas.width = Math.round(img.width * escala);
              canvas.height = Math.round(img.height * escala);
              canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
              terminar(canvas.toDataURL("image/jpeg", 0.82));
            } catch (e) { terminar(dataUrl); }
          };
          img.src = dataUrl;
        } catch (e) { resolve(dataUrl); }
      };
      leitor.readAsDataURL(arquivo);
    });
  }


  /* ---------------- fotos do site (capas + foto do barbeiro) ----------------
     As capas das 3 seções e a foto da seção "O barbeiro" o dono troca
     no painel, igual às fotos dos serviços. No banco moram em
     barbearia_fotos_site (chave -> foto_url); sem foto lá, vale o
     arquivo de assets/ ou o espaço reservado elegante. */
  var FOTOS_SITE_DEFS = [
    { chave: "capa-na-regua", nome: "Capa — Na Régua", arquivo: "assets/secao-na-regua.jpg", tamanho: "1200 × 900" },
    { chave: "capa-cor-e-estilo", nome: "Capa — Cor & Estilo", arquivo: "assets/secao-cor-e-estilo.jpg", tamanho: "1200 × 900" },
    { chave: "capa-acabamento", nome: "Capa — Acabamento", arquivo: "assets/secao-acabamento.jpg", tamanho: "1200 × 900" },
    { chave: "foto-barbeiro", nome: "Sua foto (seção O barbeiro)", arquivo: "assets/jhonjhon.jpg", tamanho: "900 × 1100" }
  ];
  var FOTOS_SITE = {}; // { chave: fotoUrl }
  var FOTOS_SITE_KEY = "jj_fotos_site_v1";
  function lerFotosSiteDemo() {
    try { return JSON.parse(localStorage.getItem(FOTOS_SITE_KEY)) || {}; } catch (e) { return {}; }
  }
  function carregarFotosSite() {
    if (!usandoSupabase) { FOTOS_SITE = lerFotosSiteDemo(); return Promise.resolve(FOTOS_SITE); }
    return sbFetch("/rest/v1/barbearia_fotos_site?select=chave,foto_url")
      .then(function (linhas) {
        FOTOS_SITE = {};
        (linhas || []).forEach(function (l) { if (l.foto_url) FOTOS_SITE[l.chave] = l.foto_url; });
        return FOTOS_SITE;
      })
      .catch(function () { return FOTOS_SITE; }); // SQL ainda não rodado/sem internet: fica o atual
  }
  function imagemCapa(secao) { return FOTOS_SITE["capa-" + secao.id] || secao.capa; }
  function aplicarFotoBarbeiro() {
    var wrap = $(".sobre-foto");
    if (!wrap) return;
    var img = $("img", wrap);
    var url = FOTOS_SITE["foto-barbeiro"];
    if (url && img) {
      img.src = url;
      wrap.classList.remove("img-missing");
    } else if (img && img.getAttribute("src") !== "assets/jhonjhon.jpg") {
      img.src = "assets/jhonjhon.jpg";
      if (img.complete && img.naturalWidth === 0) wrap.classList.add("img-missing");
    }
  }
  // fotoUrl: string (salvar/trocar) ou null (remover, volta ao reservado)
  function salvarFotoSite(chave, fotoUrl) {
    if (!usandoSupabase) {
      var mapa = lerFotosSiteDemo();
      if (fotoUrl) mapa[chave] = fotoUrl; else delete mapa[chave];
      try { localStorage.setItem(FOTOS_SITE_KEY, JSON.stringify(mapa)); }
      catch (e) { return Promise.reject(new Error("Sem espaço neste navegador pra guardar a foto da demonstração. Tenta uma foto menor.")); }
      FOTOS_SITE = mapa;
      return Promise.resolve();
    }
    if (!fotoUrl) {
      return sbFetch("/rest/v1/barbearia_fotos_site?chave=eq." + encodeURIComponent(chave), {
        method: "DELETE", prefer: "return=representation"
      }).then(function (linhas) {
        if (!linhas || !linhas.length) throw new Error("Esse login não tem permissão pra mexer nas fotos do site.");
        delete FOTOS_SITE[chave];
      });
    }
    return sbFetch("/rest/v1/barbearia_fotos_site?on_conflict=chave", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=representation",
      body: { chave: chave, foto_url: fotoUrl, atualizado_em: new Date().toISOString() }
    }).then(function (linhas) {
      if (!linhas || !linhas.length) throw new Error("Esse login não tem permissão pra mexer nas fotos do site.");
      FOTOS_SITE[chave] = fotoUrl;
    });
  }

  /* ---------------- dias especiais (domingo liberado / folga) ----------------
     Domingo é fechado por padrão. Se o dono liberar um domingo no
     painel, ele aparece pro cliente com a grade de sábado. Se ele
     fechar um dia normal (folga/feriado), o dia sai da agenda.
     Exceções moram em barbearia_dias_especiais (banco) ou, no modo
     demonstração, neste navegador. Se a leitura falhar (ex.: SQL da
     atualização ainda não rodado), vale o comportamento de sempre:
     domingo fechado, resto aberto. */
  var DIAS_ESPECIAIS_KEY = "jj_dias_especiais_v1";
  var DIAS_ESPECIAIS = {}; // { "2026-12-20": true|false }
  function lerDiasEspeciaisDemo() {
    try { return JSON.parse(localStorage.getItem(DIAS_ESPECIAIS_KEY)) || {}; } catch (e) { return {}; }
  }
  function carregarDiasEspeciais() {
    if (!usandoSupabase) { DIAS_ESPECIAIS = lerDiasEspeciaisDemo(); return Promise.resolve(DIAS_ESPECIAIS); }
    return sbFetch("/rest/v1/barbearia_dias_especiais?select=data,aberto&data=gte." + isoDe(new Date()) + "&order=data.asc")
      .then(function (linhas) {
        DIAS_ESPECIAIS = {};
        (linhas || []).forEach(function (l) { DIAS_ESPECIAIS[l.data] = l.aberto === true; });
        return DIAS_ESPECIAIS;
      })
      .catch(function () { DIAS_ESPECIAIS = {}; return DIAS_ESPECIAIS; });
  }
  // Estado de um dia: exceção do dono manda; sem exceção, domingo
  // fechado e os outros dias abertos.
  function estadoDia(iso) {
    var domingo = dataDeIso(iso).getDay() === 0;
    var temExcecao = Object.prototype.hasOwnProperty.call(DIAS_ESPECIAIS, iso);
    var aberto = temExcecao ? DIAS_ESPECIAIS[iso] === true : !domingo;
    return { aberto: aberto, excecao: temExcecao, domingo: domingo };
  }
  // aberto: true (liberar) | false (fechar/folga) | null (voltar ao normal)
  function salvarDiaEspecial(iso, aberto) {
    if (!usandoSupabase) {
      var mapa = lerDiasEspeciaisDemo();
      if (aberto === null) delete mapa[iso]; else mapa[iso] = aberto;
      try { localStorage.setItem(DIAS_ESPECIAIS_KEY, JSON.stringify(mapa)); }
      catch (e) { return Promise.reject(new Error("Sem espaço neste navegador pra salvar a demonstração.")); }
      DIAS_ESPECIAIS = mapa;
      return Promise.resolve();
    }
    if (aberto === null) {
      return sbFetch("/rest/v1/barbearia_dias_especiais?data=eq." + encodeURIComponent(iso), {
        method: "DELETE", prefer: "return=representation"
      }).then(function (linhas) {
        if (!linhas || !linhas.length) throw new Error("Esse login não tem permissão pra mexer nos dias da barbearia.");
        delete DIAS_ESPECIAIS[iso];
      });
    }
    // Upsert: cria ou troca a exceção daquela data. return=representation
    // pra não fingir que salvou se a trava barrar.
    return sbFetch("/rest/v1/barbearia_dias_especiais?on_conflict=data", {
      method: "POST",
      prefer: "resolution=merge-duplicates,return=representation",
      body: { data: iso, aberto: aberto }
    }).then(function (linhas) {
      if (!linhas || !linhas.length) throw new Error("Esse login não tem permissão pra mexer nos dias da barbearia.");
      DIAS_ESPECIAIS[iso] = aberto;
    });
  }

  /* ---------------- datas e horários ---------------- */
  function isoDe(data) {
    var m = String(data.getMonth() + 1).padStart(2, "0");
    var d = String(data.getDate()).padStart(2, "0");
    return data.getFullYear() + "-" + m + "-" + d;
  }
  function dataDeIso(iso) {
    var p = iso.split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function dataBonita(iso) {
    return dataDeIso(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  }
  function minutosDe(hora) { var p = hora.split(":"); return +p[0] * 60 + +p[1]; }
  function horaDe(min) {
    return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
  }
  function proximosDias() {
    var dias = [], hoje = new Date();
    for (var i = 0; i < CFG.diasParaAgendar; i++) {
      var d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i);
      var iso = isoDe(d), est = estadoDia(iso);
      dias.push({ data: d, iso: iso, fechado: !est.aberto, domingo: est.domingo, excecao: est.excecao });
    }
    return dias;
  }
  // Blocos do dia: semana x sábado. Domingo liberado usa a grade de
  // sábado; dia fechado (domingo normal ou folga) não tem horário.
  function blocosDoDia(iso) {
    if (!estadoDia(iso).aberto) return [];
    var diaSemana = dataDeIso(iso).getDay();
    return (diaSemana === 6 || diaSemana === 0) ? CFG.horario.blocos.sabado : CFG.horario.blocos.semana;
  }
  // Horários possíveis p/ um serviço num dia, já marcando ocupados e passados.
  // O serviço precisa caber inteiro num bloco: não atravessa o almoço
  // (semana 12:00–14:00, sábado 12:30–14:00) nem passa das 19:00.
  function horariosDoDia(iso, duracaoMin, agendamentos) {
    var ocupados = agendamentos.filter(function (a) { return a.dataISO === iso; });
    var agora = new Date();
    var ehHoje = iso === isoDe(agora);
    var agoraMin = agora.getHours() * 60 + agora.getMinutes();
    var lista = [];
    blocosDoDia(iso).forEach(function (bloco) {
      var inicio = minutosDe(bloco.inicio);
      var ultimo = minutosDe(bloco.fim) - duracaoMin;
      for (var t = inicio; t <= ultimo; t += CFG.intervaloMin) {
        var livre = true;
        ocupados.forEach(function (a) {
          var aIni = minutosDe(a.hora), aFim = aIni + (a.duracaoMin || 30);
          if (t < aFim && t + duracaoMin > aIni) livre = false;
        });
        if (ehHoje && t <= agoraMin) livre = false;
        lista.push({ hora: horaDe(t), livre: livre });
      }
    });
    return lista;
  }

  /* ---------------- placeholders de imagem ---------------- */
  function prepararPlaceholder(wrap, arquivo, tamanho, rotulo) {
    var label = document.createElement("div");
    label.className = "ph-label";
    label.innerHTML = '<span class="ph-scissors" aria-hidden="true">✂</span>' +
      "<strong>" + esc(rotulo) + "</strong>" +
      "<code>" + esc(arquivo) + "</code>" +
      "<small>" + esc(tamanho) + " px</small>";
    wrap.appendChild(label);
    var img = $("img", wrap);
    if (!img) { wrap.classList.add("img-missing"); return; }
    function falhou() { wrap.classList.add("img-missing"); }
    img.addEventListener("error", falhou);
    if (img.complete && img.naturalWidth === 0) falhou();
  }
  $$(".ph-wrap[data-ph]").forEach(function (wrap) {
    prepararPlaceholder(wrap, wrap.getAttribute("data-ph"), wrap.getAttribute("data-ph-size"), wrap.getAttribute("data-ph-label"));
  });

  /* ---------------- vitrine de serviços ---------------- */
  var secoesWrap = $("#secoesWrap");
  var obsSecao = null;
  function renderVitrine() {
  secoesWrap.innerHTML = "";
  SECOES.forEach(function (secao, idx) {
    var itens = servicosAtivos().filter(function (s) { return s.secao === secao.id; });
    var sec = document.createElement("section");
    sec.className = "vitrine tema-" + secao.tema;
    sec.id = "secao-" + secao.id;
    sec.setAttribute("data-secao", secao.id);
    var cardsHtml = itens.map(function (s) {
      return '<button type="button" class="card" data-servico="' + s.id + '" ' +
        'style="--card-forte:' + s.cores.forte + ';--card-clara:' + s.cores.clara + '" ' +
        'aria-label="Ver detalhes de ' + esc(s.nome) + '">' +
        '<span class="card-img ph-wrap">' +
          '<span class="card-tag">' + esc(secao.titulo) + "</span>" +
          '<img src="' + imagemServico(s) + '" alt="' + esc(s.nome) + ' na JHONJHON DUZCORTE" width="900" height="800" loading="lazy">' +
        "</span>" +
        "<h3>" + esc(s.nome) + "</h3>" +
        '<span class="card-desc">' + esc(s.descricao) + "</span>" +
        '<span class="card-foot"><span class="card-preco">' + preco(s.preco) + "</span>" +
        '<span class="card-tempo">' + duracaoTexto(s.duracaoMin) + "</span></span>" +
        '<span class="card-cta">Ver detalhes →</span>' +
      "</button>";
    }).join("");
    sec.innerHTML =
      '<div class="vitrine-inner">' +
        '<div class="vitrine-top' + (idx % 2 ? " invertida" : "") + '">' +
          '<div class="vitrine-capa ph-wrap">' +
            '<img src="' + imagemCapa(secao) + '" alt="Seção ' + esc(secao.titulo) + ' da barbearia" width="1200" height="900" loading="lazy">' +
          "</div>" +
          '<div class="vitrine-info">' +
            '<p class="eyebrow">Seção 0' + (idx + 1) + "</p>" +
            '<h2 class="section-title" data-words>' + esc(secao.titulo) + "</h2>" +
            '<p class="vitrine-chamada">' + esc(secao.chamada) + "</p>" +
            "<p>" + esc(secao.texto) + "</p>" +
          "</div>" +
        "</div>" +
        '<div class="cards">' + cardsHtml + "</div>" +
      "</div>";
    secoesWrap.appendChild(sec);
    if (!FOTOS_SITE["capa-" + secao.id]) prepararPlaceholder($(".vitrine-capa", sec), secao.capa, secao.capaTamanho, "Capa — " + secao.titulo);
    $$(".card", sec).forEach(function (card) {
      var s = servicoPorId(card.getAttribute("data-servico"));
      if (!s.fotoUrl) prepararPlaceholder($(".card-img", card), s.imagem, s.imagemTamanho, s.nome);
      card.addEventListener("click", function (ev) { abrirDetalhe(s.id, ev.clientX, ev.clientY, true); });
    });
  });
  if (obsSecao) { obsSecao.disconnect(); $$(".vitrine").forEach(function (el) { obsSecao.observe(el); }); }
  }
  renderVitrine();

  /* barra de seções com pílula */
  var sectionBar = $("#sectionBar"), pill = $("#sectionPill");
  SECOES.forEach(function (secao, i) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = secao.titulo;
    b.setAttribute("data-ir-secao", secao.id);
    if (i === 0) b.classList.add("active");
    b.addEventListener("click", function () { rolarPara("#secao-" + secao.id); });
    sectionBar.appendChild(b);
  });
  function moverPill(btn) {
    if (!btn) return;
    pill.style.width = btn.offsetWidth + "px";
    pill.style.transform = "translateX(" + btn.offsetLeft + "px)";
    $$("button", sectionBar).forEach(function (b) { b.classList.toggle("active", b === btn); });
  }
  function pillInicial() { moverPill($("button.active", sectionBar)); }
  window.addEventListener("resize", pillInicial);
  if ("IntersectionObserver" in window) {
    obsSecao = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) {
          moverPill($('[data-ir-secao="' + e.target.getAttribute("data-secao") + '"]', sectionBar));
        }
      });
    }, { rootMargin: "-40% 0px -50% 0px" });
    $$(".vitrine").forEach(function (s) { obsSecao.observe(s); });
  }

  /* ---------------- depoimentos ---------------- */
  var depoTrack = $("#depoTrack");
  depoTrack.innerHTML = window.JJ.depoimentos.map(function (d) {
    return '<article class="depo"><div class="depo-stars" aria-label="Cinco estrelas">★★★★★</div>' +
      "<p>“" + esc(d.texto) + "”</p><footer>" + esc(d.autor) + "</footer></article>";
  }).join("");
  (function arrastar() {
    var apertado = false, startX = 0, startScroll = 0;
    depoTrack.addEventListener("pointerdown", function (e) {
      apertado = true; startX = e.clientX; startScroll = depoTrack.scrollLeft;
      depoTrack.classList.add("dragging");
    });
    window.addEventListener("pointermove", function (e) {
      if (apertado) depoTrack.scrollLeft = startScroll - (e.clientX - startX);
    });
    window.addEventListener("pointerup", function () {
      apertado = false; depoTrack.classList.remove("dragging");
    });
  })();

  /* ---------------- rolagem suave (Lenis) ---------------- */
  var lenis = null;
  if (typeof window.Lenis !== "undefined" && !reduzMovimento) {
    lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
    (function raf(time) { lenis.raf(time); requestAnimationFrame(raf); })(performance.now());
    if (temGSAP && window.ScrollTrigger) lenis.on("scroll", ScrollTrigger.update);
  }
  function rolarPara(alvo) {
    var el = typeof alvo === "string" ? $(alvo) : alvo;
    if (!el) return;
    if (lenis) lenis.scrollTo(el, { offset: -80 });
    else el.scrollIntoView({ behavior: reduzMovimento ? "auto" : "smooth" });
  }
  $$('a[href^="#"]').forEach(function (a) {
    a.addEventListener("click", function (e) {
      var href = a.getAttribute("href");
      if (href.length > 1 && $(href)) { e.preventDefault(); fecharMenu(); rolarPara(href); }
    });
  });

  /* ---------------- header / menu mobile ---------------- */
  var header = $("#header");
  window.addEventListener("scroll", function () {
    header.classList.toggle("scrolled", window.scrollY > 40);
  }, { passive: true });
  var menuBtn = $("#menuBtn"), menuMobile = $("#menuMobile");
  function fecharMenu() {
    menuMobile.classList.remove("open");
    menuBtn.classList.remove("open");
    menuBtn.setAttribute("aria-expanded", "false");
    menuMobile.setAttribute("aria-hidden", "true");
    document.body.classList.remove("locked");
    if (lenis) lenis.start();
  }
  menuBtn.addEventListener("click", function () {
    var abrir = !menuMobile.classList.contains("open");
    if (!abrir) { fecharMenu(); return; }
    menuMobile.classList.add("open");
    menuBtn.classList.add("open");
    menuBtn.setAttribute("aria-expanded", "true");
    menuMobile.setAttribute("aria-hidden", "false");
    document.body.classList.add("locked");
    if (lenis) lenis.stop();
  });

  /* ---------------- faíscas douradas ---------------- */
  $$(".hero-sparks").forEach(function (box) {
    if (reduzMovimento) return;
    for (var i = 0; i < 18; i++) {
      var s = document.createElement("i");
      s.style.left = (Math.random() * 100) + "%";
      s.style.animationDuration = (5 + Math.random() * 6) + "s";
      s.style.animationDelay = (Math.random() * 7) + "s";
      var tam = 2 + Math.random() * 3;
      s.style.width = tam + "px"; s.style.height = tam + "px";
      box.appendChild(s);
    }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) {
        $$("i", box).forEach(function (p) {
          p.style.animationPlayState = e[0].isIntersecting ? "running" : "paused";
        });
      }).observe(box);
    }
  });

  /* ---------------- detalhe do serviço ---------------- */
  var detailOverlay = $("#detailOverlay"), detailBg = $("#detailBg"),
      detailContent = $("#detailContent"), detailGiant = $("#detailGiant");
  var detalheAtual = null, detalhePonto = { x: innerWidth / 2, y: innerHeight / 2 };

  function letrasHtml(texto) {
    return texto.split("").map(function (c) {
      return '<span class="ch">' + (c === " " ? "&nbsp;" : esc(c)) + "</span>";
    }).join("");
  }
  function renderDetalhe(s) {
    var secao = secaoPorId(s.secao);
    detailBg.style.background = "linear-gradient(150deg," + s.cores.forte + " 0%,#141414 62%,#0A0A0A 100%)";
    detailGiant.textContent = s.nome.split(" ")[0];
    detailContent.innerHTML =
      '<div class="detail-inner">' +
        '<div class="detail-img ph-wrap">' +
          '<img src="' + imagemServico(s) + '" alt="' + esc(s.nome) + ' na JHONJHON DUZCORTE" width="900" height="1000">' +
        "</div>" +
        "<div>" +
          '<p class="detail-secao">' + esc(secao.titulo) + " · com o Jhon Jhon</p>" +
          '<h2 class="detail-nome">' + letrasHtml(s.nome) + "</h2>" +
          '<p class="detail-desc">' + esc(s.descricao) + "</p>" +
          '<div class="detail-meta"><span class="detail-preco">' + preco(s.preco) + "</span>" +
          '<span class="detail-tempo">' + duracaoTexto(s.duracaoMin) + " de cadeira</span></div>" +
          '<ul class="detail-destaques">' +
            s.destaques.map(function (d) { return "<li>" + esc(d) + "</li>"; }).join("") +
          "</ul>" +
          '<button type="button" class="btn btn-gold btn-big" id="detailAgendar">Agendar este serviço</button>' +
        "</div>" +
      "</div>";
    if (!s.fotoUrl) prepararPlaceholder($(".detail-img", detailContent), s.imagem, s.imagemTamanho, s.nome);
    $("#detailAgendar").addEventListener("click", function () {
      fecharDetalhe(false);
      abrirAgendamento(s.id);
    });
    if (temGSAP && !reduzMovimento) {
      gsap.fromTo(".detail-nome .ch", { yPercent: 110, opacity: 0 },
        { yPercent: 0, opacity: 1, duration: .7, stagger: .028, ease: "power3.out", delay: .15 });
      gsap.fromTo(".detail-destaques li", { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: .5, stagger: .1, ease: "power2.out", delay: .45 });
      gsap.fromTo(".detail-img", { y: 34, opacity: 0 },
        { y: 0, opacity: 1, duration: .7, ease: "power3.out", delay: .1 });
    }
  }
  function abrirDetalhe(id, x, y, empurrarHash) {
    var s = servicoPorId(id);
    if (!s || s.ativo === false) return;
    detalheAtual = id;
    detalhePonto = { x: x == null ? innerWidth / 2 : x, y: y == null ? innerHeight / 2 : y };
    renderDetalhe(s);
    detailOverlay.classList.add("open");
    detailOverlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("locked");
    if (lenis) lenis.stop();
    var raio = Math.hypot(Math.max(detalhePonto.x, innerWidth - detalhePonto.x),
                          Math.max(detalhePonto.y, innerHeight - detalhePonto.y));
    if (temGSAP && !reduzMovimento) {
      gsap.fromTo(detailBg,
        { clipPath: "circle(0px at " + detalhePonto.x + "px " + detalhePonto.y + "px)" },
        { clipPath: "circle(" + raio + "px at " + detalhePonto.x + "px " + detalhePonto.y + "px)",
          duration: .85, ease: "power3.inOut" });
      gsap.fromTo(detailContent, { opacity: 0 }, { opacity: 1, duration: .5, delay: .3 });
    } else {
      detailBg.style.clipPath = "circle(" + raio + "px at " + detalhePonto.x + "px " + detalhePonto.y + "px)";
    }
    if (empurrarHash && location.hash !== "#" + id) history.pushState(null, "", "#" + id);
    $("#detailClose").focus({ preventScroll: true });
  }
  function fecharDetalhe(voltarHash) {
    if (!detailOverlay.classList.contains("open")) return;
    var terminar = function () {
      detailOverlay.classList.remove("open");
      detailOverlay.setAttribute("aria-hidden", "true");
      document.body.classList.remove("locked");
      if (lenis) lenis.start();
      detalheAtual = null;
    };
    if (temGSAP && !reduzMovimento) {
      gsap.to(detailContent, { opacity: 0, duration: .25 });
      gsap.to(detailBg, {
        clipPath: "circle(0px at " + detalhePonto.x + "px " + detalhePonto.y + "px)",
        duration: .65, ease: "power3.inOut", delay: .1, onComplete: terminar
      });
    } else terminar();
    if (voltarHash !== false && detalheAtual && location.hash === "#" + detalheAtual) {
      history.pushState(null, "", location.pathname + location.search);
    }
  }
  function navegarDetalhe(dir) {
    if (!detalheAtual) return;
    var ativos = servicosAtivos();
    var idx = ativos.findIndex(function (s) { return s.id === detalheAtual; });
    var prox = ativos[(idx + dir + ativos.length) % ativos.length];
    detalheAtual = prox.id;
    renderDetalhe(prox);
    history.replaceState(null, "", "#" + prox.id);
  }
  $("#detailClose").addEventListener("click", function () { fecharDetalhe(true); });
  $("#detailPrev").addEventListener("click", function () { navegarDetalhe(-1); });
  $("#detailNext").addEventListener("click", function () { navegarDetalhe(1); });
  (function swipeDetalhe() {
    var x0 = null;
    detailOverlay.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    detailOverlay.addEventListener("touchend", function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 60) navegarDetalhe(dx < 0 ? 1 : -1);
      x0 = null;
    }, { passive: true });
  })();
  window.addEventListener("hashchange", function () {
    var id = location.hash.replace("#", "");
    if (servicoPorId(id)) {
      if (detalheAtual !== id) abrirDetalhe(id, null, null, false);
    } else if (detailOverlay.classList.contains("open")) {
      fecharDetalhe(false);
    }
  });

  /* ---------------- agendamento ---------------- */
  var bookingOverlay = $("#bookingOverlay"), bookingBody = $("#bookingBody");
  var bk = { passo: 1, servicoId: null, dataISO: null, hora: null, nome: "", whats: "" };

  function abrirAgendamento(servicoId) {
    fecharMenu();
    bk = { passo: servicoId ? 2 : 1, servicoId: servicoId || null, dataISO: null, hora: null, nome: bk.nome, whats: bk.whats };
    bookingOverlay.classList.add("open");
    bookingOverlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("locked");
    if (lenis) lenis.stop();
    bookingBody.innerHTML = '<p style="color:var(--muted-claro)">Carregando a agenda…</p>';
    carregarDiasEspeciais().then(renderAgendamento);
  }
  function fecharAgendamento() {
    bookingOverlay.classList.remove("open");
    bookingOverlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("locked");
    if (lenis) lenis.start();
  }
  $$("[data-agendar]").forEach(function (b) {
    b.addEventListener("click", function () { abrirAgendamento(null); });
  });
  $("#bookingClose").addEventListener("click", fecharAgendamento);
  bookingOverlay.addEventListener("click", function (e) { if (e.target === bookingOverlay) fecharAgendamento(); });

  function marcarPassos() {
    $$("#bookingSteps li").forEach(function (li) {
      var n = +li.getAttribute("data-step");
      li.classList.toggle("active", n === bk.passo);
      li.classList.toggle("done", n < bk.passo);
    });
  }
  function navHtml(textoContinuar, podeContinuar) {
    return '<div class="booking-nav">' +
      (bk.passo > 1 ? '<button type="button" class="btn btn-outline" id="bkVoltar">Voltar</button>' : "") +
      '<button type="button" class="btn btn-gold" id="bkContinuar"' + (podeContinuar ? "" : " disabled") + ">" +
      textoContinuar + "</button></div>";
  }
  function ligarNav(aoContinuar) {
    var voltar = $("#bkVoltar"), continuar = $("#bkContinuar");
    if (voltar) voltar.addEventListener("click", function () { bk.passo--; renderAgendamento(); });
    if (continuar) continuar.addEventListener("click", aoContinuar);
  }

  function renderAgendamento() {
    marcarPassos();
    if (bk.passo === 1) {
      bookingBody.innerHTML = '<div class="opt-grid">' + servicosAtivos().map(function (s) {
        return '<button type="button" class="opt' + (bk.servicoId === s.id ? " selected" : "") + '" data-bk-servico="' + s.id + '">' +
          "<span><strong>" + esc(s.nome) + "</strong><small>" + esc(secaoPorId(s.secao).titulo) +
          " · " + duracaoTexto(s.duracaoMin) + "</small></span>" +
          '<span class="opt-preco">' + preco(s.preco) + "</span></button>";
      }).join("") + "</div>" + navHtml("Escolher o dia →", !!bk.servicoId);
      $$("[data-bk-servico]", bookingBody).forEach(function (b) {
        b.addEventListener("click", function () {
          bk.servicoId = b.getAttribute("data-bk-servico");
          bk.hora = null;
          renderAgendamento();
        });
      });
      ligarNav(function () { bk.passo = 2; renderAgendamento(); });
    }
    else if (bk.passo === 2) {
      var s2 = servicoPorId(bk.servicoId);
      var dias = proximosDias();
      bookingBody.innerHTML =
        '<p style="color:var(--muted-claro);margin-bottom:1.1rem">Serviço: <strong style="color:var(--offwhite)">' +
        esc(s2.nome) + "</strong> · " + preco(s2.preco) + " · " + duracaoTexto(s2.duracaoMin) + "</p>" +
        '<div class="dias">' + dias.filter(function (d) {
          // Domingo fechado nem aparece; só entra se o dono liberou.
          return !(d.domingo && d.fechado);
        }).map(function (d) {
          var sel = bk.dataISO === d.iso;
          var rotulo = d.fechado ? "folga"
            : (d.domingo ? "aberto!" : d.data.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""));
          return '<button type="button" class="dia' + (sel ? " selected" : "") +
            (d.domingo && !d.fechado ? " dia-liberado" : "") + '" data-bk-dia="' + d.iso + '"' +
            (d.fechado ? " disabled" : "") + ">" +
            "<small>" + d.data.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "") + "</small>" +
            "<strong>" + d.data.getDate() + "</strong>" +
            "<span>" + rotulo + "</span>" +
          "</button>";
        }).join("") + "</div>" +
        '<p style="color:var(--muted-claro);font-size:.9rem">' + CFG.horario.texto +
        ". Domingo só aparece aqui quando o Jhon Jhon libera na agenda.</p>" +
        navHtml("Ver horários →", !!bk.dataISO);
      $$("[data-bk-dia]", bookingBody).forEach(function (b) {
        b.addEventListener("click", function () {
          bk.dataISO = b.getAttribute("data-bk-dia");
          bk.hora = null;
          renderAgendamento();
        });
      });
      ligarNav(function () { bk.passo = 3; renderAgendamento(); });
    }
    else if (bk.passo === 3) {
      var s3 = servicoPorId(bk.servicoId);
      bookingBody.innerHTML = '<p style="color:var(--muted-claro)">Carregando horários…</p>';
      listarAgendamentos().then(function (ags) {
        if (bk.passo !== 3) return;
        var horarios = horariosDoDia(bk.dataISO, s3.duracaoMin, ags);
        var algumLivre = horarios.some(function (h) { return h.livre; });
        bookingBody.innerHTML =
          '<p style="color:var(--muted-claro)"><strong style="color:var(--offwhite);text-transform:capitalize">' +
          esc(dataBonita(bk.dataISO)) + "</strong> · " + esc(s3.nome) + " (" + duracaoTexto(s3.duracaoMin) + ")</p>" +
          (algumLivre
            ? '<div class="horas">' + horarios.map(function (h) {
                return '<button type="button" class="hora' + (bk.hora === h.hora ? " selected" : "") +
                  '" data-bk-hora="' + h.hora + '"' + (h.livre ? "" : " disabled") + ">" + h.hora + "</button>";
              }).join("") + "</div>"
            : '<div class="vazio" style="margin-top:1.2rem">Nenhum horário livre nesse dia. Tenta outro dia 😉</div>') +
          navHtml("Quase lá →", !!bk.hora);
        $$("[data-bk-hora]", bookingBody).forEach(function (b) {
          b.addEventListener("click", function () { bk.hora = b.getAttribute("data-bk-hora"); renderAgendamento(); });
        });
        ligarNav(function () { bk.passo = 4; renderAgendamento(); });
      }).catch(function () {
        if (bk.passo !== 3) return;
        bookingBody.innerHTML = '<div class="vazio">Não consegui carregar os horários agora. ' +
          'Confere sua internet e tenta de novo 🙏</div>' + navHtml("Tentar de novo", true);
        ligarNav(function () { renderAgendamento(); });
      });
    }
    else if (bk.passo === 4) {
      var s4 = servicoPorId(bk.servicoId);
      bookingBody.innerHTML =
        '<div class="resumo">' +
          "<p><span>Serviço</span><strong>" + esc(s4.nome) + "</strong></p>" +
          '<p><span>Dia</span><strong style="text-transform:capitalize">' + esc(dataBonita(bk.dataISO)) + "</strong></p>" +
          "<p><span>Hora</span><strong>" + esc(bk.hora) + " (" + duracaoTexto(s4.duracaoMin) + ")</strong></p>" +
          "<p><span>Valor</span><strong>" + preco(s4.preco) + "</strong></p>" +
        "</div>" +
        '<div class="campo"><label for="bkNome">Seu nome</label>' +
          '<input id="bkNome" type="text" autocomplete="name" placeholder="Como o Jhon Jhon te chama?" value="' + esc(bk.nome) + '"></div>' +
        '<div class="campo"><label for="bkWhats">Seu WhatsApp (com DDD)</label>' +
          '<input id="bkWhats" type="tel" autocomplete="tel" inputmode="tel" placeholder="85 99999-9999" value="' + esc(bk.whats) + '">' +
          '<p class="erro" id="bkErro"></p></div>' +
        navHtml("Confirmar agendamento ✂", true);
      ligarNav(confirmarAgendamento);
      setTimeout(function () { var i = $("#bkNome"); if (i && !bk.nome) i.focus({ preventScroll: true }); }, 350);
    }
  }

  function confirmarAgendamento() {
    var nome = $("#bkNome").value.trim();
    var whats = $("#bkWhats").value.replace(/\D/g, "");
    var erro = $("#bkErro");
    bk.nome = nome; bk.whats = $("#bkWhats").value;
    if (nome.length < 2) { erro.textContent = "Me diz seu nome pra reservar a cadeira 🙂"; $("#bkNome").focus(); return; }
    if (whats.length < 10 || whats.length > 13) { erro.textContent = "Confere o WhatsApp com DDD, por favor."; $("#bkWhats").focus(); return; }
    erro.textContent = "";
    var s = servicoPorId(bk.servicoId);
    Promise.all([carregarServicos(), carregarDiasEspeciais()]).then(function () {
      if (!estadoDia(bk.dataISO).aberto) {
        toast("Esse dia acabou de fechar na agenda. Escolhe outro 🙏");
        bk.dataISO = null; bk.hora = null; bk.passo = 2; renderAgendamento();
        return null;
      }
      s = servicoPorId(bk.servicoId);
      if (!s || s.ativo === false) {
        erro.textContent = "Esse serviço não está disponível agora. Escolhe outro, por favor.";
        bk.passo = 1; renderAgendamento();
        return null;
      }
      return listarAgendamentos();
    }).then(function (ags) {
      if (!ags) return;
      var aindaLivre = horariosDoDia(bk.dataISO, s.duracaoMin, ags)
        .some(function (h) { return h.hora === bk.hora && h.livre; });
      if (!aindaLivre) {
        toast("Ops! Esse horário acabou de ser ocupado. Escolhe outro 🙏");
        bk.hora = null; bk.passo = 3; renderAgendamento();
        return;
      }
      return criarAgendamento({
        servicoId: s.id, servicoNome: s.nome, dataISO: bk.dataISO, hora: bk.hora,
        duracaoMin: s.duracaoMin, preco: s.preco,
        clienteNome: nome, clienteWhats: whats, status: "agendado"
      }).then(function () { mostrarSucesso(s, nome); });
    }).catch(function (e) {
      if (e && e.conflito) {
        toast("Ops! Esse horário acabou de ser ocupado. Escolhe outro 🙏");
        bk.hora = null; bk.passo = 3; renderAgendamento();
      } else {
        erro.textContent = "Não consegui salvar agora. Confere a internet e tenta de novo — ou chama no Instagram.";
      }
    });
  }
  function mostrarSucesso(s, nome) {
    $$("#bookingSteps li").forEach(function (li) { li.classList.add("done"); li.classList.remove("active"); });
    bookingBody.innerHTML =
      '<div class="sucesso">' +
        '<div class="sucesso-icone" aria-hidden="true">✂</div>' +
        "<h3>Horário reservado!</h3>" +
        "<p>" + esc(nome.split(" ")[0]) + ", sua cadeira tá guardada: <strong style='color:var(--offwhite)'>" +
        esc(s.nome) + "</strong>, <span style='text-transform:capitalize'>" + esc(dataBonita(bk.dataISO)) +
        "</span> às " + esc(bk.hora) + ".<br>Te esperamos na cadeira! Qualquer dúvida, chama no Instagram:</p>" +
        '<a class="btn btn-gold btn-big" href="' + CFG.instagramUrl + '" target="_blank" rel="noopener">Ver o Instagram</a>' +
        '<button type="button" class="btn btn-outline" id="bkFechar">Voltar pro site</button>' +
      "</div>";
    $("#bkFechar").addEventListener("click", fecharAgendamento);
  }

  /* ---------------- área do barbeiro ---------------- */
  var adminOverlay = $("#adminOverlay"), adminBody = $("#adminBody");
  var ADMIN_KEY = "jj_admin_logado";
  function abrirAdmin() {
    fecharMenu();
    adminOverlay.classList.add("open");
    adminOverlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("locked");
    if (lenis) lenis.stop();
    if (usandoSupabase) {
      if (!tokenBarbeiro()) { renderLogin(); return; }
      verificarPapelBarbearia().then(function (ok) {
        if (ok) renderAgenda();
        else { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {} renderLogin("Esse login não é o do dono da barbearia, então a agenda não abre pra ele."); }
      }).catch(function () { renderLogin(); });
    }
    else if (sessionStorage.getItem(ADMIN_KEY) === "1") renderAgenda();
    else renderLogin();
  }
  function fecharAdmin() {
    adminOverlay.classList.remove("open");
    adminOverlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("locked");
    if (lenis) lenis.start();
  }
  ["btnAreaBarbeiro", "btnAreaBarbeiroMobile", "btnAreaBarbeiroFooter"].forEach(function (id) {
    var b = document.getElementById(id);
    if (b) b.addEventListener("click", abrirAdmin);
  });
  $("#adminClose").addEventListener("click", fecharAdmin);
  adminOverlay.addEventListener("click", function (e) { if (e.target === adminOverlay) fecharAdmin(); });

  function renderLogin(aviso) {
    adminBody.innerHTML =
      '<p class="eyebrow">Área do barbeiro</p>' +
      '<h2 class="panel-title">E aí, <em>Jhon Jhon</em></h2>' +
      '<div class="campo"><label for="admUsuario">' + (usandoSupabase ? "E-mail" : "Usuário") + '</label>' +
        '<input id="admUsuario" type="' + (usandoSupabase ? "email" : "text") + '" autocomplete="username" placeholder="' +
        (usandoSupabase ? "jhonjhon@barbeiro.com" : "jhonjhon") + '"></div>' +
      '<div class="campo"><label for="admSenha">Senha</label>' +
        '<input id="admSenha" type="password" autocomplete="current-password" placeholder="••••">' +
        '<p class="erro" id="admErro"></p></div>' +
      '<button type="button" class="btn btn-gold btn-big" id="admEntrar" style="width:100%">Entrar na agenda</button>' +
      (aviso ? '<p class="erro">' + esc(aviso) + "</p>" : "") +
      (usandoSupabase
        ? '<p class="demo-aviso">Agenda online ligada: os agendamentos dos clientes aparecem aqui, de qualquer aparelho. Só o login do dono da barbearia abre esta área.</p>'
        : '<p class="demo-aviso">Acesso de demonstração neste aparelho. Quando a agenda online for ligada, o login passa a ser o oficial do Jhon Jhon.</p>');
    function tentar() {
      var u = $("#admUsuario").value.trim();
      var senha = $("#admSenha").value;
      if (usandoSupabase) {
        $("#admErro").textContent = "Entrando…";
        loginSupabase(u, senha)
          .then(verificarPapelBarbearia)
          .then(function (ok) {
            if (ok) { renderAgenda(); return; }
            try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
            $("#admErro").textContent = "Login certo, mas esse usuário não é o dono da barbearia. A agenda só abre pro login dele.";
          })
          .catch(function (e) {
          $("#admErro").textContent = e.message || "Não consegui entrar. Tenta de novo.";
        });
        return;
      }
      if (u.toLowerCase() === CFG.loginDemo.usuario && senha === CFG.loginDemo.senha) {
        sessionStorage.setItem(ADMIN_KEY, "1");
        renderAgenda();
      } else {
        $("#admErro").textContent = "Usuário ou senha não conferem.";
      }
    }
    $("#admEntrar").addEventListener("click", tentar);
    $("#admSenha").addEventListener("keydown", function (e) { if (e.key === "Enter") tentar(); });
  }

  function erroAgenda() { toast("Não consegui salvar. Confere a internet e tenta de novo."); }
  function adminTabsHtml(ativa) {
    return '<div class="admin-tabs" role="tablist" aria-label="Área do barbeiro">' +
      '<button type="button" role="tab" data-admin-tab="agenda" class="' +
        (ativa === "agenda" ? "active" : "") + '">Agenda</button>' +
      '<button type="button" role="tab" data-admin-tab="servicos" class="' +
        (ativa === "servicos" ? "active" : "") + '">Serviços e fotos</button>' +
      '<button type="button" role="tab" data-admin-tab="fotos-site" class="' +
        (ativa === "fotos-site" ? "active" : "") + '">Fotos do site</button>' +
      '<button type="button" role="tab" data-admin-tab="dias" class="' +
        (ativa === "dias" ? "active" : "") + '">Dias especiais</button></div>';
  }
  function ligarAdminTabs() {
    $$("[data-admin-tab]", adminBody).forEach(function (b) {
      b.addEventListener("click", function () {
        var aba = b.getAttribute("data-admin-tab");
        if (aba === "servicos") renderServicosAdmin();
        else if (aba === "fotos-site") renderFotosSiteAdmin();
        else if (aba === "dias") renderDiasAdmin();
        else renderAgenda();
      });
    });
    var sair = $("#admSair");
    if (sair) sair.addEventListener("click", function () {
      sessionStorage.removeItem(ADMIN_KEY);
      try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
      fecharAdmin();
    });
  }
  function renderServicosAdmin() {
    adminBody.innerHTML = '<p style="color:var(--muted-claro)">Carregando serviços…</p>';
    // Logado, a busca traz também os desativados (pra reativar).
    carregarServicos().then(function () {
      var itens = SERVICOS.map(function (s) {
        return '<div class="servico-edit" data-edit="' + s.id + '">' +
          '<div class="servico-edit-foto"><img src="' + imagemServico(s) + '" alt="Foto de ' +
            esc(s.nome) + '" width="120" height="140">' +
            '<label class="mini-btn foto-btn">Trocar foto' +
              '<input type="file" accept="image/jpeg,image/png,image/webp" data-foto="' + s.id + '" hidden>' +
            "</label></div>" +
          '<div class="servico-edit-campos">' +
            "<h3>" + esc(s.nome) + "</h3>" +
            '<div class="servico-edit-linha">' +
              '<label>Preço (R$)<input type="number" min="0" step="0.50" inputmode="decimal" ' +
                'data-preco="' + s.id + '" value="' + s.preco.toFixed(2) + '"></label>' +
              '<label>Duração (min)<input type="number" min="5" max="240" step="5" inputmode="numeric" ' +
                'data-duracao="' + s.id + '" value="' + s.duracaoMin + '"></label>' +
              '<label class="ativo-check"><input type="checkbox" data-ativo="' + s.id + '"' +
                (s.ativo !== false ? " checked" : "") + "> Aparece no site</label>" +
            "</div>" +
            '<div class="servico-edit-acoes">' +
              '<button type="button" class="btn btn-gold btn-small" data-salvar-servico="' + s.id + '">Salvar</button>' +
              '<span class="servico-feedback" data-feedback="' + s.id + '" role="status"></span>' +
            "</div>" +
          "</div></div>";
      }).join("");

      adminBody.innerHTML =
        '<div class="admin-head"><div><p class="eyebrow">Área do barbeiro</p>' +
        '<h2 class="panel-title" style="margin-bottom:0">Serviços <em>e fotos</em></h2></div>' +
        '<button type="button" class="mini-btn" id="admSair">Sair</button></div>' +
        adminTabsHtml("servicos") +
        '<p class="servicos-ajuda">Muda o preço, o tempo ou a foto e toca em Salvar — o site atualiza na hora. ' +
        "Desmarcar “Aparece no site” esconde o serviço dos clientes sem apagar nada.</p>" +
        itens +
        (usandoSupabase
          ? '<p class="demo-aviso">Salvando direto no banco: vale pra todo mundo que abrir o site.</p>'
          : '<p class="demo-aviso">Modo demonstração: as mudanças ficam salvas só neste navegador, pra testar. ' +
            "Com o banco ligado, salvam de verdade e a foto vai pra pasta da barbearia.</p>");
      ligarAdminTabs();
      // Prévia da foto escolhida, antes de salvar.
      $$("[data-foto]", adminBody).forEach(function (input) {
        input.addEventListener("change", function () {
          var arquivo = input.files && input.files[0];
          if (!arquivo) return;
          var img = input.closest(".servico-edit").querySelector(".servico-edit-foto img");
          try { img.src = URL.createObjectURL(arquivo); }
          catch (e) { fotoParaDemo(arquivo).then(function (u) { img.src = u; }); }
          var fb = $('[data-feedback="' + input.getAttribute("data-foto") + '"]', adminBody);
          if (fb) fb.textContent = "Foto nova escolhida — toca em Salvar pra valer.";
        });
      });
      $$("[data-salvar-servico]", adminBody).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var id = btn.getAttribute("data-salvar-servico");
          var fb = $('[data-feedback="' + id + '"]', adminBody);
          var precoNovo = parseFloat(String($('[data-preco="' + id + '"]', adminBody).value).replace(",", "."));
          var duracaoNova = parseInt($('[data-duracao="' + id + '"]', adminBody).value, 10);
          var ativoNovo = $('[data-ativo="' + id + '"]', adminBody).checked;
          var arquivoFoto = $('[data-foto="' + id + '"]', adminBody).files[0];
          if (!(precoNovo >= 0) || !(duracaoNova >= 5 && duracaoNova <= 240)) {
            fb.textContent = "Confere o preço e a duração (5 a 240 min).";
            return;
          }
          btn.disabled = true;
          fb.textContent = arquivoFoto ? "Enviando a foto…" : "Salvando…";
          var dados = { preco: precoNovo, duracaoMin: duracaoNova, ativo: ativoNovo };
          var promessaFoto = Promise.resolve(null);
          if (arquivoFoto) {
            promessaFoto = usandoSupabase
              ? subirFotoServico(id, arquivoFoto)
              : fotoParaDemo(arquivoFoto);
          }
          promessaFoto.then(function (fotoUrl) {
            if (fotoUrl) dados.fotoUrl = fotoUrl;
            return salvarServico(id, dados);
          }).then(function () {
            btn.disabled = false;
            fb.textContent = "Salvo ✓ Já tá valendo no site.";
            renderVitrine();
            toast("Serviço atualizado ✂");
          }).catch(function (e) {
            btn.disabled = false;
            fb.textContent = (e && e.message) || "Não consegui salvar. Tenta de novo.";
          });
        });
      });
    });
  }

  // Aba separada: capas das seções + foto do barbeiro (não mistura
  // com os cortes da aba Serviços e fotos).
  function renderFotosSiteAdmin() {
    adminBody.innerHTML = '<p style="color:var(--muted-claro)">Carregando as fotos do site…</p>';
    carregarFotosSite().then(function () {

      var itens =
        FOTOS_SITE_DEFS.map(function (f) {
          var atual = FOTOS_SITE[f.chave];
          return '<div class="servico-edit" data-foto-site-item="' + f.chave + '">' +
            '<div class="servico-edit-foto">' +
              (atual
                ? '<img src="' + esc(atual) + '" alt="' + esc(f.nome) + '" width="120" height="140">'
                : '<div class="foto-site-vazia">Sem foto<br>ainda</div>') +
              '<label class="mini-btn foto-btn">Trocar foto' +
                '<input type="file" accept="image/jpeg,image/png,image/webp" data-foto-site="' + f.chave + '" hidden>' +
              "</label></div>" +
            '<div class="servico-edit-campos"><h3>' + esc(f.nome) + "</h3>" +
              '<p class="foto-site-dica">Tamanho ideal: ' + esc(f.tamanho) + " px</p>" +
              '<div class="servico-edit-acoes">' +
                '<button type="button" class="btn btn-gold btn-small" data-salvar-foto-site="' + f.chave + '">Salvar</button>' +
                (atual ? '<button type="button" class="mini-btn perigo" data-remover-foto-site="' + f.chave + '">Remover foto</button>' : "") +
                '<span class="servico-feedback" data-feedback-foto-site="' + f.chave + '" role="status"></span>' +
              "</div></div></div>";
        }).join("");
      adminBody.innerHTML =
        '<div class="admin-head"><div><p class="eyebrow">Área do barbeiro</p>' +
        '<h2 class="panel-title" style="margin-bottom:0">Fotos <em>do site</em></h2></div>' +
        '<button type="button" class="mini-btn" id="admSair">Sair</button></div>' +
        adminTabsHtml("fotos-site") +
        '<p class="servicos-ajuda">As capas das seções e a sua foto: escolhe a foto e toca em Salvar — ' +
        "o site atualiza na hora, sem mexer em arquivo nenhum.</p>" +
        itens +
        (usandoSupabase
          ? '<p class="demo-aviso">Salvando direto no banco: vale pra todo mundo que abrir o site.</p>'
          : '<p class="demo-aviso">Modo demonstração: as mudanças ficam salvas só neste navegador, pra testar. ' +
            "Com o banco ligado, salvam de verdade e a foto vai pra pasta da barbearia.</p>");
      ligarAdminTabs();
      // Fotos do site: prévia, salvar (upload + upsert) e remover.
      $$("[data-foto-site]", adminBody).forEach(function (input) {
        input.addEventListener("change", function () {
          var arquivo = input.files && input.files[0];
          if (!arquivo) return;
          var caixa = input.closest(".servico-edit").querySelector(".servico-edit-foto");
          var img = caixa.querySelector("img");
          if (!img) {
            caixa.querySelector(".foto-site-vazia").outerHTML =
              '<img alt="Prévia da foto" width="120" height="140">';
            img = caixa.querySelector("img");
          }
          try { img.src = URL.createObjectURL(arquivo); }
          catch (e) { fotoParaDemo(arquivo).then(function (u) { img.src = u; }); }
          var fb = $('[data-feedback-foto-site="' + input.getAttribute("data-foto-site") + '"]', adminBody);
          if (fb) fb.textContent = "Foto nova escolhida — toca em Salvar pra valer.";
        });
      });
      $$("[data-salvar-foto-site]", adminBody).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var chave = btn.getAttribute("data-salvar-foto-site");
          var fb = $('[data-feedback-foto-site="' + chave + '"]', adminBody);
          var arquivo = $('[data-foto-site="' + chave + '"]', adminBody).files[0];
          if (!arquivo) { fb.textContent = "Escolhe uma foto primeiro, em Trocar foto."; return; }
          btn.disabled = true;
          fb.textContent = "Enviando a foto…";
          (usandoSupabase ? subirFotoServico("site-" + chave, arquivo) : fotoParaDemo(arquivo))
            .then(function (fotoUrl) { return salvarFotoSite(chave, fotoUrl); })
            .then(function () {
              btn.disabled = false;
              fb.textContent = "Salvo ✓ Já tá valendo no site.";
              renderVitrine(); aplicarFotoBarbeiro();
              toast("Foto do site atualizada ✂");
              renderFotosSiteAdmin();
            })
            .catch(function (e) {
              btn.disabled = false;
              fb.textContent = (e && e.message) || "Não consegui salvar. Tenta de novo.";
            });
        });
      });
      $$("[data-remover-foto-site]", adminBody).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var chave = btn.getAttribute("data-remover-foto-site");
          var fb = $('[data-feedback-foto-site="' + chave + '"]', adminBody);
          btn.disabled = true;
          salvarFotoSite(chave, null).then(function () {
            renderVitrine(); aplicarFotoBarbeiro();
            toast("Foto removida — voltou o espaço reservado.");
            renderFotosSiteAdmin();
          }).catch(function (e) {
            btn.disabled = false;
            if (fb) fb.textContent = (e && e.message) || "Não consegui remover. Tenta de novo.";
          });
        });
      });

    });
  }
  // Dias especiais: liberar um domingo ou fechar um dia (folga).
  function renderDiasAdmin() {
    adminBody.innerHTML = '<p style="color:var(--muted-claro)">Carregando os dias…</p>';
    carregarDiasEspeciais().then(function () {
      var itens = proximosDias().map(function (d) {
        var estado, tagClasse, botao;
        if (d.excecao && d.domingo && !d.fechado) {
          estado = "Domingo liberado ✂"; tagClasse = "status-agendado";
          botao = '<button type="button" class="mini-btn" data-dia-normal="' + d.iso + '">Voltar ao normal</button>';
        } else if (d.excecao && d.fechado) {
          estado = "Fechado (folga)"; tagClasse = "status-bloqueado";
          botao = '<button type="button" class="mini-btn" data-dia-normal="' + d.iso + '">Voltar ao normal</button>';
        } else if (d.domingo) {
          estado = "Domingo fechado"; tagClasse = "status-bloqueado";
          botao = '<button type="button" class="mini-btn" data-dia-abrir="' + d.iso + '">Liberar domingo</button>';
        } else {
          estado = "Aberto normal"; tagClasse = "status-concluido";
          botao = '<button type="button" class="mini-btn perigo" data-dia-fechar="' + d.iso + '">Fechar neste dia</button>';
        }
        return '<div class="agenda-item dia-especial-item">' +
          '<span class="agenda-info"><strong style="text-transform:capitalize">' + esc(dataBonita(d.iso)) + "</strong>" +
          "<span>" + (d.domingo && !d.fechado ? "Grade de sábado: 9h–12h30 e 14h–19h" : estado) + "</span></span>" +
          '<span class="status-tag ' + tagClasse + '">' + estado + "</span>" +
          '<span class="agenda-acoes">' + botao + "</span></div>";
      }).join("");
      adminBody.innerHTML =
        '<div class="admin-head"><div><p class="eyebrow">Área do barbeiro</p>' +
        '<h2 class="panel-title" style="margin-bottom:0">Dias <em>especiais</em></h2></div>' +
        '<button type="button" class="mini-btn" id="admSair">Sair</button></div>' +
        adminTabsHtml("dias") +
        '<p class="servicos-ajuda">Quer atender num domingo? Toca em <strong>Liberar domingo</strong> e ele ' +
        "aparece pros clientes com o horário de sábado. Precisa de folga num dia normal? " +
        "<strong>Fechar neste dia</strong> tira ele da agenda. <strong>Voltar ao normal</strong> desfaz.</p>" +
        itens +
        (usandoSupabase
          ? '<p class="demo-aviso">Vale na hora pra todo mundo que abrir o site.</p>'
          : '<p class="demo-aviso">Modo demonstração: fica salvo só neste navegador, pra testar.</p>');
      ligarAdminTabs();
      function alternar(iso, aberto, msg) {
        salvarDiaEspecial(iso, aberto).then(function () {
          toast(msg);
          renderDiasAdmin();
        }).catch(function (e) {
          toast((e && e.message) || "Não consegui salvar. Confere a internet e tenta de novo.");
        });
      }
      $$("[data-dia-abrir]", adminBody).forEach(function (b) {
        b.addEventListener("click", function () {
          alternar(b.getAttribute("data-dia-abrir"), true, "Domingo liberado! Já aparece pros clientes ✂");
        });
      });
      $$("[data-dia-fechar]", adminBody).forEach(function (b) {
        b.addEventListener("click", function () {
          alternar(b.getAttribute("data-dia-fechar"), false, "Dia fechado na agenda.");
        });
      });
      $$("[data-dia-normal]", adminBody).forEach(function (b) {
        b.addEventListener("click", function () {
          alternar(b.getAttribute("data-dia-normal"), null, "Voltou ao normal.");
        });
      });
    });
  }
  function renderAgenda() {
    listarAgendamentos().then(function (ags) {
      var hojeIso = isoDe(new Date());
      var futuros = ags.filter(function (a) { return a.dataISO >= hojeIso; })
        .sort(function (a, b) { return (a.dataISO + a.hora).localeCompare(b.dataISO + b.hora); });
      var porDia = {};
      futuros.forEach(function (a) { (porDia[a.dataISO] = porDia[a.dataISO] || []).push(a); });
      var diasHtml = Object.keys(porDia).sort().map(function (iso) {
        var itens = porDia[iso].map(function (a) {
          var tag = a.status === "concluido" ? '<span class="status-tag status-concluido">Concluído</span>'
            : a.status === "bloqueado" ? '<span class="status-tag status-bloqueado">Bloqueado</span>'
            : '<span class="status-tag status-agendado">Agendado</span>';
          var whatsLink = a.clienteWhats
            ? ' · <a href="https://wa.me/55' + esc(a.clienteWhats.replace(/\D/g, "").replace(/^55/, "")) +
              '" target="_blank" rel="noopener">WhatsApp</a>'
            : "";
          return '<div class="agenda-item">' +
            '<span class="agenda-hora">' + esc(a.hora) + "</span>" +
            '<span class="agenda-info"><strong>' + esc(a.status === "bloqueado" ? "Horário bloqueado" : a.clienteNome) + "</strong>" +
            "<span>" + esc(a.servicoNome || "") + " · " + duracaoTexto(a.duracaoMin || 30) +
            (a.preco ? " · " + preco(a.preco) : "") + whatsLink + "</span></span>" +
            tag +
            '<span class="agenda-acoes">' +
              (a.status === "agendado"
                ? '<button type="button" class="mini-btn" data-concluir="' + a.id + '">Concluir</button>' : "") +
              '<button type="button" class="mini-btn perigo" data-cancelar="' + a.id + '">' +
                (a.status === "bloqueado" ? "Desbloquear" : "Cancelar") + "</button>" +
            "</span></div>";
        }).join("");
        return '<div class="admin-dia"><h3 style="text-transform:capitalize">' + esc(dataBonita(iso)) +
          (iso === hojeIso ? " · hoje" : "") + "</h3>" + itens + "</div>";
      }).join("");

      // Inícios possíveis em qualquer dia (semana + sábado), sem o almoço.
      var inicios = {};
      [CFG.horario.blocos.semana, CFG.horario.blocos.sabado].forEach(function (blocos) {
        blocos.forEach(function (bloco) {
          for (var t = minutosDe(bloco.inicio); t < minutosDe(bloco.fim); t += CFG.intervaloMin) inicios[t] = true;
        });
      });
      var opcoesHora = Object.keys(inicios).map(Number).sort(function (a, b) { return a - b; })
        .map(function (t) { return '<option value="' + horaDe(t) + '">' + horaDe(t) + "</option>"; }).join("");
      adminBody.innerHTML =
        '<div class="admin-head"><div><p class="eyebrow">Área do barbeiro</p>' +
        '<h2 class="panel-title" style="margin-bottom:0">Sua <em>agenda</em></h2></div>' +
        '<button type="button" class="mini-btn" id="admSair">Sair</button></div>' +
        adminTabsHtml("agenda") +
        (diasHtml || '<div class="vazio" style="margin-top:1.6rem">Nenhum agendamento por enquanto. Compartilha o site que a cadeira enche ✂</div>') +
        '<div class="bloquear-box"><h3>Bloquear um horário</h3>' +
          '<div class="bloquear-linha">' +
            '<input type="date" id="blkData" value="' + hojeIso + '" min="' + hojeIso + '" aria-label="Dia do bloqueio">' +
            '<select id="blkHora" aria-label="Hora do bloqueio">' + opcoesHora + "</select>" +
            '<button type="button" class="btn btn-outline" id="blkBtn">Bloquear 30 min</button>' +
          "</div></div>" +
        (usandoSupabase
          ? '<p class="demo-aviso">Agenda online: tudo que o cliente agenda no site cai aqui, salvo no banco.</p>'
          : '<p class="demo-aviso">Modo demonstração: os agendamentos ficam salvos neste navegador. ' +
            "Ligando o banco online (Supabase), a agenda passa a valer pra todo mundo ao mesmo tempo.</p>");

      ligarAdminTabs();
      $$("[data-concluir]", adminBody).forEach(function (b) {
        b.addEventListener("click", function () {
          atualizarAgendamento(b.getAttribute("data-concluir"), { status: "concluido" }).then(renderAgenda).catch(erroAgenda);
        });
      });
      $$("[data-cancelar]", adminBody).forEach(function (b) {
        b.addEventListener("click", function () {
          removerAgendamento(b.getAttribute("data-cancelar")).then(function () {
            toast("Horário liberado.");
            renderAgenda();
          }).catch(erroAgenda);
        });
      });
      $("#blkBtn").addEventListener("click", function () {
        var data = $("#blkData").value, hora = $("#blkHora").value;
        if (!data) { toast("Escolhe o dia do bloqueio."); return; }
        criarAgendamento({
          servicoId: null, servicoNome: "Bloqueio manual", dataISO: data, hora: hora,
          duracaoMin: 30, preco: 0, clienteNome: "", clienteWhats: "", status: "bloqueado"
        }).then(function () { toast("Horário bloqueado: " + hora); renderAgenda(); }).catch(function (e) {
          toast(e && e.conflito ? "Já tem cliente nesse horário!" : "Não consegui bloquear agora.");
        });
      });
    }).catch(function () {
      // Token vencido ou sem internet: volta pro login sem travar a tela.
      if (usandoSupabase && !tokenBarbeiro()) { renderLogin(); return; }
      adminBody.innerHTML = '<div class="vazio" style="margin-top:1.6rem">Não consegui carregar a agenda agora. ' +
        'Confere a internet, fecha e abre de novo 🙏</div>';
    });
  }

  /* ---------------- Esc fecha overlays ---------------- */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (adminOverlay.classList.contains("open")) fecharAdmin();
    else if (bookingOverlay.classList.contains("open")) fecharAgendamento();
    else if (detailOverlay.classList.contains("open")) fecharDetalhe(true);
    else fecharMenu();
  });

  /* ---------------- rodapé ---------------- */
  $("#footerHorario").textContent = CFG.horario.texto;
  $("#anoAtual").textContent = new Date().getFullYear();

  /* ---------------- animações de entrada/scroll ---------------- */
  function dividirLetras(el) {
    var texto = el.textContent;
    el.innerHTML = letrasHtml(texto);
  }
  $$("[data-split]").forEach(dividirLetras);
  $$("[data-words]").forEach(function (el) {
    // preserva <em> interno: envolve cada nó de texto em palavras
    Array.prototype.slice.call(el.childNodes).forEach(function (no) {
      if (no.nodeType === 3 && no.textContent.trim()) {
        var frag = document.createDocumentFragment();
        no.textContent.split(/(\s+)/).forEach(function (parte) {
          if (!parte.trim()) { frag.appendChild(document.createTextNode(" ")); return; }
          var w = document.createElement("span"); w.className = "w-word";
          var inner = document.createElement("span"); inner.textContent = parte;
          w.appendChild(inner); frag.appendChild(w);
        });
        el.replaceChild(frag, no);
      } else if (no.nodeType === 1) {
        var w2 = document.createElement("span"); w2.className = "w-word";
        el.replaceChild(w2, no); w2.appendChild(no);
      }
    });
  });

  var manifesto = $("#manifestoText");
  var palavrasManifesto = manifesto.textContent.trim().split(/\s+/);
  manifesto.innerHTML = palavrasManifesto.map(function (p) {
    var gold = /régua|detalhe/i.test(p) ? " gold" : "";
    return '<span class="m-word' + gold + '">' + esc(p) + "</span>";
  }).join(" ");
  var mWords = $$(".m-word", manifesto);

  function animacoesScroll() {
    if (!temGSAP || !window.ScrollTrigger || reduzMovimento) {
      mWords.forEach(function (w) { w.classList.add("on"); });
      return;
    }
    $$("[data-words]").forEach(function (el) {
      gsap.fromTo($$(".w-word > *", el), { yPercent: 115 }, {
        yPercent: 0, duration: .85, stagger: .07, ease: "power3.out",
        scrollTrigger: { trigger: el, start: "top 86%" }
      });
    });
    $$(".cards").forEach(function (grade) {
      gsap.fromTo($$(".card", grade), { y: 46, opacity: 0 }, {
        y: 0, opacity: 1, duration: .75, stagger: .1, ease: "power3.out",
        scrollTrigger: { trigger: grade, start: "top 88%" }
      });
    });
    gsap.fromTo(".vitrine-capa", { y: 40, opacity: 0 }, {
      y: 0, opacity: 1, duration: .9, stagger: .1, ease: "power3.out",
      scrollTrigger: { trigger: "#servicos", start: "top 75%" }
    });
    ScrollTrigger.create({
      trigger: manifesto, start: "top 82%", end: "bottom 45%", scrub: true,
      onUpdate: function (self) {
        var ativas = Math.floor(self.progress * mWords.length);
        mWords.forEach(function (w, i) { w.classList.toggle("on", i < ativas); });
      }
    });
    gsap.to(".hero-bg", {
      yPercent: 8, ease: "none",
      scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true }
    });
  }

  /* contadores */
  if ("IntersectionObserver" in window) {
    var obsCount = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (!e.isIntersecting) return;
        obsCount.unobserve(e.target);
        var alvo = +e.target.getAttribute("data-count");
        var prefixo = e.target.getAttribute("data-prefix") || "";
        if (reduzMovimento) { e.target.textContent = prefixo + alvo.toLocaleString("pt-BR"); return; }
        var ini = performance.now(), dur = 1400;
        (function passo(agora) {
          var p = Math.min(1, (agora - ini) / dur);
          var valor = Math.round(alvo * (1 - Math.pow(1 - p, 3)));
          e.target.textContent = prefixo + valor.toLocaleString("pt-BR");
          if (p < 1) requestAnimationFrame(passo);
        })(ini);
      });
    }, { threshold: .5 });
    $$("[data-count]").forEach(function (el) { obsCount.observe(el); });
  } else {
    $$("[data-count]").forEach(function (el) {
      el.textContent = (el.getAttribute("data-prefix") || "") + (+el.getAttribute("data-count")).toLocaleString("pt-BR");
    });
  }

  /* tilt + brilho nos cards, cursor, magnéticos (só desktop) */
  if (desktopFino && !reduzMovimento) {
    secoesWrap.addEventListener("pointermove", function (e) {
      var card = e.target.closest(".card");
      if (!card) return;
      (function (card) {
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        card.style.setProperty("--mx", (px * 100) + "%");
        card.style.setProperty("--my", (py * 100) + "%");
        card.style.transform = "perspective(850px) rotateX(" + ((0.5 - py) * 7) +
          "deg) rotateY(" + ((px - 0.5) * 9) + "deg) translateY(-4px)";
      })(card);
    });
    secoesWrap.addEventListener("pointerout", function (e) {
      var card = e.target.closest(".card");
      if (card && !card.contains(e.relatedTarget)) card.style.transform = "";
    });
    $$(".magnetic").forEach(function (btn) {
      btn.addEventListener("pointermove", function (e) {
        var r = btn.getBoundingClientRect();
        btn.style.transform = "translate(" + ((e.clientX - r.left - r.width / 2) * .22) +
          "px," + ((e.clientY - r.top - r.height / 2) * .32) + "px)";
      });
      btn.addEventListener("pointerleave", function () { btn.style.transform = ""; });
    });
    var dot = $("#cursorDot"), ring = $("#cursorRing");
    document.body.classList.add("has-cursor");
    var mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my;
    window.addEventListener("pointermove", function (e) {
      mx = e.clientX; my = e.clientY;
      dot.style.left = mx + "px"; dot.style.top = my + "px";
    }, { passive: true });
    (function seguirAnel() {
      rx += (mx - rx) * .16; ry += (my - ry) * .16;
      ring.style.left = rx + "px"; ring.style.top = ry + "px";
      requestAnimationFrame(seguirAnel);
    })();
    document.addEventListener("pointerover", function (e) {
      ring.classList.toggle("grow", !!e.target.closest(".card"));
    });
  }

  Promise.all([carregarServicos(), carregarFotosSite()]).then(function () {
    renderVitrine(); // serviços e/ou capas podem ter vindo do banco
    aplicarFotoBarbeiro();
  });

  /* ---------------- loader + entrada do hero ---------------- */
  function entradaHero() {
    pillInicial();
    animacoesScroll();
    if (location.hash && servicoPorId(location.hash.replace("#", ""))) {
      abrirDetalhe(location.hash.replace("#", ""), null, null, false);
    }
    if (!temGSAP || reduzMovimento) return;
    var tl = gsap.timeline({ defaults: { ease: "power3.out" } });
    tl.fromTo(".hero-bg", { scale: 1.12 }, { scale: 1, duration: 1.6, ease: "power2.out" }, 0)
      .fromTo(".hero-title .ch", { yPercent: 115 }, { yPercent: 0, duration: .9, stagger: .035 }, .1)
      .fromTo(".hero-logo-wrap", { y: 50, scale: .85, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 1 }, .45)
      .fromTo(".hero-eyebrow, .hero-text, .hero-buttons", { y: 26, opacity: 0 },
        { y: 0, opacity: 1, duration: .8, stagger: .12 }, .65)
      .fromTo(".hero-frame, .hero-strip", { opacity: 0 }, { opacity: 1, duration: .9 }, .9)
      .fromTo("#header", { y: -30, opacity: 0 }, { y: 0, opacity: 1, duration: .7 }, .95);
  }
  (function loader() {
    var el = $("#loader"), fill = $("#loaderFill"), count = $("#loaderCount");
    var encerrado = false;
    function encerrar() {
      if (encerrado) return;
      encerrado = true;
      el.classList.add("done");
      setTimeout(function () { el.remove(); }, 1000);
      entradaHero();
    }
    setTimeout(encerrar, 3500); // trava de segurança: loader nunca prende o site
    if (reduzMovimento) { fill.style.width = "100%"; count.textContent = "100"; setTimeout(encerrar, 250); return; }
    var ini = performance.now(), dur = 1150;
    (function passo(agora) {
      var p = Math.min(1, (agora - ini) / dur);
      var valor = Math.round(100 * (1 - Math.pow(1 - p, 2)));
      fill.style.width = valor + "%";
      count.textContent = valor;
      if (p < 1) requestAnimationFrame(passo);
      else setTimeout(encerrar, 180);
    })(ini);
  })();
})();
