/* ============================================================
   JHONJHON DUZCORTE — lógica do site
   Cliente agenda SEM login (nome + WhatsApp, dia, hora, corte).
   Este site público NÃO tem login nem painel: quem altera é o dono,
   na gestão separada dele (repo jhonjhon-gestao). Aqui só leitura
   pública (serviços, capas, dias especiais, horários ocupados) e a
   criação do agendamento.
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
  // Pro cliente só existe serviço ativo (inativo ele nem vê).
  function servicosAtivos() { return SERVICOS.filter(function (s) { return s.ativo !== false; }); }
  // Foto que o dono subiu na gestão (banco) ganha do placeholder.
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
  var usandoSupabase = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  var SB_URL = (CFG.supabaseUrl || "").replace(/\/$/, "");

  function lerLocal() {
    try { return JSON.parse(localStorage.getItem(DB_KEY)) || []; } catch (e) { return []; }
  }
  function gravarLocal(lista) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(lista)); } catch (e) { /* sem espaço: ignora */ }
  }
  // status interno do site <-> status no banco
  var STATUS_PARA_BANCO = { agendado: "confirmado", concluido: "concluido", bloqueado: "bloqueio" };
  var STATUS_DO_BANCO = { confirmado: "agendado", concluido: "concluido", bloqueio: "bloqueado" };

  function sbFetch(caminho, opcoes) {
    opcoes = opcoes || {};
    var headers = {
      "apikey": CFG.supabaseAnonKey,
      "Authorization": "Bearer " + CFG.supabaseAnonKey,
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
    // Visitante lê só a view pública de ocupados (sem nome/WhatsApp de
    // ninguém). A agenda completa só existe na gestão do dono.
    var caminho = "/rest/v1/barbearia_horarios_ocupados?select=data,hora_inicio,hora_fim,status&data=gte." + desde + "&order=data.asc,hora_inicio.asc";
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
  /* ---------------- serviços (leitura pública) ----------------
     No Supabase, os serviços vêm de barbearia_servicos (o dono edita
     preço/duração/foto/ativo na gestão dele e o site acompanha). Sem
     banco, valem os de data.js. Se a busca falhar, o site usa os locais. */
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
    if (!usandoSupabase) return Promise.resolve(false);
    return sbFetch("/rest/v1/barbearia_servicos?select=*&order=ordem.asc")
      .then(function (linhas) {
        if (!linhas || !linhas.length) return false;
        SERVICOS = linhas.map(linhaParaServico);
        return true;
      })
      .catch(function () { return false; }); // sem internet: fica o local
  }
  /* ---------------- fotos do site (capas + foto do barbeiro) ----------------
     As capas das 3 seções e a foto da seção "O barbeiro" o dono troca
     na gestão dele, igual às fotos dos serviços. No banco moram em
     barbearia_fotos_site (chave -> foto_url); sem foto lá, vale o
     arquivo de assets/ ou o espaço reservado elegante. */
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
  /* ---------------- dias especiais (domingo liberado / folga) ----------------
     Domingo é fechado por padrão. Se o dono liberar um domingo na
     gestão dele, ele aparece pro cliente com a grade de sábado. Se ele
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

  /* ---------------- Esc fecha overlays ---------------- */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (bookingOverlay.classList.contains("open")) fecharAgendamento();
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
