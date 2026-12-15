// Tabela de edicao das obras da origem aberta (mapa.html?origem=DOR...). A origem pode mudar sem recarregar a pagina:
// o seletor no titulo lista SO as origens ligadas no mapa (trocar ali nao mexe no mapa) e, se a origem da tabela for
// desligada nos botoes, a tabela passa para a proxima ligada (trocarOrigem / origensMudaram).
// "Abrir tabela" no painel ORIGEM do menu esquerdo; tela cheia ou dividida com o mapa (como na Jurisdicao).
// Edicoes ficam pendentes (amarelo) ate "Revisar e salvar", que mostra o resumo antes -> depois, confere as
// regras e, se etapa/status mudaram, pede a data do fato para a linha do tempo. Depois de gravar, o mapa e
// recarregado sem perder o enquadramento. Ficha: dados, linha do tempo (notas, tramitar origem) e historico.
// Visual: reaproveita as classes da tabela da Jurisdicao (css/jurisdicao_tabela.css, escopo .jur-ui).
// Perfis (js/acesso.js): quem propoe (editor basico e pleno) edita, exclui e tramita, mas tudo vira proposta;
// quem aprova (pleno decide o basico; gerenciador decide os dois) usa "Aprovações"; notas sao diretas para quem propoe.

var ObrasPainel = (function() {
  var ORIGEM = String(new URLSearchParams(location.search).get('origem') || '').toUpperCase();
  if (!ORIGEM) return null;

  var LIBS = {
    tabulatorCss: 'https://unpkg.com/tabulator-tables@6.3.1/dist/css/tabulator.min.css',
    tabulatorJs: 'https://unpkg.com/tabulator-tables@6.3.1/dist/js/tabulator.min.js',
    xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
  };
  var CHAVE_LARGURA = 'siplaweb.obras.larguraTabela';
  // v2 (13/11/2026): ID, Tipo e valores ocultos por padrão; v3 nos filtros FUNDEINFRA e TARE (17/11/2026: obras da DOR e da DPJ, com a coluna Origem)
  // v4: origens da Base Geral do PGE com as colunas da planilha (18/11/2026); a escolha antiga de colunas não vale mais.
  function chaveColunas() { return 'siplaweb.obras.colunas.' + (Acesso.ehFiltroFonte(ORIGEM) ? 'v3.' : ehOrigemPlanilhaPge(ORIGEM) ? 'v5.' : 'v2.') + ORIGEM; }
  var LARGURA_MIN = 30, LARGURA_MAX = 80;
  var ACOES = { criado: 'Cadastrou', editado: 'Editou', tracado: 'Alterou o traçado', tramitou_origem: 'Tramitou de origem', excluido: 'Excluiu', restaurado: 'Restaurou' };
  var EVENTOS = { cadastro: 'Cadastro', situacao: 'Situação', origem: 'Mudança de origem', nota: 'Nota' };
  var TIPOS_PENDENTES = ['edicao', 'exclusao', 'origem'];   // propostas que marcam a obra com o relógio

  var modo = 'fechado';
  var tabelaPronta = null;
  var grade = null;
  var fichaUid = null;
  var fichaMulti = null;      // ficha das obras selecionadas ("Editar atributos"): [uid...]; o que mudar vale para todas
  var abaFicha = 'dados';
  var selecionadoUid = null;
  var halo = null;
  var legendaRecolhidaPorNos = false;
  var filtros = { busca: '', etapa: '', status: '', tracado: '' };
  var filtrarMapa = false;     // "Filtrar o mapa": o mapa acompanha a busca e os filtros das colunas (DadosBanco.definirRecorte)
  var recorteAplicado = '';    // chave do último recorte enviado ao mapa (evita redesenhar à toa)
  var tempoRecorte = null;
  // Seleção de obras (26/11/2026): caixas de marcar na 1ª coluna, só enquanto a página está aberta (não fica guardada).
  // Serve de filtro customizado (tabela e mapa), para o caderno das selecionadas e para a edição em lote.
  var marcadas = {};           // uid -> true
  var soMarcadas = false;      // a tabela (e o mapa, com "Filtrar o mapa") mostra só as marcadas
  var ultimaMarcada = null;    // Shift+clique marca o intervalo

  map.createPane('obrasHaloPane').style.zIndex = 515;

  function $(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function hojeIso() { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function fmtData(v) { if (!v) return ''; var p = String(v).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function fmtDataHora(v) { return v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''; }
  // Títulos da tabela aberta (no FUNDEINFRA, "Valor Aprovado C. G."; TITULOS_ORIGEM em config.js).
  function campo(c) { return camposObraDaOrigem(ORIGEM).find(function(x) { return x.campo === c; }); }
  function exibir(c, v) {
    if (v === null || v === undefined || v === '') return '';
    if (c.tipo === 'data') return fmtData(v);
    if (c.moeda) return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    if (c.tipo === 'numero') return Number(v).toLocaleString('pt-BR', { maximumFractionDigits: c.casas || 3 });
    return String(v);
  }
  // Traçado considera o que está pendente (o halo e o "Ver no mapa" já mostram a escolha antes de salvar).
  function temTracado(r) { var v = ObrasStore.valorAtual(r.uid, 'vinculos'); return !!((v && v.length) || ObrasStore.valorAtual(r.uid, 'geom')); }
  var CAMPOS_TRACADO = { vinculos: 'Traçado (vínculos)', geom: 'Coordenada do ponto' };
  // Antes/depois em texto: campos comuns pelo CAMPOS_OBRA, traçado pelo ObrasTracado.
  function textoMudanca(c, antes, depois) {
    if (CAMPOS_TRACADO[c]) { var t = ObrasTracado.descrever(c, antes, depois); return { titulo: CAMPOS_TRACADO[c], antes: t.antes, depois: t.depois }; }
    if (c === 'tipo') return { titulo: 'Tipo de traçado', antes: antes || '', depois: depois || '' };
    var def = campo(c) || { titulo: c };
    return { titulo: def.titulo, antes: exibir(def, antes), depois: exibir(def, depois) };
  }

  function toast(msg, erro) {
    var el = document.createElement('div');
    el.className = 'toast' + (erro ? ' toast-erro' : '');
    el.textContent = msg;
    $('obrToasts').appendChild(el);
    setTimeout(function() { el.remove(); }, erro ? 8000 : 3500);
  }
  function carregarScript(url) {
    return new Promise(function(resolve, reject) {
      var s = document.createElement('script'); s.src = url; s.onload = resolve;
      s.onerror = function() { reject(new Error('Falha ao carregar ' + url)); };
      document.head.appendChild(s);
    });
  }
  function carregarCss(url) {
    if (document.querySelector('link[href="' + url + '"]')) return;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = url; document.head.appendChild(l);
  }

  // ---------- Montagem ----------
  var SPRITE = '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' +
    '<symbol id="o-table" viewBox="0 0 24 24"><path d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M3 15h18M9 10v11"/></symbol>' +
    '<symbol id="o-split" viewBox="0 0 24 24"><path d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 3v18"/></symbol>' +
    '<symbol id="o-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></symbol>' +
    '<symbol id="o-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>' +
    '<symbol id="o-down" viewBox="0 0 24 24"><path d="M12 4v12M6 10l6 6 6-6M4 20h16"/></symbol>' +
    '<symbol id="o-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></symbol>' +
    '<symbol id="o-cols" viewBox="0 0 24 24"><path d="M4 4h4v16H4zM10 4h4v16h-4zM16 4h4v16h-4z"/></symbol>' +
    '<symbol id="o-pin" viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></symbol>' +
    '<symbol id="o-trash" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></symbol>' +
    '<symbol id="o-filter-x" viewBox="0 0 24 24"><path d="M3 5h18l-7 8v6l-4-2v-4zM16 16l5 5M21 16l-5 5"/></symbol>' +
    '<symbol id="o-check" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></symbol>' +
    '<symbol id="o-book" viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7"/></symbol>' +
    '</svg>';

  function montar() {
    var ui = document.createElement('div');
    ui.className = 'jur-ui obr-ui';
    ui.id = 'obrUi';
    ui.innerHTML = SPRITE +
      '<section class="jur-tabela" id="obrTabela" hidden data-modo="cheia">' +
        '<div class="jur-tabela-topo">' +
          '<label class="jur-tabela-titulo obr-titulo"><select id="obrOrigem" title="Trocar a origem da tabela (o mapa acompanha)"></select> · Obras</label><span class="lt-selo" hidden></span>' +
          '<nav class="segmentado" aria-label="Modo da tabela">' +
            '<button type="button" data-obr-modo="cheia"><svg><use href="#o-table"/></svg>Tela cheia</button>' +
            '<button type="button" data-obr-modo="dividida"><svg><use href="#o-split"/></svg>Dividida com o mapa</button>' +
          '</nav>' +
          // Pendencias a esquerda: continuam visiveis com a ficha aberta (ela cobre o lado direito).
          '<button type="button" class="btn btn-primario so-editor" id="obrRevisar" disabled><svg><use href="#o-check"/></svg>Revisar e salvar</button>' +
          '<span class="obr-pendentes" id="obrPendentes" hidden></span>' +
          '<button type="button" class="btn btn-fantasma so-editor" id="obrDescartar" hidden>Descartar</button>' +
          '<button type="button" class="btn" id="obrAprovacoes" hidden></button>' +
          '<div class="espaco"></div>' +
          // Situação dos dados, como na Jurisdição (13/11/2026): carregando / salvando / erro / dados do banco; clique recarrega.
          '<button type="button" class="pill-status salvando" id="obrStatus" title="Recarregar os dados do banco"><span class="ponto"></span><span id="obrTxtStatus">Carregando…</span></button>' +
          // Mesmo menu da tabela da Jurisdição (12/11/2026). data-exportar: some para quem não exporta (Acesso.aplicarExportacao).
          '<div class="menu" data-exportar>' +
            '<button type="button" class="btn btn-primario" id="obrExportar" data-obr-menu="obrMenuExportar"><svg><use href="#o-down"/></svg>Exportar</button>' +
            '<div class="menu-lista direita" id="obrMenuExportar">' +
              '<div class="menu-rotulo">Planilha</div>' +
              '<button type="button" data-obr-exp="xlsx">Excel (.xlsx) — todos</button>' +
              '<button type="button" data-obr-exp="xlsx-filtro">Excel (.xlsx) — filtrados</button>' +
              '<button type="button" data-obr-exp="csv">CSV</button>' +
              '<div class="menu-rotulo">Mapa</div>' +
              '<button type="button" data-obr-exp="geojson">GeoJSON com atributos (QGIS)</button>' +
              '<div class="menu-rotulo">Caderno</div>' +
              '<button type="button" id="obrCaderno" title="Planilhas e um mapa por obra (dá para juntar outras origens)">Caderno completo (PDF)</button>' +
              '<button type="button" data-obr-exp="caderno-filtro" title="Só as obras que estão na tabela agora (busca, filtros das colunas e, se ligado, Só as selecionadas), numeradas 1, 2, 3…">Caderno das obras filtradas ou selecionadas (PDF)</button>' +
              '<button type="button" data-obr-exp="mapa-a4">Mapa A4 da obra selecionada (PDF)</button>' +
              // Histórico: só para quem participa da edição na origem (Acesso.podeExportarHistorico; ver mostrarHistorico)
              '<div class="menu-rotulo" data-obr-hist>Histórico</div>' +
              '<button type="button" data-obr-exp="historico" data-obr-hist>Histórico de alterações (período)…</button>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="btn-icone" id="obrFechar" title="Fechar a tabela e voltar ao mapa"><svg><use href="#o-x"/></svg></button>' +
        '</div>' +
        '<section class="ferramentas">' +
          '<label class="busca"><svg><use href="#o-search"/></svg><input id="obrBusca" type="search" placeholder="Buscar código, descrição, município, SEI…" autocomplete="off"></label>' +
          '<button type="button" class="btn btn-fantasma" id="obrLimpar" title="Limpar a busca e os filtros das colunas"><svg><use href="#o-filter-x"/></svg></button>' +
          '<span class="contador" id="obrContador"></span>' +
          '<button type="button" class="btn obr-legenda-aviso" id="obrLegendaAviso" hidden title="A tabela mostra só as obras dos itens escolhidos na legenda do mapa. Clique para mostrar todas (no mapa também).">Filtrada pela legenda <span aria-hidden="true">✕</span></button>' +
          '<button type="button" class="btn obr-filtrar-mapa" id="obrFiltrarMapa" aria-pressed="false" title="Ligado: o mapa mostra só as obras que passam na busca e nos filtros das colunas desta tabela (as das outras origens continuam)"><span class="obr-chave" aria-hidden="true"></span>Filtrar o mapa</button>' +
          // Seleção (26/11/2026): chave "Só as selecionadas" (com o número de marcadas) e "Editar atributos" (ficha das selecionadas).
          '<button type="button" class="btn obr-filtrar-mapa obr-selecao" id="obrSelecao" aria-pressed="false" title="Ligado: a tabela mostra só as obras marcadas na 1ª coluna (com Filtrar o mapa ligado, o mapa também). Shift+clique marca um intervalo."><span class="obr-chave" aria-hidden="true"></span>Só as selecionadas <span class="obr-contagem" id="obrSelN">0</span></button>' +
          '<button type="button" class="btn so-editor" id="obrEditarSel" disabled title="Abre a ficha com as obras marcadas: o que mudar vale para todas"><svg><use href="#o-split"/></svg>Editar atributos</button>' +
          '<div class="espaco"></div>' +
          '<button type="button" class="btn" id="obrColunas"><svg><use href="#o-cols"/></svg>Colunas</button>' +
          '<button type="button" class="btn btn-primario so-editor nao-filtro" id="obrNova"><svg><use href="#o-plus"/></svg>Nova obra</button>' +
        '</section>' +
        '<div class="painel-tabela"><div id="obrGrade"></div></div>' +
        '<div class="jur-redimensionar" id="obrRedimensionar" title="Arraste para aumentar ou diminuir a tabela"></div>' +
      '</section>' +
      '<aside class="gaveta" id="obrFicha" aria-hidden="true">' +
        '<div class="gaveta-topo"><div><div class="gaveta-sup" id="obrFichaSup"></div><h2 id="obrFichaTitulo"></h2></div>' +
          '<button type="button" class="btn-icone" id="obrFecharFicha" title="Fechar"><svg><use href="#o-x"/></svg></button></div>' +
        '<div class="gaveta-abas"><button type="button" class="ativo" data-aba="dados">Dados</button><button type="button" data-aba="tracado">Traçado</button><button type="button" data-aba="tempo">Linha do tempo</button><button type="button" data-aba="historico">Histórico</button></div>' +
        '<div class="gaveta-corpo" id="obrFichaCorpo"></div>' +
        '<div class="gaveta-rodape">' +
          '<button type="button" class="btn btn-perigo-fantasma so-editor nao-filtro" id="obrExcluir"><svg><use href="#o-trash"/></svg>Excluir</button>' +
          '<div class="espaco"></div>' +
          '<button type="button" class="btn" id="obrPrancha" data-exportar title="Mapa A4 da obra, no formato do caderno (PDF)"><svg><use href="#o-book"/></svg>Mapa A4</button>' +
          '<button type="button" class="btn btn-primario" id="obrVerMapa"><svg><use href="#o-pin"/></svg>Ver no mapa</button>' +
        '</div>' +
      '</aside>' +
      '<dialog id="obrDlgRevisao" class="dialogo"><div class="dialogo-topo"><h3 id="obrRevisaoTitulo">Conferir antes de salvar</h3><button type="button" class="btn-icone" data-obr-fechar><svg><use href="#o-x"/></svg></button></div>' +
        '<div class="dialogo-corpo" id="obrRevisaoCorpo"></div>' +
        '<div class="dialogo-rodape"><span class="obr-aviso" id="obrRevisaoAviso"></span><div class="espaco"></div>' +
          '<button type="button" class="btn" data-obr-fechar>Voltar e corrigir</button>' +
          '<button type="button" class="btn btn-primario" id="obrConfirmar"><svg><use href="#o-check"/></svg>Confirmar e salvar</button></div></dialog>' +
      '<dialog id="obrDlgNova" class="dialogo dialogo-pequeno"><form id="obrFormNova"><div class="dialogo-topo"><h3 id="obrNovaTitulo">Nova obra · ' + esc(ORIGEM) + '</h3><button type="button" class="btn-icone" data-obr-fechar><svg><use href="#o-x"/></svg></button></div>' +
        '<div class="dialogo-corpo" id="obrNovaCorpo"></div>' +
        '<div class="dialogo-rodape"><span class="obr-aviso" id="obrNovaAviso"></span><div class="espaco"></div><button type="submit" class="btn btn-primario"><svg><use href="#o-check"/></svg>Cadastrar</button></div></form></dialog>' +
      '<dialog id="obrDlgColunas" class="dialogo dialogo-pequeno"><div class="dialogo-topo"><h3>Colunas visíveis</h3><button type="button" class="btn-icone" data-obr-fechar><svg><use href="#o-x"/></svg></button></div>' +
        '<div class="dialogo-corpo" id="obrColunasCorpo"></div></dialog>' +
      '<dialog id="obrDlgAprov" class="dialogo"><div class="dialogo-topo"><h3 id="obrAprovTitulo">Aprovações</h3><button type="button" class="btn-icone" data-obr-fechar><svg><use href="#o-x"/></svg></button></div>' +
        '<div class="dialogo-corpo" id="obrAprovCorpo"></div></dialog>' +
      '<div class="toasts" id="obrToasts"></div>';
    document.body.appendChild(ui);
    Acesso.aplicarExportacao();
    if (window.LinhaTempo) LinhaTempo.atualizarSelos();

    // "Abrir tabela de obras" sempre a vista, no topo do menu esquerdo (acima do painel ORIGEM).
    var botao = document.createElement('button');
    botao.type = 'button';
    botao.id = 'obrAbrirTabela';
    botao.className = 'jur-abrir-tabela obr-abrir-tabela';
    botao.textContent = 'Abrir tabela de obras';
    var conteudo = $('sidebar-left-content');
    conteudo.insertBefore(botao, conteudo.firstElementChild);
    botao.addEventListener('click', function() { definirModo('cheia'); });
    ligarEventos();
  }

  // ---------- Origem da tabela ----------
  // Origens ligadas no mapa que a pessoa ve, na ordem dos botoes (js/mapa.js: origensAtivasMapa).
  function origensAtivas() {
    var ligadas = typeof origensAtivasMapa === 'function' ? origensAtivasMapa() : [ORIGEM];
    return Array.prototype.map.call(document.querySelectorAll('.servico-btn[data-servico]'), function(b) { return b.dataset.servico; })
      .filter(function(o) { return ligadas.indexOf(o) !== -1 && Acesso.podeVer(o); });
  }
  // Lista do titulo: as ligadas (sem nenhuma ligada, so a origem atual da tabela).
  // Grupo de origens (PGE, 18/11/2026): entra na lista quando alguma origem dele está ligada e a pessoa vê o grupo.
  function gruposAtivos(ligadas) {
    return Object.keys(Acesso.gruposOrigens).filter(function(g) {
      return Acesso.podeVer(g) && Acesso.origensDoGrupo(g).some(function(o) { return ligadas.indexOf(o) !== -1; });
    });
  }
  function rotuloOrigem(o) { return Acesso.ehGrupoOrigens(o) ? o + ' – ' + Acesso.gruposOrigens[o].nome + ' (todos os eixos)' : o; }
  function preencherSeletorOrigem() {
    var lista = origensAtivas();
    lista = lista.concat(gruposAtivos(lista));
    if (lista.indexOf(ORIGEM) === -1) lista.unshift(ORIGEM);
    $('obrOrigem').innerHTML = lista.map(function(o) {
      return '<option value="' + esc(o) + '"' + (o === ORIGEM ? ' selected' : '') + '>' + esc(rotuloOrigem(o)) + '</option>';
    }).join('');
    $('obrOrigem').disabled = lista.length < 2;
    $('obrOrigem').title = lista.length < 2 ? 'Ligue mais origens no mapa para alternar entre elas aqui' : 'Alternar entre as origens ligadas no mapa';
  }

  // Troca a tabela para outra origem: confere pendencias e recarrega as obras (o mapa nao muda).
  // Devolve false se a pessoa preferiu nao descartar o que estava pendente.
  function trocarOrigem(nova) {
    nova = String(nova || '').toUpperCase();
    if (!nova || nova === ORIGEM || !Acesso.podeVer(nova)) return true;
    var n = ObrasStore.totalPendentes();
    if (n && !confirm('A tabela de ' + ORIGEM + ' tem ' + n + ' alteração(ões) não salvas. Trocar para ' + nova + ' descarta essas alterações.\n\nTrocar mesmo assim?')) {
      $('obrOrigem').value = ORIGEM;
      return false;
    }
    if (ObrasTracado.ativo()) ObrasTracado.encerrar();
    fecharFicha();
    limparHalo();
    ORIGEM = nova;
    preencherSeletorOrigem();
    $('obrNovaTitulo').textContent = 'Nova obra · ' + rotuloOrigem(nova);
    $('obrAbrirTabela').textContent = 'Abrir tabela de obras';
    filtros = { busca: '', etapa: '', status: '', tracado: '' };
    $('obrBusca').value = '';
    marcadas = {}; soMarcadas = false; ultimaMarcada = null;
    atualizarSelecao();
    if (grade) { grade.destroy(); grade = null; }
    tabelaPronta = null;
    if (filtrarMapa) aplicarRecorteMapa(false);   // tira o recorte da origem anterior; a tabela nova aplica o dela
    // Endereco acompanha (recarregar ou mandar o link abre esta origem).
    var url = new URL(location.href);
    url.searchParams.set('origem', nova);
    history.replaceState(null, '', url.toString());
    if (modo !== 'fechado') definirModo(modo);
    else contarAprovacoes();
    return true;
  }

  // Botoes de origem do mapa: a lista acompanha; se a origem da tabela foi desligada, vai para a primeira ligada.
  function origensMudaram() {
    var ligadas = origensAtivas();
    var grupoLigado = Acesso.ehGrupoOrigens(ORIGEM) && Acesso.origensDoGrupo(ORIGEM).some(function(o) { return ligadas.indexOf(o) !== -1; });
    if (ligadas.length && ligadas.indexOf(ORIGEM) === -1 && !grupoLigado) trocarOrigem(ligadas[0]);
    preencherSeletorOrigem();
  }

  function contarAprovacoes() {
    if (Acesso.ehFiltroFonte(ORIGEM) || !Acesso.aprovaNaArea(ORIGEM)) return;   // FUNDEINFRA/TARE: só consulta
    var origem = ORIGEM;
    Acesso.cliente.from('propostas').select('pid,origem,perfil_autor,criado_por').in('origem', Acesso.origensDoGrupo(origem)).eq('situacao', 'pendente').then(function(res) {
      var n = res.error ? 0 : res.data.filter(function(p) { return Acesso.podeAprovar(p.origem, p.perfil_autor, p.criado_por); }).length;
      if (n && !grade && origem === ORIGEM) $('obrAbrirTabela').textContent = 'Abrir tabela de obras · ' + n + ' para aprovar';
    });
  }

  // ---------- Modos (como na tabela da Jurisdicao) ----------
  function posicionar() {
    var topo = $('topbar');
    $('obrUi').style.setProperty('--jur-topo', (topo ? topo.getBoundingClientRect().bottom : 60) + 'px');
  }
  function larguraSalva() {
    var v = NaN;
    try { v = Number(localStorage.getItem(CHAVE_LARGURA)); } catch (e) { /* sem storage */ }
    return v >= LARGURA_MIN && v <= LARGURA_MAX ? v : 55;
  }
  function aplicarLargura(pct) { $('obrUi').style.setProperty('--jur-largura', pct + 'vw'); }
  function recolherLegenda(recolher) {
    var barra = $('sidebar-right'), botao = $('toggleSidebarRight');
    if (!barra || typeof definirSidebarRecolhida !== 'function') return;
    var recolhida = barra.classList.contains('sidebar-colapsed');
    if (recolher && !recolhida) { definirSidebarRecolhida('sidebar-right', 'sidebar-right-collapsed', botao, true); legendaRecolhidaPorNos = true; }
    else if (!recolher && legendaRecolhidaPorNos) { definirSidebarRecolhida('sidebar-right', 'sidebar-right-collapsed', botao, false); legendaRecolhidaPorNos = false; }
  }

  // ---------- Situação dos dados (pílula ao lado do Exportar) ----------
  // estado: 'carregando' | 'salvando' | 'erro' | 'ok'
  var estadoDados = 'carregando', erroDados = '';
  function situacaoDados(estado, erro) {
    estadoDados = estado; erroDados = erro || '';
    var el = $('obrStatus'); if (!el) return;
    var ocupado = estado === 'carregando' || estado === 'salvando';
    el.classList.toggle('salvando', ocupado);
    el.classList.toggle('pendente', estado === 'erro');
    $('obrTxtStatus').textContent = estado === 'carregando' ? 'Carregando…' : estado === 'salvando' ? 'Salvando…' : estado === 'erro' ? 'Erro · recarregar' : 'Dados do banco';
    el.title = estado === 'erro' ? erroDados + ' (clique para recarregar)' : 'Recarregar os dados do banco';
  }
  function recarregarDoBanco() {
    if (estadoDados === 'carregando' || estadoDados === 'salvando') return;
    if (ObrasStore.totalPendentes()) { toast('Há alterações pendentes: salve ou descarte antes de recarregar.', true); return; }
    situacaoDados('carregando');
    ObrasStore.carregar(ORIGEM).then(function() {
      recarregarGrade();
      if (fichaUid || fichaMulti) renderFicha();
      atualizarAprovacoes();
      situacaoDados('ok');
      toast('Dados atualizados do banco');
      return recarregarMapa();
    }).catch(function(e) { situacaoDados('erro', e.message); toast('Não foi possível recarregar: ' + e.message, true); });
  }

  function iniciarTabela() {
    if (!tabelaPronta) {
      carregarCss(LIBS.tabulatorCss);
      situacaoDados('carregando');
      tabelaPronta = Promise.all([window.Tabulator ? null : carregarScript(LIBS.tabulatorJs), ObrasStore.carregar(ORIGEM)]).then(function() {
        situacaoDados('ok');
        $('obrUi').classList.toggle('somente-leitura', !ObrasStore.podeAlterar());
        $('obrUi').classList.toggle('sem-pleno', !ObrasStore.podeGravar());
        $('obrUi').classList.toggle('eh-filtro', ObrasStore.ehFiltro());   // FUNDEINFRA/TARE: sem Nova obra e Excluir
        atualizarAprovacoes();
        atualizarPendentes();
        preencherFiltros();
        criarGrade();
        return new Promise(function(resolve) { grade.on('tableBuilt', resolve); });
      }).then(aplicarFiltros).catch(function(e) { situacaoDados('erro', e.message); tabelaPronta = null; throw e; });
    }
    return tabelaPronta;
  }

  function definirModo(novo) {
    var anterior = modo;
    if (anterior === 'fechado' && novo !== 'fechado') origensMudaram();   // abre já numa origem ligada no mapa
    if (novo !== 'fechado' && window.TabelaCamadas) TabelaCamadas.fechar();   // uma tabela por vez (camadas de referência)
    modo = novo;
    var painel = $('obrTabela');
    recolherLegenda(novo === 'dividida');
    if (novo === 'fechado') { painel.hidden = true; fecharFicha(); limparHalo(); return Promise.resolve(); }
    posicionar();
    aplicarLargura(larguraSalva());
    painel.dataset.modo = novo;
    if (anterior === 'fechado') { painel.classList.remove('jur-entrando'); void painel.offsetWidth; painel.classList.add('jur-entrando'); }
    painel.hidden = false;
    document.querySelectorAll('[data-obr-modo]').forEach(function(b) { b.classList.toggle('ativo', b.dataset.obrModo === novo); });
    return iniciarTabela().then(function() {
      setTimeout(function() { grade.redraw(); map.invalidateSize(); }, 380);
      if (novo === 'dividida') centralizar(420);
    }).catch(function(e) { toast('Não foi possível abrir a tabela: ' + e.message, true); });
  }

  // Caderno/mapa A4 de uma obra: o da origem dela; nas tabelas FUNDEINFRA e TARE, o caderno do filtro.
  function origemCaderno(r) { return ObrasStore.ehFiltro() ? ORIGEM : (r.origem || ORIGEM); }

  // ---------- Grade ----------
  // Campos da origem aberta: nas origens da Base Geral do PGE, ordem e nomes da planilha (js/obras/config.js).
  function camposTabela() { return camposObraDaOrigem(ORIGEM); }

  function colunasVisiveisPadrao() {
    var lista = ObrasStore.lista(), extras = COLUNAS_EXTRAS_ORIGEM[ORIGEM] || [];
    return camposTabela().filter(function(c) {
      if (extras.indexOf(c.campo) !== -1) return true;
      if (c.oculta) return false;
      if (c.soFiltro) return ObrasStore.ehFiltro() || ObrasStore.ehGrupo() || ObrasStore.temExtras();   // DPL: mostra a DPJ das obras de lá   // e na tabela única do grupo (PGE)   // coluna Origem: só nas tabelas FUNDEINFRA e TARE (DOR + DPJ)
      return c.comum || lista.some(function(r) { return r[c.campo] !== null && r[c.campo] !== undefined && r[c.campo] !== ''; });
    }).map(function(c) { return c.campo; });
  }
  function colunasVisiveis() {
    try {
      var v = JSON.parse(localStorage.getItem(chaveColunas()));
      if (Array.isArray(v)) {
        (COLUNAS_EXTRAS_ORIGEM[ORIGEM] || []).forEach(function(c) {
          var marca = 'siplaweb.obras.colunaExtra.' + ORIGEM + '.' + c;
          if (localStorage.getItem(marca)) return;
          if (v.indexOf(c) === -1) v.push(c);
          localStorage.setItem(marca, '1');
          localStorage.setItem(chaveColunas(), JSON.stringify(v));
        });
        (COLUNAS_SAIRAM_ORIGEM[ORIGEM] || []).forEach(function(c) {
          var marca = 'siplaweb.obras.colunaSaiu.' + ORIGEM + '.' + c;
          if (localStorage.getItem(marca)) return;
          v = v.filter(function(x) { return x !== c; });
          localStorage.setItem(marca, '1');
          localStorage.setItem(chaveColunas(), JSON.stringify(v));
        });
        return v;
      }
    } catch (e) { /* sem storage */ }
    return colunasVisiveisPadrao();
  }

  function formatador(c) {
    return function(cell) {
      var uid = cell.getRow().getData().uid;
      var v = ObrasStore.valorAtual(uid, c.campo);
      cell.getElement().classList.toggle('celula-editada', ObrasStore.pendente(uid, c.campo));
      if (c.campo === 'etapa' && v) return '<span class="badge" style="--c:' + (CORES_ETAPA_OBRA[v] || '#64748b') + '">' + esc(v) + '</span>';
      if (c.campo === 'fonte' && v) return '<span class="badge" style="--c:' + (CORES_FONTE_OBRA[v] || '#64748b') + '">' + esc(v) + '</span>';
      var txt = exibir(c, v);
      return c.tipo === 'numero' ? '<span class="num">' + esc(txt) + '</span>' : esc(txt);
    };
  }

  function editorDe(c) {
    if (c.somenteLeitura) return {};
    // Por linha: nas tabelas FUNDEINFRA/TARE vale a permissão na origem da obra (DOR ou DPJ).
    var pode = { editable: function(cell) { return ObrasStore.podeAlterarObra(cell.getRow().getData().uid); } };
    var listas = ObrasStore.listas();
    if (c.tipo === 'lista') return Object.assign(pode, { editor: 'list', editorParams: { values: [''].concat(listas[c.campo] || []), autocomplete: true, listOnEmpty: true } });
    if (c.tipo === 'numero') return Object.assign(pode, { editor: 'number', editorParams: { step: 0.01, min: 0 } });
    if (c.tipo === 'longo') return Object.assign(pode, { editor: 'textarea', editorParams: { verticalNavigation: 'hybrid' } });
    if (c.tipo === 'data') return Object.assign(pode, { editor: 'date', editorParams: c.futuro ? {} : { max: hojeIso() } });
    return Object.assign(pode, { editor: 'input' });
  }

  // Filtro no título da coluna (js/filtro_cabecalho.js), pelo valor atual (com o que está pendente).
  function filtroColuna(c) {
    var listas = ObrasStore.listas();
    return FiltroCabecalho.coluna({
      ordemNumerica: c.tipo === 'numero',
      ler: function(d) { return ObrasStore.valorAtual(d.uid, c.campo); },
      exibir: function(v) { return exibir(c, v); },
      valores: listas[c.campo] && listas[c.campo].length ? listas[c.campo] : null,
      tabela: function() { return grade; }
    });
  }

  // Linha de totais (26/11/2026): o Tabulator calcula só com as linhas que estão na tabela (busca, filtros das colunas,
  // "Só as selecionadas"). Usa o valor atual (com o que está pendente). Código = nº de obras; números = soma;
  // Avanço físico = média; Latitude, Longitude e População ficam sem total (somar não faz sentido).
  var SEM_TOTAL = { latitude: 1, longitude: 1, populacao: 1 };
  var MEDIA = { avanco_fisico: 1 };
  function totalColuna(c) {
    if (c.campo === 'codigo') return {
      bottomCalc: 'count',
      bottomCalcFormatter: function(cell) { var n = cell.getValue() || 0; return '<b>' + n.toLocaleString('pt-BR') + (n === 1 ? ' obra' : ' obras') + '</b>'; }
    };
    if (c.tipo !== 'numero' || SEM_TOTAL[c.campo]) return {};
    return {
      bottomCalc: function(values, linhas) {
        var soma = 0, n = 0;
        linhas.forEach(function(d) {
          var v = ObrasStore.valorAtual(d.uid, c.campo);
          if (v === '' || v == null || !isFinite(Number(v))) return;
          soma += Number(v); n++;
        });
        if (!n) return null;
        return MEDIA[c.campo] ? soma / n : soma;
      },
      bottomCalcFormatter: function(cell) {
        var v = cell.getValue();
        if (v == null) return '';
        var txt = c.moeda ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
          : v.toLocaleString('pt-BR', { maximumFractionDigits: MEDIA[c.campo] ? 1 : (c.casas || 3) });
        return '<b class="num" title="' + (MEDIA[c.campo] ? 'Média das obras na tabela' : 'Soma das obras na tabela') + '">' + (MEDIA[c.campo] ? 'média ' : '') + esc(txt) + '</b>';
      }
    };
  }

  function criarGrade() {
    var visiveis = colunasVisiveis();
    var cols = [{
      // Seleção (26/11/2026): caixa por obra; a do título marca/desmarca todas as que estão na tabela (com os filtros).
      title: '', field: '_marca', width: 34, headerSort: false, frozen: true, hozAlign: 'center', cssClass: 'col-acao col-marca',
      titleFormatter: function() { return '<input type="checkbox" class="obr-marca-todas" title="Marcar ou desmarcar todas as obras da tabela (com os filtros atuais)">'; },
      headerClick: function(e) { e.stopPropagation(); e.preventDefault(); alternarTodas(); },
      formatter: function(cell) { return '<input type="checkbox" class="obr-marca"' + (marcadas[cell.getRow().getData().uid] ? ' checked' : '') + ' tabindex="-1">'; },
      cellClick: function(e, cell) { e.stopPropagation(); e.preventDefault(); alternarMarca(cell.getRow(), e.shiftKey); }
    }, {
      title: '', field: '_ficha', width: 40, headerSort: false, frozen: true, hozAlign: 'center', cssClass: 'col-acao',
      formatter: function(cell) {
        return ObrasStore.propostaPendente(cell.getRow().getData().uid, TIPOS_PENDENTES) ? '<span class="obr-relogio" title="Proposta aguardando aprovação">◷</span>'
          : '<svg style="color:#8a93a3"><use href="#o-split"/></svg>';
      },
      cellClick: function(e, cell) { e.stopPropagation(); abrirFicha(cell.getRow().getData().uid); }
    }, Object.assign({
      title: '', field: '_mapa', width: 88, headerSort: false, frozen: true, hozAlign: 'center', cssClass: 'col-acao', headerTooltip: 'Traçado',
    }, FiltroCabecalho.coluna({
      ler: function(d) { return temTracado(d) ? 'com' : 'sem'; }, exibir: function(v) { return v; }, semVazio: true,
      valores: [{ valor: 'com', rotulo: 'Com traçado' }, { valor: 'sem', rotulo: 'Sem traçado' }], tabela: function() { return grade; }
    }), {
      formatter: function(cell) { return '<svg class="' + (temTracado(cell.getRow().getData()) ? 'geo-ok' : 'geo-sem') + '"><use href="#o-pin"/></svg>'; },
      tooltip: function(e, cell) { return temTracado(cell.getRow().getData()) ? 'Ver no mapa' : 'Sem traçado'; },
      cellClick: function(e, cell) { e.stopPropagation(); verNoMapa(cell.getRow().getData().uid); }
    })];
    camposTabela().forEach(function(c) {
      cols.push(Object.assign({
        title: c.titulo, field: c.campo, width: c.largura, frozen: !!c.fixa, visible: visiveis.indexOf(c.campo) !== -1,
        formatter: formatador(c), hozAlign: c.tipo === 'numero' ? 'right' : 'left',
        sorter: c.tipo === 'numero' ? 'number' : 'string', headerTooltip: c.titulo,
        tooltip: c.tipo === 'longo' ? function(e, cell) { return ObrasStore.valorAtual(cell.getRow().getData().uid, c.campo) || ''; } : false,
      }, totalColuna(c), filtroColuna(c), editorDe(c)));
    });
    grade = new Tabulator('#obrGrade', {
      data: ObrasStore.lista().map(function(r) { return Object.assign({}, r); }),
      index: 'uid', height: '100%', layout: 'fitDataFill', columns: cols,
      initialSort: [{ column: 'codigo', dir: 'asc' }], selectableRows: 1, editTriggerEvent: 'dblclick',
      movableColumns: true, placeholder: 'Nenhuma obra com os filtros atuais', columnDefaults: { headerHozAlign: 'left', resizable: true },
      rowFormatter: function(row) { row.getElement().classList.toggle('em-aprovacao', !!ObrasStore.propostaPendente(row.getData().uid, TIPOS_PENDENTES)); }
    });
    grade.on('rowClick', function(e, row) {
      grade.deselectRow(); row.select();
      selecionar(row.getData().uid);
    });
    grade.on('cellEdited', function(cell) {
      var c = campo(cell.getField());
      var v = cell.getValue();
      if (c.tipo === 'numero') v = v === '' || v == null ? null : Number(String(v).replace(',', '.'));
      if (typeof v === 'string') v = v.trim();
      ObrasStore.definirPendente(cell.getRow().getData().uid, c.campo, v);
      reformatarQuandoLivre(cell.getRow());
    });
    // Redesenha a linha (amarelo da pendência) só depois que o Tabulator termina o Tab/Enter: o reformat imediato
    // trocava as células da linha enquanto o Tab abria o editor da próxima, e o Tabulator dava erro (12/11/2026).
    // Se a pessoa estiver editando outra célula, espera terminar.
    function reformatarQuandoLivre(row) {
      setTimeout(function tentar() {
        if (document.querySelector('#obrGrade .tabulator-cell.tabulator-editing')) { setTimeout(tentar, 250); return; }
        try { row.reformat(); } catch (e) { /* linha saiu da tabela (filtro, troca de origem) */ }
      }, 0);
    }
    grade.on('dataFiltered', function(f, linhas) { atualizarContador(linhas.length); agendarRecorteMapa(); atualizarSelecao(); });
  }

  function atualizarLinha(uid) {
    if (!grade) return;
    var r = ObrasStore.obter(uid), row = grade.getRow(uid);
    if (!r) { if (row) row.delete(); return; }
    if (row) { row.update(Object.assign({}, r)); row.reformat(); } else grade.addRow(Object.assign({}, r), true);
  }

  function recarregarGrade() {
    if (!grade) return;
    grade.replaceData(ObrasStore.lista().map(function(r) { return Object.assign({}, r); })).then(aplicarFiltros);
  }

  // ---------- Filtros ----------
  // Etapa, status, traçado e os demais campos: filtros no título de cada coluna (filtroColuna). Aqui fica só a busca.
  function preencherFiltros() { /* os filtros de lista montam as opções sozinhos */ }
  // Filtro pela legenda do mapa (10/12/2026): com um item da legenda de obras escolhido, a tabela mostra só as obras
  // desse item (window.legendaPassaObra em mapa.js). O recorte do "Filtrar o mapa" ignora a legenda (ignorarLegenda),
  // senão o mapa perdia os outros itens da legenda e não dava para escolher mais de um.
  var ignorarLegenda = false;
  function legendaFiltrando() { return typeof window.legendaFiltrandoObras === 'function' && window.legendaFiltrandoObras(); }
  function atende(r, codigo) {
    if (soMarcadas && !marcadas[r.uid]) return false;
    if (!ignorarLegenda && legendaFiltrando() && !window.legendaPassaObra(codigo || r.codigo)) return false;
    if (filtros.busca) {
      var alvo = semAcento(CAMPOS_OBRA.map(function(c) { return ObrasStore.valorAtual(r.uid, c.campo); }).join(' '));
      // Número com vírgula (como a tabela mostra, ex.: -15,9429) acha o valor guardado com ponto.
      if (!semAcento(filtros.busca).split(/\s+/).every(function(t) {
        return alvo.indexOf(t) !== -1 || (/^-?\d+,\d+$/.test(t) && alvo.indexOf(t.replace(',', '.')) !== -1);
      })) return false;
    }
    return true;
  }
  function aplicarFiltros() {
    if (!grade) return;
    grade.setFilter(function(d) { return atende(ObrasStore.obter(d.uid) || d, d.codigo); });
    atualizarContador(grade.getDataCount('active'));
    atualizarSelecao();
    var aviso = $('obrLegendaAviso');
    if (aviso) aviso.hidden = !legendaFiltrando();
  }
  // Linhas que passam pelos filtros da tabela sem contar a legenda (Tabulator 6: modules.filter.filterRow).
  function dadosSemLegenda() {
    var mod = grade.modules && grade.modules.filter;
    if (!legendaFiltrando() || !mod || typeof mod.filterRow !== 'function') return grade.getData('active');
    ignorarLegenda = true;
    try { return grade.getRows().filter(function(r) { return mod.filterRow(r); }).map(function(r) { return r.getData(); }); }
    catch (e) { return grade.getData('active'); }
    finally { ignorarLegenda = false; }
  }

  // ---------- Seleção de obras (26/11/2026) ----------
  function uidsMarcados() { return Object.keys(marcadas).filter(function(u) { return ObrasStore.obter(u); }); }
  function alternarMarca(row, intervalo) {
    var uid = row.getData().uid, marcar = !marcadas[uid];
    var alvo = [row];
    if (intervalo && ultimaMarcada && grade) {
      var ativas = grade.getRows('active'), a = ativas.findIndex(function(x) { return x.getData().uid === ultimaMarcada; }), b = ativas.indexOf(row);
      if (a !== -1 && b !== -1) alvo = ativas.slice(Math.min(a, b), Math.max(a, b) + 1);
    }
    alvo.forEach(function(x) { var u = x.getData().uid; if (marcar) marcadas[u] = true; else delete marcadas[u]; });
    ultimaMarcada = uid;
    selecaoMudou(alvo);
  }
  function alternarTodas() {
    if (!grade) return;
    var ativas = grade.getRows('active');
    var todas = ativas.length && ativas.every(function(x) { return marcadas[x.getData().uid]; });
    ativas.forEach(function(x) { var u = x.getData().uid; if (todas) delete marcadas[u]; else marcadas[u] = true; });
    selecaoMudou(ativas);
  }
  function selecaoMudou(linhas) {
    (linhas || []).forEach(function(x) { try { x.getCell('_marca').getElement().querySelector('input').checked = !!marcadas[x.getData().uid]; } catch (e) { /* linha fora da tabela */ } });
    if (soMarcadas) aplicarFiltros(); else atualizarSelecao();
    // Ficha das selecionadas aberta: acompanha a seleção (sem nenhuma marcada, fecha).
    if (fichaMulti) { if (uidsMarcados().length) abrirFichaMulti(); else fecharFicha(); }
  }
  // Número de marcadas, chave "Só as selecionadas", botão "Editar atributos" e a caixa do título (todas / algumas).
  function atualizarSelecao() {
    var n = uidsMarcados().length;
    if (!$('obrSelN')) return;
    // Nenhuma marcada com "Só as selecionadas" ligado: desliga e volta a mostrar todas. O novo filtro vai depois que o
    // Tabulator termina a filtragem em curso (chamado de dentro dela, era ignorado e a tabela ficava com 0 obras).
    if (soMarcadas && !n) { soMarcadas = false; setTimeout(aplicarFiltros, 0); return; }
    $('obrSelN').textContent = n;
    $('obrSelecao').classList.toggle('tem-selecao', n > 0);
    $('obrSelecao').classList.toggle('ativo', soMarcadas);
    $('obrSelecao').setAttribute('aria-pressed', soMarcadas ? 'true' : 'false');
    $('obrEditarSel').disabled = !n;
    $('obrEditarSel').lastChild.textContent = n > 1 ? 'Editar atributos (' + n + ')' : 'Editar atributos';
    var cx = document.querySelector('#obrGrade .obr-marca-todas');
    if (!cx || !grade) return;
    var ativas = grade.getData('active'), m = ativas.filter(function(d) { return marcadas[d.uid]; }).length;
    cx.checked = ativas.length > 0 && m === ativas.length;
    cx.indeterminate = m > 0 && m < ativas.length;
  }
  function alternarSoMarcadas() {
    if (!soMarcadas && !uidsMarcados().length) { toast('Marque as obras na primeira coluna da tabela (Shift+clique marca um intervalo).', true); return; }
    soMarcadas = !soMarcadas;
    aplicarFiltros();
  }

  // Caderno de um recorte da tabela (filtradas ou selecionadas): os códigos vão pelo localStorage (a lista pode ser
  // longa demais para o endereço); obras_caderno.html?recorte=1 lê e gera só essas, numeradas 1, 2, 3...
  var CHAVE_RECORTE_CADERNO = 'siplaweb.caderno.recorte';
  function abrirCadernoRecorte(registros, rotulo) {
    if (!Acesso.podeExportar(ORIGEM)) { toast('O caderno (PDF) não está liberado para o seu perfil nesta origem.', true); return; }
    var codigos = registros.map(function(r) { return r && r.codigo; }).filter(Boolean);
    if (!codigos.length) { toast('Nenhuma obra com código para o caderno.', true); return; }
    try { localStorage.setItem(CHAVE_RECORTE_CADERNO, JSON.stringify({ origem: ORIGEM, codigos: codigos, rotulo: rotulo, em: Date.now() })); }
    catch (e) { toast('Não foi possível preparar o caderno: ' + e.message, true); return; }
    window.open('obras_caderno.html?modo=completo&origens=' + encodeURIComponent(ORIGEM) + '&recorte=1', '_blank');
  }

  // ---------- Filtrar o mapa pela tabela ----------
  // Ligado: o mapa mostra só as obras que estão na tabela (busca e filtros das colunas); as outras origens ligadas
  // também saem enquanto o filtro estiver ligado (18/11/2026).
  // Continua valendo com a tabela fechada (o botão "Abrir tabela de obras" avisa); desliga no próprio botão.
  function agendarRecorteMapa(enquadrar) {
    clearTimeout(tempoRecorte);
    tempoRecorte = setTimeout(function() { aplicarRecorteMapa(enquadrar); }, 350);
  }
  // Valores marcados no filtro da coluna Município (sem "(Vazias)"); [] = sem filtro nessa coluna.
  function municipiosDoFiltro() {
    if (!grade) return [];
    var f = grade.getHeaderFilters().filter(function(h) { return h.field === 'municipio'; })[0];
    return f && Array.isArray(f.value) ? f.value.filter(function(v) { return v !== FiltroCabecalho.VAZIO; }) : [];
  }
  function aplicarRecorteMapa(enquadrar) {
    var r = null, chave = '', muns = [];
    if (filtrarMapa && grade) {
      var codigos = {};
      dadosSemLegenda().forEach(function(d) { if (d.codigo) codigos[d.codigo] = true; });
      r = { origem: ORIGEM, codigos: codigos };
      muns = municipiosDoFiltro();
      chave = ORIGEM + '|' + Object.keys(codigos).sort().join(',') + '|' + muns.slice().sort().join(';');
    }
    // Municípios do filtro ficam claros e os outros escurecem (só com "Filtrar o mapa" ligado).
    if (typeof destacarMunicipiosTabela === 'function') destacarMunicipiosTabela(muns.length ? muns : null);
    $('obrFiltrarMapa').classList.toggle('ativo', filtrarMapa);
    $('obrFiltrarMapa').setAttribute('aria-pressed', filtrarMapa ? 'true' : 'false');
    $('obrAbrirTabela').classList.toggle('mapa-filtrado', !!r);
    if (chave === recorteAplicado) { if (enquadrar && r) enquadrarRecorte(); return Promise.resolve(); }
    recorteAplicado = chave;
    DadosBanco.definirRecorte(r);
    var redesenhar = typeof recarregarObrasDoMapa === 'function' ? recarregarObrasDoMapa(false) : Promise.resolve();
    return redesenhar.then(function() { desenharHalo(); if (r && enquadrar !== false) enquadrarRecorte(); });
  }
  // Aproxima o mapa das obras filtradas (respeita o "Zoom automático" do mapa e o lado ocupado pela tabela).
  function enquadrarRecorte() {
    var auto = document.getElementById('autoZoomToggle');
    if ((auto && !auto.checked) || !grade || modo === 'cheia') return;
    var feicoes = [];
    grade.getData('active').forEach(function(d) { var r = ObrasStore.obter(d.uid); if (r) feicoes = feicoes.concat(feicoesDaObra(r)); });
    // Com filtro na coluna Município, o zoom enquadra os municípios escolhidos inteiros (e as obras).
    var bMun = typeof destacarMunicipiosTabela === 'function' && municipiosDoFiltro().length ? destacarMunicipiosTabela(municipiosDoFiltro()) : null;
    if (!feicoes.length && !bMun) return;
    var b = feicoes.length ? L.geoJSON({ type: 'FeatureCollection', features: feicoes }).getBounds() : L.latLngBounds(bMun.getSouthWest(), bMun.getNorthEast());
    if (bMun) b.extend(bMun);
    var mg = margensVisiveis();
    if (b.isValid()) map.fitBounds(b, { paddingTopLeft: [mg[0] + 40, 40], paddingBottomRight: [mg[1] + 40, 40], maxZoom: 13 });
  }
  function alternarFiltroMapa() {
    filtrarMapa = !filtrarMapa;
    toast(filtrarMapa ? 'Mapa filtrado pela tabela: ' + (grade ? grade.getDataCount('active') : 0) + ' obra(s) de ' + ORIGEM + ' (só elas no mapa).' : 'Mapa sem o filtro da tabela.');
    aplicarRecorteMapa(true);
  }

  function atualizarContador(n) { $('obrContador').textContent = n + ' de ' + ObrasStore.lista().length + ' obras'; }

  function atualizarPendentes() {
    var n = ObrasStore.totalPendentes();
    $('obrPendentes').hidden = !n;
    $('obrPendentes').textContent = n + (n === 1 ? ' alteração pendente' : ' alterações pendentes');
    $('obrDescartar').hidden = !n;
    $('obrRevisar').disabled = !n;
    $('obrRevisar').lastChild.textContent = propostasPendentes().todas ? 'Revisar e enviar' : 'Revisar e salvar';
    if (grade) { try { grade.recalc(); } catch (e) { /* tabela ainda montando */ } } // linha de totais com o valor pendente
  }

  // Quantas obras pendentes viram proposta. Nas tabelas FUNDEINFRA/TARE depende da origem de cada obra (a pessoa pode
  // gravar direto na DOR e só propor na DPJ); nas demais, vale o modo da tabela.
  function propostasPendentes() {
    var itens = ObrasStore.resumoPendentes();
    var n = ObrasStore.ehFiltro() ? itens.filter(function(it) { return ObrasStore.propoeObra(ObrasStore.obter(it.uid)); }).length
      : ObrasStore.modoProposta() ? itens.length : 0;
    return { n: n, total: itens.length, todas: itens.length > 0 && n === itens.length, alguma: n > 0 };
  }

  // ---------- Revisar e salvar ----------
  function abrirRevisao() {
    var itens = ObrasStore.resumoPendentes();
    if (!itens.length) return;
    var erros = 0, mudaSituacao = false;
    var html = itens.map(function(it) {
      if (it.mudaSituacao) mudaSituacao = true;
      return '<div class="rev-obra"><div class="rev-cab"><b>' + esc(it.codigo) + '</b> ' + esc(String(it.descricao || '').slice(0, 90)) + '</div>' +
        it.campos.map(function(c) {
          if (c.erro) erros++;
          var t = textoMudanca(c.campo, c.antes, c.depois);
          return '<div class="rev-campo' + (c.erro ? ' rev-erro' : '') + '"><span class="rev-rotulo">' + esc(t.titulo) + '</span>' +
            '<span class="de">' + esc(t.antes || '(vazio)') + '</span><span class="rev-seta">→</span>' +
            '<span class="para">' + esc(t.depois || '(vazio)') + '</span>' +
            (c.erro ? '<span class="rev-msg">' + esc(c.erro) + '</span>' : '') + '</div>';
        }).join('') + '</div>';
    }).join('');
    if (mudaSituacao) {
      html = '<div class="rev-data campo"><label for="obrDataFato">Data do fato (vai para a linha do tempo das obras que mudaram etapa ou status)</label>' +
        '<input type="date" id="obrDataFato" value="' + hojeIso() + '" max="' + hojeIso() + '"></div>' + html;
    }
    $('obrRevisaoCorpo').innerHTML = '<p class="rev-resumo">' + itens.length + (itens.length === 1 ? ' obra' : ' obras') + ' · ' +
      ObrasStore.totalPendentes() + ' campo(s) alterado(s)</p>' + html;
    var pp = propostasPendentes(), proposta = pp.todas, misto = pp.alguma && !pp.todas;
    $('obrRevisaoTitulo').textContent = proposta ? 'Conferir antes de enviar para aprovação' : 'Conferir antes de salvar';
    $('obrConfirmar').lastChild.textContent = proposta ? 'Enviar para aprovação' : misto ? 'Salvar e enviar' : 'Confirmar e salvar';
    $('obrRevisaoAviso').textContent = erros ? 'Corrija ' + erros + ' valor(es) em vermelho antes de ' + (proposta ? 'enviar.' : 'salvar.')
      : proposta ? 'As mudanças só valem depois de aprovadas.'
      : misto ? pp.n + ' obra(s) vão para aprovação (origem em que você só propõe); as outras são gravadas.' : '';
    $('obrConfirmar').disabled = erros > 0;
    $('obrDlgRevisao').showModal();
  }

  function confirmarSalvar() {
    var dataFato = $('obrDataFato') ? $('obrDataFato').value : null;
    if ($('obrDataFato') && (!dataFato || dataFato > hojeIso())) { $('obrRevisaoAviso').textContent = 'Informe uma data do fato válida (não pode ser futura).'; return; }
    $('obrConfirmar').disabled = true;
    $('obrRevisaoAviso').textContent = 'Salvando…';
    situacaoDados('salvando');
    ObrasStore.salvar(dataFato).then(function(res) {
      situacaoDados('ok');
      $('obrDlgRevisao').close();
      if (res.propostas.length) toast(res.propostas.length + (res.propostas.length === 1 ? ' proposta enviada' : ' propostas enviadas') + ' para aprovação');
      if (res.gravadas.length) toast(res.gravadas.length + (res.gravadas.length === 1 ? ' obra salva' : ' obras salvas') + ' no banco');
      if (res.propostas.length) atualizarAprovacoes();
      res.recusadas.forEach(function(r) { toast(r.codigo + ': ' + r.motivo, true); });
      // Salvou: encerra o "Selecionar no mapa"/"Marcar no mapa" da aba Traçado. Ligado, ele toma todo clique no mapa
      // e nenhum popup abria depois da edição (26/11/2026).
      if (ObrasTracado.ativo()) ObrasTracado.encerrar();
      recarregarGrade();
      if (fichaUid || fichaMulti) renderFicha();
      return res.gravadas.length ? recarregarMapa() : null;
    }).catch(function(e) { situacaoDados('erro', e.message); toast('Falha ao salvar: ' + e.message, true); })
      .then(function() { $('obrConfirmar').disabled = false; atualizarPendentes(); });
  }

  function recarregarMapa() {
    return typeof recarregarObrasDoMapa === 'function' ? recarregarObrasDoMapa().then(desenharHalo) : Promise.resolve();
  }

  // ---------- Selecao, mapa ----------
  function selecionar(uid) {
    selecionadoUid = uid;
    desenharHalo();
    if (fichaUid && fichaUid !== uid) abrirFicha(uid);
    if (modo === 'dividida') centralizar(fichaUid ? 250 : 0);
  }

  // Feicoes da obra: o ponto/traçado desenhado e as feicoes das camadas de base vinculadas.
  function feicoesDaObra(r) {
    var feicoes = [];
    var geom = ObrasStore.valorAtual(r.uid, 'geom');
    if (geom) feicoes.push({ type: 'Feature', properties: {}, geometry: geom });
    // Linha com desenho próprio: é ele o traçado (os vínculos SRE ficam só como referência).
    if (geom && r.tipo === 'Linha') return feicoes;
    var indices = typeof indicesBaseObrasMapa === 'function' ? indicesBaseObrasMapa() : null;
    (ObrasStore.valorAtual(r.uid, 'vinculos') || []).forEach(function(v) {
      var p = v.indexOf(':'), base = v.slice(0, p), geocod = v.slice(p + 1);
      var f = indices && indices[base] && indices[base][geocod];
      if (f && f.geometry) feicoes.push({ type: 'Feature', properties: {}, geometry: f.geometry });
    });
    return feicoes;
  }

  function limparHalo() { if (halo) { map.removeLayer(halo); halo = null; } }
  function desenharHalo() {
    limparHalo();
    var r = selecionadoUid && ObrasStore.obter(selecionadoUid);
    if (!r || modo === 'fechado') return;
    var feicoes = feicoesDaObra(r);
    if (!feicoes.length) return;
    halo = L.geoJSON({ type: 'FeatureCollection', features: feicoes }, {
      pane: 'obrasHaloPane', interactive: false,
      style: function(f) { return /Polygon/.test(f.geometry.type) ? { color: '#facc15', weight: 4, fillColor: '#facc15', fillOpacity: 0.25 } : { color: '#facc15', weight: 16, opacity: 0.6 }; },
      pointToLayer: function(f, ll) { return L.circleMarker(ll, { pane: 'obrasHaloPane', radius: 16, color: '#facc15', weight: 5, fillColor: '#fef9c3', fillOpacity: 0.5 }); }
    }).addTo(map);
  }

  function margensVisiveis() {
    var m = map.getContainer().getBoundingClientRect();
    var esquerda = modo === 'dividida' ? Math.max(0, $('obrTabela').getBoundingClientRect().right - m.left) : 0;
    var g = $('obrFicha');
    var direita = g.classList.contains('aberta') ? Math.max(0, m.right - (window.innerWidth - g.offsetWidth)) : 0;
    return [esquerda, direita];
  }
  var tempoCentralizar = null;
  function centralizar(atraso) {
    clearTimeout(tempoCentralizar);
    tempoCentralizar = setTimeout(function() {
      if (!halo || modo === 'cheia') return;
      map.invalidateSize();
      var b = halo.getBounds(), mg = margensVisiveis();
      if (b.isValid()) map.fitBounds(b, { paddingTopLeft: [mg[0] + 50, 50], paddingBottomRight: [mg[1] + 50, 50], maxZoom: 14 });
    }, atraso || 0);
  }

  function verNoMapa(uid) {
    var r = ObrasStore.obter(uid);
    if (!r || !temTracado(r)) { toast('Obra ' + (r ? r.codigo : '') + ' ainda não tem traçado'); return; }
    selecionadoUid = uid;
    var mudou = modo !== 'dividida';
    (mudou ? definirModo('dividida') : Promise.resolve()).then(function() {
      if (grade) grade.selectRow(uid);
      desenharHalo();
      centralizar(mudou ? 420 : 0);
    });
  }

  // ---------- Ficha ----------
  function abrirFicha(uid) {
    if (!ObrasStore.obter(uid)) return;
    if (uid !== fichaUid) ObrasTracado.encerrar();
    fichaMulti = null;
    $('obrFicha').classList.remove('multi');
    fichaUid = uid;
    selecionadoUid = uid;
    posicionar();
    if (grade) { grade.deselectRow(); grade.selectRow(uid); }
    desenharHalo();
    renderFicha();
    $('obrFicha').classList.add('aberta');
    $('obrFicha').setAttribute('aria-hidden', 'false');
  }
  function fecharFicha() {
    ObrasTracado.encerrar();
    fichaUid = null;
    fichaMulti = null;
    $('obrFicha').classList.remove('multi');
    $('obrFicha').classList.remove('aberta');
    $('obrFicha').setAttribute('aria-hidden', 'true');
  }

  // Ficha das selecionadas (26/11/2026): os mesmos campos da aba Dados; onde as obras têm valores diferentes aparece
  // "vários". Mudar um campo põe o valor novo em todas (fica pendente, como na ficha de uma obra, até "Revisar e salvar").
  function abrirFichaMulti() {
    ObrasTracado.encerrar();
    fichaUid = null;
    fichaMulti = uidsMarcados();
    if (!fichaMulti.length) { fecharFicha(); return; }
    posicionar();
    renderFicha();
    $('obrFicha').classList.add('aberta', 'multi');
    $('obrFicha').setAttribute('aria-hidden', 'false');
  }
  function renderFichaMulti() {
    var regs = fichaMulti.map(function(u) { return ObrasStore.obter(u); }).filter(Boolean);
    if (!regs.length) { fecharFicha(); return; }
    var edita = regs.every(function(r) { return ObrasStore.podeAlterarObra(r.uid); });
    var semPermissao = ObrasStore.podeAlterar() && !edita;   // filtro: há obras de uma origem em que a pessoa só consulta
    $('obrFichaSup').textContent = regs.length + ' obras selecionadas · ' + rotuloOrigem(ORIGEM);
    $('obrFichaTitulo').textContent = 'Editar atributos';
    var grupos = GRUPOS_FICHA_OBRA.slice(), camposFicha = camposTabela();
    camposFicha.forEach(function(c) { if (grupos.indexOf(c.grupo) === -1) grupos.push(c.grupo); });
    $('obrFichaCorpo').innerHTML = '<div class="obr-multi-nota">' + (edita
      ? 'O que você mudar aqui vale para as <b>' + regs.length + ' obras</b>. <b>vários</b> = as obras têm valores diferentes nesse campo (deixe como está para não mexer). As mudanças ficam pendentes até ' + (ObrasStore.modoProposta() ? '"Revisar e enviar" (uma proposta por obra).' : '"Revisar e salvar".')
      : 'Consulta das ' + regs.length + ' obras selecionadas; <b>vários</b> = valores diferentes.' +
        (semPermissao ? ' Para editar, marque só obras das origens em que você edita.' : '')) + '</div>' +
      grupos.map(function(g) {
        var campos = camposFicha.filter(function(c) { return c.grupo === g && c.campo !== 'grupo_codigo'; });
        return campos.length ? '<div class="form-grupo"><h4>' + g + '</h4><div class="form-grade">' + campos.map(function(c) { return campoFichaMulti(c, regs, edita); }).join('') + '</div></div>' : '';
      }).join('');
  }
  function campoFichaMulti(c, regs, edita) {
    var valores = regs.map(function(r) { var v = ObrasStore.valorAtual(r.uid, c.campo); return v == null ? '' : v; });
    var iguais = valores.every(function(v) { return JSON.stringify(v) === JSON.stringify(valores[0]); });
    var v = iguais ? valores[0] : '';
    var largo = c.tipo === 'longo' ? ' largo' : '';
    var editado = regs.some(function(r) { return ObrasStore.pendente(r.uid, c.campo); }) ? ' editado' : '';
    var bloqueio = edita && !c.somenteLeitura ? '' : ' disabled';
    var ph = iguais ? '' : ' placeholder="vários"';
    var entrada;
    if (c.tipo === 'lista') {
      var opcoes = (ObrasStore.listas()[c.campo] || []).slice();
      if (v && opcoes.indexOf(v) === -1) opcoes.push(v);
      entrada = '<select data-campo="' + c.campo + '"' + bloqueio + '>' + (iguais ? '<option value=""></option>' : '<option value="__varios__" selected>vários</option><option value="">(vazio em todas)</option>') +
        opcoes.map(function(o) { return '<option' + (iguais && o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
    } else if (c.tipo === 'longo') {
      entrada = '<textarea data-campo="' + c.campo + '" rows="3"' + ph + bloqueio + '>' + esc(v) + '</textarea>';
    } else {
      var tipoHtml = c.tipo === 'numero' ? ' type="number" step="any" min="0"' : c.tipo === 'data' ? ' type="date"' + (c.futuro ? '' : ' max="' + hojeIso() + '"') : '';
      entrada = '<input data-campo="' + c.campo + '"' + tipoHtml + ph + bloqueio + ' value="' + esc(v) + '">';
    }
    return '<div class="campo' + largo + editado + (iguais ? '' : ' varios') + '" data-wrap="' + c.campo + '"><label><span class="marcador"></span>' + c.titulo +
      (iguais ? '' : ' <em class="obr-varios">vários</em>') + '</label>' + entrada + '</div>';
  }

  function renderFicha() {
    if (fichaMulti) return renderFichaMulti();
    var r = ObrasStore.obter(fichaUid);
    if (!r) { fecharFicha(); return; }
    var etapa = ObrasStore.valorAtual(r.uid, 'etapa');
    $('obrFichaSup').innerHTML = esc(r.codigo) + ' · ' + esc(r.origem) + ' · ' + esc(r.tipo) +
      (etapa ? ' <span class="badge" style="--c:' + (CORES_ETAPA_OBRA[etapa] || '#64748b') + '">' + esc(etapa) + '</span>' : '');
    $('obrFichaTitulo').textContent = ObrasStore.valorAtual(r.uid, 'intervencao') || ObrasStore.valorAtual(r.uid, 'descricao') || r.codigo;
    $('obrVerMapa').disabled = !temTracado(r);
    $('obrPrancha').disabled = !temTracado(r) || !r.codigo;
    document.querySelectorAll('#obrFicha .gaveta-abas button').forEach(function(b) { b.classList.toggle('ativo', b.dataset.aba === abaFicha); });
    if (abaFicha !== 'tracado') ObrasTracado.encerrar();
    if (abaFicha === 'tracado') return ObrasTracado.render($('obrFichaCorpo'), r, apiTracado);
    if (abaFicha === 'tempo') return renderLinhaTempo(r);
    if (abaFicha === 'historico') return renderHistorico(r);
    var grupos = GRUPOS_FICHA_OBRA.slice();
    var camposFicha = camposTabela();
    camposFicha.forEach(function(c) { if (grupos.indexOf(c.grupo) === -1) grupos.push(c.grupo); });
    var autor = ObrasStore.nomeUsuario(r.atualizado_por);
    $('obrFichaCorpo').innerHTML = avisoProposta(r) + '<div class="carimbo">Última alteração: ' + fmtDataHora(r.atualizado_em) + (autor ? ' · ' + esc(autor) : '') +
      (r.grupo_codigo ? ' · Grupo ' + esc(r.grupo_codigo) : '') + '</div>' +
      grupos.map(function(g) {
        return '<div class="form-grupo"><h4>' + g + '</h4><div class="form-grade">' +
          camposFicha.filter(function(c) { return c.grupo === g && c.campo !== 'grupo_codigo'; }).map(function(c) { return campoFicha(c, r); }).join('') + '</div></div>';
      }).join('');
  }

  function avisoProposta(r) {
    return TIPOS_PENDENTES.map(function(tipo) {
      var p = ObrasStore.propostaPendente(r.uid, [tipo]);
      if (!p) return '';
      var oque = tipo === 'exclusao' ? 'de excluir a obra' : tipo === 'origem' ? 'de tramitar para ' + esc(p.mudancas.nova_origem)
        : '(' + Object.keys(p.mudancas).map(function(c) { return textoMudanca(c).titulo; }).join(', ') + ')';
      return '<div class="obr-aviso-proposta">◷ Proposta ' + (tipo === 'edicao' ? '' : oque + ' ') + 'de <b>' + esc(ObrasStore.nomeUsuario(p.criado_por) || '—') +
        '</b> em ' + fmtDataHora(p.criado_em) + ' aguardando aprovação' + (tipo === 'edicao' ? ' ' + oque : '') + '.' +
        ' <button type="button" class="link" data-abrir-aprovacoes>Ver</button></div>';
    }).join('');
  }

  function campoFicha(c, r) {
    var v = ObrasStore.valorAtual(r.uid, c.campo);
    v = v == null ? '' : v;
    var largo = c.tipo === 'longo' ? ' largo' : '';
    var editado = ObrasStore.pendente(r.uid, c.campo) ? ' editado' : '';
    var bloqueio = ObrasStore.podeAlterarObra(r.uid) && !c.somenteLeitura ? '' : ' disabled';
    var entrada;
    if (c.tipo === 'lista') {
      var opcoes = ObrasStore.listas()[c.campo] || [];
      if (v && opcoes.indexOf(v) === -1) opcoes = opcoes.concat([v]);
      entrada = '<select data-campo="' + c.campo + '"' + bloqueio + '><option value=""></option>' +
        opcoes.map(function(o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
    } else if (c.tipo === 'longo') {
      entrada = '<textarea data-campo="' + c.campo + '" rows="3"' + bloqueio + '>' + esc(v) + '</textarea>';
    } else {
      var tipoHtml = c.tipo === 'numero' ? ' type="number" step="any" min="0"' : c.tipo === 'data' ? ' type="date"' + (c.futuro ? '' : ' max="' + hojeIso() + '"') : '';
      entrada = '<input data-campo="' + c.campo + '"' + tipoHtml + bloqueio + ' value="' + esc(v) + '">';
    }
    return '<div class="campo' + largo + editado + '" data-wrap="' + c.campo + '"><label><span class="marcador"></span>' + c.titulo + '</label>' + entrada + '</div>';
  }

  function aoEditarFicha(e) {
    var t = e.target;
    if (fichaMulti && t.dataset.campo && fichaMulti.every(ObrasStore.podeAlterarObra)) {
      var cm = campo(t.dataset.campo), vm = t.value.trim();
      if (vm === '__varios__') return;
      if (cm.tipo === 'numero') vm = vm === '' ? null : Number(vm);
      fichaMulti.forEach(function(u) { ObrasStore.definirPendente(u, cm.campo, vm); atualizarLinha(u); });
      renderFichaMulti();
      return;
    }
    if (!fichaUid || !t.dataset.campo || !ObrasStore.podeAlterarObra(fichaUid)) return;
    var c = campo(t.dataset.campo);
    var v = t.value.trim();
    if (c.tipo === 'numero') v = v === '' ? null : Number(v);
    ObrasStore.definirPendente(fichaUid, c.campo, v);
    t.closest('.campo').classList.toggle('editado', ObrasStore.pendente(fichaUid, c.campo));
    atualizarLinha(fichaUid);
  }

  // O que a aba Traçado (js/obras/tracado.js) usa do painel.
  var apiTracado = {
    toast: toast,
    margens: function() { return margensVisiveis(); },
    // Selecionando no mapa: a tabela encolhe ao mínimo para sobrar mapa entre ela e a ficha; volta ao terminar.
    mostrarMapa: function() {
      return (modo === 'dividida' ? Promise.resolve() : definirModo('dividida')).then(function() {
        if (!ObrasTracado.ativo()) return;
        aplicarLargura(LARGURA_MIN);
        return new Promise(function(resolve) { setTimeout(function() { grade.redraw(); map.invalidateSize(); resolve(); }, 380); });
      });
    },
    aoEncerrar: function() {
      if (modo !== 'dividida') return;
      aplicarLargura(larguraSalva());
      setTimeout(function() { grade.redraw(); map.invalidateSize(); }, 380);
    },
    aoMudar: function() {
      if (!fichaUid) return;
      atualizarLinha(fichaUid);
      desenharHalo();
      $('obrVerMapa').disabled = !temTracado(ObrasStore.obter(fichaUid));
      $('obrPrancha').disabled = $('obrVerMapa').disabled || !ObrasStore.obter(fichaUid).codigo;
    }
  };

  function renderLinhaTempo(r) {
    var corpo = $('obrFichaCorpo');
    var html = '';
    var propondo = ObrasStore.modoProposta();
    if (ObrasStore.podeAlterar() && !ObrasStore.ehFiltro() && !ObrasStore.ehExtra(r.uid)) {   // notas e tramitação: só na tabela da origem (obra da DPJ na DPL: na DPJ)
      html += '<form class="form-tramite" id="obrFormNota"><h4>Registrar nota</h4><div class="form-grade">' +
        '<div class="campo"><label>Data</label><input type="date" name="data" required value="' + hojeIso() + '" max="' + hojeIso() + '"></div>' +
        '<div class="campo"><label>SEI (opcional)</label><input name="sei"></div>' +
        '<div class="campo largo"><label>Descrição</label><textarea name="descricao" rows="2" required></textarea></div></div>' +
        '<div class="form-tramite-acoes"><span class="dica-tramite">A nota entra na linha do tempo; os dados da obra não mudam.</span>' +
        '<button class="btn btn-primario" type="submit"><svg><use href="#o-check"/></svg>Registrar</button></div></form>' +
        '<form class="form-tramite" id="obrFormOrigem"><h4>' + (ObrasStore.ehGrupo() ? 'Mudar de eixo (programa)' : 'Tramitar para outra origem') + '</h4><div class="form-grade">' +
        '<div class="campo"><label>' + (ObrasStore.ehGrupo() ? 'Novo eixo' : 'Nova origem') + '</label><select name="origem" required id="obrSelOrigem"><option value="">Carregando…</option></select></div>' +
        '<div class="campo"><label>Data</label><input type="date" name="data" required value="' + hojeIso() + '" max="' + hojeIso() + '"></div>' +
        '<div class="campo largo"><label>Motivo</label><textarea name="descricao" rows="2" required></textarea></div></div>' +
        '<div class="form-tramite-acoes"><span class="dica-tramite">' + (propondo
          ? 'Vai para aprovação; quando aprovada, a obra vai para a origem escolhida (o código ' + esc(r.codigo) + ' não muda).'
          : ObrasStore.ehGrupo() ? 'O código ' + esc(r.codigo) + ' não muda; a obra passa para o programa do eixo escolhido e continua nesta tabela.'
          : 'O código ' + esc(r.codigo) + ' não muda; a obra sai desta tabela e vai para a origem escolhida.') + '</span>' +
        '<button class="btn" type="submit">' + (propondo ? 'Enviar para aprovação' : 'Tramitar') + '</button></div></form>';
    }
    html += '<div class="linha-tempo" id="obrLinhaTempo"><div class="vazio">Carregando…</div></div>';
    corpo.innerHTML = html;
    if ($('obrSelOrigem')) {
      ObrasStore.origensDisponiveis().then(function(lista) {
        var G = Acesso.gruposOrigens[ORIGEM];
        if (G) lista = lista.filter(function(o) { return G.origens.indexOf(o.codigo) !== -1; })   // grupo: só os eixos dele
          .sort(function(a, b) { return G.eixos[a.codigo] - G.eixos[b.codigo]; });
        $('obrSelOrigem').innerHTML = '<option value=""></option>' + lista.filter(function(o) { return o.codigo !== (r.origem || ORIGEM); })
          .map(function(o) { return '<option value="' + esc(o.codigo) + '">' + (G ? 'Eixo ' + G.eixos[o.codigo] + ' – ' : '') + esc(o.codigo) + (o.nome !== o.codigo ? ' — ' + esc(o.nome) : '') + '</option>'; }).join('');
      });
      $('obrFormNota').addEventListener('submit', function(e) {
        e.preventDefault();
        var d = Object.fromEntries(new FormData(this));
        ObrasStore.anotar(r.uid, d.data, d.descricao.trim(), d.sei.trim()).then(function() { toast('Nota registrada'); renderFicha(); })
          .catch(function(err) { toast(err.message, true); });
      });
      $('obrFormOrigem').addEventListener('submit', function(e) {
        e.preventDefault();
        var d = Object.fromEntries(new FormData(this));
        if (!confirm((propondo ? 'Propor tramitar ' : 'Tramitar ') + r.codigo + ' de ' + (r.origem || ORIGEM) + ' para ' + d.origem + '?')) return;
        ObrasStore.tramitarOrigem([r.uid], d.origem, d.data, d.descricao.trim()).then(function(res) {
          if (res && res.proposta) { toast('Tramitação de ' + r.codigo + ' para ' + d.origem + ' enviada para aprovação'); atualizarAprovacoes(); renderFicha(); return; }
          toast(r.codigo + ' tramitada para ' + d.origem);
          if (ObrasStore.ehGrupo() && ObrasStore.obter(r.uid)) { atualizarLinha(r.uid); renderFicha(); return recarregarMapa(); }
          fecharFicha(); limparHalo(); recarregarGrade(); return recarregarMapa();
        }).catch(function(err) { toast(err.message, true); });
      });
    }
    ObrasStore.tramitacoes(r.uid).then(function(itens) {
      if (fichaUid !== r.uid || abaFicha !== 'tempo') return;
      $('obrLinhaTempo').innerHTML = itens.length ? itens.map(function(t) {
        var titulo = EVENTOS[t.evento] || t.evento;
        var detalhe = t.evento === 'origem' ? esc(t.origem_anterior) + ' → ' + esc(t.origem)
          : [t.etapa ? '<span class="badge" style="--c:' + (CORES_ETAPA_OBRA[t.etapa] || '#64748b') + '">' + esc(t.etapa) + '</span>' : '', esc(t.status || '')].join(' ');
        return '<div class="tramite"><div class="tramite-data">' + fmtData(t.data_fato) + '</div><div class="tramite-corpo">' +
          '<b>' + esc(titulo) + '</b><div>' + detalhe + '</div>' +
          (t.descricao ? '<div class="tramite-desc">' + esc(t.descricao) + '</div>' : '') +
          (t.sei ? '<div class="tramite-sei">SEI ' + esc(t.sei) + '</div>' : '') +
          '<div class="tramite-autor">Lançado em ' + fmtDataHora(t.criado_em) + (ObrasStore.nomeUsuario(t.criado_por) ? ' por ' + esc(ObrasStore.nomeUsuario(t.criado_por)) : '') + '</div>' +
          '</div></div>';
      }).join('') : '<div class="vazio">Nenhum registro na linha do tempo.</div>';
    }).catch(function(e) { $('obrLinhaTempo').innerHTML = '<div class="vazio">Erro: ' + esc(e.message) + '</div>'; });
  }

  function renderHistorico(r) {
    var corpo = $('obrFichaCorpo');
    corpo.innerHTML = '<div class="vazio">Carregando histórico…</div>';
    ObrasStore.historico(r.uid).then(function(itens) {
      if (fichaUid !== r.uid || abaFicha !== 'historico') return;
      if (!itens.length) { corpo.innerHTML = '<div class="vazio">Nenhuma alteração registrada.</div>'; return; }
      var admin = !!(Acesso.perfil() && Acesso.perfil().admin);
      corpo.innerHTML = itens.map(function(h, i) {
        var detalhe = h.acao === 'editado' || h.acao === 'tracado' ? (h.campos || []).filter(function(c) { return campo(c) || CAMPOS_TRACADO[c]; }).map(function(c) {
          var t = textoMudanca(c, h.antes && h.antes[c], h.depois && h.depois[c]);
          return '<div class="mudanca"><b>' + esc(t.titulo) + '</b><div class="de">' + esc(t.antes || '(vazio)') + '</div>' +
            '<div class="para">' + esc(t.depois || '(vazio)') + '</div></div>';
        }).join('') : '';
        var restaurar = admin && i > 0 && h.depois && h.acao !== 'excluido'
          ? ' · <button type="button" class="link" data-restaurar="' + h.hid + '">voltar a esta versão</button>' : '';
        return '<div class="historico-item"><div class="quando">' + fmtDataHora(h.quando) + ' · <b>' + esc(h.usuario_nome || '—') + '</b> · ' +
          esc(ACOES[h.acao] || h.acao) + (h.proposto_por_nome ? ' · proposta de <b>' + esc(h.proposto_por_nome) + '</b>' : '') + restaurar + '</div>' + detalhe + '</div>';
      }).join('');
    }).catch(function(e) { corpo.innerHTML = '<div class="vazio">Erro: ' + esc(e.message) + '</div>'; });
  }

  // ---------- Nova obra ----------
  function abrirNova() {
    var l = ObrasStore.listas();
    function opcoes(lista) { return '<option value=""></option>' + (lista || []).map(function(v) { return '<option>' + esc(v) + '</option>'; }).join(''); }
    // Grupo (PGE): o EIXO escolhido define a origem da obra; nas origens da planilha, o CÓDIGO dela vem junto.
    var G = Acesso.gruposOrigens[ORIGEM];
    var eixo = G ? '<div class="campo"><label>EIXO</label><select name="eixo" required><option value=""></option>' +
      G.origens.map(function(o) { return '<option value="' + o + '">' + G.eixos[o] + ' – ' + esc(((window.DESCRICAO_ORIGENS || {})[o] || o).split(':')[0]) + '</option>'; }).join('') + '</select></div>' : '';
    var planilha = ehOrigemPlanilhaPge(ORIGEM);
    $('obrDlgNova').classList.toggle('obr-nova-estrutura', planilha);
    if (planilha) return abrirNovaEstrutura(l, G, opcoes);
    $('obrNovaCorpo').innerHTML = '<div class="form-grade">' + eixo +
      (planilha ? '<div class="campo"><label>CÓDIGO (planilha)</label><input name="codigo_pge" placeholder="ex.: 2.1.0.345"></div>' : '') +
      '<div class="campo"><label>Tipo de traçado</label><select name="tipo" required>' + (planilha ? '<option>Ponto</option><option>Linha</option>' : '<option>Linha</option><option>Ponto</option>') + '<option>Área</option></select></div>' +
      '<div class="campo"><label>Intervenção</label><select name="intervencao">' + opcoes(l.intervencao) + '</select></div>' +
      '<div class="campo largo"><label>Descrição</label><textarea name="descricao" rows="3" required></textarea></div>' +
      '<div class="campo"><label>Etapa</label><select name="etapa">' + opcoes(l.etapa) + '</select></div>' +
      '<div class="campo"><label>Status</label><select name="status">' + opcoes(l.status) + '</select></div>' +
      '<div class="campo"><label>Data de referência</label><input type="date" name="data_referencia" value="' + hojeIso() + '" max="' + hojeIso() + '" required></div>' +
      '<div class="campo"><label>SEI</label><input name="sei" placeholder="15 dígitos"></div>' +
      '</div><p class="nota">' + (ObrasStore.modoProposta()
        ? 'A obra entra como proposta: o código e o cadastro saem quando for aprovada. O traçado é proposto depois, na ficha.'
        : 'O código (OB' + String(new Date().getFullYear()).slice(2) + '-…) é gerado pelo banco. Depois de cadastrar, a ficha abre na aba Traçado.') + '</p>';
    $('obrNovaAviso').textContent = '';
    $('obrDlgNova').showModal();
  }
  // ---------- Nova estrutura (PGE, 15/12/2026) ----------
  // Tela pedida pelo PGE (Letícia Cravo, PDF "Campos PGE - SIPLAWEB", 15/12/2026): todos os campos da tabela no cadastro,
  // em 4 seções (Caracterização do objeto, Planejamento, Informações de projeto, Informações de obra), para a estrutura já
  // entrar completa. Calculados: ponto (latitude/longitude), regional e município pelo ponto (camadas do mapa), rodovia/SRE
  // pelo ponto a até 100 m (só vazios); no banco (gatilho pge_calculos, script 036): código PGE (eixo.0.subeixo.item),
  // área, custo estimado (projeto + obra), trecho inicial/final e superfície pelo SRE, intervenção pela estrutura prevista.
  var ESTRUTURAS_PGE = ['Ponte', 'Bueiro', 'Ponte/bueiro', 'Viaduto'];
  var INTERV_ESTRUTURA = { Bueiro: 'OAC', Ponte: 'OAE', Viaduto: 'OAE', 'Ponte/bueiro': 'OAE / OAC' };
  var SUBEIXOS_PGE = { PGE4: ['Plano de Obras GOINFRA', 'Substituição de Balsas', 'Passagens de Fauna'] };
  var NOMES_EIXOS_PGE = {
    PGE1: 'Manutenção de OAE em rodovias estaduais pavimentadas', GPP: 'GPP – Goiás de Ponta a Ponte',
    PGE3: 'Obras firmadas em parcerias com entes externos', PGE4: 'Novas obras estaduais',
    GME: 'GME – Goiás em Movimento Estruturas', GMK: 'GMK – Goiás em Movimento Kalungas'
  };
  var RECURSOS_PGE = ['Convênio', 'Doação', 'Federal', 'Fundeinfra', 'Tesouro'];
  var CAMPOS_PELO_PONTO = ['municipio', 'regional', 'rodovia', 'sre'];
  var CODIGO_PGE_AUTOMATICO = '(automático)';   // o banco troca pelo código (gatilho pge_calculos)
  var MOEDA_ESTRUTURA = ['valor_projeto', 'valor_contrato', 'custo_preliminar'];
  var NUMEROS_ESTRUTURA = ['extensao_m', 'altura_m', 'largura_m', 'avanco_fisico'];

  // "1.234.567,89" / "1234567.89" / "12,5" -> número (null se vazio; NaN se inválido)
  function numeroBr(t) {
    t = String(t == null ? '' : t).replace(/R\$|\s/g, '');
    if (t === '') return null;
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  }
  function moedaBr(n) { return n == null || isNaN(n) ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function abrirNovaEstrutura(l, G, opcoes) {
    var base = typeof window.listasBaseMapa === 'function' ? window.listasBaseMapa() : { rodovias: [], sre: [], municipios: [] };
    function lista(id, valores) { return '<datalist id="' + id + '">' + valores.map(function(v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>'; }
    function sel(nome, valores, extra) {
      return '<select name="' + nome + '"' + (extra || '') + '><option value=""></option>' + valores.map(function(v) {
        return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('') + '</select>';
    }
    function c(rotulo, html, classe) { return '<div class="campo' + (classe ? ' ' + classe : '') + '"><label>' + rotulo + '</label>' + html + '</div>'; }
    function obr(rotulo) { return rotulo + ' <small class="obr-obrig">obrigatório</small>'; }
    function txt(nome, extra) { return '<input name="' + nome + '"' + (extra || '') + '>'; }
    function num(nome, ph) { return '<input name="' + nome + '" inputmode="decimal" autocomplete="off"' + (ph ? ' placeholder="' + ph + '"' : '') + '>'; }
    function data(nome) { return '<input type="date" name="' + nome + '">'; }
    function secao(t) { return '<h4 class="obr-nova-secao">' + t + '</h4>'; }
    var origens = G ? G.origens : [ORIGEM];
    var eixo = c(obr('Eixo'), '<select name="eixo" required' + (G ? '' : ' disabled') + '>' + (G ? '<option value=""></option>' : '') + origens.map(function(o) {
      var n = G ? G.eixos[o] : (Acesso.gruposOrigens.PGE.eixos[o] || '');
      return '<option value="' + o + '">Eixo ' + n + ': ' + esc(NOMES_EIXOS_PGE[o] || o) + '</option>';
    }).join('') + '</select>', 'largo');
    $('obrNovaTitulo').textContent = $('obrNovaTitulo').textContent.replace(/^Nova obra/, 'Nova estrutura');
    var rodovias = ['VICINAL'].concat(base.rodovias.filter(function(r) { return r !== 'VICINAL'; }));
    var existentes = (l.estrutura_existente || []).length ? l.estrutura_existente
      : ['Ponte', 'Ponte de concreto', 'Ponte de madeira', 'Ponte mista', 'Viaduto', 'Bueiro', 'Passagem molhada', 'Não identificado'];
    var recursos = RECURSOS_PGE.filter(function(v) { return !(l.fonte || []).length || l.fonte.indexOf(v) >= 0; });
    $('obrNovaCorpo').innerHTML =
      secao('Caracterização do objeto') +
      '<div class="form-grade">' + eixo +
        c('Subeixo <small>só no Eixo 4</small>', '<select name="modalidade" id="obrNovaSubeixo"></select>') +
        c(obr('Estrutura existente'), sel('estrutura_existente', existentes, ' required')) +
        c(obr('Estrutura prevista'), sel('estrutura', ESTRUTURAS_PGE, ' required')) +
        c("Curso d'água", txt('curso_dagua')) +
        c('Descrição do objeto', '<textarea name="descricao" rows="2"></textarea>', 'largo') +
        c(obr('Latitude') + ' <small>5 casas</small>', num('latitude', 'ex.: -16,68123') .replace('>', ' required>')) +
        c(obr('Longitude') + ' <small>5 casas</small>', num('longitude', 'ex.: -49,25456').replace('>', ' required>')) +
        '<div class="campo largo obr-nova-local" id="obrNovaLocal"></div>' +
        c(obr('Rodovia'), '<input name="rodovia" list="obrNovaRodovias" autocomplete="off" required placeholder="GO-000 ou VICINAL">') +
        c('SRE', '<input name="sre" list="obrNovaSres" autocomplete="off">') +
        c(obr('Município'), '<input name="municipio" list="obrNovaMunicipios" autocomplete="off" required>') +
        c('Regional de manutenção <small>pela coordenada</small>', '<input name="regional" readonly tabindex="-1" placeholder="—">') +
        c('Extensão (m)', num('extensao_m')) + c('Altura (m)', num('altura_m')) +
        c('Largura (m)', num('largura_m')) +
        c('Área (m²) <small>extensão × largura</small>', '<input name="area_m2" readonly tabindex="-1" placeholder="—">') +
      '</div>' +
      secao('Planejamento') +
      '<div class="form-grade">' +
        c('Lote', txt('lote_projeto')) +
        c(obr('Fase'), sel('fase', l.fase || [], ' required')) +
        c('Observação da fase', txt('etapa_fase'), 'largo') +
        c('Custo estimado (R$) <small id="obrNovaCustoNota">projeto + obra</small>', num('custo_preliminar', '0,00')) +
        c('Recurso', sel('fonte', recursos)) +
      '</div>' +
      secao('Informações de projeto') +
      '<div class="form-grade">' +
        c('Data O.S. início', data('projeto_inicio')) + c('Data de término', data('projeto_termino')) +
        c('Valor do projeto (R$)', num('valor_projeto', '0,00')) + c('Nº processo SEI', txt('sei_projeto')) +
        c('Nº contrato', txt('contrato_projeto')) + c('Nº convênio', txt('convenio')) +
        c('Nº processo SEI (convênio)', txt('sei_convenio')) + c('Nº processo SEI (inclusão PGE)', txt('inclusao_pge')) +
      '</div>' +
      secao('Informações de obra') +
      '<div class="form-grade">' +
        c('Data O.S. início', data('obra_inicio')) + c('Data de término', data('obra_termino')) +
        c('Valor da obra (R$)', num('valor_contrato', '0,00')) + c('Nº processo SEI', txt('sei', ' placeholder="15 dígitos"')) +
        c('Nº contrato', txt('contrato')) + c('Nº SISLOG', txt('sislog')) +
        c('Avanço físico (%)', num('avanco_fisico', '0 a 100')) +
      '</div>' +
      '<input type="hidden" name="tipo" value="Ponto">' +
      lista('obrNovaRodovias', rodovias) + '<datalist id="obrNovaSres"></datalist>' + lista('obrNovaMunicipios', base.municipios) +
      '<p class="nota">' + (ObrasStore.modoProposta()
        ? 'A estrutura entra como proposta: o código SIPLAWEB e o código PGE saem quando for aprovada.'
        : 'O código SIPLAWEB (OB' + String(new Date().getFullYear()).slice(2) + '-…) e o código PGE (eixo.0.subeixo.item) são gerados ao cadastrar.') +
      ' Município, regional, rodovia e SRE se preenchem pelo ponto (rodovia e SRE só com o trecho a até 100 m); trecho inicial, trecho final' +
      ' e situação da superfície vêm do SRE; a intervenção (OAE/OAC) vem da estrutura prevista.</p>';

    var f = $('obrFormNova'), auto = {};
    function origemEscolhida() { return G ? f.elements.eixo.value : ORIGEM; }
    function atualizarSubeixo() {
      var o = origemEscolhida(), s = $('obrNovaSubeixo'), atual = s.value;
      var v = (SUBEIXOS_PGE[o] || []).filter(function(x) { return !(l.modalidade || []).length || l.modalidade.indexOf(x) >= 0; });
      s.innerHTML = v.length ? '<option value=""></option>' + v.map(function(x) { return '<option' + (x === atual ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('')
        : '<option value="">' + (o ? '(só no Eixo 4)' : '(escolha o eixo)') + '</option>';
      s.disabled = !v.length;
    }
    function atualizarSres() {
      var rod = f.elements.rodovia.value.trim().toUpperCase();
      $('obrNovaSres').innerHTML = base.sre.filter(function(x) { return !rod || rod === 'VICINAL' || String(x.rodovia).toUpperCase() === rod; })
        .map(function(x) { return '<option value="' + esc(x.sre) + '" label="' + esc(x.rodovia + ' · ' + x.trecho) + '">'; }).join('');
    }
    function pelasCoordenadas() {
      var lat = numeroBr(f.elements.latitude.value), lon = numeroBr(f.elements.longitude.value), info = $('obrNovaLocal');
      info.className = 'campo largo obr-nova-local';
      if (lat === null || lon === null) { info.textContent = ''; return; }
      var erro = isNaN(lat) || isNaN(lon) ? 'Latitude/longitude inválida' : validarPontoObra(lat, lon);
      if (erro) { info.textContent = erro; info.classList.add('erro'); return; }
      if (typeof window.localizarPontoMapa !== 'function') { info.textContent = ''; return; }
      var p = window.localizarPontoMapa(lat, lon);
      CAMPOS_PELO_PONTO.forEach(function(k) {
        var el = f.elements[k];
        if (k === 'regional') { el.value = p.regional ? ('0' + p.regional).slice(-2) : ''; return; }   // sempre pela coordenada
        if (p[k] && (el.value === '' || el.value === auto[k])) { el.value = p[k]; auto[k] = p[k]; }
      });
      atualizarSres();
      var partes = [p.municipio ? 'Município: ' + p.municipio : 'Fora dos municípios de Goiás', p.regional ? 'regional ' + ('0' + p.regional).slice(-2) : ''];
      if (p.sre) partes.push(p.rodovia + ' (' + p.sre + ') a ' + p.distanciaSre + ' m');
      else if (p.sreProxima) partes.push('trecho SRE mais próximo: ' + p.sreProxima.rodovia + ' a ' +
        (p.distanciaSre >= 1000 ? (p.distanciaSre / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' km' : p.distanciaSre + ' m') + ' (rodovia e SRE não preenchidos)');
      info.textContent = partes.filter(Boolean).join(' · ');
    }
    function calcular() {
      var e = numeroBr(f.elements.extensao_m.value), w = numeroBr(f.elements.largura_m.value);
      f.elements.area_m2.value = e != null && w != null && !isNaN(e) && !isNaN(w) ? (Math.round(e * w * 100) / 100).toLocaleString('pt-BR') : '';
      var vp = numeroBr(f.elements.valor_projeto.value), vo = numeroBr(f.elements.valor_contrato.value), custo = f.elements.custo_preliminar;
      var soma = vp != null || vo != null;
      custo.readOnly = soma;
      $('obrNovaCustoNota').textContent = soma ? 'projeto + obra' : 'sem valores: digite a estimativa';
      if (soma) custo.value = isNaN(vp) || isNaN(vo) ? '' : moedaBr((vp || 0) + (vo || 0));
    }
    if (G) f.elements.eixo.addEventListener('change', atualizarSubeixo);
    f.elements.rodovia.addEventListener('change', atualizarSres);
    f.elements.latitude.addEventListener('change', pelasCoordenadas);
    f.elements.longitude.addEventListener('change', pelasCoordenadas);
    ['extensao_m', 'largura_m', 'valor_projeto', 'valor_contrato'].forEach(function(k) { f.elements[k].addEventListener('input', calcular); });
    f.elements.estrutura_existente.value = existentes.indexOf('Não identificado') >= 0 ? 'Não identificado' : '';
    atualizarSubeixo(); atualizarSres(); calcular();
    $('obrNovaAviso').textContent = '';
    $('obrDlgNova').showModal();
  }

  // Confere e converte os campos da estrutura: latitude/longitude -> geom (EWKT, SRID 4674), números/valores, município e
  // SRE da base, código PGE automático. Devolve a mensagem do primeiro erro ('' se tudo certo).
  function prepararEstrutura(d) {
    if (!d.origem) d.origem = ORIGEM;   // tabela de um eixo só: o select fica travado (não vai no formulário)
    var lat = numeroBr(d.latitude), lon = numeroBr(d.longitude);
    delete d.latitude; delete d.longitude;
    if (lat === null || lon === null) return 'Preencha latitude e longitude';
    if (isNaN(lat) || isNaN(lon)) return 'Latitude/longitude inválida (use, por exemplo, -16,68123)';
    var erro = validarPontoObra(lat, lon);
    if (erro) return erro;
    d.tipo = 'Ponto';
    d.geom = 'SRID=4674;POINT(' + lon + ' ' + lat + ')';
    if (!d.rodovia) return 'Rodovia: obrigatória (GO-000 ou VICINAL)';
    if (!d.municipio) return 'Município: obrigatório';
    if (!d.fase) return 'Fase: obrigatória';
    var rotulos = { extensao_m: 'Extensão', altura_m: 'Altura', largura_m: 'Largura', avanco_fisico: 'Avanço físico',
      valor_projeto: 'Valor do projeto', valor_contrato: 'Valor da obra', custo_preliminar: 'Custo estimado' };
    var ruim = NUMEROS_ESTRUTURA.concat(MOEDA_ESTRUTURA).filter(function(k) {
      d[k] = numeroBr(d[k]); return d[k] !== null && (isNaN(d[k]) || d[k] < 0);
    })[0];
    if (ruim) return rotulos[ruim] + ': número inválido';
    if (d.avanco_fisico != null && d.avanco_fisico > 100) return 'Avanço físico: de 0 a 100';
    delete d.area_m2;   // o banco calcula (extensão × largura)
    if (d.valor_projeto != null || d.valor_contrato != null) delete d.custo_preliminar;   // o banco soma projeto + obra
    var base = typeof window.listasBaseMapa === 'function' ? window.listasBaseMapa() : null;
    if (base && base.municipios.length) {
      var m = base.municipios.find(function(x) { return x.toLowerCase() === d.municipio.toLowerCase(); });
      if (!m) return 'Município fora da lista oficial: ' + d.municipio;
      d.municipio = m;
    }
    if (base && d.sre && base.sre.length) {
      var s = base.sre.find(function(x) { return x.sre.toUpperCase() === d.sre.toUpperCase(); });
      if (!s) return 'SRE fora da malha: ' + d.sre;
      d.sre = s.sre;
      if (d.rodovia.toUpperCase() !== 'VICINAL' && s.rodovia && d.rodovia.toUpperCase() !== s.rodovia.toUpperCase())
        return 'O SRE ' + s.sre + ' é da ' + s.rodovia + ', não da ' + d.rodovia;
    }
    d.rodovia = d.rodovia.toUpperCase();
    if (d.regional) d.regional = String(Number(d.regional));   // "07" -> "7", como nas demais obras
    if (d.estrutura && INTERV_ESTRUTURA[d.estrutura]) d.intervencao = INTERV_ESTRUTURA[d.estrutura];
    d.data_referencia = hojeIso();
    d.codigo_pge = CODIGO_PGE_AUTOMATICO;
    return Object.keys(d).map(function(k) {
      var m2 = campo(k) && validarCampoObra(k, d[k], ObrasStore.listas()); return m2 ? campo(k).titulo + ': ' + m2 : '';
    }).filter(Boolean)[0] || '';
  }

  function cadastrarNova(e) {
    e.preventDefault();
    var d = Object.fromEntries(new FormData($('obrFormNova')));
    Object.keys(d).forEach(function(k) { d[k] = String(d[k]).trim(); if (d[k] === '') d[k] = null; });
    if (d.eixo !== undefined) { d.origem = d.eixo; delete d.eixo; }   // grupo (PGE): eixo -> origem
    var erro = $('obrDlgNova').classList.contains('obr-nova-estrutura') ? prepararEstrutura(d) : '';
    erro = erro || ['sei', 'data_referencia', 'intervencao', 'etapa', 'status', 'modalidade'].map(function(k) { var m = validarCampoObra(k, d[k], ObrasStore.listas()); return m ? campo(k).titulo + ': ' + m : ''; }).filter(Boolean)[0];
    if (erro) { $('obrNovaAviso').textContent = erro; return; }
    ObrasStore.criar(d).then(function(r) {
      $('obrDlgNova').close();
      if (r.proposta) { toast('Obra nova enviada para aprovação (o código sai quando for aprovada)'); atualizarAprovacoes(); return; }
      toast('Obra ' + r.codigo + ' cadastrada');
      atualizarLinha(r.uid);
      abaFicha = 'tracado';   // obra nova: o próximo passo é definir o traçado
      abrirFicha(r.uid);
      return recarregarMapa();
    }).catch(function(err) { $('obrNovaAviso').textContent = err.message; });
  }

  // ---------- Aprovações ----------
  var SITUACAO = { pendente: 'Aguardando', aprovada: 'Aprovada', recusada: 'Recusada', cancelada: 'Cancelada' };
  function eu() { var p = Acesso.perfil(); return p && p.user_id; }

  // Aprovador (pleno, gerenciador...): "Aprovações", com as que ele decide; quem só propõe: "Minhas propostas".
  function atualizarAprovacoes() {
    var b = $('obrAprovacoes');
    if (!b) return;
    var aprovador = ObrasStore.podeAprovarAlgo();
    b.hidden = !aprovador && !ObrasStore.podeAlterar();
    if (b.hidden) return;
    var pendentes = ObrasStore.propostas().filter(function(p) { return p.situacao === 'pendente' && (!ObrasStore.ehFiltro() || (p.obra_uid && ObrasStore.obter(p.obra_uid))); });
    var decidir = pendentes.filter(ObrasStore.podeDecidir).length;
    var minhas = pendentes.filter(function(p) { return p.criado_por === eu(); }).length;
    var n = aprovador ? decidir : minhas;
    b.innerHTML = (aprovador ? 'Aprovações' : 'Minhas propostas') + (n ? ' <span class="obr-contagem">' + n + '</span>' : '');
    b.classList.toggle('tem-pendente', aprovador && decidir > 0);
    var menu = $('obrAbrirTabela');
    if (menu) menu.textContent = 'Abrir tabela de obras' + (decidir ? ' · ' + decidir + ' para aprovar' : '');
  }

  function abrirAprovacoes() {
    renderAprovacoes();
    if (!$('obrDlgAprov').open) $('obrDlgAprov').showModal();
  }

  var TIPO_PROPOSTA = { exclusao: 'excluir a obra', origem: 'tramitar para outra origem' };
  function cartaoProposta(p) {
    var decide = p.situacao === 'pendente' && ObrasStore.podeDecidir(p), r = p.obra_uid ? ObrasStore.obter(p.obra_uid) : null;
    var titulo = p.tipo === 'nova' ? (p.situacao === 'aprovada' && r ? esc(r.codigo) + ' · obra nova' : 'Obra nova')
      : esc(r ? r.codigo : '(obra fora desta origem)') + (TIPO_PROPOSTA[p.tipo] ? ' · <span class="aprov-tipo">' + TIPO_PROPOSTA[p.tipo] + '</span>' : '');
    var conflito = p.situacao === 'pendente' && p.tipo !== 'nova' && r && r.versao !== p.versao_base;
    // Antes -> depois so enquanto pendente (depois de decidida, o "antes" atual ja nao e o da epoca).
    var comAntes = p.tipo === 'edicao' && p.situacao === 'pendente' && r;
    var m = p.mudancas || {};
    function linha(rotulo, de, para) {
      return '<div class="rev-campo"><span class="rev-rotulo">' + rotulo + '</span>' + (de == null ? '<span></span><span></span>'
        : '<span class="de">' + esc(de) + '</span><span class="rev-seta">→</span>') + '<span class="para">' + esc(para) + '</span></div>';
    }
    var campos = p.tipo === 'exclusao' ? linha('Motivo', null, m.motivo || '')
      : p.tipo === 'origem' ? linha('Origem', p.origem, m.nova_origem || '') +
        linha('Data · motivo', null, fmtData(m.data) + ' · ' + (m.descricao || '') + (m.sei ? ' · SEI ' + m.sei : ''))
      : Object.keys(m).map(function(c) {
      var geom = c === 'geom' && typeof p.mudancas[c] === 'string' ? ewktParaGeojson(p.mudancas[c]) : p.mudancas[c];
      var t = textoMudanca(c, comAntes ? r[c] : null, geom);
      return '<div class="rev-campo"><span class="rev-rotulo">' + esc(t.titulo) + '</span>' +
        (!comAntes ? '<span></span><span></span>' : '<span class="de">' + esc(t.antes || '(vazio)') + '</span><span class="rev-seta">→</span>') +
        '<span class="para">' + esc(t.depois || '(vazio)') + '</span></div>';
    }).join('');
    var acoes = '';
    if (p.situacao === 'pendente') {
      if (decide) acoes = '<button type="button" class="btn btn-fantasma" data-recusar="' + p.pid + '">Recusar</button>' +
        '<button type="button" class="btn btn-primario" data-aprovar="' + p.pid + '"><svg><use href="#o-check"/></svg>Aprovar</button>';
      else if (p.criado_por === eu()) acoes = '<button type="button" class="btn btn-fantasma" data-cancelar="' + p.pid + '">Cancelar proposta</button>';
    }
    if (r) acoes = '<button type="button" class="link" data-abrir-obra="' + r.uid + '">abrir a obra</button>' + acoes;
    var decisao = p.situacao === 'pendente' ? '' : '<div class="aprov-decisao aprov-' + p.situacao + '">' + SITUACAO[p.situacao] +
      (p.decidido_por && p.decidido_por !== p.criado_por ? ' por ' + esc(ObrasStore.nomeUsuario(p.decidido_por)) : '') + ' em ' + fmtDataHora(p.decidido_em) +
      (p.motivo ? ' · motivo: ' + esc(p.motivo) : '') + '</div>';
    var marca = decide ? '<input type="checkbox" class="aprov-marca" data-marca-pid="' + p.pid + '" title="Marcar para aprovar ou recusar em lote">' : '';
    return '<div class="rev-obra aprov-' + p.situacao + '" data-pid="' + p.pid + '"><div class="rev-cab">' + marca + '<b>' + titulo + '</b> ' +
      esc(String((r && r.descricao) || p.mudancas.descricao || '').slice(0, 90)) + '</div>' +
      '<div class="aprov-autor">Proposta de <b>' + esc(ObrasStore.nomeUsuario(p.criado_por) || '—') + '</b>' +
        (p.perfil_autor ? ' (' + esc(Acesso.nomePerfil(p.perfil_autor)) + ')' : '') + ' em ' + fmtDataHora(p.criado_em) + '</div>' +
      (conflito ? '<div class="aprov-conflito">A obra foi alterada depois desta proposta (versão ' + p.versao_base + ' → ' + r.versao + '). Confira os valores atuais antes de aprovar.</div>' : '') +
      campos + (temPrevia(p, r) ? PreviaTracado.html('o:' + p.pid) : '') + decisao +
      '<div class="aprov-recusa" hidden><textarea rows="2" placeholder="Motivo da recusa (o autor vai ver)"></textarea>' +
        '<button type="button" class="btn btn-perigo-fantasma" data-confirmar-recusa="' + p.pid + '">Confirmar recusa</button></div>' +
      (acoes ? '<div class="aprov-acoes">' + acoes + '</div>' : '') + '</div>';
  }

  // Prévia do traçado (js/previa_tracado.js): atual x proposto, quando a proposta mexe no traçado ou exclui uma obra com traçado.
  function temPrevia(p, r) {
    if (typeof PreviaTracado === 'undefined') return false;
    if (p.tipo === 'exclusao') return !!(r && (r.geom || (r.vinculos || []).length));
    return (p.tipo === 'edicao' || p.tipo === 'nova') && PreviaTracado.mudaTracado(p.mudancas);
  }
  function cfgPrevia(chave) {
    var p = ObrasStore.propostas().find(function(x) { return 'o:' + x.pid === chave; });
    if (!p) return null;
    var r = p.obra_uid ? ObrasStore.obter(p.obra_uid) : null, m = p.mudancas || {};
    var antes = r && p.tipo !== 'nova' ? { vinculos: r.vinculos || [], geom: r.geom } : {};
    if (p.tipo === 'exclusao') return { antes: antes, depois: { vinculos: [], mudaGeom: true, geom: null } };
    return { antes: antes, depois: { vinculos: m.vinculos, geom: m.geom, mudaGeom: Object.prototype.hasOwnProperty.call(m, 'geom') },
      semAntes: p.situacao !== 'pendente' || !r || p.tipo === 'nova' };
  }

  // Aparecem as propostas que a pessoa decide e as dela (pendentes e decididas nos últimos 30 dias).
  function renderAprovacoes() {
    var aprovador = ObrasStore.podeAprovarAlgo();
    function minha(p) { return p.criado_por === eu(); }
    // Filtros (FUNDEINFRA/TARE): só as propostas da pessoa para obras desta tabela (aprovar é na origem da obra).
    var todas = ObrasStore.propostas().filter(function(p) {
      if (ObrasStore.ehFiltro()) return minha(p) && p.obra_uid && !!ObrasStore.obter(p.obra_uid);
      return minha(p) || Acesso.podeAprovar(ORIGEM, p.perfil_autor, p.criado_por);
    });
    var decidir = todas.filter(function(p) { return p.situacao === 'pendente' && !minha(p); });
    var minhas = todas.filter(function(p) { return p.situacao === 'pendente' && minha(p); });
    var dec = todas.filter(function(p) { return p.situacao !== 'pendente'; });
    $('obrAprovTitulo').textContent = (aprovador ? 'Aprovações · ' : 'Minhas propostas · ') + ORIGEM;
    $('obrAprovCorpo').innerHTML =
      (aprovador ? '<h4 class="aprov-secao">Para você decidir (' + decidir.length + ')</h4>' + (decidir.length ? barraLote() : '') +
        (decidir.length ? decidir.map(cartaoProposta).join('') : '<div class="vazio">Nenhuma proposta para aprovar.</div>') : '') +
      (ObrasStore.podeAlterar() || minhas.length ? '<h4 class="aprov-secao">Minhas propostas aguardando (' + minhas.length + ')</h4>' +
        (minhas.length ? minhas.map(cartaoProposta).join('') : '<div class="vazio">Nenhuma proposta sua aguardando.</div>') : '') +
      (dec.length ? '<h4 class="aprov-secao">Decididas nos últimos 30 dias</h4>' + dec.map(cartaoProposta).join('') : '');
    if (typeof PreviaTracado !== 'undefined') PreviaTracado.ligar($('obrAprovCorpo'), cfgPrevia);
  }

  // Aprovação em lote (26/11/2026): marca as propostas e aprova ou recusa todas de uma vez (uma a uma no banco, que
  // confere a permissão de cada). As que estão em conflito ou dão erro ficam pendentes e aparecem no resumo.
  function barraLote() {
    return '<div class="aprov-lote"><label class="chk"><input type="checkbox" id="obrAprovTodas"> Marcar todas</label>' +
      '<span class="aprov-lote-n" id="obrAprovLoteN"></span><div class="espaco"></div>' +
      '<button type="button" class="btn btn-fantasma" data-lote-recusar disabled>Recusar marcadas</button>' +
      '<button type="button" class="btn btn-primario" data-lote-aprovar disabled><svg><use href="#o-check"/></svg>Aprovar marcadas</button></div>' +
      '<div class="aprov-recusa aprov-lote-recusa" hidden><textarea rows="2" placeholder="Motivo da recusa (vale para todas as marcadas; os autores vão ver)"></textarea>' +
      '<button type="button" class="btn btn-perigo-fantasma" data-lote-confirmar-recusa>Confirmar recusa</button></div>' +
      '<div class="aprov-lote-resultado" id="obrAprovResultado" hidden></div>';
  }
  function pidsMarcados() {
    return Array.prototype.map.call($('obrAprovCorpo').querySelectorAll('.aprov-marca:checked'), function(c) { return Number(c.dataset.marcaPid); });
  }
  function atualizarLoteAprov() {
    var todas = $('obrAprovCorpo').querySelectorAll('.aprov-marca'), n = pidsMarcados().length;
    if (!$('obrAprovTodas')) return;
    $('obrAprovTodas').checked = todas.length > 0 && n === todas.length;
    $('obrAprovTodas').indeterminate = n > 0 && n < todas.length;
    $('obrAprovLoteN').textContent = n ? n + ' marcada(s)' : '';
    $('obrAprovCorpo').querySelectorAll('[data-lote-aprovar],[data-lote-recusar]').forEach(function(b) { b.disabled = !n; });
  }
  function decidirLote(acao, motivo) {
    var pids = pidsMarcados();
    if (!pids.length) return;
    var verbo = acao === 'aprovar' ? 'Aprovar' : 'Recusar';
    if (!confirm(verbo + ' ' + pids.length + ' proposta(s) de uma vez?')) return;
    var botoes = $('obrAprovCorpo').querySelectorAll('.aprov-lote button, .aprov-marca, #obrAprovTodas');
    botoes.forEach(function(b) { b.disabled = true; });
    var nObra = {};
    ObrasStore.propostas().forEach(function(p) { var r = p.obra_uid && ObrasStore.obter(p.obra_uid); nObra[p.pid] = r ? r.codigo : 'obra nova'; });
    situacaoDados('salvando');
    return ObrasStore.decidirVarios(acao, pids, motivo, function(feitas, total) {
      $('obrAprovLoteN').textContent = (acao === 'aprovar' ? 'Aprovando ' : 'Recusando ') + feitas + ' de ' + total + '…';
    }).then(function(res) {
      situacaoDados('ok');
      renderAprovacoes();
      recarregarGrade();
      if (fichaUid || fichaMulti) renderFicha();
      var txt = res.ok.length + (acao === 'aprovar' ? ' aprovada(s)' : ' recusada(s)');
      if (res.falhas.length && $('obrAprovResultado')) {
        $('obrAprovResultado').hidden = false;
        $('obrAprovResultado').innerHTML = '<b>' + txt + '; ' + res.falhas.length + ' ficaram pendentes</b> (decida uma a uma):' +
          '<ul>' + res.falhas.map(function(f) { return '<li>' + esc(nObra[f.pid] || ('proposta ' + f.pid)) + ': ' +
            esc(/CONFLITO/.test(f.motivo) ? 'a obra foi alterada depois da proposta' : f.motivo) + '</li>'; }).join('') + '</ul>';
      }
      toast(txt + (res.falhas.length ? ' · ' + res.falhas.length + ' pendente(s)' : ''), !!res.falhas.length && !res.ok.length);
      return acao === 'aprovar' && res.ok.length ? recarregarMapa() : null;
    }).catch(function(e) { situacaoDados('erro', e.message); toast(e.message, true); renderAprovacoes(); });
  }

  function ewktParaGeojson(t) {
    var m = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(t);
    return m ? { type: 'Point', coordinates: [Number(m[1]), Number(m[2])] } : null;
  }

  function aprovar(pid, forcar) {
    ObrasStore.aprovar(pid, forcar).then(function(r) {
      toast('Proposta aprovada' + (r ? ': ' + r.codigo : ''));
      if (r) atualizarLinha(r.uid);
      renderAprovacoes();
      if (fichaUid || fichaMulti) renderFicha();
      return recarregarMapa();
    }).catch(function(e) {
      if (/CONFLITO/.test(e.message) && confirm(e.message.replace('CONFLITO: ', '') + '.\n\nAprovar mesmo assim? Os campos da proposta sobrescrevem os valores atuais.')) return aprovar(pid, true);
      toast(e.message, true);
      return ObrasStore.carregarPropostas().then(renderAprovacoes);
    });
  }

  function aoClicarAprovacoes(e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-lote-aprovar')) return decidirLote('aprovar');
    if (b.hasAttribute('data-lote-recusar')) { var cx = $('obrAprovCorpo').querySelector('.aprov-lote-recusa'); cx.hidden = false; cx.querySelector('textarea').focus(); return; }
    if (b.hasAttribute('data-lote-confirmar-recusa')) {
      var mot = b.closest('.aprov-lote-recusa').querySelector('textarea').value.trim();
      if (!mot) { toast('Escreva o motivo da recusa', true); return; }
      return decidirLote('recusar', mot);
    }
    if (b.dataset.aprovar) return aprovar(Number(b.dataset.aprovar));
    if (b.dataset.recusar) { var caixa = b.closest('.rev-obra').querySelector('.aprov-recusa'); caixa.hidden = false; caixa.querySelector('textarea').focus(); return; }
    if (b.dataset.confirmarRecusa) {
      var motivo = b.closest('.aprov-recusa').querySelector('textarea').value.trim();
      if (!motivo) { toast('Escreva o motivo da recusa', true); return; }
      return ObrasStore.recusar(Number(b.dataset.confirmarRecusa), motivo).then(function() { toast('Proposta recusada'); renderAprovacoes(); recarregarGrade(); if (fichaUid || fichaMulti) renderFicha(); })
        .catch(function(err) { toast(err.message, true); });
    }
    if (b.dataset.cancelar) {
      if (!confirm('Cancelar esta proposta?')) return;
      return ObrasStore.cancelar(Number(b.dataset.cancelar)).then(function() { toast('Proposta cancelada'); renderAprovacoes(); recarregarGrade(); if (fichaUid || fichaMulti) renderFicha(); })
        .catch(function(err) { toast(err.message, true); });
    }
    if (b.dataset.abrirObra) { $('obrDlgAprov').close(); abaFicha = 'dados'; abrirFicha(b.dataset.abrirObra); }
  }

  // ---------- Exportar ----------
  // Menu Exportar (como na Jurisdição): Excel com todas as obras da origem (todas as colunas) ou só as filtradas
  // (colunas visíveis), CSV (todas), GeoJSON com atributos para o QGIS (todas, com o traçado) e os PDFs.
  function hojeArq() { return new Date().toISOString().slice(0, 10).replace(/-/g, '_'); }
  function baixarArquivo(nome, conteudo, tipo) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    a.download = nome;
    a.click();
    setTimeout(function() { URL.revokeObjectURL(a.href); }, 1000);
  }
  function linhasPlanilha(dados, campos) {
    return dados.map(function(d) {
      var o = {}; campos.forEach(function(c) { var v = ObrasStore.valorAtual(d.uid, c.campo); o[c.titulo] = v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : v); }); return o;
    });
  }
  // Traçado de uma obra numa geometria só (Multi*), para o QGIS: linhas juntas, pontos juntos, áreas juntas.
  function geometriaUnica(feicoes) {
    var linhas = [], pontos = [], areas = [];
    feicoes.forEach(function(f) {
      var g = f.geometry; if (!g) return;
      if (g.type === 'LineString') linhas.push(g.coordinates);
      else if (g.type === 'MultiLineString') linhas = linhas.concat(g.coordinates);
      else if (g.type === 'Point') pontos.push(g.coordinates);
      else if (g.type === 'MultiPoint') pontos = pontos.concat(g.coordinates);
      else if (g.type === 'Polygon') areas.push(g.coordinates);
      else if (g.type === 'MultiPolygon') areas = areas.concat(g.coordinates);
    });
    if (linhas.length) return linhas.length === 1 ? { type: 'LineString', coordinates: linhas[0] } : { type: 'MultiLineString', coordinates: linhas };
    if (areas.length) return areas.length === 1 ? { type: 'Polygon', coordinates: areas[0] } : { type: 'MultiPolygon', coordinates: areas };
    if (pontos.length) return pontos.length === 1 ? { type: 'Point', coordinates: pontos[0] } : { type: 'MultiPoint', coordinates: pontos };
    return null;
  }
  function exportar(acao) {
    if (!Acesso.podeExportar(ORIGEM)) { toast('A exportação não está liberada para o seu perfil nesta origem.', true); return; }
    if (!grade) return;
    if (acao === 'caderno-filtro') { abrirCadernoRecorte(grade.getData('active').map(function(d) { return ObrasStore.obter(d.uid) || d; }), soMarcadas ? 'selecionadas na tabela' : 'filtradas na tabela'); return; }
    if (acao === 'historico') {
      if (!Acesso.podeExportarHistorico(ORIGEM)) { toast('O histórico de alterações é para quem edita ou aprova nesta origem.', true); return; }
      var origem = ORIGEM;
      HistoricoExport.abrir({
        titulo: 'Obras ' + origem, arquivo: 'Obras_' + origem, totalFiltrados: grade.getData('active').length,
        linhas: function(ini, fim, soFiltrados) {
          var uids = {};
          (soFiltrados ? grade.getData('active') : grade.getData()).forEach(function(d) { uids[d.uid] = true; });
          var titulos = {};
          CAMPOS_OBRA.forEach(function(c) { titulos[c.campo] = c.titulo; });
          Object.assign(titulos, { vinculos: 'Traçado (vínculos)', geom: 'Traçado (desenho)', origem: 'Origem', grupo_uid: 'Grupo' });
          return HistoricoExport.lerPeriodo(function() {
            return Acesso.cliente.from('historico')
              .select('hid,quando,usuario_nome,acao,tabela,registro_uid,codigo,campos,antes,depois,proposto_por_nome').eq('tabela', 'obras');
          }, ini, fim).then(function(hist) {
            var linhas = [];
            hist.forEach(function(h) {
              // da origem: obra que está na tabela; excluída (não está mais na tabela): pela origem guardada no histórico
              // (tabelas FUNDEINFRA/TARE: só as obras da tabela; as antigas dessas origens são backup)
              var daOrigem = uids[h.registro_uid] || (!soFiltrados && !ObrasStore.ehFiltro() && h.depois && Acesso.origensDoGrupo(origem).indexOf(h.depois.origem) !== -1 && !ObrasStore.obter(h.registro_uid));
              if (!daOrigem) return;
              var r = ObrasStore.obter(h.registro_uid);
              linhas = linhas.concat(HistoricoExport.expandir(h, {
                codigo: h.codigo || (r && r.codigo), descricao: (r && r.descricao) || (h.depois && h.depois.descricao),
                titulo: function(c) { return titulos[c] || c; }
              }));
            });
            return linhas;
          });
        }
      });
      return;
    }
    if (acao === 'mapa-a4') {
      var uid = selecionadoUid || fichaUid, r = uid && ObrasStore.obter(uid);
      if (!r) { toast('Selecione uma obra na tabela (clique na linha) para gerar o mapa A4.', true); return; }
      window.open('obras_caderno.html?origens=' + encodeURIComponent(origemCaderno(r)) + '&codigo=' + encodeURIComponent(r.codigo), '_blank');
      return;
    }
    if (acao === 'geojson') {
      var semTracado = 0;
      var feats = grade.getData().map(function(d) {
        var props = {};
        camposTabela().forEach(function(c) { var v = ObrasStore.valorAtual(d.uid, c.campo); if (c.campo !== 'geom') props[c.campo] = v == null ? null : (typeof v === 'object' ? JSON.stringify(v) : v); });
        props.origem = d.origem || ORIGEM;
        var g = geometriaUnica(feicoesDaObra(d));
        if (!g) semTracado++;
        return { type: 'Feature', properties: props, geometry: g };
      });
      baixarArquivo(hojeArq() + '_obras_' + ORIGEM + '_atributos.geojson', JSON.stringify({ type: 'FeatureCollection', features: feats }), 'application/geo+json');
      Acesso.registrarEvento('exportou', 'GeoJSON de obras ' + ORIGEM + ' (' + feats.length + ')');
      if (semTracado) toast(semTracado + ' obra(s) sem traçado saíram sem geometria (só os atributos).');
      return;
    }
    (window.XLSX ? Promise.resolve() : carregarScript(LIBS.xlsx)).then(function() {
      var filtrados = acao === 'xlsx-filtro';
      var campos = filtrados
        ? camposTabela().filter(function(c) { var col = grade.getColumn(c.campo); return col && col.isVisible(); })
        : camposTabela().filter(function(c) { return c.campo !== 'geom'; });
      var linhas = linhasPlanilha(filtrados ? grade.getData('active') : grade.getData(), campos);
      var ws = XLSX.utils.json_to_sheet(linhas);
      if (acao === 'csv') {
        baixarArquivo(hojeArq() + '_Obras_' + ORIGEM + '.csv', '﻿' + XLSX.utils.sheet_to_csv(ws, { FS: ';' }), 'text/csv;charset=utf-8');
        Acesso.registrarEvento('exportou', 'CSV de obras ' + ORIGEM + ' (' + linhas.length + ')');
        return;
      }
      ws['!autofilter'] = { ref: ws['!ref'] };
      var wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, ORIGEM);
      XLSX.writeFile(wb, hojeArq() + '_Obras_' + ORIGEM + (filtrados ? '_filtradas' : '') + '.xlsx');
      Acesso.registrarEvento('exportou', 'Excel de obras ' + ORIGEM + ' (' + (filtrados ? 'filtradas' : 'todas') + ', ' + linhas.length + ')');
    }).catch(function(e) { toast(e.message, true); });
  }

  // ---------- Eventos ----------
  function ligarEventos() {
    document.querySelectorAll('[data-obr-modo]').forEach(function(b) { b.addEventListener('click', function() { definirModo(b.dataset.obrModo); }); });
    $('obrFechar').addEventListener('click', function() {
      if (ObrasStore.totalPendentes() && !confirm('Há alterações pendentes não salvas. Fechar a tabela mesmo assim? (elas continuam pendentes até você salvar ou descartar)')) return;
      definirModo('fechado');
    });
    var t = null;
    $('obrBusca').addEventListener('input', function() { clearTimeout(t); var v = this.value; t = setTimeout(function() { filtros.busca = v.trim(); aplicarFiltros(); }, 150); });
    $('obrFiltrarMapa').addEventListener('click', alternarFiltroMapa);
    $('obrLegendaAviso').addEventListener('click', function() { if (typeof window.legendaMostrarTodasObras === 'function') window.legendaMostrarTodasObras(); });
    // clique na legenda do mapa (ou "Mostrar todos") refaz o filtro da tabela
    document.addEventListener('legenda-filtro', function() { aplicarFiltros(); });
    $('obrLimpar').addEventListener('click', function() {
      filtros = { busca: '', etapa: '', status: '', tracado: '' };
      $('obrBusca').value = '';
      if (grade) grade.clearHeaderFilter();
      aplicarFiltros();
    });
    $('obrRevisar').addEventListener('click', abrirRevisao);
    $('obrConfirmar').addEventListener('click', confirmarSalvar);
    $('obrDescartar').addEventListener('click', function() {
      if (!confirm('Descartar ' + ObrasStore.totalPendentes() + ' alteração(ões) pendente(s)?')) return;
      ObrasStore.descartar(); recarregarGrade(); if (fichaUid || fichaMulti) renderFicha();
    });
    $('obrStatus').addEventListener('click', recarregarDoBanco);
    $('obrExportar').addEventListener('click', function(e) {
      e.stopPropagation();
      var m = $('obrMenuExportar'), aberto = m.classList.contains('aberto');
      var hist = Acesso.podeExportarHistorico(ORIGEM);   // a origem da tabela pode ter mudado
      m.querySelectorAll('[data-obr-hist]').forEach(function(el) { el.hidden = !hist; });
      document.querySelectorAll('.jur-ui .menu-lista').forEach(function(x) { x.classList.remove('aberto'); });
      if (!aberto) m.classList.add('aberto');
    });
    document.addEventListener('click', function() { $('obrMenuExportar').classList.remove('aberto'); });
    // Seleção de obras: só as selecionadas; ficha das selecionadas (Editar atributos)
    $('obrSelecao').addEventListener('click', alternarSoMarcadas);
    $('obrEditarSel').addEventListener('click', function() { if (uidsMarcados().length) abrirFichaMulti(); });
    document.querySelectorAll('[data-obr-exp]').forEach(function(b) {
      b.addEventListener('click', function() { exportar(b.dataset.obrExp); });
    });
    $('obrOrigem').addEventListener('change', function() { trocarOrigem(this.value); });
    $('obrOrigem').addEventListener('mousedown', preencherSeletorOrigem);   // ligou/desligou origens por outro caminho
    $('obrAprovacoes').addEventListener('click', abrirAprovacoes);
    $('obrAprovCorpo').addEventListener('click', aoClicarAprovacoes);
    $('obrAprovCorpo').addEventListener('change', function(e) {
      if (e.target.id === 'obrAprovTodas') $('obrAprovCorpo').querySelectorAll('.aprov-marca').forEach(function(c) { c.checked = e.target.checked; });
      if (e.target.id === 'obrAprovTodas' || e.target.classList.contains('aprov-marca')) atualizarLoteAprov();
    });
    $('obrNova').addEventListener('click', abrirNova);
    $('obrFormNova').addEventListener('submit', cadastrarNova);
    $('obrColunas').addEventListener('click', function() {
      $('obrColunasCorpo').innerHTML = camposTabela().filter(function(c) { return !c.fixa; }).map(function(c) {
        return '<label class="chk"><input type="checkbox" data-coluna="' + c.campo + '"' + (grade.getColumn(c.campo).isVisible() ? ' checked' : '') + '> ' + c.titulo + '</label>';
      }).join('') + '<p class="nota"><button type="button" class="link" id="obrColunasPadrao">Voltar às colunas desta origem</button></p>';
      $('obrDlgColunas').showModal();
    });
    $('obrColunasCorpo').addEventListener('change', function(e) {
      var c = e.target.dataset.coluna; if (!c) return;
      var col = grade.getColumn(c); e.target.checked ? col.show() : col.hide();
      var visiveis = camposTabela().filter(function(x) { return grade.getColumn(x.campo).isVisible(); }).map(function(x) { return x.campo; });
      try { localStorage.setItem(chaveColunas(), JSON.stringify(visiveis)); } catch (x) { /* sem storage */ }
    });
    $('obrColunasCorpo').addEventListener('click', function(e) {
      if (e.target.id !== 'obrColunasPadrao') return;
      try { localStorage.removeItem(chaveColunas()); } catch (x) { /* sem storage */ }
      var padrao = colunasVisiveisPadrao();
      camposTabela().forEach(function(c) { var col = grade.getColumn(c.campo); padrao.indexOf(c.campo) !== -1 ? col.show() : col.hide(); });
      $('obrDlgColunas').close();
    });
    document.querySelectorAll('[data-obr-fechar]').forEach(function(b) { b.addEventListener('click', function() { b.closest('dialog').close(); }); });
    $('obrFecharFicha').addEventListener('click', fecharFicha);
    document.querySelectorAll('#obrFicha .gaveta-abas button').forEach(function(b) { b.addEventListener('click', function() { abaFicha = b.dataset.aba; renderFicha(); }); });
    $('obrFichaCorpo').addEventListener('change', aoEditarFicha);
    $('obrFichaCorpo').addEventListener('click', function(e) {
      if (e.target.closest('[data-abrir-aprovacoes]')) { abrirAprovacoes(); return; }
      var b = e.target.closest('[data-restaurar]');
      if (!b || !confirm('Voltar a obra para como estava nesta versão? (a restauração também fica no histórico)')) return;
      ObrasStore.restaurarVersao(fichaUid, Number(b.dataset.restaurar)).then(function() {
        toast('Versão restaurada'); atualizarLinha(fichaUid); renderFicha(); return recarregarMapa();
      }).catch(function(err) { toast(err.message, true); });
    });
    $('obrVerMapa').addEventListener('click', function() { verNoMapa(fichaUid); });
    // Caderno em PDF (obras_caderno.html): o completo da origem aberta e o mapa A4 da obra da ficha (versão gravada).
    $('obrCaderno').addEventListener('click', function() {
      if (!Acesso.podeExportar(ORIGEM)) { toast('O caderno (PDF) não está liberado para o seu perfil nesta origem.', true); return; }
      window.open('obras_caderno.html?modo=completo&origens=' + encodeURIComponent(ORIGEM), '_blank');
    });
    $('obrPrancha').addEventListener('click', function() {
      var r = ObrasStore.obter(fichaUid);
      if (!Acesso.podeExportar(origemCaderno(r))) { toast('O mapa (PDF) não está liberado para o seu perfil nesta origem.', true); return; }
      window.open('obras_caderno.html?origens=' + encodeURIComponent(origemCaderno(r)) + '&codigo=' + encodeURIComponent(r.codigo), '_blank');
    });
    $('obrExcluir').addEventListener('click', function() {
      var r = ObrasStore.obter(fichaUid);
      if (!r) return;
      if (ObrasStore.ehExtra(r.uid)) { toast('A obra ' + r.codigo + ' é da ' + r.origem + ' (aqui ela só aparece): para excluir, use a tabela da ' + r.origem + '.', true); return; }
      if (ObrasStore.modoProposta()) {
        var motivo = prompt('Propor a exclusão da obra ' + r.codigo + '. A exclusão só vale depois de aprovada.\n\nMotivo:');
        if (motivo === null) return;
        if (!motivo.trim()) { toast('Informe o motivo da exclusão', true); return; }
        ObrasStore.excluir(r.uid, motivo.trim()).then(function() { toast('Exclusão de ' + r.codigo + ' enviada para aprovação'); atualizarAprovacoes(); })
          .catch(function(err) { toast(err.message, true); });
        return;
      }
      if (!confirm('Excluir a obra ' + r.codigo + '? Ela sai do mapa e da tabela; o administrador pode restaurá-la pelo histórico.')) return;
      ObrasStore.excluir(r.uid).then(function() {
        toast('Obra ' + r.codigo + ' excluída'); fecharFicha(); limparHalo(); atualizarLinha(r.uid); return recarregarMapa();
      }).catch(function(err) { toast(err.message, true); });
    });
    // Alca de largura (modo dividido)
    var alca = $('obrRedimensionar'), painel = $('obrTabela');
    alca.addEventListener('pointerdown', function(e) {
      e.preventDefault(); alca.setPointerCapture(e.pointerId); painel.classList.add('arrastando');
      function mover(ev) { aplicarLargura(Math.min(LARGURA_MAX, Math.max(LARGURA_MIN, ev.clientX / window.innerWidth * 100)).toFixed(1)); }
      function soltar() {
        alca.removeEventListener('pointermove', mover); alca.removeEventListener('pointerup', soltar); painel.classList.remove('arrastando');
        try { localStorage.setItem(CHAVE_LARGURA, (painel.getBoundingClientRect().width / window.innerWidth * 100).toFixed(1)); } catch (x) { /* sem storage */ }
        grade.redraw(); centralizar(50);
      }
      alca.addEventListener('pointermove', mover); alca.addEventListener('pointerup', soltar);
    });
    ObrasStore.ouvir(function(evento) {
      if (evento === 'pendentes' || evento === 'salvo') atualizarPendentes();
      if (evento === 'propostas') { atualizarAprovacoes(); if (grade) grade.getRows().forEach(function(r) { r.reformat(); }); }
      // Linha do tempo: data passada = só leitura, só as obras que existiam, etapa/status daquela data.
      if (evento === 'visao') {
        ObrasTracado.encerrar();
        $('obrUi').classList.toggle('somente-leitura', !ObrasStore.podeAlterar());
        $('obrUi').classList.toggle('sem-pleno', !ObrasStore.podeGravar());
        $('obrUi').classList.toggle('eh-filtro', ObrasStore.ehFiltro());   // FUNDEINFRA/TARE: sem Nova obra e Excluir
        recarregarGrade();
        if (fichaUid) { if (ObrasStore.lista().some(function(r) { return r.uid === fichaUid; })) renderFicha(); else fecharFicha(); }
      }
    });
    document.addEventListener('keydown', function(e) {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]') || document.querySelector('.tabulator-editing')) return;
      if (ObrasTracado.ativo()) ObrasTracado.encerrar(); else fecharFicha();
    });
    window.addEventListener('resize', posicionar);
    window.addEventListener('beforeunload', function(e) { if (ObrasStore.totalPendentes()) { e.preventDefault(); e.returnValue = ''; } });
  }

  // So para quem pode ver a origem; quem so ve, consulta (os botoes de edicao somem).
  Acesso.pronto.then(function() {
    if (!Acesso.podeVer(ORIGEM)) return;
    montar();
    preencherSeletorOrigem();
    contarAprovacoes();
    var q = new URLSearchParams(location.search), t = q.get('tabela'), obra = q.get('obra');
    if (obra) abrirObra(ORIGEM, obra, t === 'cheia' ? 'cheia' : 'dividida');
    else if (t) definirModo(t === 'dividida' ? 'dividida' : 'cheia');
  });

  // Botao "Abrir na tabela" do popup da obra no mapa: troca a origem da tabela se preciso, abre (dividida, se
  // estava fechada) e mostra a ficha da obra.
  // 11/11/2026: sem abrir a ficha (a pessoa abre pelo ícone da linha); dividida meio a meio com o mapa, obra
  // selecionada na tabela e destacada no mapa. A largura escolhida pela pessoa (arrastando a borda) continua salva.
  function abrirObra(origem, codigo, modoAbrir) {
    if (!trocarOrigem(origem)) return Promise.resolve();
    var pronto = modo === 'fechado' ? definirModo(modoAbrir || 'dividida') : iniciarTabela();
    return pronto.then(function() {
      if (modo === 'dividida') { aplicarLargura(50); setTimeout(function() { if (grade) grade.redraw(); map.invalidateSize(); }, 380); }
      var r = ObrasStore.lista().find(function(x) { return x.codigo === codigo; });
      if (!r) { toast('Obra ' + codigo + ' não encontrada na tabela de ' + ORIGEM + '.', true); return; }
      fecharFicha();
      if (grade) { grade.deselectRow(); grade.selectRow(r.uid); grade.scrollToRow(r.uid, 'center', false).catch(function() {}); }
      selecionar(r.uid);
      if (modo === 'dividida') centralizar(450);
      // Aberta pelo endereço (nova aba): o mapa ainda carrega as camadas; destaca e aproxima quando ficarem prontas.
      var tentativas = 0;
      (function esperar() {
        if (halo || selecionadoUid !== r.uid || ++tentativas > 40) return;
        if (typeof indicesBaseObrasMapa === 'function' && indicesBaseObrasMapa()) { desenharHalo(); if (modo === 'dividida') centralizar(0); }
        if (!halo) setTimeout(esperar, 500);
      })();
    });
  }

  return { definirModo: definirModo, abrirFicha: abrirFicha, abrirObra: abrirObra, trocarOrigem: trocarOrigem, origensMudaram: origensMudaram,
    origem: function() { return ORIGEM; } };
})();
