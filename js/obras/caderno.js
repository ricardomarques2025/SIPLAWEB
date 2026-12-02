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
    'valor_aprovado', 'valor_contrato', 'valor_projeto'].join(',');

  // ---------- Secoes por origem ----------
  const fonte = re => o => re.test(o.fonte || '');
  const TESOURO = fonte(/^(tesouro|convênio)$/i);
  const modalidade = v => o => (o.modalidade || '') === v;
  const CONCLUIDA = o => /conclu|inaugur/i.test(o.status || '');   // concluída ou inaugurada (27/11/2026)
  const CONFIG_ORIGEM = {
    DOR: {
      titulo: 'OBRAS RODOVIÁRIAS',
      fase: { titulo: 'FASE', valor: o => o.fase || String(o.modalidade || '').replace(/^Obra Integrada$/, 'Integrada') },
      trecho: 'TRECHO',
      capitulos: [
        { titulo: 'OBRAS RODOVIÁRIAS EM ANDAMENTO', filtro: o => o.etapa === 'Obra', secoes: [
          { titulo: 'TESOURO', filtro: TESOURO },
          { titulo: 'TARE', filtro: fonte(/^tare$/i) },
          { titulo: 'FUNDEINFRA', filtro: fonte(/^fundeinfra$/i) },
          { titulo: 'IFAG', filtro: fonte(/associativo/i) }
        ] },
        { titulo: 'LICITAÇÃO DE OBRAS RODOVIÁRIAS', planilha: 'LICITAÇÕES DE OBRAS RODOVIÁRIAS EM ANDAMENTO', filtro: o => o.etapa === 'Licitação', secoes: [
          { titulo: 'TESOURO', filtro: TESOURO },
          { titulo: 'FUNDEINFRA', filtro: fonte(/fundeinfra/i) }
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
      fase:{ titulo: 'FASE', valor: o => o.fase || String(o.modalidade || '').replace(/^Obra Integrada$/, 'Integrada') },
      trecho: 'TRECHO',
      capitulos: [
        { titulo: 'OBRAS RODOVIÁRIAS EM ANDAMENTO (DOR)', filtro: o => o.origem_real === 'DOR' && o.etapa === 'Obra' && !CONCLUIDA(o), secoes: [
          { titulo: 'FUNDEINFRA', filtro: fonte(/^fundeinfra$/i) },
          { titulo: 'IFAG', filtro: fonte(/associativo/i) }
        ] },
        { titulo: 'LICITAÇÃO DE OBRAS RODOVIÁRIAS (DOR)', filtro: o => o.origem_real === 'DOR' && o.etapa === 'Licitação', secoes: [
          { titulo: 'FUNDEINFRA', filtro: fonte(/fundeinfra/i) }
        ] },
        { titulo: 'PROJETOS RODOVIÁRIOS (DPJ)', filtro: o => o.origem_real === 'DPJ', secoes: [
          { titulo: 'ETP - FUNDEINFRA', filtro: modalidade('ETP FUNDEINFRA') },
          { titulo: 'FUNDEINFRA', filtro: modalidade('FUNDEINFRA') },
          { titulo: 'LICITAÇÃO - FUNDEINFRA', filtro: modalidade('LICITAÇÃO FUNDEINFRA') }
        ] },
        // Inauguradas e concluídas (27/11/2026): só no FUNDEINFRA (Acesso.soNoFiltro), como na tabela da DOR de 27/11.
        { titulo: 'OBRAS INAUGURADAS (DOR)', filtro: o => o.origem_real === 'DOR' && /inaugur/i.test(o.status || ''), secoes: [
          { titulo: 'FUNDEINFRA', filtro: fonte(/fundeinfra/i) }
        ] },
        { titulo: 'OBRAS CONCLUÍDAS (DOR)', filtro: o => o.origem_real === 'DOR' && /conclu/i.test(o.status || ''), secoes: [
          { titulo: 'FUNDEINFRA', filtro: fonte(/fundeinfra/i) }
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
  // (as cores dos cadernos da GOINFRA). A primeira regra que casa vale. Rotulo = item da legenda das obras lineares
  // (null: tipo que so aparece como ponto).
  const ESTILOS = [
    [/bueiro|oac/i, { contorno: '#c7f0ff', miolo: '#0891b2', fundo: '#dcefff' }, null],
    [/duplica|capacidade/i, { contorno: '#9fe2ff', miolo: '#0a6cff', fundo: '#d9e8ff' }, 'Duplicação'],
    // Terceira Faixa (27/11/2026): azul esverdeado escuro, a mesma cor do mapa (js/mapa.js, estiloDor)
    [/terceira\s*faixa/i, { contorno: '#9fd8d6', miolo: '#0e5f6b', fundo: '#d4ecea' }, 'Terceira Faixa'],
    [/ponte|oae|viaduto|passarela|passagem/i, { contorno: '#ffe0b3', miolo: '#b45309', fundo: '#ead4c0' }, null],
    [/paviment|implanta/i, { contorno: '#ffd1f5', miolo: '#c2189b', fundo: '#fae9fc' }, 'Pavimentação'],
    [/restaura|recupera|cbuq|micro/i, { contorno: '#b9ff9f', miolo: '#17b81a', fundo: '#e6f8db' }, 'Restauração'],
    [/prad/i, { contorno: '#d9f99d', miolo: '#4d7c0f', fundo: '#b6d6a8' }, 'PRAD'],
    [/sinaliza/i, { contorno: '#ede9fe', miolo: '#7c3aed', fundo: '#ede9fe' }, 'Sinalização']
  ];
  const ESTILO_PADRAO = { contorno: '#e8212b', miolo: '#fff200', fundo: '#fff7d6' };
  function estiloObra(o) {
    const e = ESTILOS.find(x => x[0].test(o.intervencao || ''));
    return e ? e[1] : ESTILO_PADRAO;
  }

  // Icones das obras pontuais (img/obras/icones), pela intervencao; a primeira regra que casa vale.
  // Obra pontual sem icone fica com a bolinha nas cores padrao ("Outras" na legenda).
  const ICONES = [
    [/aer[oó]dromo/i, 'aerodromo', 'Aeródromo'],
    // Bueiro = OAC; Ponte e Viaduto = OAE (13/11/2026)
    [/bueiro|\boac\b/i, 'bueiro', 'OAC'],
    [/duplica/i, 'duplicacao', 'Duplicação'],
    [/paviment/i, 'pavimentacao', 'Pavimentação'],
    [/ponte|viaduto|\boae\b/i, 'ponte', 'OAE']
  ];
  const urlIcone = arq => 'img/obras/icones/' + arq + '.svg?v=cor1-20261105';   // ?v: troca de cor dos ícones (05/11/2026)
  const soPontos = geos => geos.length > 0 && geos.every(g => /Point/.test(g.type));
  function iconeObra(o, geos) {
    if (!soPontos(geos)) return null;
    const i = ICONES.find(x => x[0].test(o.intervencao || ''));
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
      linhas = linhas.concat(doFiltro.map(o => Object.assign({}, o, { origem: filtro, origem_real: o.origem },
        o.origem === 'DPJ' ? { valor_aprovado: null, valor_contrato: null } : {})));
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
  const ORDEM_INTERVENCAO = [/duplica|capacidade/i, /terceira\s*faixa/i, /paviment/i, /implanta/i,
    /oae|ponte|viaduto|passarela|passagem/i, /restaura|recupera|cbuq|micro/i, /bueiro|oac/i];
  function grupoIntervencao(o) {
    const t = String(o.intervencao || '').trim();
    if (!t) return ORDEM_INTERVENCAO.length + 1;
    const i = ORDEM_INTERVENCAO.findIndex(r => r.test(t));
    return i < 0 ? ORDEM_INTERVENCAO.length : i;
  }
  const cmpIntervencao = (a, z) => (grupoIntervencao(a) - grupoIntervencao(z)) || cmp(a.intervencao, z.intervencao);
  // Dentro do mesmo tipo: ordem 'municipio' (DPJ, 13/11/2026: o ID guarda o código TRC_/PNT_ do trecho): município, rodovia,
  // trecho; senão pelo ID numérico (ordem da planilha) e depois rodovia, trecho.
  function ordenarItens(itens, cfg) {
    if (cfg && cfg.ordem === 'municipio') return itens.slice().sort((a, z) => cmpIntervencao(a, z) || cmp(a.municipio, z.municipio) ||
      cmp(a.rodovia, z.rodovia) || cmp(a.descricao, z.descricao) || cmp(a.codigo, z.codigo));
    const num = o => /^\d+$/.test(String(o.ref || '').trim()) ? Number(o.ref) : Infinity;
    return itens.slice().sort((a, z) => cmpIntervencao(a, z) || (num(a) - num(z)) ||
      cmp(a.rodovia, z.rodovia) || cmp(a.descricao, z.descricao) || cmp(a.codigo, z.codigo));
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
        if (itens.length) secoes.push({ titulo: s.titulo, itens: itens });
      });
      if (semSecao.length) secoes.push({ titulo: 'OUTRAS', itens: semSecao });
      if (secoes.length) caps.push({ titulo: c.titulo, planilha: c.planilha || c.titulo, secoes: secoes });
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
  function colunasPlanilha(org, itens) {
    const tem = campo => itens.some(o => !vazio(o[campo]));
    const cfg = org.cfg;
    const cols = [{ t: 'ITEM', v: o => num(o), w: 3.6 }];
    if (tem('proposta')) cols.push({ t: 'PROPOSTA', v: o => o.proposta, w: 6 });
    if (cfg.fase) cols.push({ t: cfg.fase.titulo, v: cfg.fase.valor, w: 7 });
    else cols.push({ t: 'ETAPA', v: o => o.etapa, w: 7 });
    cols.push({ t: 'RODOVIA', v: o => o.rodovia, w: 6.5 });
    cols.push({ t: 'INTERVENÇÃO', v: o => o.intervencao, w: 9 });
    cols.push({ t: cfg.trecho || 'DESCRIÇÃO', v: o => o.descricao, w: 26, classe: 'esq' });
    if (!CONFIG_ORIGEM[org.codigo] && tem('municipio')) cols.push({ t: 'MUNICÍPIO', v: o => o.municipio, w: 11 });
    if (tem('ext_contrato_km')) cols.push({ t: 'EXTENSÃO (km)', v: o => fmtKmTabela(o.ext_contrato_km), w: 6.5, ext: true });
    cols.push({ t: 'STATUS', v: o => o.status, w: 9 });
    // Valor do projeto (30/11/2026): em toda origem que tenha (DPL, DPJ e as obras da DPJ no FUNDEINFRA/TARE).
    if (tem('valor_projeto')) cols.push({ t: 'VALOR DO PROJETO', v: o => fmtReais(o.valor_projeto), w: 9, soma: 'valor_projeto' });
    if (cfg.valores !== false && tem('valor_aprovado')) cols.push({ t: cfg.tituloAprovado || 'VALOR APROVADO', v: o => fmtReais(o.valor_aprovado), w: 9, soma: 'valor_aprovado' });
    if (cfg.valores !== false && tem('valor_contrato')) cols.push({ t: 'VALOR DO CONTRATO', v: o => fmtReais(o.valor_contrato), w: 9, soma: 'valor_contrato' });
    if (tem('fonte')) cols.push({ t: 'FONTE', v: o => o.fonte, w: 7.5 });
    cols.push({ t: 'PROCESSO', v: o => o.sei, w: 10.5 });
    if (tem('contrato')) cols.push({ t: 'CONTRATO', v: o => o.contrato, w: 7.5 });
    if (tem('conclusao')) cols.push({ t: 'PREVISÃO DE CONCLUSÃO', v: o => o.conclusao, w: 7 });
    const soma = cols.reduce((s, c) => s + c.w, 0);
    cols.forEach(c => { c.pct = (100 * c.w / soma).toFixed(2) + '%'; });
    return cols;
  }

  // Distribui as linhas em quantas folhas forem precisas, medindo a altura real de cada uma.
  function montarPlanilha(titulo, itens, cols) {
    const folhas = [];
    const cabecalho = '<colgroup>' + cols.map(c => '<col style="width:' + c.pct + '">').join('') + '</colgroup>' +
      '<thead><tr>' + cols.map(c => '<th>' + esc(c.t) + '</th>').join('') + '</tr></thead>';
    let corpo = null, limite = 0;
    const nova = function() {
      const f = novaFolhaConteudo('ob-planilha');
      f.querySelector('.ob-corpo').innerHTML = (folhas.length ? '' : '<h3 class="ob-titulo-tabela">' + esc(titulo) + '</h3>') +
        '<table class="ob-tabela">' + cabecalho + '<tbody></tbody></table>';
      corpo = f.querySelector('tbody');
      limite = limiteFolha(f);
      folhas.push(f);
    };
    const por = function(tr) {
      corpo.appendChild(tr);
      if (tr.getBoundingClientRect().bottom > limite && corpo.children.length > 1) { tr.remove(); nova(); corpo.appendChild(tr); }
    };
    nova();
    itens.forEach(function(o) {
      const tr = document.createElement('tr');
      tr.style.background = estiloObra(o).fundo;
      tr.innerHTML = cols.map(c => { const v = c.v(o); return '<td' + (c.classe ? ' class="' + c.classe + '"' : '') + '>' + esc(vazio(v) ? '-' : v) + '</td>'; }).join('');
      por(tr);
    });
    // Linha de total: nº de obras, soma da extensão e dos valores (projeto, aprovado, contrato; 30/11/2026).
    const soma = campo => itens.reduce((s, o) => s + (Number(o[campo]) || 0), 0);
    const totalDe = c => c.ext ? fmtKmTabela(soma('ext_contrato_km')) : c.soma ? fmtReais(soma(c.soma)) : null;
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
      html += '<td>' + esc(t) + '</td>';
    });
    fecharVazias();
    tr.innerHTML = html;
    por(tr);
    return folhas;
  }

  // ---------- Resumo ----------
  const CORES_CAB = ['#1e9639', '#5b9bd5', '#1f4e79', '#bf8f00', '#c55a11', '#7030a0'];
  const somaKm = itens => itens.reduce((s, o) => s + (Number(o.ext_contrato_km) || 0), 0);

  function blocosResumo(org) {
    const blocos = [];
    org.capitulos.forEach(function(c) {
      const secs = c.secoes;
      const cab = (primeira) => '<tr><th class="ob-cab-cinza">' + primeira + '</th>' +
        secs.map((s, i) => '<th style="background:' + CORES_CAB[i % CORES_CAB.length] + ';color:#fff">' + esc(s.titulo || 'OBRAS') + '</th>').join('');
      const todos = secs.flatMap(s => s.itens);
      blocos.push('<h3 class="ob-titulo-tabela">' + esc(c.titulo) + '</h3>' +
        '<table class="ob-tabela ob-resumo"><thead>' + cab('') + '<th class="ob-cab-cinza">TOTAL</th></tr></thead><tbody>' +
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
      const div = document.createElement('div');
      div.className = 'ob-bloco';
      div.innerHTML = html;
      corpo.appendChild(div);
      if (div.getBoundingClientRect().bottom > limite && corpo.children.length > 1) { div.remove(); nova(); corpo.appendChild(div); }
    });
    return folhas;
  }

  // ---------- Prancha (formato da jurisdicao) ----------
  // Legenda igual em todas as pranchas: base (localidade, municipio, rodovias) e os tipos de obra, lineares (cores)
  // e pontuais (icones, em ordem alfabetica, como nos cadernos da GOINFRA).
  function legendaHTML() {
    const linhaLeg = CadernoMapa.linhaLeg;
    const amostraIcone = url => '<img class="leg-icone" src="' + url + '" alt="">';
    const lineares = ESTILOS.filter(e => e[2]).map(e => linhaLeg(CadernoMapa.amostraDestaque(e[1], false), e[2]))
      .concat(linhaLeg(CadernoMapa.amostraDestaque(ESTILO_PADRAO, false), 'Outras'));
    const pontuais = ICONES.slice().sort((a, z) => a[2].localeCompare(z[2], 'pt-BR')).map(i => linhaLeg(amostraIcone(urlIcone(i[1])), i[2]))
      .concat(linhaLeg(CadernoMapa.amostraDestaque(ESTILO_PADRAO, true), 'Outras'));
    return CadernoMapa.legendaBase() +
      '<div class="leg-obras"><div class="cab">OBRAS LINEARES</div>' + lineares.join('') + '</div>' +
      '<div class="leg-obras"><div class="cab">OBRAS PONTUAIS</div>' + pontuais.join('') + '</div>';
  }

  function montarPrancha(o, base, numero, folhaExistente) {
    const folha = $('tplPrancha').content.firstElementChild.cloneNode(true);
    if (folhaExistente) folhaExistente.replaceWith(folha); else $('paginas').appendChild(folha);
    const q = sel => folha.querySelector(sel);

    q('.titulo-mapa').textContent = [o.rodovia, o.descricao].filter(Boolean).join(', ');
    q('.legenda').innerHTML = legendaHTML();
    q('.tabela-rodape th:nth-child(4)').textContent = (CONFIG_ORIGEM[o.origem] || {}).trecho || 'DESCRIÇÃO';
    // Valor do projeto (30/11/2026): coluna depois do STATUS, só quando a obra tem o valor (DPL, DPJ).
    const comValor = !vazio(o.valor_projeto);
    if (comValor) {
      q('.tabela-rodape').classList.add('com-valor');
      q('.tabela-rodape col.c-sta').insertAdjacentHTML('afterend', '<col class="c-val">');
      q('.tabela-rodape th:nth-child(6)').insertAdjacentHTML('afterend', '<th>VALOR DO PROJETO</th>');
    }
    q('.tabela-rodape tbody tr').innerHTML = [num(o), o.rodovia, o.intervencao, o.descricao, fmtKm(o.ext_contrato_km), o.status]
      .concat(comValor ? [fmtReais(o.valor_projeto)] : [], [o.fonte, o.sei, o.contrato])
      .map(v => '<td>' + esc(v) + '</td>').join('');
    CadernoMapa.caberTabela(q('.tabela-rodape'), folha);
    q('.numero-pagina').textContent = numero == null ? '' : numero;

    const geos = geometriaObra(o);
    const icone = iconeObra(o, geos);
    const p = CadernoMapa.montarMapa(folha, base, {
      geometria: geos, icone: icone, estilo: soPontos(geos) && !icone ? ESTILO_PADRAO : estiloObra(o),
      // Obra curta (ponte, bueiro) aparece com o entorno, sem aproximar demais.
      zoomMax: soPontos(geos) ? 13 : 14
    });
    p.folha = folha;
    return p;
  }

  // ---------- Indice ----------
  // Duas colunas; nome comprido quebra a linha. As linhas enchem cada coluna ate o limite da folha (medido no
  // navegador). Com poucas folhas a letra encolhe ate ENCOLHE_ATE; se nem assim couber, abre mais uma folha.
  // As folhas entram antes de "antesDe" (logo depois da capa); o numero da pagina e escrito depois (l.el).
  const ENCOLHE_ATE = 0.6;
  function linhaIndice(l) {
    const d = document.createElement('div');
    d.className = 'indice-linha nivel-' + l.nivel;
    d.innerHTML = (l.num != null ? '<span class="id">' + l.num + '</span>' : '') + '<span class="nome">' + esc(l.texto) + '</span><span class="pag"></span>';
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
      f.querySelector('.ob-corpo').innerHTML = (p === 0 ? '<h1 class="ob-h1">ÍNDICE</h1>' : '') +
        '<div class="indice-colunas"><div class="indice-coluna"></div><div class="indice-coluna"></div></div>';
      const limite = limiteFolha(f);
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

    if (tem('capa')) montarCapa(opcoes.titulo, opcoes.ano);
    const aposCapa = $('paginas').children.length;   // o indice entra aqui, depois de montado o resto

    const fila = [];
    doc.forEach(function(org, io) {
      const pre = varias ? (io + 1) + '.' : '';
      const lOrg = { nivel: 'origem', texto: (varias ? pre + ' ' : '') + org.titulo };
      indice.push(lOrg);
      marcar(montarDivisoria(org.titulo), lOrg);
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
          if (tem('planilhas')) montarPlanilha(c.planilha + (s.titulo ? ' (' + s.titulo + ')' : ''), s.itens, colunasPlanilha(org, s.itens)).forEach(f => marcar(f));
          if (tem('pranchas')) {
            s.itens.filter(temDesenho).forEach(function(o) {
              const vaga = novaFolha('prancha prancha-pendente');
              vaga.innerHTML = '<div class="pendente-txt">Mapa nº ' + num(o) + ' · ' + esc(o.rodovia || '') + ' · ' + esc(o.descricao || '') + '</div>';
              const l = { nivel: 'item', num: num(o), texto: [o.rodovia, o.descricao].filter(Boolean).join(' · ') };
              indice.push(l);
              const item = { o: o, vaga: vaga };
              marcar(vaga, l).item = item;
              fila.push(item);
            });
          }
        });
      });
    });

    if (tem('indice')) montarIndice(indice, $('paginas').children[aposCapa]).forEach(f => marcar(f));

    // Numeracao impressa: a capa nao conta (como no caderno da jurisdicao).
    const desconto = tem('capa') ? 1 : 0;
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
    ORIGENS = await lerOrigens();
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
