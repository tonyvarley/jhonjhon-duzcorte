/* ============================================================
   JHONJHON DUZCORTE — dados do site
   Edite aqui: WhatsApp, horário, serviços, depoimentos.
   ============================================================ */
window.JJ = {
  config: {
    nome: "JHONJHON DUZCORTE",
    nomeCurto: "JHON JHON",
    instagram: "@jhonjhon_duzcorte",
    instagramUrl: "https://www.instagram.com/jhonjhon_duzcorte",
    endereco: "Tv. Isaura, 170 - Jacarecanga, Fortaleza",
    // Horário real (confirmado pelo Tony com a grade do Jhon Jhon).
    // Blocos de atendimento: o serviço precisa caber inteiro dentro de um
    // bloco — não atravessa a pausa do almoço nem passa do fechamento.
    horario: {
      diasFechados: [0], // 0 = domingo
      blocos: {
        semana: [ // segunda a sexta
          { inicio: "09:00", fim: "12:00" },
          { inicio: "14:00", fim: "19:00" }
        ],
        sabado: [
          { inicio: "09:00", fim: "12:30" },
          { inicio: "14:00", fim: "19:00" }
        ]
      },
      texto: "Seg–Sex 9h–12h e 14h–19h · Sáb 9h–12h30 e 14h–19h · Domingo só quando liberado na agenda"
    },
    diasParaAgendar: 20,
    intervaloMin: 30,
    // Agenda real online: o banco da barbearia mora dentro do projeto
    // voxellab-3d do Supabase, separado da loja por travas de login
    // (o login do Jhon Jhon só abre a barbearia). A URL já está
    // preenchida; falta só colar a chave "anon public" abaixo
    // (Supabase > Settings > API). Com a chave colada, o cliente
    // agenda no celular dele sem criar login, fica salvo online e o
    // Jhon Jhon vê/edita tudo no painel dele. Enquanto a chave
    // estiver vazia: modo demonstração, salva só neste navegador.
    // Passo a passo: GUIA-PASSO-A-PASSO.md · Banco: supabase/INSTALAR-TUDO.sql
    supabaseUrl: "https://xeeemijzfwabxmvuwzca.supabase.co",
    supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhlZWVtaWp6ZndhYnhtdnV3emNhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMTgwMDMsImV4cCI6MjExMjU5NDAwM30.9-gvMfSVPKyJe4yGTtoshFa02yPnLCLmJ8QykX4YTWU", // <-- COLE A CHAVE "anon public" AQUI
    // Login de DEMONSTRAÇÃO da área do barbeiro (só no modo demo).
    // Com o Supabase ligado, vale o e-mail/senha criados no Auth.
    loginDemo: { usuario: "jhonjhon", senha: "1234" }
  },

  secoes: [
    {
      id: "na-regua",
      titulo: "Na Régua",
      chamada: "O corte certo, no detalhe certo.",
      texto: "Degradê limpo, social alinhado e o acabamento que segura a semana inteira. É aqui que a régua manda.",
      tema: "escuro",
      capa: "assets/secao-na-regua.jpg",
      capaTamanho: "1200 × 900"
    },
    {
      id: "cor-e-estilo",
      titulo: "Cor & Estilo",
      chamada: "Pra quem quer ser notado de longe.",
      texto: "Nevou, luzes, vermelho e matização: cor com técnica, sem agredir o fio e sem perder o corte.",
      tema: "claro",
      capa: "assets/secao-cor-e-estilo.jpg",
      capaTamanho: "1200 × 900"
    },
    {
      id: "acabamento",
      titulo: "Acabamento",
      chamada: "O detalhe que fecha o visual.",
      texto: "Pigmentação pra desenhar a linha e dar presença ao corte. Pequeno no tempo, grande no espelho.",
      tema: "escuro",
      capa: "assets/secao-acabamento.jpg",
      capaTamanho: "1200 × 900"
    }
  ],

  servicos: [
    {
      id: "corte-degrade-social",
      nome: "Corte Degradê / Social",
      secao: "na-regua",
      preco: 30,
      duracaoMin: 30,
      descricao: "Degradê na medida ou social clássico, com a linha desenhada e o topo no seu estilo.",
      destaques: ["Degradê limpo, sem marca", "Acabamento na navalha", "Finalização com produto"],
      cores: { clara: "#F7E3B0", forte: "#F5B301" },
      imagem: "assets/corte-degrade.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "corte-barba",
      nome: "Corte + Barba",
      secao: "na-regua",
      preco: 40,
      duracaoMin: 30,
      descricao: "O combo completo: corte alinhado e barba desenhada, pra sair da cadeira pronto pra qualquer rolê.",
      destaques: ["Corte + barba no mesmo horário", "Desenho da barba na régua", "Toalha e acabamento premium"],
      cores: { clara: "#E8DCC8", forte: "#B07D2B" },
      imagem: "assets/corte-barba.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "corte-kids",
      nome: "Corte Kids",
      secao: "na-regua",
      preco: 35,
      duracaoMin: 30,
      descricao: "Corte infantil com paciência e capricho, no estilo que a criançada pede e os pais aprovam.",
      destaques: ["Atendimento paciente", "Estilos atuais pra criançada", "Acabamento caprichado"],
      cores: { clara: "#FDE9C8", forte: "#FF8A3D" },
      imagem: "assets/corte-kids.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "corte-nevou",
      nome: "Corte + Nevou",
      secao: "cor-e-estilo",
      preco: 90,
      duracaoMin: 60,
      descricao: "O platinado que para o quarteirão: descoloração com cuidado, tom gelado e corte pra acompanhar.",
      destaques: ["Platinado uniforme", "Cuidado com o fio no processo", "Corte incluso no serviço"],
      cores: { clara: "#EAF2FA", forte: "#7FB2E0" },
      imagem: "assets/corte-nevou.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "corte-luzes",
      nome: "Corte + Luzes",
      secao: "cor-e-estilo",
      preco: 80,
      duracaoMin: 60,
      descricao: "Luzes que dão movimento e contraste ao corte, do reflexo discreto ao bem marcado.",
      destaques: ["Contraste na medida", "Técnica que preserva o fio", "Corte incluso no serviço"],
      cores: { clara: "#FFF3D6", forte: "#E0A526" },
      imagem: "assets/corte-luzes.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "corte-reflexo-alinhado",
      nome: "Corte + Reflexo Alinhado",
      secao: "cor-e-estilo",
      preco: 80,
      duracaoMin: 60,
      descricao: "Reflexo alinhado fio a fio, com o desenho bem marcado e o corte pra fechar o visual.",
      destaques: ["Reflexo alinhado e marcado", "Desenho limpo, sem borrar", "Corte incluso no serviço"],
      cores: { clara: "#F2EFE6", forte: "#C9A227" },
      imagem: "assets/corte-reflexo.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "corte-colorimetria-vermelho",
      nome: "Corte + Colorimetria / Vermelho",
      secao: "cor-e-estilo",
      preco: 90,
      duracaoMin: 60,
      descricao: "Vermelho vivo e uniforme, com colorimetria pensada pro seu tom e corte pra fechar o visual.",
      destaques: ["Vermelho intenso e uniforme", "Cor pensada pro seu estilo", "Corte incluso no serviço"],
      cores: { clara: "#FBD9D3", forte: "#C62F1F" },
      imagem: "assets/corte-vermelho.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "corte-matizacao",
      nome: "Corte + Matização",
      secao: "cor-e-estilo",
      preco: 35,
      duracaoMin: 30,
      descricao: "Matização pra tirar o amarelado e devolver o tom frio, com o corte renovado junto.",
      destaques: ["Tira o tom amarelado", "Devolve o brilho do loiro", "Corte incluso no serviço"],
      cores: { clara: "#E6E2F5", forte: "#6C5BB5" },
      imagem: "assets/corte-matizacao.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "corte-pigmentacao",
      nome: "Corte + Pigmentação",
      secao: "acabamento",
      preco: 40,
      duracaoMin: 30,
      descricao: "Corte com pigmentação pra desenhar a linha, preencher falhas e deixar o degradê ainda mais marcado.",
      destaques: ["Linha desenhada e marcada", "Preenche falhas do contorno", "Visual mais definido"],
      cores: { clara: "#E3E3E3", forte: "#3A3A3A" },
      imagem: "assets/corte-pigmentacao.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "pigmentacao",
      nome: "Pigmentação",
      secao: "acabamento",
      preco: 15,
      duracaoMin: 15,
      descricao: "Só o acabamento: pigmentação rápida pra renovar o desenho entre um corte e outro.",
      destaques: ["Rápido: 15 minutos", "Renova o desenho do corte", "Ideal entre cortes"],
      cores: { clara: "#F7E3B0", forte: "#8A6A1F" },
      imagem: "assets/pigmentacao.jpg",
      imagemTamanho: "900 × 1100"
    },
    {
      id: "pezinho",
      nome: "Pezinho",
      secao: "acabamento",
      preco: 15,
      duracaoMin: 10,
      descricao: "Acabamento rápido do contorno pra manter o corte alinhado entre uma visita e outra.",
      destaques: ["Rápido: 10 minutos", "Contorno limpo e alinhado", "Ideal entre cortes"],
      cores: { clara: "#EDEAE2", forte: "#8A6A1F" },
      imagem: "assets/pezinho.jpg",
      imagemTamanho: "900 × 1100"
    }
  ],

  // Depoimentos de EXEMPLO — trocar por avaliações reais de clientes.
  depoimentos: [
    { texto: "Degradê mais limpo do bairro. Saí da cadeira e já marquei o próximo.", autor: "Cliente da casa" },
    { texto: "Fiz o nevou e ficou perfeito, sem quebrar o cabelo. Trabalho de outro nível.", autor: "Cliente da casa" },
    { texto: "Agendei pelo celular, cheguei e fui atendido no horário. Sem espera, sem enrolação.", autor: "Cliente da casa" },
    { texto: "Meu filho só corta aqui. Paciência e capricho que não se vê em qualquer lugar.", autor: "Cliente da casa" }
  ]
};
