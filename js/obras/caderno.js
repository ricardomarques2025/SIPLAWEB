// Caderno de obras A4 paisagem (obras_caderno.html), no padrao do caderno da jurisdicao e com o visual
// dos cadernos da GOINFRA (Caderno de Obras Rodoviarias 2027 / Caderno de Projetos Rodoviarios 2026-2027).
//   Modo "prancha": o mapa de uma obra (pode ser arrastado/ampliado para ajustar o enquadramento).
//   Modo "completo": capa, indice e, para cada origem escolhida (na ordem da lista): divisoria, resumo e,
//   por secao (ex.: DOR > Em andamento > Tesouro), pagina de titulo, planilha e os mapas das obras.
// As secoes de cada origem ficam em CONFIG_ORIGEM; origem sem configuracao e dividida por etapa e fonte.
// Obra que nao cai em nenhuma secao configurada vai para "Outras", nada fica de fora.

(function() {
  const $ = id => document.getElementById(id);
  const esc = CadernoMapa.esc, fmtKm = CadernoMapa.fmtKm;
  const sb = Acesso.cliente;   // schema siplaweb
  const PRANCHAS_SIMULTANEAS = 3;
  const POR_PAGINA = 1000;     // limite de linhas por consulta da API
  const COLUNAS = ['codigo', 'origem', 'tipo', 'ref', 'proposta', 'rodovia', 'descricao', 'intervencao', 'etapa', 'status',
    'modalidade', 'fonte', 'fase', 'sei', 'contrato', 'ext_contrato_km', 'conclusao', 'municipio', 'vinculos', 'geom',
    'valor_aprovado', 'valor_contrato', 'valor_projeto', 'status_fundeinfra'].join(',');

  // ---------- Secoes por origem ----------
  const fonte = re => o => re.test(o.fonte || '');
  // Tesouro (07/12/2026): também as fontes compostas "Tesouro / Convênio Exército", "Tesouro / Funproduzir" (iam para OUTRAS).
  const TESOURO = fonte(/^(tesouro|convênio)\b/i);
  const modalidade = v => o => (o.modalidade || '') === v;
  // Status Fundeinfra (campo de lista, script 035): comparação sem diferença de maiúsculas/minúsculas.
  const statusFundeinfra = v => o => [].concat(v).some(x => String(o.status_fundeinfra || '').trim().toLowerCase() === x.toLowerCase());
  const CONCLUIDA = o => /conclu|inaugur/i.test(o.status || '');   // concluída ou inaugurada (27/11/2026)
  // Colunas da planilha fixas por seção (07/12/2026, como no Caderno de Obras Rodoviárias de 26/11/2026): entram sempre,
  // mesmo vazias ("-"); sem esta lista, as opcionais só entram se alguma obra da planilha tem valor.
  const COLS_DOR_OBRA = ['ext_contrato_km', 'valor_aprovado', 'valor_contrato', 'fonte', 'contrato', 'conclusao'];
  const COLS_DOR_OBRA_PROPOSTA = ['proposta'].concat(COLS_DOR_OBRA);
  // Resumo da DOR (07/12/2026) no modelo do Caderno de Obras Rodoviárias de 26/11/2026: quadro geral com as seções
  // agrupadas (grupos = títulos das seções) e um quadro por intervenção para cada conjunto de grupos ("quadros").
  // valores: linhas de valor aprovado/contratado no quadro geral; colunas dos quadros: 'aprovado' e/ou 'contrato'.
  const COR_VERDE = '#00b050', COR_AZUL = '#4a90d9', COR_AZUL_ESCURO = '#1f5c80';
  const RESUMO_DOR_ANDAMENTO = {
    titulo: 'OBRAS RODOVIÁRIAS EM ANDAMENTO', valores: true,
    grupos: [{ titulo: 'GOINFRA', secoes: ['TESOURO'], cor: COR_VERDE }, { titulo: 'TARE', secoes: ['TARE'], cor: COR_AZUL },
      { titulo: 'FUNDEINFRA/IFAG', secoes: ['FUNDEINFRA', 'IFAG'], cor: COR_AZUL_ESCURO }],
    quadros: [{ titulo: 'OBRAS RODOVIÁRIAS EM ANDAMENTO (TESOURO)', grupos: ['GOINFRA', 'TARE'], colunas: ['contrato'] },
      { titulo: 'OBRAS RODOVIÁRIAS EM ANDAMENTO (FUNDEINFRA)', grupos: ['FUNDEINFRA/IFAG'], colunas: ['aprovado', 'contrato'] }]
  };
  const RESUMO_DOR_LICITACAO = {
    titulo: 'OBRAS RODOVIÁRIAS EM LICITAÇÃO', valores: false,
    grupos: [{ titulo: 'LICITAÇÃO TESOURO', secoes: ['TESOURO'], cor: COR_VERDE }, { titulo: 'LICITAÇÃO FUNDEINFRA', secoes: ['FUNDEINFRA'], cor: COR_AZUL_ESCURO }],
    quadros: [{ titulo: 'OBRAS RODOVIÁRIAS EM LICITAÇÃO (TESOURO)', grupos: ['LICITAÇÃO TESOURO'], colunas: ['contrato'] },
      { titulo: 'OBRAS RODOVIÁRIAS EM LICITAÇÃO (FUNDEINFRA)', grupos: ['LICITAÇÃO FUNDEINFRA'], colunas: ['contrato'] }]
  };
  const CONFIG_ORIGEM = {
    DOR: {
      titulo: 'OBRAS RODOVIÁRIAS',
      // Ordem das linhas da planilha da DOR (prints de 11/12/2026, Downloads/mudança dor; pedido do usuário): vale a posição
      // na folha (no print os IDs 21–23 e 64 estão fora de sequência; o ITEM sai corrido). Obra nova: depois da última do seu tipo.
      ordemFixa: [
      'OB26-01430', 'OB26-01428', 'OB26-01426', 'OB26-01425', 'OB26-01424', 'OB26-01429', 'OB26-01480', 'OB26-01436', 'OB26-01439', 'OB26-01435',
      'OB26-01438', 'OB26-01437', 'OB26-01485', 'OB26-01444', 'OB26-01442', 'OB26-01443', 'OB26-01445', 'OB26-01440', 'OB26-01441', 'OB26-01432',
      'OB26-01421', 'OB26-01423', 'OB26-01422', 'OB26-01434', 'OB26-01431', 'OB26-01433', 'OB26-01630', 'OB26-01446', 'OB26-01450', 'OB26-01449',
      'OB26-01465', 'OB26-01464', 'OB26-01466', 'OB26-01451', 'OB26-01460', 'OB26-01472', 'OB26-01459', 'OB26-01474', 'OB26-01462', 'OB26-01456',
      'OB26-01455', 'OB26-01461', 'OB26-01473', 'OB26-01471', 'OB26-01488', 'OB26-01454', 'OB26-01457', 'OB26-01458', 'OB26-01453', 'OB26-01468',
      'OB26-01470', 'OB26-01467', 'OB26-01463', 'OB26-01452', 'OB26-01469', 'OB26-01447', 'OB26-01448', 'OB26-01478', 'OB26-01477', 'OB26-01476',
      'OB26-01475', 'OB26-01479', 'OB26-01486', 'OB26-01481', 'OB26-01484', 'OB26-01483', 'OB26-01482', 'OB26-01489', 'OB26-01490', 'OB26-01487'
      ],
      fase: { titulo: 'FASE', valor: o => o.fase || String(o.modalidade || '').replace(/^Obra Integrada$/, 'Integrada') },
      trecho: 'TRECHO',
      capitulos: [
        { titulo: 'OBRAS RODOVIÁRIAS EM ANDAMENTO', filtro: o => o.etapa === 'Obra', resumo: RESUMO_DOR_ANDAMENTO, secoes: [
          { titulo: 'TESOURO', filtro: TESOURO, colunas: COLS_DOR_OBRA },
          { titulo: 'TARE', filtro: fonte(/^tare$/i), colunas: COLS_DOR_OBRA },
          { titulo: 'FUNDEINFRA', filtro: fonte(/^fundeinfra$/i), colunas: COLS_DOR_OBRA_PROPOSTA },
          { titulo: 'IFAG', filtro: fonte(/associativo/i), colunas: COLS_DOR_OBRA_PROPOSTA }
        ] },
        { titulo: 'LICITAÇÃO DE OBRAS RODOVIÁRIAS', planilha: 'LICITAÇÕES DE OBRAS RODOVIÁRIAS EM ANDAMENTO', filtro: o => o.etapa === 'Licitação', resumo: RESUMO_DOR_LICITACAO, secoes: [
          { titulo: 'TESOURO', filtro: TESOURO, colunas: ['proposta', 'ext_contrato_km', 'valor_contrato', 'fonte', 'conclusao'] },
          { titulo: 'FUNDEINFRA', filtro: fonte(/fundeinfra/i), colunas: ['proposta', 'ext_contrato_km', 'valor_aprovado', 'valor_contrato', 'fonte', 'conclusao'] }
        ] }
      ]
    },
    // Seções = blocos da planilha da DPJ (modalidade, desde 13/11/2026: dpj_projetos_a0_10-2026.xlsx); sem valor aprovado
    // nem do contrato (valores: false); o valor do projeto entra (30/11/2026: o mesmo da DPL nas obras ligadas).
    DPJ: {
      titulo: 'PROJETOS RODOVIÁRIOS',
      fase: { titulo: 'FASE', valor: o => o.fase },
      trecho: 'TRECHO',
      valores: false,
      ordem: 'municipio',
      capitulos: [
        { titulo: 'PROJETOS RODOVIÁRIOS EM ANDAMENTO', planilha: 'RELAÇÃO DE PROJETOS RODOVIÁRIOS EM ANDAMENTO', secoes: [
          { titulo: 'ETP - TESOURO', filtro: modalidade('ETP TESOURO') },
          { titulo: 'ETP - FUNDEINFRA', filtro: modalidade('ETP FUNDEINFRA') },
          { titulo: 'ETP - TARE', filtro: modalidade('ETP TARE') },
          { titulo: 'TESOURO – CONTRATADOS', filtro: modalidade('TESOURO CONTRATADO') },
          { titulo: 'TESOURO – INTERNOS', filtro: modalidade('TESOURO INTERNO') },
          { titulo: 'FUNDEINFRA', filtro: modalidade('FUNDEINFRA') },
          { titulo: 'LICITAÇÃO - FUNDEINFRA', filtro: modalidade('LICITAÇÃO FUNDEINFRA') },
          { titulo: 'DOAÇÃO', filtro: modalidade('DOAÇÃO') }
        ] }
      ]
    },
    // FUNDEINFRA e TARE (17/11/2026) = filtros, nao origens com obras proprias: as obras da DOR e da DPJ com aquela
    // fonte (Acesso.filtrosFonte; lerObras as traz como copias com origem 'FUNDEINFRA'/'TARE' e origem_real DOR/DPJ).
    // As obras antigas dessas origens ficam no banco so como backup e nao entram.
    FUNDEINFRA: {
      titulo: 'FUNDEINFRA',
      tituloAprovado: 'VALOR APROVADO C. G.',   // 02/12/2026, pedido do usuário (como na tabela FUNDEINFRA)
      resumoSituacao: true,   // resumo por situação: concluídas, contratadas, licitação (08/12/2026, blocosResumoSituacao)
      // Como no Caderno Fundeinfra da DPL de 08/12/2026: STATUS = Status Fundeinfra (sem ele, o status comum) e os projetos
      // da DPJ com valor aprovado e do contrato nas planilhas (nos outros cadernos a DPJ segue sem esses valores).
      status: { titulo: 'STATUS', valor: o => o.status_fundeinfra || o.status },
      valoresDpj: true,
      // Como nos prints do caderno FUNDEINFRA de referência (11/12/2026, Downloads/mudanças de ordem; pedido do usuário):
      // colunas fixas, PROPOSTA depois da RODOVIA, sem Valor planejado e sem Previsão de conclusão; Terceira Faixa depois
      // da Pavimentação; e as obras na ordem exata dos prints (ITEM 1 a 88, pelo código da obra). Obra que não está na lista
      // entra no fim do seu tipo, pela fase e pela proposta. (Vale a posição na folha do print: o Chapadão do Céu, nº 44 no print, vem logo depois do 37 e vira o 38.)
      colunas: ['proposta', 'ext_contrato_km', 'valor_aprovado', 'valor_contrato', 'fonte', 'contrato'],
      propostaAposRodovia: true,
      ordemIntervencao: [/duplica|capacidade/i, /paviment/i, /implanta/i, /terceira\s*faixa/i, /restaura|recupera|cbuq|micro/i,
        /oae|ponte|viaduto|passarela|passagem/i, /bueiro|oac/i],
      ordemFixa: [
      'OB26-00120', 'OB26-00088', 'OB26-00075', 'OB26-00085', 'OB26-00103', 'OB26-00104', 'OB26-00112', 'OB26-00100', 'OB26-00118', 'OB26-00077', 'OB26-00078',
      'OB26-00089', 'OB26-00121', 'OB26-00129', 'OB26-00130', 'OB26-00066', 'OB26-02084', 'OB26-01449', 'OB26-01465', 'OB26-01464', 'OB26-01455', 'OB26-01456',
      'OB26-01451', 'OB26-01462', 'OB26-01466', 'OB26-01474', 'OB26-01459', 'OB26-01460', 'OB26-01472', 'OB26-01448', 'OB26-01450', 'OB26-01473', 'OB26-01461',
      'OB26-01478', 'OB26-01454', 'OB26-01476', 'OB26-01457', 'OB26-01458', 'OB26-01471', 'OB26-01453', 'OB26-01467', 'OB26-01452', 'OB26-01470', 'OB26-01469',
      'OB26-01463', 'OB26-01468', 'OB26-01477', 'OB26-01475', 'OB26-01488', 'OB26-01447', 'OB26-01599', 'OB26-01657', 'OB26-01550', 'OB26-01598', 'OB26-01608',
      'OB26-01610', 'OB26-01609', 'OB26-01611', 'OB26-01612', 'OB26-01602', 'OB26-01662', 'OB26-01663', 'OB26-01664', 'OB26-01666', 'OB26-01665', 'OB26-01487',
      'OB26-01490', 'OB26-01489', 'OB26-01515', 'OB26-01645', 'OB26-02209', 'OB26-02210', 'OB26-01646', 'OB26-01655', 'OB26-02208', 'OB26-02211', 'OB26-02194',
      'OB26-01647', 'OB26-01649', 'OB26-01648', 'OB26-02199', 'OB26-02200', 'OB26-02201', 'OB26-02195', 'OB26-01650', 'OB26-02197', 'OB26-02196', 'OB26-01660'
      ],
      fase:{ titulo: 'FASE', valor: o => o.fase || String(o.modalidade || '').replace(/^Obra Integrada$/, 'Integrada') },
      trecho: 'TRECHO',
      // Capítulos e tabelas pelo campo Status Fundeinfra (08/12/2026, como no Caderno Fundeinfra de 08/12/2026 da DPL),
      // na ordem da lista (12 valores, script 035). Obra sem Status Fundeinfra cai em "OUTRAS" (nada fica de fora).
      // (Antes: capítulos por origem real e etapa — andamento DOR, licitação DOR, projetos DPJ, inauguradas, concluídas.)
      capitulos: [
        { titulo: 'PROJETOS E OBRAS RODOVIÁRIAS CONCLUÍDAS', planilhaPelaSecao: true, filtro: statusFundeinfra(['Obra Inaugurada', 'Obra Concluída', 'Obra Concluída Municipal']), secoes: [
          { titulo: 'FUNDEINFRA - OBRAS INAUGURADAS', filtro: statusFundeinfra('Obra Inaugurada') },
          { titulo: 'FUNDEINFRA - OBRAS CONCLUÍDAS', filtro: statusFundeinfra('Obra Concluída') },
          { titulo: 'FUNDEINFRA - OBRAS CONCLUÍDAS MUNICIPAL', filtro: statusFundeinfra('Obra Concluída Municipal') }
        ] },
        { titulo: 'PROJETOS E OBRAS RODOVIÁRIAS EM ANDAMENTO', planilhaPelaSecao: true, filtro: statusFundeinfra(['Obras em Andamento', 'Integradas em Andamento', 'Projeto em Andamento', 'Anteprojeto em Andamento']), secoes: [
          { titulo: 'FUNDEINFRA - OBRAS EM ANDAMENTO', filtro: statusFundeinfra('Obras em Andamento') },
          { titulo: 'FUNDEINFRA - INTEGRADAS EM ANDAMENTO', filtro: statusFundeinfra('Integradas em Andamento') },
          { titulo: 'FUNDEINFRA - PROJETO EM ANDAMENTO', filtro: statusFundeinfra('Projeto em Andamento') },
          { titulo: 'FUNDEINFRA - ANTEPROJETO EM ANDAMENTO', filtro: statusFundeinfra('Anteprojeto em Andamento') }
        ] },
        { titulo: 'PROJETOS E OBRAS RODOVIÁRIAS EM LICITAÇÃO', planilhaPelaSecao: true, filtro: statusFundeinfra(['Integrada em Licitação', 'Integrada em Fase Preparatória', 'Projeto em licitação', 'Projeto em Fase Preparatória', 'Anteprojeto em Fase Preparatória']), secoes: [
          { titulo: 'FUNDEINFRA - INTEGRADAS EM LICITAÇÃO', filtro: statusFundeinfra('Integrada em Licitação') },
          { titulo: 'FUNDEINFRA - INTEGRADAS EM FASE PREPARATÓRIA', filtro: statusFundeinfra('Integrada em Fase Preparatória') },
          { titulo: 'FUNDEINFRA - PROJETOS EM LICITAÇÃO', filtro: statusFundeinfra('Projeto em licitação') },
          { titulo: 'FUNDEINFRA - PROJETO EM FASE PREPARATÓRIA', filtro: statusFundeinfra('Projeto em Fase Preparatória') },
          { titulo: 'FUNDEINFRA - ANTEPROJETO EM FASE PREPARATÓRIA', filtro: statusFundeinfra('Anteprojeto em Fase Preparatória') }
        ] }
      ]
    },
    TARE: {
      titulo: 'TARE',
      fase: { titulo: 'FASE', valor: o => o.fase || String(o.modalidade || '').replace(/^Obra Integrada$/, 'Integrada') },
      trecho: 'TRECHO',
      capitulos: [
        { titulo: 'OBRAS RODOVIÁRIAS EM ANDAMENTO (DOR)', filtro: o => o.origem_real === 'DOR' && o.etapa === 'Obra', secoes: [
          { titulo: 'TARE', filtro: fonte(/^tare$/i) }
        ] },
        { titulo: 'LICITAÇÃO DE OBRAS RODOVIÁRIAS (DOR)', filtro: o => o.origem_real === 'DOR' && o.etapa === 'Licitação', secoes: [
          { titulo: 'TARE', filtro: fonte(/^tare$/i) }
        ] },
        { titulo: 'PROJETOS RODOVIÁRIOS (DPJ)', filtro: o => o.origem_real === 'DPJ', secoes: [
          { titulo: 'ETP - TARE', filtro: modalidade('ETP TARE') },
          { titulo: 'TARE', filtro: fonte(/^tare$/i) }
        ] }
      ]
    }
  };
  // Origem sem configuracao: um capitulo por etapa (nesta ordem) e uma secao por fonte.
  const ETAPAS = [['Estudo Técnico Preliminar', 'ESTUDOS TÉCNICOS PRELIMINARES'], ['Planejamento', 'PLANEJAMENTO'], ['Indicação de Recurso', 'INDICAÇÃO DE RECURSO'], ['Projeto', 'PROJETOS'], ['Fase Preparatória', 'FASE PREPARATÓRIA'], ['Licitação', 'LICITAÇÕES'],
    ['Publicado', 'LICITAÇÕES PUBLICADAS'], ['Homologado', 'LICITAÇÕES HOMOLOGADAS'], ['Termo Aditivo', 'TERMOS ADITIVOS'], ['Obra', 'OBRAS'],
    ['Integrada', 'OBRAS INTEGRADAS'], ['Manutenção', 'MANUTENÇÃO']];
  const FONTES = ['Tesouro', 'Fundeinfra', 'Associativo-Fundeinfra', 'Convênio', 'TARE', 'Doação'];

  // Cores por intervencao: destaque no mapa (contorno + miolo, como os tipos da jurisdicao) e fundo da linha na planilha
  // (as cores dos cadernos da GOINFRA; fundos de 07/12/2026 = Caderno de Obras Rodoviárias de 26/11/2026:
  // OAC e OAE cinza #d9d9d9, Duplicação azul-claro, Pavimentação lilás, Restauração verde). A primeira regra que casa vale. Rotulo = item da legenda das obras lineares
  // (null: tipo que so aparece como ponto).
  const ESTILOS = [
    [/bueiro|oac/i, { contorno: '#c7f0ff', miolo: '#0891b2', fundo: '#d9d9d9' }, null],
    [/duplica|capacidade/i, { contorno: '#9fe2ff', miolo: '#0a6cff', fundo: '#caedfb' }, 'Duplicação'],
    // Terceira Faixa (27/11/2026): azul esverdeado escuro, a mesma cor do mapa (js/mapa.js, estiloDor)
    [/terceira\s*faixa/i, { contorno: '#9fd8d6', miolo: '#0e5f6b', fundo: '#ffe3b9' }, 'Terceira Faixa'],   // fundo laranja-claro, como no caderno Fundeinfra da DPL (08/12/2026)
    [/ponte|oae|viaduto|passarela|passagem/i, { contorno: '#ffe0b3', miolo: '#b45309', fundo: '#d9d9d9' }, null],
    [/paviment|implanta/i, { contorno: '#ffd1f5', miolo: '#c2189b', fundo: '#fbe9fd' }, 'Pavimentação'],
    [/restaura|recupera|cbuq|micro/i, { contorno: '#b9ff9f', miolo: '#17b81a', fundo: '#e6f9db' }, 'Restauração'],
    [/prad/i, { contorno: '#d9f99d', miolo: '#4d7c0f', fundo: '#b6d6a8' }, 'PRAD'],
    [/sinaliza/i, { contorno: '#ede9fe', miolo: '#7c3aed', fundo: '#ede9fe' }, 'Sinalização']
  ];
  const ESTILO_PADRAO = { contorno: '#e8212b', miolo: '#fff200', fundo: '#fff7d6' };
  function estiloObra(o) {
    const e = ESTILOS.find(x => x[0].test(o.intervencao || ''));
    return e ? e[1] : ESTILO_PADRAO;
  }
  // Obra em licitação no mapa da prancha (07/12/2026, como no Caderno de Obras Rodoviárias de 26/11/2026): a cor do tipo
  // em tom claro. Licitação = as mesmas etapas que o mapa do site desenha como licitação (ehEtapaLicitacao em mapa.js).
  const emLicitacao = o => /licita|publicado|homologado|termo aditivo/i.test(o.etapa || '');
  const TIPOS_LICITACAO = ['Duplicação', 'Pavimentação', 'Restauração'];   // itens "Licitação - X" na legenda (os do PDF)
  function clarear(hex, f) {
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (255 - v) * f));
    return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  }
  const estiloLicitacao = e => ({ contorno: clarear(e.contorno, 0.35), miolo: clarear(e.miolo, 0.5), fundo: e.fundo });
  const estiloMapaObra = o => emLicitacao(o) ? estiloLicitacao(estiloObra(o)) : estiloObra(o);

  // Icones das obras pontuais (img/obras/icones/p_*.svg), na ordem e com os nomes do modelo do Rodrigo/DPL (21/12/2026:
  // círculo branco, contorno e desenho pretos). A primeira regra que casa vale (pela intervenção; a interseção também
  // pela descrição, porque as interseções em desnível e os viadutos estão cadastrados como OAE).
  // Obra pontual sem icone fica com a bolinha nas cores padrao ("Outras" na legenda, só na prancha dela).
  const ICONES = [
    [o => /aer[oó]dromo/i.test(o.intervencao || ''), 'p_aerodromo', 'Aeródromo'],
    [o => /bueiro|\boac\b/i.test(o.intervencao || ''), 'p_oac', 'Implantação de OAC'],   // Bueiro = OAC (13/11/2026)
    [o => /ponte|viaduto|\boae\b|interse/i.test(o.intervencao || '') && /interse[cç][aã]o em desn[ií]vel|viaduto|trincheira/i.test((o.intervencao || '') + ' ' + (o.descricao || '')),
      'p_intersecao', 'Interseção em desnível'],
    [o => /duplica/i.test(o.intervencao || ''), 'p_duplicacao_ponte', 'Duplicação de Ponte'],   // duplicação pontual = de ponte (DPJ, GO-020)
    [o => /paviment/i.test(o.intervencao || ''), 'p_pavimentacao', 'Pavimentação'],
    [o => /ponte|\boae\b/i.test(o.intervencao || ''), 'p_ponte', 'Construção de Ponte']
  ];
  const ORDEM_LEGENDA_PONTUAIS = ['Aeródromo', 'Construção de Ponte', 'Duplicação de Ponte', 'Implantação de OAC', 'Interseção em desnível', 'Pavimentação'];
  const urlIcone = arq => 'img/obras/icones/' + arq + '.svg?v=20261221';
  const soPontos = geos => geos.length > 0 && geos.every(g => /Point/.test(g.type));
  function iconeObra(o, geos) {
    if (!soPontos(geos)) return null;
    const i = ICONES.find(x => x[0](o));
    return i ? urlIcone(i[1]) : null;
  }

  const fmtReais = n => n == null || n === '' ? '-' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtKmTabela = n => n == null || n === '' ? '-' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const vazio = v => v == null || v === '';
  const cmp = (a, b) => String(a || '').localeCompare(String(b || ''), 'pt-BR', { sensitivity: 'base', numeric: true });

  function status(txt, ok) {
    $('status').textContent = txt;
    $('status').classList.toggle('ok', !!ok);
    $('btnImprimir').disabled = !ok;
  }

  // ---------- Leitura do banco ----------
  // Origens que entram no caderno (as demais ficam so no mapa).
  const ORIGENS_CADERNO = ['DOC', 'DSV', 'FUNDEINFRA', 'DPL', 'DPJ', 'DMA', 'DOR', 'GEREF', 'TARE'];
  let ORIGENS = [];   // [{ codigo, nome }] que a pessoa pode exportar e que tem obras
  async function lerOrigens() {
    const res = await sb.from('origens').select('codigo, nome, ordem').eq('ativa', true).order('ordem');
    if (res.error) throw new Error('Falha ao ler as origens: ' + res.error.message);
    return res.data.filter(o => ORIGENS_CADERNO.includes(o.codigo) && Acesso.podeVer(o.codigo) && Acesso.podeExportar(o.codigo));
  }

  async function lerPaginas(consulta) {
    let linhas = [];
    for (let inicio = 0; ; inicio += POR_PAGINA) {
      const res = await consulta().is('excluido_em', null).order('codigo').range(inicio, inicio + POR_PAGINA - 1);
      if (res.error) throw new Error('Falha ao ler obras do banco: ' + res.error.message);
      linhas = linhas.concat(res.data);
      if (res.data.length < POR_PAGINA) return linhas;
    }
  }
  // FUNDEINFRA e TARE nao sao lidas pela origem (as obras antigas dessas origens sao backup): vem das obras da DOR e
  // da DPJ com aquela fonte, copiadas com origem 'FUNDEINFRA'/'TARE' (a DOR/DPJ do mesmo caderno continua com as suas).
  // Na DPJ o caderno nao tem valor aprovado nem do contrato; a copia tambem nao leva esses (o valor do projeto vai).
  async function lerObras(origens) {
    const reais = origens.filter(c => !Acesso.ehFiltroFonte(c));
    let linhas = reais.length ? await lerPaginas(() => sb.from('obras').select(COLUNAS).in('origem', reais)) : [];
    linhas = linhas.filter(o => !Acesso.soNoFiltro(o));   // Fundeinfra concluída/inaugurada: só no caderno FUNDEINFRA (27/11/2026)
    for (const filtro of origens.filter(c => Acesso.ehFiltroFonte(c))) {
      const F = Acesso.filtrosFonte[filtro];
      const doFiltro = await lerPaginas(() => sb.from('obras').select(COLUNAS).in('origem', F.origens).in('fonte', F.fontes));
      // DPJ sem aprovado/contrato nas planilhas; o resumo por situação (08/12/2026) soma os valores reais (_aprovado/_contrato).
      linhas = linhas.concat(doFiltro.map(o => Object.assign({}, o, { origem: filtro, origem_real: o.origem, _aprovado: o.valor_aprovado, _contrato: o.valor_contrato },
        o.origem === 'DPJ' && !(CONFIG_ORIGEM[filtro] || {}).valoresDpj ? { valor_aprovado: null, valor_contrato: null } : {})));
    }
    // Origem que mostra também obras de outra (DPL: DPJ Fundeinfra em licitação, 02/12/2026): cópias com a origem do
    // caderno, como nos filtros (sem valor aprovado e do contrato, como no caderno da DPJ).
    for (const area of reais.filter(c => Acesso.temObrasDeOutra(c))) {
      const X = Acesso.obrasDeOutraOrigem[area];
      const extras = await lerPaginas(() => sb.from('obras').select(COLUNAS).in('origem', X.origens).in('fonte', X.fontes).in('etapa', X.etapas));
      linhas = linhas.concat(extras.map(o => Object.assign({}, o, { origem: area, origem_real: o.origem, valor_aprovado: null, valor_contrato: null })));
    }
    return linhas;
  }

  // ---------- Desenho de cada obra ----------
  // Ponto/linha propria (geom) ou os trechos e pontos a que a obra esta ligada (vinculos "base:GEOCOD"),
  // lidos das mesmas fontes do mapa: arquivos data/*.geojson e as camadas editaveis do banco.
  const INDICES = {};
  async function indexarBases(obras, base) {
    const bases = new Set();
    obras.forEach(o => (o.vinculos || []).forEach(v => bases.add(v.slice(0, v.indexOf(':')))));
    await Promise.all(Array.from(bases).filter(b => !INDICES[b]).map(async function(b) {
      let fc = null;
      try {
        if (b === 'sre_base') fc = base.sre;
        else if (b === 'municipios') fc = base.municipios;
        else if (b === 'localidades') fc = base.localidades;
        else if (b === 'extra_base') fc = (await sb.rpc('extra_base_geojson')).data;
        else if (/^geo_(pt|lin|pol)_base$/.test(b)) fc = (await sb.rpc('camada_geojson', { p_camada: b })).data;
        else fc = await fetch('data/' + b + '.geojson').then(r => r.ok ? r.json() : null);
      } catch (e) { console.warn('Camada ' + b + ' indisponível:', e.message); }
      const indice = new Map();
      ((fc && fc.features) || []).forEach(function(f) {
        const p = f.properties || {};
        const cod = p.GEOCOD || p.geocod;
        if (cod && f.geometry) indice.set(String(cod), f.geometry);
      });
      INDICES[b] = indice;
    }));
  }

  function geometriaObra(o) {
    if (o.geom && o.geom.type) return [o.geom];
    return (o.vinculos || []).map(function(v) {
      const i = v.indexOf(':');
      const ind = INDICES[v.slice(0, i)];
      return ind ? ind.get(v.slice(i + 1)) : null;
    }).filter(Boolean);
  }
  const temDesenho = o => geometriaObra(o).length > 0;

  // ---------- Estrutura: origem > capitulo > secao > obras ----------
  // Ordem do tipo de intervenção (pedido do usuário, 30/11/2026), em toda seção de toda origem: Duplicação, Terceira Faixa,
  // Pavimentação, Implantação, OAE (ponte, viaduto, passarela), Restauração, OAC; as demais em ordem alfabética; sem intervenção no fim.
  // Ordem (08/12/2026, ajuste pedido sobre o caderno da DOR e do FUNDEINFRA): Duplicação, Pavimentação, Restauração, OAE e OAC
  // (OAE e OAC no fim); Terceira Faixa junto da Duplicação e Implantação junto da Pavimentação; demais no fim.
  // (Antes, 07/12: OAC, Duplicação, Terceira Faixa, OAE, Pavimentação, Implantação, Restauração, pelas cores do PDF de 26/11.)
  const ORDEM_INTERVENCAO = [/duplica|capacidade/i, /terceira\s*faixa/i, /paviment/i, /implanta/i, /restaura|recupera|cbuq|micro/i,
    /oae|ponte|viaduto|passarela|passagem/i, /bueiro|oac/i];
  function grupoIntervencao(o, ordem) {
    const O = ordem || ORDEM_INTERVENCAO;   // ordem própria da origem (cfg.ordemIntervencao, FUNDEINFRA 11/12/2026)
    const t = String(o.intervencao || '').trim();
    if (!t) return O.length + 1;
    const i = O.findIndex(r => r.test(t));
    return i < 0 ? O.length : i;
  }
  // Fase dentro do tipo de intervenção (08/12/2026): primeiro Obra, depois Integrada. Mas a fase continua de um tipo para
  // o seguinte: se o tipo anterior terminou em Integrada, o próximo começa pelas Integradas (ex.: ITEM 7 Duplicação
  // Integrada, ITEM 8 Pavimentação Integrada e só depois Pavimentação Obra).
  // Bloco = cor da linha (08/12/2026, 2º ajuste): tipos seguidos com a mesma cor de fundo formam um bloco só (OAE + OAC em
  // cinza; Pavimentação + Implantação em lilás). Dentro do bloco a fase manda antes do tipo: OAE Obra, OAC Obra e só no
  // fim a OAE Integrada — a ordem das cores não muda.
  const ORDEM_FASE = ['obra', 'integrada'];
  const chaveFase = (cfg, o) => String(cfg && cfg.fase ? cfg.fase.valor(o) || '' : '').trim().toLowerCase();
  function rankFase(f) {
    if (!f) return ORDEM_FASE.length + 1;
    const i = ORDEM_FASE.indexOf(f);
    return i < 0 ? ORDEM_FASE.length : i;
  }
  function fasesEmSerpentina(itens, cfg) {
    if (!cfg || !cfg.fase) return itens;
    const saida = [];
    let anterior = null;
    for (let i = 0; i < itens.length;) {
      const g = estiloObra(itens[i]).fundo;
      let j = i;
      while (j < itens.length && estiloObra(itens[j]).fundo === g) j++;
      const doGrupo = itens.slice(i, j);
      // Fases do grupo na ordem normal (a ordenação já pôs Obra antes de Integrada); a que fechou o grupo anterior vai na frente.
      const fases = [];
      doGrupo.forEach(o => { const f = chaveFase(cfg, o); if (fases.indexOf(f) < 0) fases.push(f); });
      if (anterior != null && fases.indexOf(anterior) > 0) { fases.splice(fases.indexOf(anterior), 1); fases.unshift(anterior); }
      fases.forEach(f => doGrupo.forEach(o => { if (chaveFase(cfg, o) === f) saida.push(o); }));
      anterior = chaveFase(cfg, saida[saida.length - 1]);
      i = j;
    }
    return saida;
  }
  // Dentro do mesmo tipo e fase: ordem 'municipio' (DPJ, 13/11/2026: o ID guarda o código TRC_/PNT_ do trecho): município, rodovia,
  // trecho; senão pelo ID numérico (ordem da planilha) e depois rodovia, trecho.
  function ordenarItens(itens, cfg) {
    const cmpFase = (a, z) => rankFase(chaveFase(cfg, a)) - rankFase(chaveFase(cfg, z)) || cmp(chaveFase(cfg, a), chaveFase(cfg, z));
    // (11/12/2026: a ordem pela menor extensão, pedida de manhã, foi retirada no mesmo dia; vale a ordem dos prints.)
    const cmpTipo = (a, z) => (grupoIntervencao(a) - grupoIntervencao(z)) || cmpFase(a, z) || cmp(a.intervencao, z.intervencao);
    // Ordem fixa (FUNDEINFRA, 11/12/2026): tipo na ordem da origem; dentro do tipo, a posição na lista; fora da lista, no fim do tipo.
    // A posição na lista manda (DOR: a folha não agrupa os tipos, ex.: OAE, OAC, OAE). Obra fora da lista entra depois da última
    // do seu tipo (sem nenhuma do tipo: antes do primeiro tipo seguinte), pela fase e pela proposta.
    if (cfg && cfg.ordemFixa) {
      const pos = new Map(cfg.ordemFixa.map((c, i) => [c, i]));
      const g = o => grupoIntervencao(o, cfg.ordemIntervencao);
      const saida = itens.filter(o => pos.has(o.codigo)).sort((a, z) => pos.get(a.codigo) - pos.get(z.codigo));
      itens.filter(o => !pos.has(o.codigo)).sort((a, z) => g(a) - g(z) || cmpFase(a, z) || cmp(a.proposta, z.proposta) || cmp(a.codigo, z.codigo))
        .forEach(function(o) {
          let k = -1;
          saida.forEach((x, i) => { if (g(x) === g(o)) k = i; });
          if (k < 0) { const j = saida.findIndex(x => g(x) > g(o)); k = (j < 0 ? saida.length : j) - 1; }
          saida.splice(k + 1, 0, o);
        });
      return saida;
    }
    if (cfg && cfg.ordem === 'municipio') return fasesEmSerpentina(itens.slice().sort((a, z) => cmpTipo(a, z) || cmp(a.municipio, z.municipio) ||
      cmp(a.rodovia, z.rodovia) || cmp(a.descricao, z.descricao) || cmp(a.codigo, z.codigo)), cfg);
    const num = o => /^\d+$/.test(String(o.ref || '').trim()) ? Number(o.ref) : Infinity;
    return fasesEmSerpentina(itens.slice().sort((a, z) => cmpTipo(a, z) || (num(a) - num(z)) ||
      cmp(a.rodovia, z.rodovia) || cmp(a.descricao, z.descricao) || cmp(a.codigo, z.codigo)), cfg);
  }

  function porFonte(itens, tituloSemFonte) {
    const grupos = new Map();
    itens.forEach(o => { const f = o.fonte || ''; if (!grupos.has(f)) grupos.set(f, []); grupos.get(f).push(o); });
    const chaves = Array.from(grupos.keys()).sort((a, z) => {
      const ia = FONTES.indexOf(a), iz = FONTES.indexOf(z);
      return (ia < 0 ? 99 : ia) - (iz < 0 ? 99 : iz) || cmp(a, z);
    });
    if (chaves.length === 1 && chaves[0] === '') return [{ titulo: tituloSemFonte || null, itens: itens }];
    return chaves.map(f => ({ titulo: f ? f.toUpperCase() : 'SEM FONTE', itens: grupos.get(f) }));
  }

  function porEtapa(itens) {
    const caps = [];
    const usados = new Set();
    ETAPAS.concat(Array.from(new Set(itens.map(o => o.etapa || ''))).filter(e => !ETAPAS.some(x => x[0] === e)).map(e => [e, e ? e.toUpperCase() : 'SEM ETAPA']))
      .forEach(function(e) {
        const doCap = itens.filter(o => (o.etapa || '') === e[0] && !usados.has(o));
        if (!doCap.length) return;
        doCap.forEach(o => usados.add(o));
        caps.push({ titulo: e[1], planilha: e[1], secoes: porFonte(doCap) });
      });
    return caps;
  }

  function capitulosDaOrigem(cod, obras) {
    const cfg = CONFIG_ORIGEM[cod];
    if (!cfg) return porEtapa(obras);
    let resto = obras.slice();
    const caps = [];
    cfg.capitulos.forEach(function(c) {
      const doCap = resto.filter(o => !c.filtro || c.filtro(o));
      resto = resto.filter(o => doCap.indexOf(o) < 0);
      let semSecao = doCap;
      const secoes = [];
      c.secoes.forEach(function(s) {
        const itens = semSecao.filter(s.filtro);
        semSecao = semSecao.filter(o => itens.indexOf(o) < 0);
        if (itens.length) secoes.push({ titulo: s.titulo, itens: itens, colunas: s.colunas });
      });
      if (semSecao.length) secoes.push({ titulo: 'OUTRAS', itens: semSecao });
      if (secoes.length) caps.push({ titulo: c.titulo, planilha: c.planilha || c.titulo, planilhaPelaSecao: c.planilhaPelaSecao, secoes: secoes, resumo: c.resumo });
    });
    porEtapa(resto).forEach(c => { c.titulo = 'OUTRAS: ' + c.titulo; c.planilha = c.titulo; caps.push(c); });
    return caps;
  }

  // Numero impresso (ITEM): sequencial em cada origem, na ordem do documento, como nos cadernos da GOINFRA.
  // Chave = a propria obra: com FUNDEINFRA e DOR/DPJ no mesmo caderno, a mesma obra tem um numero em cada origem.
  let NUMERO = new Map();
  const num = o => NUMERO.get(o) || '';

  function estruturar(codigos, obras) {
    NUMERO = new Map();
    return codigos.map(function(cod) {
      const origem = ORIGENS.find(o => o.codigo === cod) || { codigo: cod, nome: cod };
      const cfg = CONFIG_ORIGEM[cod] || {};
      const caps = capitulosDaOrigem(cod, obras.filter(o => o.origem === cod));
      let n = 0;
      caps.forEach(c => c.secoes.forEach(s => { s.itens = ordenarItens(s.itens, cfg); s.itens.forEach(o => NUMERO.set(o, ++n)); }));
      return { codigo: cod, titulo: cfg.titulo || ('OBRAS · ' + String(origem.nome).toUpperCase()), cfg: cfg, capitulos: caps,
        obras: caps.flatMap(c => c.secoes.flatMap(s => s.itens)) };
    }).filter(o => o.obras.length);
  }

  // ---------- Paginas ----------
  function novaFolha(classe) {
    const f = document.createElement('section');
    f.className = 'folha ' + classe;
    $('paginas').appendChild(f);
    return f;
  }
  const rodapeNumero = classe => '<div class="ob-numero ' + (classe || '') + '"></div>';

  // Titulo em duas linhas equilibradas, como "OBRAS / RODOVIÁRIAS" nos cadernos da GOINFRA.
  function duasLinhas(texto) {
    // "OBRAS · DPL" (origem sem título próprio): quebra no ponto, sem ele ("OBRAS" / "DPL"; antes saía "· DPL").
    const partes = String(texto || '').split(/\s+·\s+/);
    if (partes.length === 2) return esc(partes[0].trim()) + '<br>' + esc(partes[1].trim());
    const p = String(texto || '').trim().split(/\s+/);
    if (p.length < 2) return esc(texto);
    let melhor = 1, dif = Infinity;
    for (let i = 1; i < p.length; i++) {
      const d = Math.abs(p.slice(0, i).join(' ').length - p.slice(i).join(' ').length);
      if (d < dif) { dif = d; melhor = i; }
    }
    return esc(p.slice(0, melhor).join(' ')) + '<br>' + esc(p.slice(melhor).join(' '));
  }

  function montarCapa(titulo, ano) {
    const f = novaFolha('ob-capa');
    f.innerHTML = '<div class="ob-capa-titulo">' + duasLinhas(titulo) + (ano ? '<span class="ob-capa-ano">' + esc(ano) + '</span>' : '') + '</div>';
  }

  // Páginas de abertura (07/12/2026), como no Caderno de Obras Rodoviárias de 26/11/2026: ficha (referência do caderno +
  // tabela de revisões, sobre a onda verde; sem número impresso) e autoridades (governo e diretorias da GOINFRA).
  // Os campos da tabela de revisões e da referência podem ser corrigidos na própria página antes de imprimir.
  // AUTORIDADES: atualizar aqui quando mudarem (fonte: caderno da GOINFRA de 26/11/2026).
  const AUTORIDADES = {
    governo: [['GOVERNADOR', 'DANIEL ELIAS CARVALHO VILELA'], ['PRESIDENTE', 'ELIANE SIMONINI BALTAZAR'], ['VICE-PRESIDENTE', 'ALEXANDRO ALVES DOS SANTOS']],
    diretorias: [['DIRETORIA DE CONTROLE INTERNO DA GESTÃO – DCI', 'GIANA SOUSA SENA RODRIGUES'], ['DIRETORIA FINANCEIRA – DFI', 'MELISSA DE CASTRO MACHADO'],
      ['DIRETORIA DE GESTÃO INTEGRADA – DGI', 'JANAÍNA BORGES SILVÉRIO TEIXEIRA'], ['DIRETORIA DE LICITAÇÕES E CONTRATAÇÕES – DLC', 'TAÍS HELENA MUSSE ALMEIDA SILVA'],
      ['DIRETORIA DE MANUTENÇÃO – DMA', 'FÁBIO LOUZADA BATISTA'], ['DIRETORIA DE OBRAS CIVIS – DOC', 'LORENA SILVA PEREIRA'],
      ['DIRETORIA DE OBRAS RODOVIÁRIAS – DOR', 'REGINALDO ROSA DA PAIXÃO'], ['DIRETORIA DE PLANEJAMENTO – DPL', 'IZELMAN OLIVEIRA DA SILVA'],
      ['DIRETORIA DE PROJETOS DE OBRAS RODOVIÁRIAS – DPJ', 'ALOÍSIO AUGUSTO DE ALMEIDA PIRES'], ['DIRETORIA DE SEGURANÇA VIÁRIA – DSV', 'FLÁVIO CAVALCANTE REIS']]
  };
  const MINUSCULAS = ['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o'];
  const tituloCaso = t => String(t || '').toLowerCase().split(/\s+/).filter(Boolean)
    .map((p, i) => i > 0 && MINUSCULAS.indexOf(p) >= 0 ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  function montarFicha(titulo) {
    const f = novaFolha('ob-ficha');
    const hoje = new Date();
    const data = hoje.toLocaleDateString('pt-BR');
    f.innerHTML = '<div class="ob-ficha-ref" contenteditable="true" spellcheck="false">' +
      '<p>GOINFRA/GO. Agência Goiana de Infraestrutura e Transportes – Goiás (GO).</p>' +
      '<p>Caderno Técnico – ' + esc(tituloCaso(titulo)) + ', Agência Goiana de Infraestrutura e Transportes, Estado de Goiás -- 1. ed. -- Goiânia: GOINFRA/GO, ' + hoje.getFullYear() + '.</p></div>' +
      '<table class="ob-ficha-revisoes"><thead><tr><th>Versão</th><th>Data</th><th>Descrição da Revisão</th><th>Responsável</th></tr></thead>' +
      '<tbody><tr><td contenteditable="true">01</td><td contenteditable="true">' + data + '</td><td contenteditable="true">Atualização do Caderno</td>' +
      '<td contenteditable="true">GOINFRA – DPL / GEREF</td></tr>' +
      '<tr><td contenteditable="true"></td><td contenteditable="true"></td><td contenteditable="true"></td><td contenteditable="true"></td></tr></tbody></table>';
    return f;
  }
  function montarAutoridades() {
    const f = novaFolhaConteudo('ob-autoridades');
    const bloco = l => '<div class="ob-autoridade"><b>' + esc(l[0]) + '</b><span>' + esc(l[1]) + '</span></div>';
    f.querySelector('.ob-corpo').innerHTML = '<div class="ob-autoridades-colunas"><div>' + AUTORIDADES.governo.map(bloco).join('') + '</div>' +
      '<div>' + AUTORIDADES.diretorias.map(bloco).join('') + '</div></div>';
    return f;
  }

  function montarDivisoria(titulo) {
    const f = novaFolha('ob-divisoria');
    f.innerHTML = '<div class="ob-divisoria-titulo">' + duasLinhas(titulo) + '</div>' + rodapeNumero('claro');
    return f;
  }

  // Pagina de titulo de secao (fundo com a onda verde): "2. OBRAS ... EM ANDAMENTO" e/ou "2.1. TESOURO".
  function montarTituloSecao(principal, sub) {
    const f = novaFolha('ob-secao');
    f.innerHTML = (principal ? '<h1>' + esc(principal) + '</h1>' : '') + (sub ? '<h2>' + esc(sub) + '</h2>' : '') + rodapeNumero('claro');
    return f;
  }

  // Folha de conteudo (planilha, resumo): logo GOINFRA no alto e numero no circulo azul.
  function novaFolhaConteudo(classe) {
    const f = novaFolha('ob-conteudo ' + classe);
    f.innerHTML = '<img class="ob-logo" src="img/obras/logo_goinfra.png" alt="GOINFRA"><div class="ob-corpo"></div>' + rodapeNumero();
    return f;
  }
  const limiteFolha = f => { const c = f.getBoundingClientRect(); return c.top + c.height * (188 / 210); };

  // ---------- Planilha ----------
  // Colunas de cada planilha (secao): as opcionais so entram se alguma obra DAQUELA planilha tem valor
  // (30/11/2026; antes valia a origem inteira e sobravam colunas so com "-").
  function colunasPlanilha(org, itens, fixas) {
    const tem = campo => fixas ? fixas.indexOf(campo) >= 0 : itens.some(o => !vazio(o[campo]));
    const cfg = org.cfg;
    const cols = [{ t: 'ITEM', v: o => num(o), w: 3.6 }];
    const colProposta = { t: 'PROPOSTA', v: o => o.proposta, w: 6, classe: 'cod' };
    if (tem('proposta') && !cfg.propostaAposRodovia) cols.push(colProposta);
    if (cfg.fase) cols.push({ t: cfg.fase.titulo, v: cfg.fase.valor, w: 7 });
    else cols.push({ t: 'ETAPA', v: o => o.etapa, w: 7 });
    cols.push({ t: 'RODOVIA', v: o => o.rodovia, w: 6.5 });
    if (tem('proposta') && cfg.propostaAposRodovia) cols.push(colProposta);   // FUNDEINFRA: como nos prints (11/12/2026)
    cols.push({ t: 'INTERVENÇÃO', v: o => o.intervencao, w: 9 });
    cols.push({ t: cfg.trecho || 'DESCRIÇÃO', v: o => o.descricao, w: 20, classe: 'esq' });   // 26 → 20: espaço do CONTRATO e dos valores (11/12/2026)
    // MUNICÍPIO em todos os cadernos, logo depois do trecho (15/12/2026, pedido do usuário; antes só nas origens sem
    // CONFIG_ORIGEM). Entra se alguma obra da planilha tem município (sem colunas só com "-", regra de 30/11/2026);
    // só quebra entre palavras (classe mun).
    if (itens.some(o => !vazio(o.municipio))) cols.push({ t: 'MUNICÍPIO', v: o => o.municipio, w: 10, classe: 'mun' });
    if (tem('ext_contrato_km')) cols.push({ t: 'EXT. (km)', v: o => fmtKmTabela(o.ext_contrato_km), w: 6.5, ext: true, classe: 'num' });   // títulos curtos (21/12/2026): sobra largura para o trecho
    cols.push(cfg.status ? { t: cfg.status.titulo, v: cfg.status.valor, w: 10 } : { t: 'STATUS', v: o => o.status, w: 9 });
    // Valor do projeto (30/11/2026): em toda origem que tenha (DPL, DPJ e as obras da DPJ no FUNDEINFRA/TARE).
    if (tem('valor_projeto')) cols.push({ t: 'VALOR PLANEJADO', v: o => fmtReais(o.valor_projeto), w: 11, soma: 'valor_projeto', classe: 'num' });
    if (cfg.valores !== false && tem('valor_aprovado')) cols.push({ t: cfg.tituloAprovado || 'VALOR APROVADO', v: o => fmtReais(o.valor_aprovado), w: 11, soma: 'valor_aprovado', classe: 'num' });
    if (cfg.valores !== false && tem('valor_contrato')) cols.push({ t: 'VALOR DO CONTRATO', v: o => fmtReais(o.valor_contrato), w: 11, soma: 'valor_contrato', classe: 'num' });   // valores 9 → 11 e sem quebrar (11/12/2026): "R$ 113.040.000,0|0"
    if (tem('fonte')) cols.push({ t: 'FONTE', v: o => o.fonte, w: 7.5 });
    cols.push({ t: 'PROCESSO', v: o => o.sei, w: 10.5, classe: 'cod' });
    if (tem('contrato')) cols.push({ t: 'CONTRATO', v: o => o.contrato, w: 10.5, classe: 'cod' });   // 7.5 → 10: "001-1115/2024-GSE" quebrava em 2 linhas (11/12/2026)
    if (tem('conclusao')) cols.push({ t: 'PREV. CONCL.', v: o => o.conclusao, w: 7 });
    const soma = cols.reduce((s, c) => s + c.w, 0);
    cols.forEach(c => { c.pct = (100 * c.w / soma).toFixed(2) + '%'; });
    return cols;
  }

  // Uma linha por obra (21/12/2026, pedido do usuário): as larguras saem do texto da própria planilha, não mais de
  // proporções fixas (w). Cada coluna começa com a largura do seu texto mais longo numa linha só (o título da coluna
  // pode quebrar entre palavras; o total da coluna cabe inteiro). Se a soma passa da folha, encolhe aos poucos a coluna
  // que faz MENOS obras novas ganharem uma 2ª linha por milímetro ganho (obra que já quebrou numa coluna não conta de
  // novo); nunca abaixo da maior palavra, e valores/extensão (classe num) não encolhem. A sobra é repartida na
  // proporção das larguras. Se nem assim couber, volta às proporções fixas (w).
  function largurasPeloTexto(tabela, itens, cols, totais) {
    const W = tabela.getBoundingClientRect().width;
    if (!W) return null;
    const tr = document.createElement('tr');
    tr.style.visibility = 'hidden';
    tr.innerHTML = cols.map(c => '<td' + (c.classe ? ' class="' + c.classe + '"' : '') + '></td>').join('');
    tabela.querySelector('tbody').appendChild(tr);
    const span = document.createElement('span');
    span.style.cssText = 'white-space:nowrap;position:absolute;';
    const mede = (td, texto, extra) => {
      span.style.fontWeight = extra && extra.negrito ? '700' : '';
      span.style.fontSize = extra && extra.fonte ? extra.fonte : '';
      span.textContent = texto;
      td.appendChild(span);
      const w = span.getBoundingClientRect().width;
      span.parentNode.removeChild(span);
      return w;
    };
    const ths = tabela.querySelectorAll('thead th');
    const r = cols.map(function(c, i) {
      const td = tr.children[i], st = getComputedStyle(td), sth = getComputedStyle(ths[i]);
      const borda = parseFloat(st.paddingLeft) + parseFloat(st.paddingRight) + parseFloat(st.borderLeftWidth) + 1;
      let palavra = 0;
      const porLinha = itens.map(function(o) {
        const v = c.v(o), t = vazio(v) ? '-' : String(v);
        // pedaços que o navegador não quebra: entre espaços e depois do hífen
        t.split(/\s+|(?<=-)/).forEach(p => { if (p) palavra = Math.max(palavra, mede(td, p)); });
        return mede(td, t) + borda;
      });
      const cab = String(c.t).split(/\s+/).reduce((m, p) => Math.max(m, mede(td, p, { negrito: true, fonte: sth.fontSize })), 0) +
        parseFloat(sth.paddingLeft) + parseFloat(sth.paddingRight) + 1;
      const tot = totais[i] ? mede(td, totais[i], { negrito: true, fonte: '5.6pt' }) + 3 : 0;
      const cheia = Math.max(cab, tot, ...porLinha);
      const min = c.classe === 'num' ? cheia : Math.max(cab, tot, palavra + borda);
      return { cheia, min, porLinha };
    });
    tr.parentNode.removeChild(tr);
    const larg = r.map(x => x.cheia);
    const soma = a => a.reduce((s, x) => s + x, 0);
    const quebrada = k => r.some((x, i) => x.porLinha[k] > larg[i] + 0.5);
    for (let volta = 0; soma(larg) > W && volta < 500; volta++) {
      const excesso = soma(larg) - W;
      let melhor = null;
      r.forEach(function(x, i) {
        if (larg[i] <= x.min + 0.5) return;
        // próximo degrau: a maior largura de obra abaixo da atual (ou só o que falta, se for menos)
        const abaixo = x.porLinha.filter(w => w < larg[i] - 0.5);
        let alvo = Math.max(x.min, abaixo.length ? Math.max(...abaixo) : x.min, larg[i] - excesso);
        const ganho = larg[i] - alvo;
        if (ganho <= 0.1) return;
        let novas = 0;
        x.porLinha.forEach((w, k) => { if (w > alvo + 0.5 && w <= larg[i] + 0.5 && !quebrada(k)) novas++; });
        const custo = novas / ganho;
        if (!melhor || custo < melhor.custo - 1e-9 || (Math.abs(custo - melhor.custo) < 1e-9 && ganho > melhor.ganho)) melhor = { i, alvo, custo, ganho };
      });
      if (!melhor) return null;
      larg[melhor.i] = melhor.alvo;
    }
    if (soma(larg) > W + 0.5) return null;
    const sobra = W - soma(larg), base = soma(larg);
    const quebradas = itens.reduce((n, o, k) => n + (quebrada(k) ? 1 : 0), 0);
    return { pcts: larg.map(w => (100 * (w + sobra * w / base) / W).toFixed(2) + '%'), quebradas };
  }

  // Distribui as linhas em quantas folhas forem precisas, medindo a altura real de cada uma.
  function montarPlanilha(titulo, itens, cols) {
    const folhas = [];
    let cabecalho = '<colgroup>' + cols.map(c => '<col style="width:' + c.pct + '">').join('') + '</colgroup>' +
      '<thead><tr>' + cols.map(c => '<th>' + esc(c.t) + '</th>').join('') + '</tr></thead>';
    let corpo = null, limite = 0;
    let letra = '';
    const nova = function() {
      const f = novaFolhaConteudo('ob-planilha');
      f.querySelector('.ob-corpo').innerHTML = (folhas.length ? '' : '<h3 class="ob-titulo-tabela">' + esc(titulo) + '</h3>') +
        '<table class="ob-tabela"' + (letra ? ' style="font-size:' + letra + '"' : '') + '>' + cabecalho + '<tbody></tbody></table>';
      corpo = f.querySelector('tbody');
      limite = limiteFolha(f);
      folhas.push(f);
    };
    const por = function(tr) {
      corpo.appendChild(tr);
      if (tr.getBoundingClientRect().bottom > limite && corpo.children.length > 1) { tr.remove(); nova(); corpo.appendChild(tr); }
    };
    // Linha de total: nº de obras, soma da extensão e dos valores (projeto, aprovado, contrato; 30/11/2026).
    const soma = campo => itens.reduce((s, o) => s + (Number(o[campo]) || 0), 0);
    // Coluna fixa sem nenhum valor (07/12/2026, ex.: valor aprovado do Tesouro): total "-", não "R$ 0,00".
    const totalDe = c => c.ext ? fmtKmTabela(soma('ext_contrato_km')) : c.soma ? (itens.some(o => !vazio(o[c.soma])) ? fmtReais(soma(c.soma)) : '-') : null;
    nova();
    // Larguras pelo texto desta planilha (21/12/2026): valem para todas as folhas dela. Se ainda sobra obra com 2 linhas,
    // a letra das linhas diminui de 0,2 em 0,2 pt (6,2 → no mínimo 5,4 pt) até nenhuma quebrar; sem chegar a zero,
    // fica a letra com menos quebras (a maior, no empate). O cabeçalho segue 5,6 pt (ou a letra das linhas, se menor).
    const tabela0 = folhas[0].querySelector('.ob-tabela');
    let medida = largurasPeloTexto(tabela0, itens, cols, cols.map(totalDe));
    if (medida && medida.quebradas) {
      let melhor = { medida, letra: '' };
      for (let pt = 6.0; pt >= 5.39 && melhor.medida.quebradas; pt -= 0.2) {
        tabela0.style.fontSize = pt.toFixed(1) + 'pt';
        const m = largurasPeloTexto(tabela0, itens, cols, cols.map(totalDe));
        if (m && m.quebradas < melhor.medida.quebradas) melhor = { medida: m, letra: pt.toFixed(1) + 'pt' };
      }
      medida = melhor.medida;
      letra = melhor.letra;
      tabela0.style.fontSize = letra;
    }
    const pcts = medida && medida.pcts;
    if (pcts) {
      cabecalho = cabecalho.replace(/<colgroup>.*<\/colgroup>/, '<colgroup>' + pcts.map(p => '<col style="width:' + p + '">').join('') + '</colgroup>');
      folhas[0].querySelectorAll('.ob-tabela col').forEach((col, i) => { col.style.width = pcts[i]; });
      limite = limiteFolha(folhas[0]);
    }
    itens.forEach(function(o) {
      const tr = document.createElement('tr');
      tr.style.background = estiloObra(o).fundo;
      tr.innerHTML = cols.map(c => { const v = c.v(o); return '<td' + (c.classe ? ' class="' + c.classe + '"' : '') + '>' + esc(vazio(v) ? '-' : v) + '</td>'; }).join('');
      por(tr);
    });
    const tr = document.createElement('tr');
    tr.className = 'total';
    const rotulo = 'TOTAL · ' + itens.length + (itens.length === 1 ? ' OBRA' : ' OBRAS');
    let i0 = cols.findIndex(c => c.ext || c.soma);
    if (i0 <= 0) i0 = cols.length;
    let html = '<td colspan="' + i0 + '">' + rotulo + '</td>', vazias = 0;
    const fecharVazias = () => { if (vazias) html += '<td colspan="' + vazias + '"></td>'; vazias = 0; };
    cols.slice(i0).forEach(c => {
      const t = totalDe(c);
      if (t == null) { vazias++; return; }
      fecharVazias();
      html += '<td class="ob-total-valor">' + esc(t) + '</td>';   // sem quebrar o valor (08/12/2026)
    });
    fecharVazias();
    tr.innerHTML = html;
    // TOTAL não fica sozinho numa folha (11/12/2026): se não couber, a última obra desce junto com ele.
    corpo.appendChild(tr);
    if (tr.getBoundingClientRect().bottom > limite) {
      const ultima = tr.previousElementSibling;
      tr.remove();
      if (ultima && corpo.children.length > 1) { ultima.remove(); nova(); corpo.appendChild(ultima); }
      else nova();
      corpo.appendChild(tr);
    }
    return folhas;
  }

  // ---------- Resumo ----------
  const CORES_CAB = ['#1e9639', '#5b9bd5', '#1f4e79', '#bf8f00', '#c55a11', '#7030a0'];
  const somaKm = itens => itens.reduce((s, o) => s + (Number(o.ext_contrato_km) || 0), 0);

  const NOVA_FOLHA = '<!--nova-folha-->';
  // Resumo no modelo do caderno da GOINFRA de 26/11/2026 (capítulo com "resumo": ver RESUMO_DOR_ANDAMENTO).
  function blocosResumoGrupos(c) {
    const r = c.resumo;
    const somaV = (itens, campo) => itens.reduce((s, o) => s + (Number(o[campo]) || 0), 0);
    const usadas = new Set(r.grupos.flatMap(g => g.secoes));
    // Grupos com obras; seção que não está em nenhum grupo (ex.: OUTRAS) vira um grupo próprio, nada fica de fora.
    const grupos = r.grupos.map(g => ({ titulo: g.titulo, cor: g.cor, itens: c.secoes.filter(s => g.secoes.indexOf(s.titulo) >= 0).flatMap(s => s.itens) }))
      .concat(c.secoes.filter(s => !usadas.has(s.titulo)).map(s => ({ titulo: s.titulo || 'OUTRAS', cor: '#7f7f7f', itens: s.itens })))
      .filter(g => g.itens.length);
    if (!grupos.length) return [];
    const todos = grupos.flatMap(g => g.itens);
    const thGrupo = g => '<th style="background:' + g.cor + ';color:#fff">' + esc(g.titulo) + '</th>';
    const linha = (rot, f, fmt) => '<tr><th>' + rot + '</th>' + grupos.map(g => '<td>' + fmt(f(g.itens)) + '</td>').join('') +
      '<td class="ob-resumo-total">' + fmt(f(todos)) + '</td></tr>';
    // NOVA_FOLHA na frente: cada capítulo começa numa folha nova do resumo, como no PDF (andamento; licitação).
    const blocos = [NOVA_FOLHA + '<h3 class="ob-titulo-tabela">' + esc(r.titulo) + '</h3>' +
      '<table class="ob-tabela ob-resumo"><thead><tr><th class="ob-cab-indicador">INDICADOR</th>' + grupos.map(thGrupo).join('') +
      '<th class="ob-cab-cinza">TOTAL</th></tr></thead><tbody>' +
      linha('QUANTIDADE', i => i.length, String) +
      linha('EXTENSÃO (km)', somaKm, fmtKmTabela) +
      (r.valores ? linha('VALOR APROVADO (FUNDEINFRA)', i => somaV(i, 'valor_aprovado'), fmtReais) +
        linha('VALOR TOTAL CONTRATADO', i => somaV(i, 'valor_contrato'), fmtReais) : '') +
      '</tbody></table>'];
    // Quadros por intervenção (na ordem das cores das planilhas); grupo fora dos quadros (ex.: OUTRAS) ganha o seu.
    const nosQuadros = new Set(r.quadros.flatMap(q => q.grupos));
    const quadros = r.quadros.concat(grupos.filter(g => !nosQuadros.has(g.titulo)).map(g => ({ titulo: r.titulo + ' (' + g.titulo + ')', grupos: [g.titulo], colunas: ['contrato'] })));
    quadros.forEach(function(q) {
      const gs = grupos.filter(g => q.grupos.indexOf(g.titulo) >= 0);
      const itens = gs.flatMap(g => g.itens);
      if (!itens.length) return;
      const ivs = Array.from(new Set(itens.map(o => o.intervencao || '-')))
        .sort((a, z) => (grupoIntervencao({ intervencao: a === '-' ? '' : a }) - grupoIntervencao({ intervencao: z === '-' ? '' : z })) || cmp(a, z));
      const cols = [{ t: 'EXTENSÃO (km)', f: i => fmtKmTabela(somaKm(i)) }]
        .concat(q.colunas.indexOf('aprovado') >= 0 ? [{ t: 'VALOR APROVADO (FUNDEINFRA)', f: i => fmtReais(somaV(i, 'valor_aprovado')) }] : [])
        .concat(q.colunas.indexOf('contrato') >= 0 ? [{ t: 'VALOR TOTAL', f: i => fmtReais(somaV(i, 'valor_contrato')) }] : []);
      const tr = (rot, sub, classe) => '<tr' + (classe ? ' class="' + classe + '"' : '') + '><th>' + rot + '</th>' +
        gs.map(g => { const n = g.itens.filter(sub).length; return '<td>' + (n || '-') + '</td>'; }).join('') +
        cols.map(col => '<td>' + esc(col.f(itens.filter(sub))) + '</td>').join('') + '</tr>';
      blocos.push('<h3 class="ob-titulo-tabela">' + esc(q.titulo) + '</h3>' +
        '<table class="ob-tabela ob-resumo"><thead><tr><th class="ob-cab-cinza">INTERVENÇÃO</th>' + gs.map(thGrupo).join('') +
        cols.map(col => '<th class="ob-cab-cinza">' + col.t + '</th>').join('') + '</tr></thead><tbody>' +
        ivs.map(iv => tr(esc(iv.toUpperCase()), o => (o.intervencao || '-') === iv)).join('') +
        tr('TOTAL', () => true, 'total') + '</tbody></table>');
    });
    return blocos;
  }

  // Resumo do FUNDEINFRA por situação (08/12/2026, modelo pedido pelo usuário): três blocos com as obras e projetos
  // da origem inteira — CONCLUÍDAS (concluídas e inauguradas), CONTRATADAS (as demais em obra ou projeto) e LICITAÇÃO
  // (etapa de licitação ou estudo técnico preliminar; nada fica de fora). Cada bloco: quadro com o TOTAL (quantidade,
  // extensão, valor aprovado e valor total) e quadro por intervenção. Valor total = valor do contrato ou, sem contrato,
  // o valor planejado (uma obra não tem os dois). Licitação começa numa folha nova, como no modelo.
  const SITUACOES_RESUMO = [
    { titulo: 'PROJETOS E OBRAS RODOVIÁRIAS - CONCLUÍDAS', filtro: o => CONCLUIDA(o) },
    { titulo: 'PROJETOS E OBRAS RODOVIÁRIAS - CONTRATADAS', filtro: o => !CONCLUIDA(o) && !/licita|estudo|prelim/i.test(o.etapa || '') },
    { titulo: 'PROJETOS E OBRAS RODOVIÁRIAS - LICITAÇÃO', filtro: o => !CONCLUIDA(o) && /licita|estudo|prelim/i.test(o.etapa || ''), novaFolha: true }
  ];
  function blocosResumoSituacao(org) {
    const somaV = (itens, f) => itens.reduce((s, o) => s + (Number(f(o)) || 0), 0);
    // Valores reais também das obras da DPJ (que nas planilhas saem sem aprovado/contrato), como no modelo.
    const aprovado = o => '_aprovado' in o ? o._aprovado : o.valor_aprovado;
    const contrato = o => '_contrato' in o ? o._contrato : o.valor_contrato;
    const total = o => !vazio(contrato(o)) ? contrato(o) : o.valor_projeto;
    const tituloAprovado = 'VALOR APROVADO (' + org.titulo + ')';
    const blocos = [];
    SITUACOES_RESUMO.forEach(function(sit) {
      const itens = org.obras.filter(sit.filtro);
      if (!itens.length) return;
      const lin = (rot, v) => '<tr><th>' + rot + '</th><td>' + esc(v) + '</td></tr>';
      blocos.push((sit.novaFolha ? NOVA_FOLHA : '') + '<h3 class="ob-titulo-tabela">' + esc(sit.titulo) + '</h3>' +
        '<table class="ob-tabela ob-resumo ob-resumo-situacao"><colgroup><col style="width:58%"><col></colgroup>' +
        '<thead><tr><th class="ob-cab-indicador">INDICADOR</th><th class="ob-cab-cinza">TOTAL</th></tr></thead><tbody>' +
        lin('QUANTIDADE', String(itens.length)) + lin('EXTENSÃO (km)', fmtKmTabela(somaKm(itens))) +
        lin(tituloAprovado, fmtReais(somaV(itens, aprovado))) + lin('VALOR TOTAL CONTRATADO', fmtReais(somaV(itens, total))) +
        '</tbody></table>');
      const ivs = Array.from(new Set(itens.map(o => o.intervencao || '-')))
        .sort((a, z) => (grupoIntervencao({ intervencao: a === '-' ? '' : a }, org.cfg.ordemIntervencao) - grupoIntervencao({ intervencao: z === '-' ? '' : z }, org.cfg.ordemIntervencao)) || cmp(a, z));
      const tr = (rot, sub, classe) => { const i = itens.filter(sub); return '<tr' + (classe ? ' class="' + classe + '"' : '') + '><th>' + rot + '</th>' +
        '<td>' + i.length + '</td><td>' + fmtKmTabela(somaKm(i)) + '</td><td>' + fmtReais(somaV(i, aprovado)) + '</td><td>' + fmtReais(somaV(i, total)) + '</td></tr>'; };
      blocos.push('<table class="ob-tabela ob-resumo ob-resumo-situacao-iv"><thead><tr>' +
        ['INTERVENÇÃO', org.titulo, 'EXTENSÃO (km)', tituloAprovado, 'VALOR TOTAL'].map(t => '<th class="ob-cab-cinza">' + esc(t) + '</th>').join('') +
        '</tr></thead><tbody>' + ivs.map(iv => tr(esc(iv.toUpperCase()), o => (o.intervencao || '-') === iv)).join('') +
        tr('TOTAL', () => true, 'total') + '</tbody></table>');
    });
    return blocos;
  }

  function blocosResumo(org) {
    if (org.cfg && org.cfg.resumoSituacao) return blocosResumoSituacao(org);
    const blocos = [];
    org.capitulos.forEach(function(c) {
      if (c.resumo) { blocos.push.apply(blocos, blocosResumoGrupos(c)); return; }
      const secs = c.secoes;
      const cab = (primeira) => '<tr><th class="' + (primeira === 'INDICADOR' ? 'ob-cab-indicador' : 'ob-cab-cinza') + '">' + primeira + '</th>' +
        secs.map((s, i) => '<th style="background:' + CORES_CAB[i % CORES_CAB.length] + ';color:#fff">' + esc(s.titulo || 'OBRAS') + '</th>').join('');
      const todos = secs.flatMap(s => s.itens);
      blocos.push('<h3 class="ob-titulo-tabela">' + esc(c.titulo) + '</h3>' +
        '<table class="ob-tabela ob-resumo"><thead>' + cab('INDICADOR') + '<th class="ob-cab-cinza">TOTAL</th></tr></thead><tbody>' +
        '<tr><th>QUANTIDADE</th>' + secs.map(s => '<td>' + s.itens.length + '</td>').join('') + '<td><b>' + todos.length + '</b></td></tr>' +
        '<tr><th>EXTENSÃO (km)</th>' + secs.map(s => '<td>' + fmtKmTabela(somaKm(s.itens)) + '</td>').join('') + '<td><b>' + fmtKmTabela(somaKm(todos)) + '</b></td></tr>' +
        '</tbody></table>');
      const intervencoes = Array.from(new Set(todos.map(o => o.intervencao || '-'))).sort(cmp);
      blocos.push('<h3 class="ob-titulo-tabela">' + esc(c.titulo) + ' · POR INTERVENÇÃO</h3>' +
        '<table class="ob-tabela ob-resumo"><thead>' + cab('INTERVENÇÃO') + '<th class="ob-cab-cinza">EXTENSÃO (km)</th></tr></thead><tbody>' +
        intervencoes.map(function(iv) {
          const daIv = todos.filter(o => (o.intervencao || '-') === iv);
          return '<tr><th>' + esc(iv.toUpperCase()) + '</th>' + secs.map(s => { const n = s.itens.filter(o => (o.intervencao || '-') === iv).length; return '<td>' + (n || '-') + '</td>'; }).join('') +
            '<td>' + fmtKmTabela(somaKm(daIv)) + '</td></tr>';
        }).join('') +
        '<tr class="total"><th>TOTAL</th>' + secs.map(s => '<td>' + s.itens.length + '</td>').join('') + '<td>' + fmtKmTabela(somaKm(todos)) + '</td></tr>' +
        '</tbody></table>');
    });
    return blocos;
  }

  function montarResumo(org) {
    const folhas = [];
    let corpo = null, limite = 0;
    const nova = function() {
      const f = novaFolhaConteudo('ob-pagina-resumo');
      corpo = f.querySelector('.ob-corpo');
      limite = limiteFolha(f);
      folhas.push(f);
    };
    nova();
    blocosResumo(org).forEach(function(html) {
      if (html.indexOf(NOVA_FOLHA) === 0) { html = html.slice(NOVA_FOLHA.length); if (corpo.children.length) nova(); }
      const div = document.createElement('div');
      div.className = 'ob-bloco';
      div.innerHTML = html;
      corpo.appendChild(div);
      if (div.getBoundingClientRect().bottom > limite && corpo.children.length > 1) { div.remove(); nova(); corpo.appendChild(div); }
    });
    return folhas;
  }

  // ---------- Prancha (formato da jurisdicao) ----------
  // Legenda: base (localidade, municipio, rodovias) e os tipos de obra, lineares (cores) e pontuais (icones, na ordem do
  // modelo do Rodrigo/DPL). 21/12/2026: saíram "Sinalização" e "Outras" das lineares (riscados no modelo) e "Outras" das
  // pontuais; voltam só na prancha da obra que é desse tipo (DSV, DMA, DOC...), para nenhuma obra ficar sem legenda.
  function legendaHTML(o, geos) {
    const linhaLeg = CadernoMapa.linhaLeg;
    const amostraIcone = url => '<img class="leg-icone" src="' + url + '" alt="">';
    const pontual = soPontos(geos), estilo = estiloObra(o);
    const naLegenda = e => e[2] && (e[2] !== 'Sinalização' || (!pontual && e[1] === estilo));
    const lineares = ESTILOS.filter(naLegenda).map(e => linhaLeg(CadernoMapa.amostraDestaque(e[1], false), e[2]))
      .concat(!pontual && geos.length && estilo === ESTILO_PADRAO ? [linhaLeg(CadernoMapa.amostraDestaque(ESTILO_PADRAO, false), 'Outras')] : [])
      .concat(ESTILOS.filter(e => TIPOS_LICITACAO.indexOf(e[2]) >= 0)
        .map(e => linhaLeg(CadernoMapa.amostraDestaque(estiloLicitacao(e[1]), false), 'Licitação - ' + e[2])));
    const pontuais = ORDEM_LEGENDA_PONTUAIS.map(n => ICONES.find(i => i[2] === n)).map(i => linhaLeg(amostraIcone(urlIcone(i[1])), i[2]))
      .concat(pontual && !iconeObra(o, geos) ? [linhaLeg(CadernoMapa.amostraDestaque(ESTILO_PADRAO, true), 'Outras')] : []);
    return CadernoMapa.legendaBase().replace(/RODOVIA<br>/g, 'RODOVIA ') +
      '<div class="leg-obras"><div class="cab">OBRAS LINEARES</div>' + lineares.join('') + '</div>' +
      '<div class="leg-obras"><div class="cab">OBRAS PONTUAIS</div>' + pontuais.join('') + '</div>';
  }

  // Rodapé da prancha das obras da DOR (07/12/2026), com as colunas do Caderno de Obras Rodoviárias de 26/11/2026.
  // Vale também para as obras da DOR nos cadernos FUNDEINFRA/TARE (origem_real). Larguras em % (peso de cada coluna).
  function rodapeDor(tabela, o) {
    const v = x => vazio(x) ? '-' : x;
    const cols = [['ID', 3, num(o)], ['PROPOSTA', 6.5, v(o.proposta)], ['FASE', 6.5, v(CONFIG_ORIGEM.DOR.fase.valor(o))],
      ['RODOVIA', 7, v(o.rodovia)], ['INTERVENÇÃO', 8.5, v(o.intervencao)], ['DESCRIÇÃO', 15.5, v(o.descricao)],
      ['EXTENSÃO (km)', 6, v(fmtKm(o.ext_contrato_km))], ['STATUS', 8, v(o.status)], ['VALOR APROVADO', 11, fmtReais(o.valor_aprovado)],
      ['VALOR CONTRATO', 11, fmtReais(o.valor_contrato)], ['FONTE', 7.5, v(o.fonte)], ['PROCESSO', 11, v(o.sei)], ['CONTRATO', 11, v(o.contrato)]]   // CONTRATO 8 → 11 e DESCRIÇÃO 18,5 → 15,5 (11/12/2026): o nº do contrato quebrava em 3 linhas;
    const soma = cols.reduce((s, c) => s + c[1], 0);
    tabela.classList.remove('com-valor');
    tabela.classList.add('rodape-dor');
    tabela.innerHTML = '<colgroup>' + cols.map(c => '<col style="width:' + (100 * c[1] / soma).toFixed(2) + '%">').join('') + '</colgroup>' +
      '<thead><tr>' + cols.map(c => '<th>' + esc(c[0]) + '</th>').join('') + '</tr></thead>' +
      '<tbody><tr>' + cols.map(c => '<td>' + esc(c[2]) + '</td>').join('') + '</tr></tbody>';
  }

  // Rosa dos ventos pequena (21/12/2026): quatro pontas, N/S/L/O, como no modelo do Rodrigo/DPL.
  const ROSA_SIMPLES = (function() {
    const ponta = (ang, comp, larg) => {
      const pt = a => [50 + Math.sin(a) * comp, 50 - Math.cos(a) * comp].map(v => v.toFixed(1)).join(',');
      const lado = s => [50 + Math.sin(ang + s * Math.PI / 2) * larg, 50 - Math.cos(ang + s * Math.PI / 2) * larg].map(v => v.toFixed(1)).join(',');
      return '<polygon points="50,50 ' + pt(ang) + ' ' + lado(-1) + '" fill="#000"/><polygon points="50,50 ' + pt(ang) + ' ' + lado(1) + '" fill="#fff" stroke="#000" stroke-width="1.6"/>';
    };
    const txt = (x, y, t) => '<text x="' + x + '" y="' + y + '" font-size="15" font-weight="700" text-anchor="middle" dominant-baseline="middle" font-family="Arial">' + t + '</text>';
    return '<svg viewBox="0 0 100 100">' + [0, 90, 180, 270].map(a => ponta(a * Math.PI / 180, 33, 8)).join('') +
      txt(50, 8, 'N') + txt(50, 93, 'S') + txt(92, 51, 'L') + txt(8, 51, 'O') + '</svg>';
  })();

  function montarPrancha(o, base, numero, folhaExistente) {
    const folha = $('tplPrancha').content.firstElementChild.cloneNode(true);
    if (folhaExistente) folhaExistente.replaceWith(folha); else $('paginas').appendChild(folha);
    const q = sel => folha.querySelector(sel);

    // Título (21/12/2026, modelo do Rodrigo/DPL): só a descrição, em maiúsculas e verde, fora do mapa; sem descrição, a rodovia.
    q('.titulo-mapa').textContent = o.descricao || o.rodovia || '';
    q('.data-elaboracao').textContent = new Date().toLocaleDateString('pt-BR');
    // Título longo (11/12/2026): a letra diminui até caber na caixa (antes passava da caixa sobre o mapa).
    const tit = q('.titulo-mapa');
    for (let tam = 16; tit.scrollHeight > tit.clientHeight + 1 && tam > 8; ) { tam -= 0.5; tit.style.fontSize = tam + 'pt'; }
    // Ainda maior (descrições da DMA com vários itens): corta no fim com reticências.
    if (tit.scrollHeight > tit.clientHeight + 1) {
      tit.title = tit.textContent;
      const palavras = tit.textContent.split(' ');
      while (palavras.length > 3 && tit.scrollHeight > tit.clientHeight + 1) { palavras.pop(); tit.textContent = palavras.join(' ').replace(/[\s,;:.\/-]+$/, '') + '…'; }
    }
    const geos = geometriaObra(o);
    // Legenda num bloco interno: se passar da caixa (ex.: obra com "Outras"), o bloco é reduzido aos poucos (até 80%).
    q('.legenda').innerHTML = '<div class="leg-conteudo">' + legendaHTML(o, geos) + '</div>';
    const leg = q('.legenda'), legIn = leg.firstElementChild;
    for (let z = 1; leg.scrollHeight > leg.clientHeight + 1 && z > 0.81; ) { z -= 0.02; legIn.style.zoom = z.toFixed(2); }
    q('.tabela-rodape th:nth-child(4)').textContent = (CONFIG_ORIGEM[o.origem] || {}).trecho || 'DESCRIÇÃO';
    // Valor do projeto (30/11/2026): coluna depois do STATUS, só quando a obra tem o valor (DPL, DPJ).
    const comValor = !vazio(o.valor_projeto);
    if (comValor) {
      q('.tabela-rodape').classList.add('com-valor');
      q('.tabela-rodape col.c-sta').insertAdjacentHTML('afterend', '<col class="c-val">');
      q('.tabela-rodape th:nth-child(6)').insertAdjacentHTML('afterend', '<th>VALOR PLANEJADO</th>');
    }
    q('.tabela-rodape tbody tr').innerHTML = [num(o), o.rodovia, o.intervencao, o.descricao, fmtKm(o.ext_contrato_km), o.status]
      .concat(comValor ? [fmtReais(o.valor_projeto)] : [], [o.fonte, o.sei, o.contrato])
      .map(v => '<td>' + esc(v) + '</td>').join('');
    if (o.origem === 'DOR' || o.origem_real === 'DOR') rodapeDor(q('.tabela-rodape'), o);
    CadernoMapa.caberTabela(q('.tabela-rodape'), folha);
    q('.numero-pagina').textContent = numero == null ? '' : numero;

    const icone = iconeObra(o, geos);
    const p = CadernoMapa.montarMapa(folha, base, {
      geometria: geos, icone: icone, estilo: soPontos(geos) && !icone ? ESTILO_PADRAO : estiloMapaObra(o),
      // Obra curta (ponte, bueiro) aparece com o entorno, sem aproximar demais.
      zoomMax: soPontos(geos) ? 13 : 14
    });
    q('.norte').innerHTML = ROSA_SIMPLES;   // rosa pequena, só N/S/L/O (modelo de 21/12/2026)
    p.folha = folha;
    return p;
  }

  // ---------- Indice ----------
  // Só os títulos (08/12/2026, modelo pedido): origem, capítulo e seção, uma coluna, pontilhado até o número da página,
  // sobre a onda verde (antes: duas colunas com cada obra). As linhas vão até o começo da onda (LIMITE_INDICE da altura).
  // Com poucas folhas a letra encolhe até ENCOLHE_ATE; se nem assim couber, abre mais uma folha.
  // As folhas entram antes de "antesDe" (logo depois da capa); o numero da pagina e escrito depois (l.el).
  const LIMITE_INDICE = 0.5;
  const ENCOLHE_ATE = 0.6;
  function linhaIndice(l) {
    const d = document.createElement('div');
    d.className = 'indice-linha nivel-' + l.nivel;
    d.innerHTML = (l.num != null ? '<span class="id">' + l.num + '</span>' : '') + '<span class="nome">' + esc(l.texto) + '</span><span class="pontos"></span><span class="pag"></span>';
    l.el = d.querySelector('.pag');
    return d;
  }
  function distribuirIndice(linhas, nFolhas, escala, antesDe) {
    const folhas = [];
    let i = 0;
    for (let p = 0; p < nFolhas; p++) {
      const f = novaFolhaConteudo('ob-indice');
      $('paginas').insertBefore(f, antesDe);
      folhas.push(f);
      f.style.setProperty('--indice-escala', escala.toFixed(2));
      f.querySelector('.ob-numero').classList.add('claro');
      f.querySelector('.ob-corpo').innerHTML = (p === 0 ? '<h1 class="ob-h1">ÍNDICE</h1>' : '') +
        '<div class="indice-colunas"><div class="indice-coluna"></div></div>';
      const caixa = f.getBoundingClientRect();
      const limite = caixa.top + caixa.height * LIMITE_INDICE;
      f.querySelectorAll('.indice-coluna').forEach(function(col) {
        while (i < linhas.length) {
          const d = col.appendChild(linhaIndice(linhas[i]));
          if (d.getBoundingClientRect().bottom > limite && col.children.length > 1) { d.remove(); break; }
          i++;
        }
      });
    }
    if (i === linhas.length) return folhas;
    folhas.forEach(f => f.remove());
    return null;
  }
  function montarIndice(linhas, antesDe) {
    for (let n = 1; ; n++) {
      for (let escala = 1; escala >= ENCOLHE_ATE - 0.001; escala -= 0.05) {
        const folhas = distribuirIndice(linhas, n, escala, antesDe);
        if (folhas) return folhas;
      }
    }
  }

  // ---------- Caderno completo ----------
  // Recorte da tabela de obras (26/11/2026): "Caderno das obras filtradas/selecionadas" grava os códigos no
  // localStorage e abre ?recorte=1; o caderno sai só com essas obras, numeradas 1, 2, 3... (a numeração é a do documento).
  const CHAVE_RECORTE = 'siplaweb.caderno.recorte';
  let RECORTE = null;   // { origem, codigos: Set, rotulo }
  function lerRecorte() {
    try {
      const r = JSON.parse(localStorage.getItem(CHAVE_RECORTE) || 'null');
      if (r && r.origem && Array.isArray(r.codigos) && r.codigos.length) return { origem: r.origem, codigos: new Set(r.codigos), rotulo: r.rotulo || 'escolhidas na tabela' };
    } catch (e) { /* sem storage */ }
    return null;
  }

  async function gerarCaderno(base, opcoes) {
    const inicio = Date.now();
    $('btnGerar').disabled = true;
    status('Lendo obras…', false);
    $('paginas').innerHTML = '';
    let obras = await lerObras(opcoes.origens);
    if (RECORTE) obras = obras.filter(o => RECORTE.codigos.has(o.codigo));
    await indexarBases(obras, base);
    status('Montando páginas…', false);
    const tem = s => opcoes.secoes.includes(s);
    const doc = estruturar(opcoes.origens, obras);
    if (!doc.length) { status('Nenhuma obra nas origens escolhidas', false); $('btnGerar').disabled = false; return; }
    const varias = doc.length > 1;

    // Titulos numerados: com uma origem, "1. RESUMO", "2. OBRAS ... EM ANDAMENTO", "2.1. TESOURO";
    // com varias, a origem vem antes ("1.2.1. TESOURO").
    const indice = [];
    const folhasNumeradas = [];   // [folha, linhaDoIndice?] na ordem: o numero sai da posicao final
    const marcar = (folha, linha) => { folhasNumeradas.push({ folha: folha, linha: linha }); return folha; };

    if (tem('capa')) {
      montarCapa(opcoes.titulo, opcoes.ano);
      // Abertura (07/12/2026): ficha (sem número impresso) e autoridades, como no caderno da GOINFRA de 26/11/2026.
      montarFicha(opcoes.titulo);
      marcar(montarAutoridades());
    }
    // O índice entra aqui, depois de montado o resto. Com uma origem só, depois da divisória dela (como no PDF da GOINFRA).
    let aposCapa = $('paginas').children.length;

    const fila = [];
    doc.forEach(function(org, io) {
      const pre = varias ? (io + 1) + '.' : '';
      const lOrg = { nivel: 'origem', texto: (varias ? pre + ' ' : '') + org.titulo };
      // Com uma origem só, o índice vem depois da divisória dela e não repete o nome (08/12/2026).
      if (varias) indice.push(lOrg);
      marcar(montarDivisoria(org.titulo), lOrg);
      if (!varias) aposCapa = $('paginas').children.length;
      let n = 0;
      if (tem('resumo')) {
        n++;
        const l = { nivel: 'cap', texto: pre + n + '. RESUMO' };
        indice.push(l);
        marcar(montarTituloSecao(pre + n + '. RESUMO', null), l);
        montarResumo(org).forEach(f => marcar(f));
      }
      org.capitulos.forEach(function(c) {
        n++;
        const nc = pre + n + '.';
        const lCap = { nivel: 'cap', texto: nc + ' ' + c.titulo };
        indice.push(lCap);
        c.secoes.forEach(function(s, is) {
          const ns = nc + (is + 1) + '.';
          const lSec = s.titulo ? { nivel: 'sec', texto: ns + ' ' + s.titulo } : null;
          if (lSec) indice.push(lSec);
          if (!tem('planilhas') && !tem('pranchas')) return;
          const fTit = marcar(montarTituloSecao(is === 0 ? nc + ' ' + c.titulo : null, s.titulo ? ns + ' ' + s.titulo : null), is === 0 ? lCap : null);
          if (lSec) folhasNumeradas[folhasNumeradas.length - 1].linha2 = lSec;
          if (tem('planilhas')) montarPlanilha(c.planilhaPelaSecao && s.titulo ? s.titulo : c.planilha + (s.titulo ? ' (' + s.titulo + ')' : ''), s.itens, colunasPlanilha(org, s.itens, s.colunas || org.cfg.colunas)).forEach(f => marcar(f));
          if (tem('pranchas')) {
            s.itens.filter(temDesenho).forEach(function(o) {
              const vaga = novaFolha('prancha prancha-pendente');
              vaga.innerHTML = '<div class="pendente-txt">Mapa nº ' + num(o) + ' · ' + esc(o.rodovia || '') + ' · ' + esc(o.descricao || '') + '</div>';
              // Índice só com os títulos (08/12/2026): a prancha não vira linha do índice.
              const l = { nivel: 'item', num: num(o), texto: [o.rodovia, o.descricao].filter(Boolean).join(' · ') };
              const item = { o: o, vaga: vaga };
              // O número vai na entrada da lista (antes ia na folha e os mapas saíam sem número; corrigido 11/12/2026).
              marcar(vaga, l);
              folhasNumeradas[folhasNumeradas.length - 1].item = item;
              fila.push(item);
            });
          }
        });
      });
    });

    if (tem('indice')) montarIndice(indice, $('paginas').children[aposCapa]).forEach(f => marcar(f));

    // Numeracao impressa: a capa nao conta (como no caderno da jurisdicao).
    const desconto = tem('capa') ? 1 : 0;

    // Separatriz (07/12/2026, como no PDF da GOINFRA de 26/11): divisória e título de seção caem sempre em
    // número ímpar, para formar par com a folha seguinte na impressão frente e verso. Quando cairiam em
    // número par, entra antes uma folha só com a arte da divisória (sem título), numerada.
    Array.from($('paginas').children).forEach(function(f) {
      if (!f.matches('.ob-secao, .ob-divisoria:not(.ob-separatriz)')) return;
      const pagina = Array.prototype.indexOf.call($('paginas').children, f) + 1 - desconto;
      if (pagina % 2 === 1) return;
      const sep = novaFolha('ob-divisoria ob-separatriz');
      sep.innerHTML = rodapeNumero('claro');
      $('paginas').insertBefore(sep, f);
      marcar(sep);
    });
    const todas = Array.from($('paginas').children);
    folhasNumeradas.forEach(function(x) {
      const pagina = todas.indexOf(x.folha) + 1 - desconto;
      if (x.linha && x.linha.pagina == null) x.linha.pagina = pagina;
      if (x.linha2) x.linha2.pagina = pagina;
      if (x.item) x.item.pagina = pagina;
      const el = x.folha.querySelector('.ob-numero');
      if (el) el.textContent = pagina;
    });
    indice.forEach(function(l) { if (l.el) l.el.textContent = l.pagina || ''; });
    // Contracapa (08/12/2026, como a última folha do caderno da GOINFRA de 26/11): arte da divisória, sem título nem número.
    if (tem('capa')) novaFolha('ob-divisoria ob-contracapa');

    // Mapas: alguns ao mesmo tempo, cada um esperando as imagens de satelite.
    let feitas = 0;
    const total = fila.length;
    const atualizarStatus = () => status('Gerando mapas: ' + feitas + ' de ' + total + '…', false);
    atualizarStatus();
    async function trabalhador() {
      while (fila.length) {
        const t = fila.shift();
        const p = montarPrancha(t.o, base, t.pagina, t.vaga);
        await p.pronto;
        feitas++;
        atualizarStatus();
      }
    }
    await Promise.all(Array.from({ length: PRANCHAS_SIMULTANEAS }, trabalhador));

    const paginas = $('paginas').children.length;
    const seg = Math.round((Date.now() - inicio) / 1000);
    status('Pronto para imprimir · ' + paginas + ' páginas (' + seg + ' s)', true);
    $('btnGerar').disabled = false;
    document.title = opcoes.titulo + ' ' + opcoes.ano;
    Acesso.registrarEvento('exportou', 'Caderno de obras ' + opcoes.origens.join('+') + (RECORTE ? ' — ' + RECORTE.codigos.size + ' obras ' + RECORTE.rotulo : '') + ' (' + paginas + ' páginas, ' + total + ' mapas)');
    return paginas;
  }

  // ---------- Opcoes ----------
  const tituloPadrao = origens => origens.length === 1
    ? (CONFIG_ORIGEM[origens[0]] ? CONFIG_ORIGEM[origens[0]].titulo : 'OBRAS · ' + origens[0])
    : origens.every(c => c === 'DOR' || c === 'DPJ') ? 'OBRAS E PROJETOS RODOVIÁRIOS' : 'OBRAS RODOVIÁRIAS';

  // Ordem das origens no caderno = ordem em que foram marcadas (o numero aparece ao lado do nome).
  let ordemOrigens = [];
  function origensMarcadas() { return ordemOrigens.slice(); }
  function mostrarOrdem() {
    document.querySelectorAll('input[name="origem"]').forEach(function(i) {
      const n = ordemOrigens.indexOf(i.value);
      i.parentNode.querySelector('.ordem').textContent = n < 0 || ordemOrigens.length < 2 ? '' : (n + 1) + 'º';
    });
  }

  // A escolha de origens fica no endereco (?origens=DOR,DPJ): recarregar a pagina mantem a selecao
  // e a regra de exportacao (js/acesso.js) confere todas elas.
  function guardarOrigens(origens) {
    const p = new URLSearchParams(location.search);
    p.set('origens', origens.join(','));
    history.replaceState(null, '', '?' + p.toString());
    Acesso.aplicarExportacao();
  }

  // ---------- Inicio ----------
  async function iniciar() {
    await Acesso.pronto;
    status('Carregando…', false);
    // Fonte do título das pranchas (Montserrat, 21/12/2026): carregada antes de medir o título (senão encolhe errado).
    ORIGENS = await Promise.all([lerOrigens(), document.fonts ? document.fonts.load('800 16pt Montserrat').catch(() => null) : null]).then(r => r[0]);
    const params = new URLSearchParams(location.search);
    const pedidas = String(params.get('origens') || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
    const escolhidas = pedidas.filter(c => ORIGENS.some(o => o.codigo === c));
    if (!ORIGENS.length) { status('O caderno (PDF) não está liberado para o seu perfil.', false); return; }
    if (pedidas.length && !escolhidas.length) { status('O caderno (PDF) dessas origens não está liberado para o seu perfil.', false); return; }
    if (pedidas.length === 1) $('voltar').href = 'mapa.html?origem=' + encodeURIComponent(pedidas[0]);
    const origensIniciais = escolhidas.length ? escolhidas : [ORIGENS[0].codigo];

    const base = await CadernoMapa.carregarBase();
    const modo = params.get('modo') === 'completo' ? 'completo' : 'prancha';
    document.querySelectorAll('#modos button').forEach(function(b) {
      b.classList.toggle('ativo', b.dataset.modo === modo);
      b.addEventListener('click', function() {
        if (b.dataset.modo === modo) return;
        const p = new URLSearchParams(location.search);
        p.delete('codigo'); p.delete('gerar');
        if (b.dataset.modo === 'completo') p.set('modo', 'completo'); else p.delete('modo');
        location.search = p.toString();
      });
    });
    $('opcoesPrancha').hidden = modo !== 'prancha';
    $('opcoesCompleto').hidden = modo !== 'completo';

    $('btnImprimir').addEventListener('click', function() {
      Acesso.registrarEvento('exportou', modo === 'completo' ? 'imprimiu/salvou PDF do caderno de obras' : 'imprimiu/salvou PDF do mapa da obra ' + params.get('codigo'));
      window.print();
    });

    if (modo === 'completo' && params.get('recorte')) {
      RECORTE = lerRecorte();
      if (!RECORTE || !escolhidas.includes(RECORTE.origem)) { status('A lista de obras deste caderno não está mais disponível. Gere de novo pela tabela de obras (Exportar ou Seleção).', false); return; }
    }
    if (modo === 'completo') {
      $('grupoOrigens').innerHTML = ORIGENS.map(o => '<label><input type="checkbox" name="origem" value="' + esc(o.codigo) + '"' +
        (origensIniciais.includes(o.codigo) ? ' checked' : '') + '> ' + esc(o.nome) + '<sup class="ordem"></sup></label>').join('');
      ordemOrigens = origensIniciais.slice();
      mostrarOrdem();
      // Com recorte: só a origem da tabela (as outras ficam travadas) e um aviso de quantas obras entram.
      if (RECORTE) {
        document.querySelectorAll('input[name="origem"]').forEach(i => { i.disabled = true; });
        const aviso = document.createElement('span');
        aviso.className = 'recorte-aviso';
        aviso.textContent = RECORTE.codigos.size + (RECORTE.codigos.size === 1 ? ' obra ' : ' obras ') + RECORTE.rotulo + ' · numeradas 1, 2, 3…';
        $('grupoOrigens').after(aviso);
      }
      $('ano').value = params.get('ano') || new Date().getFullYear() + 1;
      $('titulo').value = params.get('titulo') || tituloPadrao(origensIniciais);
      let tituloMexido = !!params.get('titulo');
      $('titulo').addEventListener('input', () => { tituloMexido = true; });
      $('grupoOrigens').addEventListener('change', function(ev) {
        const v = ev.target.value;
        ordemOrigens = ordemOrigens.filter(c => c !== v);
        if (ev.target.checked) ordemOrigens.push(v);
        mostrarOrdem();
        const marcadas = origensMarcadas();
        if (!tituloMexido && marcadas.length) $('titulo').value = tituloPadrao(marcadas);
      });
      $('btnGerar').addEventListener('click', function() {
        const marcados = nome => Array.from(document.querySelectorAll('input[name="' + nome + '"]:checked')).map(i => i.value);
        const op = { origens: origensMarcadas(), secoes: marcados('secao'), ano: $('ano').value, titulo: $('titulo').value.trim() || tituloPadrao(origensMarcadas()) };
        if (!op.origens.length) { status('Escolha ao menos uma origem', false); return; }
        if (!op.secoes.length) { status('Escolha ao menos uma seção', false); return; }
        guardarOrigens(op.origens);
        gerarCaderno(base, op).catch(e => { console.error(e); status('Erro: ' + e.message, false); $('btnGerar').disabled = false; });
      });
      status('Escolha as opções e clique em "Gerar caderno"', false);
      if (params.get('gerar')) $('btnGerar').click();
      return;
    }

    // Prancha de uma obra: lista das obras das origens do endereco, na ordem e com o numero do caderno.
    status('Lendo obras…', false);
    const obras = await lerObras(origensIniciais);
    await indexarBases(obras, base);
    const doc = estruturar(origensIniciais, obras);
    const lista = doc.flatMap(org => org.obras.map(o => ({ o: o, org: org })));
    if (!lista.length) { status('Nenhuma obra nessa origem', false); return; }
    const codigo = params.get('codigo') || (lista.find(x => temDesenho(x.o)) || lista[0]).o.codigo;
    $('selObra').innerHTML = lista.map(x => '<option value="' + esc(x.o.codigo) + '"' + (x.o.codigo === codigo ? ' selected' : '') + '>' +
      (doc.length > 1 ? esc(x.org.codigo) + ' · ' : '') + 'Nº ' + num(x.o) + ' · ' + esc(x.o.rodovia || '') + ' · ' + esc(x.o.descricao || '') +
      (temDesenho(x.o) ? '' : ' (sem traçado)') + '</option>').join('');
    $('selObra').addEventListener('change', function() {
      params.set('codigo', this.value);
      location.search = params.toString();
    });
    const item = lista.find(x => x.o.codigo === codigo);
    if (!item) { status('Obra não encontrada', false); return; }
    document.title = 'Mapa ' + num(item.o) + ' · ' + (item.o.descricao || item.o.codigo);
    status('Carregando imagens de satélite…', false);
    const p = montarPrancha(item.o, base, params.get('pagina'));
    window.__mapaPrancha = p.map;
    await p.pronto;
    status('Pronto para imprimir', true);
    // Ao reenquadrar o mapa, espera as novas imagens antes de liberar a impressao.
    p.satelite.on('loading', () => status('Carregando imagens de satélite…', false));
    p.satelite.on('load', () => status('Pronto para imprimir', true));
  }

  iniciar().catch(e => { console.error(e); status('Erro: ' + e.message, false); });
})();
