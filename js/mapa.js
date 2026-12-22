var map = L.map('map', {
  zoomControl: false,
  zoomSnap: 0.1,
  zoomDelta: 0.1
}).setView([-15.8, -49.0], 7);
var originalCenter = map.getCenter();
var originalZoom = map.getZoom();

// Botão "Atualizar site": força o navegador a buscar novamente o mapa.html
// (ignorando o cache local), o que também garante que a busca das obras no
// banco (js/dados_banco.js) e das camadas seja refeita do zero. Combinado com o parâmetro "?v=" nos scripts/estilos (bumped a cada
// alteração de código), isso garante que qualquer usuário sempre veja a
// versão mais recente do site sem precisar saber o atalho de hard refresh.
// Botao "?": abre a Central de Ajuda (ajuda.html) no assunto da tela atual.
(function() {
  var ajuda = document.getElementById('btnAjuda');
  if (!ajuda) return;
  var q = new URLSearchParams(location.search);
  var assunto = q.get('modulo') === 'jurisdicao' ? 'jurisdicao-modulo'
    : String(q.get('perfil')).toLowerCase() === 'rodoviario' ? 'mapa-camadas'
    : q.get('origem') ? 'obras-tabela'
    : 'mapa-interface';
  ajuda.href = 'ajuda.html#' + assunto;
})();

(function() {
  var btn = document.getElementById('btnAtualizarSite');
  if (!btn) return;
  btn.addEventListener('click', function() {
    // Atualização completa (como Ctrl+F5): js/acesso.js baixa de novo, sem cache, o que a página usou e recarrega.
    if (window.Acesso && Acesso.atualizarSite) { Acesso.atualizarSite(); return; }
    var limpezaCaches = ('caches' in window)
      ? caches.keys().then(function(chaves) {
          return Promise.all(chaves.map(function(chave) { return caches.delete(chave); }));
        }).catch(function() {})
      : Promise.resolve();
    limpezaCaches.then(function() {
      var url = new URL(location.href);
      url.searchParams.set('_atualizar', Date.now());
      location.replace(url.toString());
    });
  });
})();

// CONFIGURACOES DOS ICONES DE AERODROMOS E AEROPORTOS.
// Altere os tamanhos em pixels ou os arquivos SVG aqui.
var CONFIG_AERO = {
  zoomMinimo: 8,
  aerodromo: {
    tamanho: 28,   // 22/12/2026: contorno preto dobrado para fora (desenho maior), avião do mesmo tamanho de antes
    icone: 'data/aerodromo.svg?v=20261222c'
  },
  aeroporto: {
    tamanho: 30,
    icone: 'data/aeroporto.svg'
  },
  // Heliponto (27/11/2026): H dentro de um círculo
  heliponto: {
    tamanho: 22,
    icone: 'data/heliponto.svg'
  }
};

// CONFIGURACAO DO ICONE DAS PRACAS DE PEDAGIO.
var CONFIG_PEDAGIO = {
  tamanho: 28,
  icone: 'data/placapedagio_roxo.svg'
};

function criarPanesMapa() {
  Object.keys(MAPA_PANES).forEach(function(nomePane) {
    map.createPane(nomePane);
    map.getPane(nomePane).style.zIndex = MAPA_PANES[nomePane];
  });
}

criarPanesMapa();

var hoverIconeIntervencaoAtivo = 0;

function alvoHoverIconeIntervencao(el) {
  return el && el.closest && el.closest('.obra-ponto-icon, .obras-pontos-cluster, .marker-cluster');
}

function atualizarPrimeiroPlanoIconesIntervencao(ativo) {
  var pane = map.getPane('oaePane');
  if (!pane) return;
  pane.style.zIndex = ativo ? 1300 : MAPA_PANES.oaePane;
}

map.getContainer().addEventListener('mouseover', function(e) {
  if (!alvoHoverIconeIntervencao(e.target)) return;
  hoverIconeIntervencaoAtivo++;
  atualizarPrimeiroPlanoIconesIntervencao(true);
}, true);

map.getContainer().addEventListener('mouseout', function(e) {
  var alvo = alvoHoverIconeIntervencao(e.target);
  if (!alvo) return;
  if (e.relatedTarget && alvo.contains(e.relatedTarget)) return;
  hoverIconeIntervencaoAtivo = Math.max(0, hoverIconeIntervencaoAtivo - 1);
  if (!hoverIconeIntervencaoAtivo) atualizarPrimeiroPlanoIconesIntervencao(false);
}, true);

function criarMapasBase() {
  var mapas = {};
  var mapaInicial = null;

  Object.keys(MAPAS_BASE_CONFIG).forEach(function(nome) {
    var config = MAPAS_BASE_CONFIG[nome];
    var camada = L.tileLayer(config.url, config.opcoes);
    mapas[nome] = camada;
    if (config.inicial) mapaInicial = camada;
  });

  if (mapaInicial) mapaInicial.addTo(map);
  return mapas;
}

// --- MÁSCARA DO BRASIL (os outros estados, data/estados.geojson; sem Goiás) ---
var mascaraBrasilData = null;
var mascaraBrasilLayer = null;

function desenharMascaraBrasil() {
  if (!mascaraBrasilData) return;
  if (mascaraBrasilLayer) map.removeLayer(mascaraBrasilLayer);

  var municipioSelecionado = document.getElementById('municipioSelect') ? document.getElementById('municipioSelect').value : '';
  var filtroEspacialSelecionado = !!(municipioSelecionado || temFiltroGeografico());
  // sem filtro: cinza #a6a6a6 (30% mais claro que o #808080 de antes)
  var corMascara = filtroEspacialSelecionado ? '#d9d9d9' : '#a6a6a6';

  mascaraBrasilLayer = L.geoJSON(mascaraBrasilData, {
    pane: 'limitesBasePane',
    style: {
      color: corMascara,
      weight: 1,
      fillColor: corMascara,
      fillOpacity: filtroEspacialSelecionado ? 1 : 0.25
    },
    interactive: false
  }).addTo(map);
}
// --- FIM MÁSCARA ---

// controle para trocar a base
const mapasBase = criarMapasBase();

L.control.layers(mapasBase, null, {
  position: 'topleft',
  collapsed: true
}).addTo(map);

// ---- CONTROLE DE ZOOM POR VALOR ----
var ZoomValorControl = L.Control.extend({
  options: {
    position: 'topleft'
  },

  onAdd: function(map) {
    var container = L.DomUtil.create('div', 'leaflet-bar zoom-valor-control');
    var label = L.DomUtil.create('label', '', container);

    label.title = 'Definir zoom';
    label.appendChild(document.createTextNode('Zoom'));
    var input = L.DomUtil.create('input', '', label);
    input.type = 'number';
    input.min = map.getMinZoom();
    input.max = map.getMaxZoom();
    input.step = '0.1';
    input.value = map.getZoom();

    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);

    function atualizarCampo() {
      input.value = Number(map.getZoom().toFixed(1));
    }

    function aplicarZoom() {
      var valor = parseFloat(input.value);
      if (!isFinite(valor)) {
        atualizarCampo();
        return;
      }
      var minZoom = map.getMinZoom();
      var maxZoom = map.getMaxZoom();
      map.setZoom(Math.max(minZoom, Math.min(maxZoom, valor)));
    }

    L.DomEvent.on(input, 'change', aplicarZoom);
    L.DomEvent.on(input, 'keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        aplicarZoom();
        input.blur();
      }
    });
    map.on('zoomend', atualizarCampo);

    return container;
  }
});

map.addControl(new ZoomValorControl());

// ---- FERRAMENTA DE MEDIÇÃO ----
var medicaoAtiva = false;
var medicaoPontos = [];
var medicaoLayer = L.layerGroup().addTo(map);
var medicaoLinha = null;
var medicaoTooltip = null;
var medicaoBotao = null;

function formatarDistanciaMedicao(metros) {
  if (!isFinite(metros)) return '0 m';
  if (metros >= 1000) return (metros / 1000).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + ' km';
  return metros.toLocaleString('pt-BR', {
    maximumFractionDigits: 0
  }) + ' m';
}

function distanciaTotalMedicao(pontos) {
  var total = 0;
  for (var i = 1; i < pontos.length; i++) {
    total += pontos[i - 1].distanceTo(pontos[i]);
  }
  return total;
}

function atualizarBotaoMedicao() {
  if (medicaoBotao) medicaoBotao.classList.toggle('ativo', medicaoAtiva);
}

function limparMedicao() {
  medicaoPontos = [];
  medicaoLayer.clearLayers();
  medicaoLinha = null;
  medicaoTooltip = null;
}

function atualizarDesenhoMedicao(pontoPreview) {
  var pontosLinha = medicaoPontos.slice();
  if (pontoPreview && pontosLinha.length) pontosLinha.push(pontoPreview);

  if (medicaoLinha) medicaoLayer.removeLayer(medicaoLinha);
  if (pontosLinha.length > 1) {
    medicaoLinha = L.polyline(pontosLinha, {
      pane: 'medicaoPane',
      color: '#111827',
      weight: 3,
      opacity: 0.95,
      dashArray: '8,6'
    }).addTo(medicaoLayer);
  }

  if (medicaoTooltip) medicaoLayer.removeLayer(medicaoTooltip);
  if (pontosLinha.length) {
    var total = distanciaTotalMedicao(pontosLinha);
    var texto = formatarDistanciaMedicao(total);
    medicaoTooltip = L.marker(pontosLinha[pontosLinha.length - 1], {
      pane: 'medicaoPane',
      interactive: false,
      icon: L.divIcon({
        className: 'medicao-tooltip-icon',
        html: '<span class="medicao-tooltip">' + texto + '</span>',
        iconSize: [1, 1],
        iconAnchor: [0, 0]
      })
    }).addTo(medicaoLayer);
  }
}

function finalizarMedicao() {
  medicaoAtiva = false;
  map.dragging.enable();
  map.doubleClickZoom.enable();
  atualizarBotaoMedicao();
  atualizarDesenhoMedicao();
}

function alternarMedicao() {
  medicaoAtiva = !medicaoAtiva;
  atualizarBotaoMedicao();

  if (medicaoAtiva) {
    if (typeof anotacaoFerramenta !== 'undefined' && anotacaoFerramenta) {
      ativarFerramentaAnotacao(anotacaoFerramenta);
    }
    limparMedicao();
    map.dragging.disable();
    map.doubleClickZoom.disable();
  } else {
    finalizarMedicao();
  }
}

function adicionarPontoMedicao(e) {
  if (!medicaoAtiva) return;
  if (e.originalEvent) {
    L.DomEvent.preventDefault(e.originalEvent);
    L.DomEvent.stopPropagation(e.originalEvent);
  }
  if (e.originalEvent && e.originalEvent.detail >= 2) {
    finalizarMedicao();
    return;
  }

  medicaoPontos.push(e.latlng);
  L.circleMarker(e.latlng, {
    pane: 'medicaoPane',
    radius: 4,
    color: '#111827',
    weight: 2,
    fillColor: '#ffffff',
    fillOpacity: 1
  }).addTo(medicaoLayer);
  atualizarDesenhoMedicao();
  if (medicaoPontos.length >= 2) finalizarMedicao();
}

function previewMedicao(e) {
  if (!medicaoAtiva || !medicaoPontos.length) return;
  atualizarDesenhoMedicao(e.latlng);
}

var MedicaoControl = L.Control.extend({
  options: {
    position: 'topleft'
  },

  onAdd: function(map) {
    var container = L.DomUtil.create('div', 'leaflet-bar medicao-control');
    medicaoBotao = L.DomUtil.create('button', 'medicao-btn', container);
    medicaoBotao.type = 'button';
    medicaoBotao.title = 'Medir distância';
    medicaoBotao.textContent = 'Régua';

    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.on(medicaoBotao, 'click', function(e) {
      L.DomEvent.preventDefault(e);
      alternarMedicao();
    });

    return container;
  }
});

map.addControl(new MedicaoControl());
map.on('click', adicionarPontoMedicao);
map.on('mousemove', previewMedicao);
map.on('dblclick', function(e) {
  if (!medicaoAtiva) return;
  if (e.originalEvent) {
    L.DomEvent.preventDefault(e.originalEvent);
    L.DomEvent.stopPropagation(e.originalEvent);
  }
  finalizarMedicao();
});
map.getContainer().addEventListener('contextmenu', function(e) {
  if (!medicaoAtiva) return;
  e.preventDefault();
  e.stopPropagation();
  finalizarMedicao();
}, true);

// ---- ESCALA GRÁFICA DINÂMICA ----
L.control.scale({
  position: 'bottomleft',
  maxWidth: 200,
  metric: true,
  imperial: false,
  updateWhenIdle: false
}).addTo(map);

// ---- SÍMBOLO DE NORTE (ROSA DOS VENTOS) ----
var NortheArrowControl = L.Control.extend({
  options: {
    position: 'bottomleft'
  },

  onAdd: function(map) {
    var container = L.DomUtil.create('div', 'north-arrow-control');
    
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 120');
    svg.setAttribute('width', '45');
    svg.setAttribute('height', '53');
    
    var backgroundCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    backgroundCircle.setAttribute('cx', '50');
    backgroundCircle.setAttribute('cy', '60');
    backgroundCircle.setAttribute('r', '46');
    backgroundCircle.setAttribute('fill', 'rgba(255, 255, 255, 0.82)');
    
    // Triângulo principal (norte) - preenchido
    var mainTriangle = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    mainTriangle.setAttribute('points', '50,35 78,91 50,72 22,91');
    mainTriangle.setAttribute('fill', '#1f2937');
    
    // Letra "N" no topo da seta
    var text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', '50');
    text.setAttribute('y', '32');
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('font-size', '43');
    text.setAttribute('font-weight', 'bold');
    text.setAttribute('fill', '#1f2937');
    text.textContent = 'N';
    
    svg.appendChild(backgroundCircle);
    svg.appendChild(mainTriangle);
    svg.appendChild(text);
    
    container.appendChild(svg);
    
    L.DomEvent.disableClickPropagation(container);
    
    return container;
  }
});

map.addControl(new NortheArrowControl());

// ---- LOGO INSTITUCIONAL NO MAPA ----
var LogoMapaControl = L.Control.extend({
  options: {
    position: 'topright'
  },

  onAdd: function(map) {
    var container = L.DomUtil.create('div', 'logo-mapa-control');
    var img = L.DomUtil.create('img', '', container);
    img.src = 'data/Logo_GOINFRA_DPL_2025.png';
    img.alt = 'GOINFRA DPL Governo de Goiás';

    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);

    return container;
  }
});

map.addControl(new LogoMapaControl());

  map.on('zoomend', function() {
    atualizarVisibilidadeRotulos();
    atualizarVisibilidadeRotulosSRE();
    atualizarVisibilidadeRotulosObras();
    atualizarVisibilidadeIconesAeroObras();
    desenharAero();
  });

  var municipiosData = null;
  var localidadesData = null;
  var areasAmbientaisData = null;
  var areasUrbanasData = null;
  var areaInfluenciaData = null;
  var bufferData = { type: 'FeatureCollection', features: [] };
  var bufferLayer = null;
  var bufferFiltroAtivo = false;
  var ferroviasData = null;
  // Ferrovias pela engrenagem (22/12/2026): nome da ferrovia (campo nome) -> false = desmarcada; sem a chave = marcada.
  var ferroviasSel = {};
  function ferroviasDaBase() {
    var por = {};
    ((ferroviasData && ferroviasData.features) || []).forEach(function(f) {
      var n = valorSeguro(f, 'nome') || 'Sem nome';
      if (!por[n]) por[n] = { nome: n, km: 0, emObra: 0, total: 0 };
      por[n].km += Number(valorSeguro(f, 'extensao')) || 0;
      por[n].total++;
      if (/obra/i.test(valorSeguro(f, 'tip_situac') || '')) por[n].emObra++;
    });
    return Object.keys(por).map(function(k) { return por[k]; }).sort(function(a, b) { return b.km - a.km; });
  }
  function ferroviaMarcada(nome) { return ferroviasSel[nome || 'Sem nome'] !== false; }
  function resumoFerrovias() {
    var todas = ferroviasDaBase();
    if (!todas.length) return 'todas as ferrovias';
    var marcadas = todas.filter(function(f) { return ferroviaMarcada(f.nome); });
    if (marcadas.length === todas.length) return 'todas as ferrovias';
    if (!marcadas.length) return 'nenhuma ferrovia marcada';
    if (marcadas.length <= 2) return marcadas.map(function(f) { var m = /- (\S+)$/.exec(f.nome); return m ? m[1] : f.nome; }).join(' · ');
    return marcadas.length + ' de ' + todas.length + ' ferrovias';
  }
  function montarListaFerrovias() {
    var lista = document.getElementById('listaFerrovias');
    if (!lista) return;
    lista.innerHTML = '<div class="cl-acoes"><button type="button" data-acao="todos">Marcar todas</button><button type="button" data-acao="nenhum">Desmarcar todas</button></div>' +
      ferroviasDaBase().map(function(f) {
        var rot = f.nome + (f.emObra && f.emObra === f.total ? ' (em obra)' : '');
        return caixaConfig(f.nome, rot, ferroviaMarcada(f.nome), { qtd: formatarNumeroPopup(f.km, 0) + ' km' });
      }).join('') +
      '<div class="cl-nota">Extensão em Goiás.</div>';
  }
  var ferroviasLayer = null;
  var ferroviasFiltroAtivo = false;
  // Polo Goiânia (13/11/2026): trechos estaduais delegados à União para concessão pela ANTT (Convênio de Delegação nº 08/2023),
  // montados da sre_base (SIPLAWEB/DADOS/polo_goiania/gerar_polo_goiania.sql). O arquivo é lido só quando a camada é ligada.
  var poloGoianiaData = null, poloGoianiaLayer = null, poloGoianiaFiltroAtivo = false, poloGoianiaCarga = null;
  var CORES_POLO_GOIANIA = { POLO01: '#7c3aed', POLO02: '#0891b2', POLO03: '#db2777', POLO04: '#65a30d', POLO05: '#ca8a04' };
  // Concessões (17/11/2026): os 3 lotes do Relatório Técnico 2026 (GOINFRA/DPL), que contêm o Polo Goiânia original e o
  // ampliam; desenho da sre_base, extensões do estudo (SIPLAWEB/DADOS/polo_goiania/gerar_concessoes.sql). Uma feição por
  // peça; cor e legenda por eixo (Tabela 23 do estudo). Camada separada do Polo Goiânia; arquivo lido só ao ligar.
  var concessoesData = null, concessoesLayer = null, concessoesFiltroAtivo = false, concessoesCarga = null;
  // Botão grande Polo Goiânia com engrenagem (22/12/2026; antes, 18/11, um ciclo de 4 estados com as Concessões): pedido
  // do chefe do usuário, o botão é só do Polo Goiânia; liga/desliga e a engrenagem escolhe os trechos do Polo (todos
  // marcados de início). As Concessões saíram do mapa (código e data/concessoes.geojson ficam, sem botão).
  var concessoesLigado = false;
  var concessoesSoAmpliacao = false;
  var poloTrechosSel = {};   // GEOCOD do trecho: false = desmarcado (sem a chave = marcado)
  // Estrada Parque (03/12/2026): Estrada Parque Nascentes do Araguaia, GO-341 km 82–105 em Mineiros (Projeto de Lei
  // nº 209/2026, ALEGO). Desenho enviado pelo usuário (04/12): 341EGO0010 km 3,08–29,44 da sre_base (SIPLAWEB/DADOS/estrada_parque/gerar_estrada_parque_trecho.py).
  // Arquivo lido só ao ligar; ao ligar, o mapa enquadra o trecho.
  var estradaParqueData = null, estradaParqueLayer = null, estradaParqueFiltroAtivo = false, estradaParqueCarga = null;
  var COR_ESTRADA_PARQUE = '#4ade80';
  function aplicarItensConcessoes() {
    poloGoianiaFiltroAtivo = concessoesLigado;
    concessoesFiltroAtivo = false;
  }
  // Usado pela tabela de atributos ("Filtrar o mapa"): só o Polo Goiânia tem botão.
  function definirModoConcessoes(modo) {
    concessoesLigado = modo === 'polo';
    aplicarItensConcessoes();
  }
  function trechoPoloMarcado(cod) { return poloTrechosSel[cod] !== false; }
  function resumoItensConcessoes() {
    var feicoes = (poloGoianiaData && poloGoianiaData.features) || [];
    var desmarcados = Object.keys(poloTrechosSel).filter(function(k) { return poloTrechosSel[k] === false; }).length;
    if (!desmarcados) return 'todos os trechos';
    var marcados = feicoes.filter(function(f) { return trechoPoloMarcado(valorSeguro(f, 'GEOCOD')); });
    if (!marcados.length) return 'nenhum trecho marcado';
    if (marcados.length <= 2) return marcados.map(function(f) { return valorSeguro(f, 'trecho'); }).join(' · ');
    return marcados.length + ' de ' + feicoes.length + ' trechos';
  }
  function ehTrechoDoPolo(f) { return /^Polo Goi/.test(valorSeguro(f, 'origem')); }
  // Peças das Concessões que valem no estado atual (todas, ou só as que não são do Polo Goiânia original).
  function feicoesConcessoesDoModo(colecao, soAmpliacao) {
    var feicoes = (colecao && colecao.features) || [];
    return soAmpliacao ? feicoes.filter(function(f) { return !ehTrechoDoPolo(f); }) : feicoes;
  }
  var CORES_CONCESSOES = { L1E1: '#ca8a04', L1E2: '#65a30d', L2E1: '#0891b2', L2E2: '#2563eb', L3E1: '#7c3aed', L3E2: '#c026d3', L3E3: '#db2777' };
  var extraBaseLayer = null;
  var extraBaseFiltroAtivo = false;
  var hidrografiaLayer = null;
  var hidrografiaFiltroAtivo = false;
  var sreBaseData = null;
  var sreBaseCoincidenciasIndex = null;
  var extraBaseData = null;
  var sreData = null;
  var obrasPontosData = null;
  var obrasPontosBaseData = null;
  var obrasPontosCoordenadasData = null;
  var aeroData = null;
  var aeroObrasData = null;
  var pedagiosData = null;
  var oaeData = null;
  var estadosData = null;
  var snvData = null;

  var estadosLayer = null;
  var municipiosLayer = null;
  var localidadesLayer = null;
  var areasAmbientaisLayer = null;
  var areasUrbanasLayer = null;
  var areaInfluenciaLayer = null;
  var sreBaseLayer = null;
  var sreBaseLabelLayer = null;
  var snvLabelLayer = null;
  var obrasPontosLayer = null;
  var aeroLayer = null;
  var aeroObrasIconLayer = null;
  var aeroObrasClusterRefs = [];
  var pedagiosLayer = null;
  var pedagiosFiltroAtivo = false;
  var pedagioTipoFiltro = '';
  var pedagioContratoFiltro = '';
  // Rotas dos pedágios (22/12/2026): campo ROTA de data/pedagios.geojson = nome oficial da ANTT (Rota do Pequi, Rota Verde...)
  // ou, sem nome oficial, a concessionária. Cada rota com a sua cor no ícone; a engrenagem do botão escolhe as rotas.
  var ROTAS_PEDAGIO = [
    ['Rota do Pequi', '#ca8a04'], ['Rota Verde', '#16a34a'], ['Rota Agro', '#0891b2'], ['Rota Sertaneja', '#b45309'],
    ['Ecovias do Araguaia', '#2563eb'], ['Ecovias do Cerrado', '#c026d3'], ['Ecovias Minas Goiás', '#db2777'],
    ['Consórcio Caminho do Sol', '#ea580c'], ['Via 040 (desativada)', '#6b7280']
  ];
  var pedagioRotasSel = {};   // rota: false = desmarcada (sem a chave = marcada)
  // Faixa nas rodovias (22/12/2026): percurso de cada rota pelas rodovias ligando as praças (data/pedagios_rotas.geojson)
  // numa faixa semitransparente na cor da rota, por baixo das rodovias. Ligada por padrão; o link da lista desliga.
  var pedagioFaixaLigada = true;
  var pedagiosFaixaLayer = null;
  var svgPedagioTexto = null, iconesPedagioCor = {};
  function corRotaPedagio(rota) {
    for (var i = 0; i < ROTAS_PEDAGIO.length; i++) if (ROTAS_PEDAGIO[i][0] === rota) return ROTAS_PEDAGIO[i][1];
    return '#9d55ff';
  }
  // Ícone da praça na cor da rota: o SVG roxo com o fundo (#9d55ff) trocado; antes de o SVG chegar, o roxo original.
  function urlIconePedagio(cor) {
    if (!svgPedagioTexto || !cor) return CONFIG_PEDAGIO.icone;
    if (!iconesPedagioCor[cor]) iconesPedagioCor[cor] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgPedagioTexto.replace(/#9d55ff/gi, cor));
    return iconesPedagioCor[cor];
  }
  function rotaMarcadaPedagio(rota) { return pedagioRotasSel[rota] !== false; }
  function resumoRotasPedagio() {
    var marcadas = ROTAS_PEDAGIO.filter(function(r) { return rotaMarcadaPedagio(r[0]); });
    if (marcadas.length === ROTAS_PEDAGIO.length) return 'todas as rotas';
    if (!marcadas.length) return 'nenhuma rota marcada';
    if (marcadas.length <= 2) return marcadas.map(function(r) { return r[0]; }).join(' · ');
    return marcadas.length + ' de ' + ROTAS_PEDAGIO.length + ' rotas';
  }
  function montarListaPedagios() {
    var lista = document.getElementById('listaPedagios');
    if (!lista) return;
    var qtd = {};
    ((pedagiosData && pedagiosData.features) || []).forEach(function(f) { var r = valorSeguro(f, 'ROTA'); qtd[r] = (qtd[r] || 0) + 1; });
    lista.innerHTML = '<div class="cl-acoes"><button type="button" data-acao="todos">Marcar todas</button><button type="button" data-acao="nenhum">Desmarcar todas</button></div>' +
      '<div class="cl-acoes"><button type="button" data-acao="faixa">' + (pedagioFaixaLigada ? 'Ocultar faixa nas rodovias' : 'Mostrar faixa nas rodovias') + '</button></div>' +
      ROTAS_PEDAGIO.map(function(r) { return caixaConfig(r[0], r[0], rotaMarcadaPedagio(r[0]), { cor: urlIconePedagio(r[1]), qtd: qtd[r[0]] || 0 }); }).join('');
  }
  var oaeLayer = null;
  var snvLayer = null;
  var obrasLabelLayer = null;
  var regraLayers = [];
  var rotulosObrasPrintAtivos = false;
  var registrosZoomTabelaCompleta = [];
  var destaqueTabelaCompletaLayer = null;
  var destaqueTabelaCompletaTimerId = null;
  var htmlPainelAntesListaCompleta = '';
  var destaqueCliqueLayer = null;
  var destaqueCliqueTimerId = null;

  var programaAtivo = '';
  var programas = [];

    var servicosAtivos = {
      FUNDEINFRA: true,
      DOR: true,
      DMA: true,
      DPJ: true,
      DPL: true,
      TARE: true,
      DOC: true,
      DSV: true,
      GME: true,
      GMK: true,
      GMM: true,
      GMP: true,
      PGE1: true,
      GPP: true,
      PGE3: true,
      PGE4: true
    };
    var servicoFiltroAtivo = '';

  var anotacoesLayer = L.featureGroup().addTo(map);
  var anotacoesHistorico = [];
  var anotacaoFerramenta = null;
  var anotacaoInicio = null;
  var anotacaoPreview = null;
  var anotacaoMedicaoTooltip = null;
  var anotacaoMedicaoPontosPreview = [];
  var anotacaoLinhaPontos = [];
  var anotacaoMedicaoFormaModo = null;
  var legendaAnotacoesAtiva = false;
  var ANOTACOES_STORAGE_KEY = 'mapa_pop2_anotacoes_v1';
  var estiloAnotacao = Object.assign({}, ESTILO_ANOTACAO_PADRAO);
  var estiloTextoAnotacao = Object.assign({}, ESTILO_TEXTO_ANOTACAO_PADRAO);
  var estiloPontoAnotacao = Object.assign({}, ESTILO_PONTO_ANOTACAO_PADRAO);

  function setStatusAnotacao(texto) {
    var status = document.getElementById('drawStatus');
    if (status) status.textContent = texto;
  }

  function valorCampo(id, padrao) {
    var campo = document.getElementById(id);
    return campo && campo.value ? campo.value : padrao;
  }

  function lerEstiloFormaAnotacao() {
    var cor = valorCampo('drawCorLinha', estiloAnotacao.color);
    var espessura = parseInt(valorCampo('drawEspessuraLinha', estiloAnotacao.weight), 10);
    var opacidadePreenchimento = parseInt(valorCampo('drawOpacidadePreenchimento', estiloAnotacao.fillOpacity * 100), 10);
    if (!isFinite(espessura)) espessura = estiloAnotacao.weight;
    if (!isFinite(opacidadePreenchimento)) opacidadePreenchimento = estiloAnotacao.fillOpacity * 100;
    return {
      pane: 'anotacoesPane',
      color: cor,
      weight: Math.max(1, Math.min(12, espessura)),
      opacity: 0.95,
      fillColor: cor,
      fillOpacity: Math.max(0, Math.min(100, opacidadePreenchimento)) / 100
    };
  }

  function lerEstiloTextoAnotacao() {
    var tamanho = parseInt(valorCampo('drawTamanhoTexto', estiloTextoAnotacao.tamanho), 10);
    if (!isFinite(tamanho)) tamanho = estiloTextoAnotacao.tamanho;
    return {
      cor: valorCampo('drawCorTexto', estiloTextoAnotacao.cor),
      tamanho: Math.max(8, Math.min(36, tamanho))
    };
  }

  function lerEstiloPontoAnotacao() {
    var tamanho = parseInt(valorCampo('drawTamanhoPonto', estiloPontoAnotacao.tamanho), 10);
    if (!isFinite(tamanho)) tamanho = estiloPontoAnotacao.tamanho;
    return {
      formato: valorCampo('drawFormatoPonto', estiloPontoAnotacao.formato),
      tamanho: Math.max(6, Math.min(34, tamanho))
    };
  }

  function atualizarIndicadoresEstiloAnotacao() {
    var espessuraValor = document.getElementById('drawEspessuraValor');
    var opacidadeValor = document.getElementById('drawOpacidadeValor');
    var tamanhoPontoValor = document.getElementById('drawTamanhoPontoValor');
    var tamanhoValor = document.getElementById('drawTamanhoTextoValor');
    var estiloForma = lerEstiloFormaAnotacao();
    if (espessuraValor) espessuraValor.textContent = estiloForma.weight + ' px';
    if (opacidadeValor) opacidadeValor.textContent = Math.round(estiloForma.fillOpacity * 100) + '%';
    if (tamanhoPontoValor) tamanhoPontoValor.textContent = lerEstiloPontoAnotacao().tamanho + ' px';
    if (tamanhoValor) tamanhoValor.textContent = lerEstiloTextoAnotacao().tamanho + ' px';
  }

  function estiloFormaPorProps(props) {
    return Object.assign({}, estiloAnotacao, props && props.estilo ? props.estilo : {});
  }

  function estiloTextoPorProps(props) {
    return Object.assign({}, estiloTextoAnotacao, props && props.estiloTexto ? props.estiloTexto : {});
  }

  function estiloPontoPorProps(props) {
    return Object.assign({}, estiloPontoAnotacao, props && props.estiloPonto ? props.estiloPonto : {});
  }

  function estiloFormaDaCamada(layer) {
    var opcoes = layer.options || {};
    return {
      color: opcoes.color || estiloAnotacao.color,
      weight: opcoes.weight || estiloAnotacao.weight,
      opacity: opcoes.opacity == null ? estiloAnotacao.opacity : opcoes.opacity,
      fillColor: opcoes.fillColor || opcoes.color || estiloAnotacao.fillColor,
      fillOpacity: opcoes.fillOpacity == null ? estiloAnotacao.fillOpacity : opcoes.fillOpacity,
      dashArray: opcoes.dashArray || ''
    };
  }

  function nomeTipoAnotacao(tipo) {
    if (tipo === 'linha') return 'Linha';
    if (tipo === 'poligono') return 'Polígono';
    if (tipo === 'medicao') return 'Medição';
    if (tipo === 'ponto') return 'Ponto';
    if (tipo === 'retangulo') return 'Retângulo';
    if (tipo === 'circulo') return 'Círculo';
    if (tipo === 'texto') return 'Texto';
    return 'Anotação';
  }

  function solicitarNomeLegendaAnotacao(tipo, padrao) {
    var nome = window.prompt('Nome para aparecer na legenda (' + nomeTipoAnotacao(tipo) + '):', padrao || '');
    if (nome === null) return padrao || '';
    nome = nome.trim();
    if (nome) {
      legendaAnotacoesAtiva = true;
      atualizarBotaoLegendaAnotacoes();
    }
    return nome;
  }

  function atualizarBotaoLegendaAnotacoes() {
    var botao = document.getElementById('toggleLegendaAnotacoes');
    if (!botao) return;
    botao.classList.toggle('ativo-filtro', legendaAnotacoesAtiva);
    botao.textContent = legendaAnotacoesAtiva ? 'Legenda das anotações: ligada' : 'Legenda das anotações: desligada';
  }

  function estiloCssCor(cor, fallback) {
    return String(cor || fallback || '#111827').replace(/[^#(),.%\w\s-]/g, '');
  }

  function corHexParaRgba(cor, opacidade) {
    cor = String(cor || '#111827').trim();
    opacidade = Math.max(0, Math.min(1, Number(opacidade)));
    var match = cor.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!match) return cor;
    var hex = match[1];
    if (hex.length === 3) {
      hex = hex.split('').map(function(ch) { return ch + ch; }).join('');
    }
    var r = parseInt(hex.slice(0, 2), 16);
    var g = parseInt(hex.slice(2, 4), 16);
    var b = parseInt(hex.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + opacidade.toFixed(2) + ')';
  }

  function classeFormatoPonto(formato) {
    if (formato === 'quadrado') return ' anotacao-ponto-quadrado';
    if (formato === 'losango') return ' anotacao-ponto-losango';
    if (formato === 'triangulo') return ' anotacao-ponto-triangulo';
    return ' anotacao-ponto-circulo';
  }

  function simboloLegendaAnotacao(tipo, extra) {
    extra = extra || {};
    var estilo = extra.estilo || {};
    var estiloTexto = extra.estiloTexto || {};
    var cor = estiloCssCor(estilo.color, estiloTexto.cor || '#111827');
    var espessura = Math.max(1, Math.min(12, Number(estilo.weight) || 3));
    var preenchimento = estiloCssCor(estilo.fillColor, cor);
    var opacidade = estilo.fillOpacity == null ? 0.14 : Math.max(0, Math.min(1, Number(estilo.fillOpacity)));

    if (tipo === 'linha' || tipo === 'medicao') {
      var tracejado = tipo === 'medicao' ? ';border-top-style:dashed' : '';
      return '<span class="legenda-anotacao-simbolo"><span class="legenda-anotacao-linha" style="border-top-color:' + cor + ';border-top-width:' + espessura + 'px' + tracejado + '"></span></span>';
    }
    if (tipo === 'ponto') {
      var ponto = extra.estiloPonto || {};
      var tamanho = Math.max(8, Math.min(22, Number(ponto.tamanho) || 14));
      return '<span class="legenda-anotacao-simbolo"><span class="anotacao-ponto-shape' + classeFormatoPonto(ponto.formato) + '" style="width:' + tamanho + 'px;height:' + tamanho + 'px;border-color:' + cor + ';border-width:' + espessura + 'px;background:' + corHexParaRgba(preenchimento, opacidade) + '"></span></span>';
    }
    if (tipo === 'retangulo' || tipo === 'poligono') {
      return '<span class="legenda-anotacao-simbolo"><span class="legenda-anotacao-retangulo" style="border-color:' + cor + ';border-width:' + espessura + 'px;background:' + corHexParaRgba(preenchimento, opacidade) + '"></span></span>';
    }
    if (tipo === 'circulo') {
      return '<span class="legenda-anotacao-simbolo"><span class="legenda-anotacao-circulo" style="border-color:' + cor + ';border-width:' + espessura + 'px;background:' + corHexParaRgba(preenchimento, opacidade) + '"></span></span>';
    }
    return '<span class="legenda-anotacao-simbolo"><span class="legenda-anotacao-texto" style="color:' + cor + '">T</span></span>';
  }

  function renderizarLegendaAnotacoes() {
    var bloco = document.getElementById('blocoLegendaAnotacoes');
    var alvo = document.getElementById('legendaAnotacoes');
    if (!bloco || !alvo) return;

    alvo.innerHTML = '';
    if (!legendaAnotacoesAtiva) {
      bloco.style.display = 'none';
      return;
    }

    var total = 0;
    anotacoesLayer.eachLayer(function(layer) {
      var extra = layer._anotacaoExtra || {};
      if (layer._anotacaoTipo === 'texto') return;
      var nome = String(extra.nomeLegenda || '').trim();
      if (!nome) return;

      var item = document.createElement('div');
      item.className = 'legenda-item legenda-anotacao-item';
      item.innerHTML = simboloLegendaAnotacao(layer._anotacaoTipo, extra) +
        '<span class="legenda-texto">' + escaparHtml(nome) + '</span>';
      alvo.appendChild(item);
      total++;
    });

    bloco.style.display = total ? '' : 'none';
  }

  function nomeArquivoSeguroAnotacao(nome) {
    return String(nome || '')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  function limparPreviewAnotacao() {
    if (anotacaoPreview) {
      map.removeLayer(anotacaoPreview);
      anotacaoPreview = null;
    }
    if (anotacaoMedicaoTooltip) {
      map.removeLayer(anotacaoMedicaoTooltip);
      anotacaoMedicaoTooltip = null;
    }
    anotacaoMedicaoPontosPreview.forEach(function(layer) {
      map.removeLayer(layer);
    });
    anotacaoMedicaoPontosPreview = [];
    anotacaoInicio = null;
    anotacaoLinhaPontos = [];
  }

  function limparPreviewMedicoesAnotacao() {
    if (anotacaoMedicaoTooltip) {
      map.removeLayer(anotacaoMedicaoTooltip);
      anotacaoMedicaoTooltip = null;
    }
    anotacaoMedicaoPontosPreview.forEach(function(layer) {
      map.removeLayer(layer);
    });
    anotacaoMedicaoPontosPreview = [];
  }

  function atualizarBotoesAnotacao() {
    var ids = {
      linha: 'drawLinha',
      poligono: 'drawPoligono',
      medicao: 'drawMedicao',
      ponto: 'drawPonto',
      retangulo: 'drawRetangulo',
      circulo: 'drawCirculo',
      texto: 'drawTexto',
      malha: 'drawMalha'
    };
    Object.keys(ids).forEach(function(chave) {
      var botao = document.getElementById(ids[chave]);
      if (botao) botao.classList.toggle('ativo-filtro', anotacaoFerramenta === chave);
    });
  }

  function escaparHtml(valor) {
    return String(valor || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function criarIconeTextoAnotacao(texto, estiloTexto) {
    estiloTexto = Object.assign({}, estiloTextoAnotacao, estiloTexto || {});
    var tamanho = Number(estiloTexto.tamanho || estiloTextoAnotacao.tamanho);
    var rotacao = Number(estiloTexto.rotacao) || 0;
    var style = 'color:' + escaparHtml(estiloTexto.cor) + ';' +
      'font-size:' + tamanho + 'px;' +
      'border-color:' + escaparHtml(estiloTexto.cor) + ';' +
      'transform:rotate(' + rotacao + 'deg);';
    return L.divIcon({
      className: 'anotacao-texto-icon',
      html: '<span class="anotacao-texto" style="' + style + '">' + escaparHtml(texto) + '</span>',
      iconSize: [1, 1],
      iconAnchor: [0, 0]
    });
  }

  function anguloEntreLatLngs(origem, destino) {
    if (!origem || !destino) return 0;
    var p1 = map.latLngToLayerPoint(origem);
    var p2 = map.latLngToLayerPoint(destino);
    if (p1.equals && p1.equals(p2)) return 0;
    return Math.round(Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI);
  }

  function rotacaoTextoLegivel(angulo) {
    var rotacao = Number(angulo) || 0;
    while (rotacao > 180) rotacao -= 360;
    while (rotacao < -180) rotacao += 360;
    if (rotacao > 90) rotacao -= 180;
    if (rotacao < -90) rotacao += 180;
    return rotacao;
  }

  function destinoLatLng(centro, metros, graus) {
    var raioTerra = 6378137;
    var brng = graus * Math.PI / 180;
    var lat1 = centro.lat * Math.PI / 180;
    var lng1 = centro.lng * Math.PI / 180;
    var distanciaAngular = metros / raioTerra;
    var lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(distanciaAngular) +
      Math.cos(lat1) * Math.sin(distanciaAngular) * Math.cos(brng)
    );
    var lng2 = lng1 + Math.atan2(
      Math.sin(brng) * Math.sin(distanciaAngular) * Math.cos(lat1),
      Math.cos(distanciaAngular) - Math.sin(lat1) * Math.sin(lat2)
    );
    return L.latLng(lat2 * 180 / Math.PI, lng2 * 180 / Math.PI);
  }

  function formatarCoordenadasMedicao(latlng) {
    return 'Lat: ' + latlng.lat.toFixed(6).replace('.', ',') +
      ' | Lon: ' + latlng.lng.toFixed(6).replace('.', ',');
  }

  function criarIconePontoAnotacao(estiloForma, estiloPonto) {
    estiloForma = Object.assign({}, estiloAnotacao, estiloForma || {});
    estiloPonto = Object.assign({}, estiloPontoAnotacao, estiloPonto || {});
    var tamanho = Number(estiloPonto.tamanho || estiloPontoAnotacao.tamanho);
    var borda = Number(estiloForma.weight || estiloAnotacao.weight);
    var cor = estiloCssCor(estiloForma.color, '#e11d48');
    var preenchimento = corHexParaRgba(estiloForma.fillColor || estiloForma.color, estiloForma.fillOpacity == null ? 0.14 : estiloForma.fillOpacity);
    var style = 'width:' + tamanho + 'px;height:' + tamanho + 'px;' +
      'border-color:' + cor + ';border-width:' + borda + 'px;' +
      'background:' + preenchimento + ';';
    return L.divIcon({
      className: 'anotacao-ponto-icon',
      html: '<span class="anotacao-ponto-shape' + classeFormatoPonto(estiloPonto.formato) + '" style="' + style + '"></span>',
      iconSize: [tamanho + borda * 2, tamanho + borda * 2],
      iconAnchor: [(tamanho + borda * 2) / 2, (tamanho + borda * 2) / 2]
    });
  }

  function criarIconeKmRodoviaAnotacao(texto, estiloForma, estiloPonto, estiloTexto, latlng) {
    estiloForma = Object.assign({}, estiloAnotacao, estiloForma || {});
    estiloPonto = Object.assign({}, estiloPontoAnotacao, estiloPonto || {});
    estiloTexto = Object.assign({}, estiloTextoAnotacao, estiloTexto || {});
    var tamanho = Number(estiloPonto.tamanho || estiloPontoAnotacao.tamanho);
    var borda = Number(estiloForma.weight || estiloAnotacao.weight);
    var cor = estiloCssCor(estiloForma.color, '#e11d48');
    var corTexto = estiloCssCor(estiloTexto.cor, estiloTextoAnotacao.cor);
    var tamanhoTexto = Number(estiloTexto.tamanho || estiloTextoAnotacao.tamanho);
    var preenchimento = corHexParaRgba(estiloForma.fillColor || estiloForma.color, estiloForma.fillOpacity == null ? 0.14 : estiloForma.fillOpacity);
    var pontoStyle = 'width:' + tamanho + 'px;height:' + tamanho + 'px;' +
      'border-color:' + cor + ';border-width:' + borda + 'px;' +
      'background:' + preenchimento + ';';
    var textoStyle = 'color:' + corTexto + ';font-size:' + tamanhoTexto + 'px;';
    var tamanhoIcone = tamanho + borda * 2;
    var coordsHtml = latlng ?
      '<span class="anotacao-km-coord">Lat: ' + escaparHtml(formatarCoordenadaKm(latlng.lat)) + '</span>' +
      '<span class="anotacao-km-coord">Long: ' + escaparHtml(formatarCoordenadaKm(latlng.lng)) + '</span>' :
      '';
    return L.divIcon({
      className: 'anotacao-km-icon',
      html: '<span class="anotacao-km-wrap">' +
        '<span class="anotacao-ponto-shape' + classeFormatoPonto(estiloPonto.formato) + '" style="' + pontoStyle + '"></span>' +
        '<span class="anotacao-km-label" style="' + textoStyle + '">' +
          '<span class="anotacao-km-titulo">' + escaparHtml(texto) + '</span>' +
          coordsHtml +
        '</span>' +
        '</span>',
      iconSize: [tamanhoIcone, tamanhoIcone],
      iconAnchor: [tamanhoIcone / 2, tamanhoIcone / 2]
    });
  }

  function criarIconeMedicaoAnotacao(texto, estiloTexto) {
    estiloTexto = Object.assign({}, estiloTextoAnotacao, estiloTexto || {});
    var tamanho = Number(estiloTexto.tamanho || estiloTextoAnotacao.tamanho);
    var cor = estiloCssCor(estiloTexto.cor, estiloTextoAnotacao.cor);
    var rotacao = Number(estiloTexto.rotacao) || 0;
    var deslocamento = estiloTexto.ancora === 'inferiorDireito' ? 'translate(10px, 10px)' : 'translate(-50%, -50%)';
    var style = 'color:' + cor + ';' +
      'font-size:' + tamanho + 'px;' +
      'border-color:' + cor + ';' +
      'transform:' + deslocamento + ' rotate(' + rotacao + 'deg);';
    return L.divIcon({
      className: 'medicao-tooltip-icon',
      html: '<span class="medicao-tooltip anotacao-medicao-tooltip" style="' + style + '">' + escaparHtml(texto) + '</span>',
      iconSize: [1, 1],
      iconAnchor: [0, 0]
    });
  }

  function textoMedicaoAnotacao(layer) {
    var extra = layer._anotacaoExtra || {};
    if (extra.texto) return extra.texto;
    return formatarDistanciaMedicao(distanciaTotalMedicao(layer.getLatLngs()));
  }

  function criarPontoExtremoMedicao(latlng, estiloForma) {
    estiloForma = Object.assign({}, estiloAnotacao, estiloForma || {});
    return L.circleMarker(latlng, {
      pane: 'anotacoesPane',
      interactive: false,
      radius: 4,
      color: estiloForma.color || '#111827',
      weight: 2,
      fillColor: '#ffffff',
      fillOpacity: 1
    }).addTo(map);
  }

  function removerPontosExtremosMedicao(layer) {
    if (!layer || !layer._anotacaoMedicaoPontos) return;
    layer._anotacaoMedicaoPontos.forEach(function(ponto) {
      map.removeLayer(ponto);
    });
    layer._anotacaoMedicaoPontos = [];
  }

  function sincronizarPontosExtremosMedicao(layer) {
    if (!layer || layer._anotacaoTipo !== 'medicao') return;
    removerPontosExtremosMedicao(layer);
    var pontos = layer.getLatLngs();
    if (pontos.length < 2) return;
    var estiloForma = estiloFormaPorProps(layer._anotacaoExtra || {});
    layer._anotacaoMedicaoPontos = [
      criarPontoExtremoMedicao(pontos[0], estiloForma),
      criarPontoExtremoMedicao(pontos[pontos.length - 1], estiloForma)
    ];
  }

  function sincronizarMarcadorMedicaoAnotacao(layer) {
    if (!layer || layer._anotacaoTipo !== 'medicao') return;
    var pontos = layer.getLatLngs();
    if (!pontos.length) return;
    sincronizarPontosExtremosMedicao(layer);
    var texto = textoMedicaoAnotacao(layer);
    var estiloTexto = estiloTextoPorProps(layer._anotacaoExtra || {});
    if (layer._anotacaoMedicaoMarcador) {
      layer._anotacaoMedicaoMarcador.setLatLng(pontos[pontos.length - 1]);
      layer._anotacaoMedicaoMarcador.setIcon(criarIconeMedicaoAnotacao(texto, estiloTexto));
      return;
    }
    layer._anotacaoMedicaoMarcador = L.marker(pontos[pontos.length - 1], {
      pane: 'anotacoesTextoPane',
      interactive: true,
      icon: criarIconeMedicaoAnotacao(texto, estiloTexto)
    }).addTo(map);
    layer._anotacaoMedicaoMarcador.on('click', function(e) {
      if (e.originalEvent) {
        L.DomEvent.preventDefault(e.originalEvent);
        L.DomEvent.stopPropagation(e.originalEvent);
      }
      editarMedicaoAnotacao(layer);
    });
  }

  function removerMedicoesFormaAnotacao(layer) {
    if (!layer) return;
    (layer._anotacaoMedicaoFormaLayers || []).forEach(function(item) {
      map.removeLayer(item);
    });
    layer._anotacaoMedicaoFormaLayers = [];
  }

  function adicionarMarcadorMedicaoForma(layer, latlng, texto, rotacao, opcoes) {
    var estiloTexto = estiloTextoPorProps(layer._anotacaoExtra || {});
    estiloTexto.rotacao = rotacao || 0;
    if (opcoes && opcoes.ancora) estiloTexto.ancora = opcoes.ancora;
    var marcador = L.marker(latlng, {
      pane: 'anotacoesTextoPane',
      interactive: false,
      icon: criarIconeMedicaoAnotacao(texto, estiloTexto)
    }).addTo(map);
    layer._anotacaoMedicaoFormaLayers.push(marcador);
  }

  function adicionarMarcadorPreviewMedicao(latlng, texto, rotacao, opcoes) {
    var estiloTexto = lerEstiloTextoAnotacao();
    estiloTexto.rotacao = rotacao || 0;
    if (opcoes && opcoes.ancora) estiloTexto.ancora = opcoes.ancora;
    anotacaoMedicaoPontosPreview.push(L.marker(latlng, {
      pane: 'anotacoesTextoPane',
      interactive: false,
      icon: criarIconeMedicaoAnotacao(texto, estiloTexto)
    }).addTo(map));
  }

  function pontoMedioLatLng(a, b) {
    return L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);
  }

  function adicionarMedicaoSegmentoForma(layer, a, b) {
    adicionarMarcadorMedicaoForma(
      layer,
      pontoMedioLatLng(a, b),
      formatarDistanciaMedicao(a.distanceTo(b)),
      rotacaoTextoLegivel(anguloEntreLatLngs(a, b))
    );
  }

  function adicionarMedicaoSegmentoPreview(a, b) {
    adicionarMarcadorPreviewMedicao(
      pontoMedioLatLng(a, b),
      formatarDistanciaMedicao(a.distanceTo(b)),
      rotacaoTextoLegivel(anguloEntreLatLngs(a, b))
    );
  }

  function areaPoligonoMetrosQuadrados(pontos) {
    if (!pontos || pontos.length < 3) return 0;
    var raioTerra = 6378137;
    var area = 0;
    for (var i = 0; i < pontos.length; i++) {
      var atual = pontos[i];
      var prox = pontos[(i + 1) % pontos.length];
      area += (prox.lng - atual.lng) * Math.PI / 180 *
        (2 + Math.sin(atual.lat * Math.PI / 180) + Math.sin(prox.lat * Math.PI / 180));
    }
    return Math.abs(area * raioTerra * raioTerra / 2);
  }

  function formatarAreaMedicao(area) {
    if (!isFinite(area)) return '0 m²';
    if (area >= 1000000) return (area / 1000000).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }) + ' km²';
    if (area >= 10000) return (area / 10000).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }) + ' ha';
    return area.toLocaleString('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }) + ' m²';
  }

  function centroideLatLng(pontos) {
    if (!pontos || !pontos.length) return null;
    var lat = 0;
    var lng = 0;
    pontos.forEach(function(ponto) {
      lat += ponto.lat;
      lng += ponto.lng;
    });
    return L.latLng(lat / pontos.length, lng / pontos.length);
  }

  function adicionarMedicoesPoligono(layer, pontos, incluirArea) {
    if (!pontos || pontos.length < 2) return;
    if (pontos.length > 2 && pontos[0].equals && pontos[0].equals(pontos[pontos.length - 1])) {
      pontos = pontos.slice(0, -1);
    }
    for (var i = 1; i < pontos.length; i++) {
      adicionarMedicaoSegmentoForma(layer, pontos[i - 1], pontos[i]);
    }
    if (pontos.length > 2) {
      adicionarMedicaoSegmentoForma(layer, pontos[pontos.length - 1], pontos[0]);
      if (incluirArea) {
        adicionarMarcadorMedicaoForma(
          layer,
          centroideLatLng(pontos),
          'Área = ' + formatarAreaMedicao(areaPoligonoMetrosQuadrados(pontos)),
          0
        );
      }
    }
  }

  function atualizarPreviewMedicoesForma(tipo, pontos, incluirArea) {
    limparPreviewMedicoesAnotacao();
    if (!pontos || !pontos.length) return;

    if (tipo === 'linha') {
      for (var i = 1; i < pontos.length; i++) adicionarMedicaoSegmentoPreview(pontos[i - 1], pontos[i]);
      return;
    }

    if (tipo === 'poligono') {
      for (var j = 1; j < pontos.length; j++) adicionarMedicaoSegmentoPreview(pontos[j - 1], pontos[j]);
      if (pontos.length > 2) {
        adicionarMedicaoSegmentoPreview(pontos[pontos.length - 1], pontos[0]);
        if (incluirArea) {
          adicionarMarcadorPreviewMedicao(
            centroideLatLng(pontos),
            'Área = ' + formatarAreaMedicao(areaPoligonoMetrosQuadrados(pontos)),
            0
          );
        }
      }
      return;
    }

    if (tipo === 'retangulo' && pontos.length > 1) {
      var bounds = L.latLngBounds(pontos[0], pontos[1]);
      var nw = bounds.getNorthWest();
      var ne = bounds.getNorthEast();
      var sw = bounds.getSouthWest();
      adicionarMedicaoSegmentoPreview(nw, ne);
      adicionarMedicaoSegmentoPreview(nw, sw);
      return;
    }

    if (tipo === 'circulo' && pontos.length > 1) {
      adicionarMedicaoSegmentoPreview(pontos[0], pontos[1]);
    }
  }

  function sincronizarMedicoesFormaAnotacao(layer) {
    if (!layer || !layer._anotacaoExtra || !layer._anotacaoExtra.medirForma) return;
    removerMedicoesFormaAnotacao(layer);
    layer._anotacaoMedicaoFormaLayers = [];
    var tipo = layer._anotacaoTipo;
    var estiloForma = estiloFormaPorProps(layer._anotacaoExtra);

    if (tipo === 'ponto') {
      adicionarMarcadorMedicaoForma(layer, layer.getLatLng(), formatarCoordenadasMedicao(layer.getLatLng()), 0, {
        ancora: 'inferiorDireito'
      });
      return;
    }

    if (tipo === 'retangulo') {
      var bounds = layer.getBounds();
      var nw = bounds.getNorthWest();
      var ne = bounds.getNorthEast();
      var sw = bounds.getSouthWest();
      adicionarMedicaoSegmentoForma(layer, nw, ne);
      adicionarMedicaoSegmentoForma(layer, nw, sw);
      return;
    }

    if (tipo === 'linha') {
      var pontosLinha = layer.getLatLngs();
      for (var i = 1; i < pontosLinha.length; i++) {
        adicionarMedicaoSegmentoForma(layer, pontosLinha[i - 1], pontosLinha[i]);
      }
      return;
    }

    if (tipo === 'poligono') {
      adicionarMedicoesPoligono(layer, layer.getLatLngs()[0] || [], true);
      return;
    }

    if (tipo === 'circulo') {
      var centro = layer.getLatLng();
      var raio = layer.getRadius();
      var pontoRaio = layer._anotacaoExtra.pontoRaio ?
        L.latLng(layer._anotacaoExtra.pontoRaio[1], layer._anotacaoExtra.pontoRaio[0]) :
        destinoLatLng(centro, raio, 90);
      var linhaRaio = L.polyline([centro, pontoRaio], Object.assign({}, estiloForma, {
        pane: 'anotacoesPane',
        dashArray: '8,6',
        fillOpacity: 0,
        interactive: false
      })).addTo(map);
      layer._anotacaoMedicaoFormaLayers.push(linhaRaio);
      adicionarMarcadorMedicaoForma(layer, pontoMedioLatLng(centro, pontoRaio), formatarDistanciaMedicao(raio), rotacaoTextoLegivel(anguloEntreLatLngs(centro, pontoRaio)));
    }
  }

  function editarMedicaoAnotacao(layer) {
    if (anotacaoFerramenta) return;
    var textoAtual = textoMedicaoAnotacao(layer);
    var novoTexto = window.prompt('Texto da medição:', textoAtual);
    if (novoTexto === null) return;
    novoTexto = novoTexto.trim();
    if (!novoTexto) {
      removerAnotacao(layer);
      return;
    }

    var nomeAtual = layer._anotacaoExtra.nomeLegenda || '';
    var novoNome = solicitarNomeLegendaAnotacao('medicao', nomeAtual);
    layer._anotacaoExtra.texto = novoTexto;
    layer._anotacaoExtra.nomeLegenda = novoNome;
    sincronizarMarcadorMedicaoAnotacao(layer);
    salvarAnotacoesLocal();
  }

  function atualizarPreviewMedicaoAnotacao(pontos) {
    if (anotacaoMedicaoTooltip) {
      map.removeLayer(anotacaoMedicaoTooltip);
      anotacaoMedicaoTooltip = null;
    }
    anotacaoMedicaoPontosPreview.forEach(function(layer) {
      map.removeLayer(layer);
    });
    anotacaoMedicaoPontosPreview = [];
    if (!pontos || !pontos.length) return;
    var texto = formatarDistanciaMedicao(distanciaTotalMedicao(pontos));
    anotacaoMedicaoTooltip = L.marker(pontos[pontos.length - 1], {
      pane: 'anotacoesTextoPane',
      interactive: false,
      icon: criarIconeMedicaoAnotacao(texto, lerEstiloTextoAnotacao())
    }).addTo(map);
    if (pontos.length > 1) {
      var estiloForma = lerEstiloFormaAnotacao();
      anotacaoMedicaoPontosPreview = [
        criarPontoExtremoMedicao(pontos[0], estiloForma),
        criarPontoExtremoMedicao(pontos[pontos.length - 1], estiloForma)
      ];
    }
  }

  function configurarCamadaAnotacao(layer, tipo, extra) {
    layer._anotacaoTipo = tipo;
    layer._anotacaoExtra = extra || {};
    if (tipo === 'texto') {
      layer.on('dragend', salvarAnotacoesLocal);
      layer.on('click', cliqueEditarAnotacao(layer));
    } else if (tipo === 'medicao') {
      sincronizarMarcadorMedicaoAnotacao(layer);
      layer.on('click', function() {
        editarMedicaoAnotacao(layer);
      });
    } else {
      layer.on('click', cliqueEditarAnotacao(layer));
    }
    sincronizarMedicoesFormaAnotacao(layer);
    return layer;
  }

  function adicionarAnotacao(layer, tipo, extra) {
    configurarCamadaAnotacao(layer, tipo, extra);
    anotacoesLayer.addLayer(layer);
    anotacoesHistorico.push(layer);
    salvarAnotacoesLocal();
    renderizarLegendaAnotacoes();
  }

  function removerAnotacao(layer) {
    if (layer && layer._anotacaoMedicaoMarcador) {
      map.removeLayer(layer._anotacaoMedicaoMarcador);
      layer._anotacaoMedicaoMarcador = null;
    }
    removerMedicoesFormaAnotacao(layer);
    removerPontosExtremosMedicao(layer);
    anotacoesLayer.removeLayer(layer);
    anotacoesHistorico = anotacoesHistorico.filter(function(item) {
      return item !== layer;
    });
    salvarAnotacoesLocal();
    renderizarLegendaAnotacoes();
  }

  function latLngsParaCoords(latlngs) {
    return latlngs.map(function(latlng) {
      return [latlng.lng, latlng.lat];
    });
  }

  function coordsParaLatLngs(coords) {
    return coords.map(function(coord) {
      return [coord[1], coord[0]];
    });
  }

  function coordenadasCirculoAproximado(centro, raioMetros) {
    var pontos = [];
    var lat1 = centro.lat * Math.PI / 180;
    var lng1 = centro.lng * Math.PI / 180;
    var distanciaAngular = raioMetros / 6378137;

    for (var i = 0; i <= 72; i++) {
      var bearing = (i * 5) * Math.PI / 180;
      var lat2 = Math.asin(
        Math.sin(lat1) * Math.cos(distanciaAngular) +
        Math.cos(lat1) * Math.sin(distanciaAngular) * Math.cos(bearing)
      );
      var lng2 = lng1 + Math.atan2(
        Math.sin(bearing) * Math.sin(distanciaAngular) * Math.cos(lat1),
        Math.cos(distanciaAngular) - Math.sin(lat1) * Math.sin(lat2)
      );
      pontos.push([lng2 * 180 / Math.PI, lat2 * 180 / Math.PI]);
    }

    return [pontos];
  }

  function camadaAnotacaoParaFeature(layer) {
    var tipo = layer._anotacaoTipo;
    var props = Object.assign({ tipo: tipo }, layer._anotacaoExtra || {});

    if (tipo === 'linha' || tipo === 'medicao') {
      props.estilo = estiloFormaDaCamada(layer);
      var pontosLinha = layer.getLatLngs();
      // Linha pela malha pode ter partes separadas (MultiLineString).
      var variasPartes = pontosLinha.length && Array.isArray(pontosLinha[0]);
      return {
        type: 'Feature',
        properties: props,
        geometry: variasPartes ?
          { type: 'MultiLineString', coordinates: pontosLinha.map(latLngsParaCoords) } :
          { type: 'LineString', coordinates: latLngsParaCoords(pontosLinha) }
      };
    }

    if (tipo === 'ponto') {
      var ponto = layer.getLatLng();
      return {
        type: 'Feature',
        properties: props,
        geometry: { type: 'Point', coordinates: [ponto.lng, ponto.lat] }
      };
    }

    if (tipo === 'retangulo' || tipo === 'poligono') {
      var polygon = layer.toGeoJSON().geometry.coordinates;
      props.estilo = estiloFormaDaCamada(layer);
      return {
        type: 'Feature',
        properties: props,
        geometry: { type: 'Polygon', coordinates: polygon }
      };
    }

    if (tipo === 'circulo') {
      var centro = layer.getLatLng();
      props.raio = layer.getRadius();
      props.centro = [centro.lng, centro.lat];
      props.estilo = estiloFormaDaCamada(layer);
      return {
        type: 'Feature',
        properties: props,
        geometry: {
          type: 'Polygon',
          coordinates: coordenadasCirculoAproximado(centro, props.raio)
        }
      };
    }

    if (tipo === 'texto') {
      var pos = layer.getLatLng();
      return {
        type: 'Feature',
        properties: props,
        geometry: { type: 'Point', coordinates: [pos.lng, pos.lat] }
      };
    }

    return null;
  }

  function exportarAnotacoesGeoJSON() {
    var features = [];
    anotacoesLayer.eachLayer(function(layer) {
      var feature = camadaAnotacaoParaFeature(layer);
      if (feature) features.push(feature);
    });
    return {
      type: 'FeatureCollection',
      features: features
    };
  }

  function salvarAnotacoesLocal() {
    try {
      localStorage.setItem(ANOTACOES_STORAGE_KEY, JSON.stringify(exportarAnotacoesGeoJSON()));
      setStatusAnotacao(anotacoesLayer.getLayers().length + ' anotação(ões) salva(s) no navegador');
      renderizarLegendaAnotacoes();
    } catch (erro) {
      setStatusAnotacao('Não foi possível salvar no navegador');
      console.warn('Falha ao salvar anotações:', erro);
    }
  }

  function criarLayerDeFeatureAnotacao(feature) {
    if (!feature || !feature.geometry) return null;
    var props = feature.properties || {};
    var tipo = props.tipo;
    var geom = feature.geometry;
    var layer = null;
    var estiloForma = estiloFormaPorProps(props);

    if (tipo === 'linha' && geom.type === 'LineString') {
      layer = L.polyline(coordsParaLatLngs(geom.coordinates), estiloForma);
    } else if (tipo === 'linha' && geom.type === 'MultiLineString') {
      layer = L.polyline(geom.coordinates.map(coordsParaLatLngs), estiloForma);
    } else if (tipo === 'medicao' && geom.type === 'LineString') {
      layer = L.polyline(coordsParaLatLngs(geom.coordinates), Object.assign({}, estiloForma, {
        dashArray: estiloForma.dashArray || '8,6'
      }));
    } else if (tipo === 'ponto' && geom.type === 'Point') {
      var latlngPonto = L.latLng(geom.coordinates[1], geom.coordinates[0]);
      var iconePonto = props.rotuloKm ?
        criarIconeKmRodoviaAnotacao(props.rotuloKm, estiloForma, estiloPontoPorProps(props), estiloTextoPorProps(props), latlngPonto) :
        criarIconePontoAnotacao(estiloForma, estiloPontoPorProps(props));
      layer = L.marker(latlngPonto, {
        pane: 'anotacoesPane',
        draggable: false,
        icon: iconePonto
      });
    } else if (tipo === 'retangulo' && geom.type === 'Polygon') {
      layer = L.polygon(coordsParaLatLngs(geom.coordinates[0] || []), estiloForma);
    } else if (tipo === 'poligono' && geom.type === 'Polygon') {
      layer = L.polygon(coordsParaLatLngs(geom.coordinates[0] || []), estiloForma);
    } else if (tipo === 'circulo' && geom.type === 'Polygon' && props.centro) {
      layer = L.circle([props.centro[1], props.centro[0]], Object.assign({}, estiloForma, {
        radius: Number(props.raio) || 1000
      }));
    } else if (tipo === 'circulo' && geom.type === 'Point') {
      layer = L.circle([geom.coordinates[1], geom.coordinates[0]], Object.assign({}, estiloForma, {
        radius: Number(props.raio) || 1000
      }));
    } else if (tipo === 'texto' && geom.type === 'Point') {
      layer = L.marker([geom.coordinates[1], geom.coordinates[0]], {
        pane: 'anotacoesTextoPane',
        draggable: true,
        icon: criarIconeTextoAnotacao(props.texto || '', estiloTextoPorProps(props))
      });
    }

    if (!layer) return null;
    return configurarCamadaAnotacao(layer, tipo, props);
  }

  function carregarAnotacoesGeoJSON(geojson, substituir) {
    if (!geojson || geojson.type !== 'FeatureCollection' || !Array.isArray(geojson.features)) {
      setStatusAnotacao('Arquivo de anotações inválido');
      return;
    }

    if (substituir) {
      anotacoesLayer.eachLayer(function(layer) {
        if (layer._anotacaoMedicaoMarcador) map.removeLayer(layer._anotacaoMedicaoMarcador);
        removerMedicoesFormaAnotacao(layer);
        removerPontosExtremosMedicao(layer);
      });
      anotacoesLayer.clearLayers();
      anotacoesHistorico = [];
    }

    geojson.features.forEach(function(feature) {
      var layer = criarLayerDeFeatureAnotacao(feature);
      if (layer) {
        anotacoesLayer.addLayer(layer);
        anotacoesHistorico.push(layer);
      }
    });
    salvarAnotacoesLocal();
  }

  function carregarAnotacoesLocal() {
    try {
      var bruto = localStorage.getItem(ANOTACOES_STORAGE_KEY);
      if (!bruto) return;
      carregarAnotacoesGeoJSON(JSON.parse(bruto), true);
    } catch (erro) {
      setStatusAnotacao('Não foi possível recuperar as anotações salvas');
      console.warn('Falha ao carregar anotações:', erro);
    }
  }

  function lerNumeroDecimal(valor) {
    var texto = String(valor || '').trim();
    texto = texto.indexOf(',') !== -1 ? texto.replace(/\./g, '').replace(',', '.') : texto;
    var numero = Number(texto);
    return isFinite(numero) ? numero : null;
  }

  function formatarKmRodovia(km) {
    return Number(km).toLocaleString('pt-BR', {
      minimumFractionDigits: Math.abs(km % 1) > 0.0001 ? 1 : 0,
      maximumFractionDigits: 3
    });
  }

  function formatarCoordenadaKm(valor) {
    return Number(valor).toFixed(6).replace('.', ',');
  }

  function coordenadasLinhaFeature(feature) {
    var geom = feature && feature.geometry;
    if (!geom || !geom.coordinates) return [];
    if (geom.type === 'LineString') return geom.coordinates;
    if (geom.type === 'MultiLineString') {
      var coords = [];
      geom.coordinates.forEach(function(parte) {
        if (Array.isArray(parte)) coords = coords.concat(parte);
      });
      return coords;
    }
    return [];
  }

  function interpolarPontoNaLinha(coords, fator) {
    if (!coords || !coords.length) return null;
    var pontos = coords
      .filter(function(coord) { return coord && coord.length >= 2; })
      .map(function(coord) { return L.latLng(Number(coord[1]), Number(coord[0])); })
      .filter(function(latlng) { return isFinite(latlng.lat) && isFinite(latlng.lng); });

    if (!pontos.length) return null;
    if (pontos.length === 1) return pontos[0];

    fator = Math.max(0, Math.min(1, Number(fator) || 0));
    var distancias = [];
    var total = 0;
    for (var i = 1; i < pontos.length; i++) {
      var d = pontos[i - 1].distanceTo(pontos[i]);
      distancias.push(d);
      total += d;
    }
    if (!total) return pontos[0];

    var alvo = total * fator;
    var acumulado = 0;
    for (var j = 1; j < pontos.length; j++) {
      var segmento = distancias[j - 1];
      if (acumulado + segmento >= alvo) {
        var t = segmento ? (alvo - acumulado) / segmento : 0;
        return L.latLng(
          pontos[j - 1].lat + (pontos[j].lat - pontos[j - 1].lat) * t,
          pontos[j - 1].lng + (pontos[j].lng - pontos[j - 1].lng) * t
        );
      }
      acumulado += segmento;
    }
    return pontos[pontos.length - 1];
  }

  function localizarKmNaRodovia(rodovia, km) {
    if (!sreBaseData || !sreBaseData.features) return null;
    var segmentos = sreBaseData.features
      .filter(function(feature) {
        return nomeRodoviaFeature(feature) === rodovia &&
          valorSeguro(feature, 'km_ini') !== '' &&
          valorSeguro(feature, 'km_fim') !== '';
      })
      .sort(function(a, b) {
        return Number(valorSeguro(a, 'km_ini')) - Number(valorSeguro(b, 'km_ini')) ||
          String(nomeSREFeature(a)).localeCompare(String(nomeSREFeature(b)), 'pt-BR');
      });

    for (var i = 0; i < segmentos.length; i++) {
      var feature = segmentos[i];
      var kmIni = Number(valorSeguro(feature, 'km_ini'));
      var kmFim = Number(valorSeguro(feature, 'km_fim'));
      if (!isFinite(kmIni) || !isFinite(kmFim)) continue;
      var min = Math.min(kmIni, kmFim);
      var max = Math.max(kmIni, kmFim);
      if (km < min || km > max) continue;
      var fator = kmFim === kmIni ? 0 : (km - kmIni) / (kmFim - kmIni);
      var latlng = interpolarPontoNaLinha(coordenadasLinhaFeature(feature), fator);
      if (latlng) return { feature: feature, latlng: latlng, kmIni: kmIni, kmFim: kmFim };
    }

    return null;
  }

  function intervaloKmRodovia(rodovia) {
    if (!sreBaseData || !sreBaseData.features) return null;
    var minimo = Infinity;
    var maximo = -Infinity;
    sreBaseData.features.forEach(function(feature) {
      if (nomeRodoviaFeature(feature) !== rodovia) return;
      var kmIni = Number(valorSeguro(feature, 'km_ini'));
      var kmFim = Number(valorSeguro(feature, 'km_fim'));
      if (!isFinite(kmIni) || !isFinite(kmFim)) return;
      minimo = Math.min(minimo, kmIni, kmFim);
      maximo = Math.max(maximo, kmIni, kmFim);
    });
    if (!isFinite(minimo) || !isFinite(maximo)) return null;
    return { minimo: minimo, maximo: maximo };
  }

  function marcarKmRodoviaSelecionada() {
    var rodovia = document.getElementById('rodoviaSelect').value;
    var campoKm = document.getElementById('drawKmRodovia');
    var km = lerNumeroDecimal(campoKm ? campoKm.value : '');

    if (!rodovia) {
      setStatusAnotacao('Selecione uma rodovia no filtro antes de localizar o km');
      return;
    }
    if (km === null) {
      setStatusAnotacao('Informe um km válido para localizar na rodovia');
      return;
    }

    var resultado = localizarKmNaRodovia(rodovia, km);
    if (!resultado) {
      var intervalo = intervaloKmRodovia(rodovia);
      var complemento = intervalo ?
        ' Intervalo disponível: km ' + formatarKmRodovia(intervalo.minimo) + ' a km ' + formatarKmRodovia(intervalo.maximo) + '.' :
        '';
      setStatusAnotacao('Km não encontrado na rodovia selecionada.' + complemento);
      return;
    }

    if (anotacaoFerramenta) ativarFerramentaAnotacao(anotacaoFerramenta);

    var estiloPontoForma = lerEstiloFormaAnotacao();
    var estiloPonto = lerEstiloPontoAnotacao();
    var estiloTexto = lerEstiloTextoAnotacao();
    var texto = rodovia + ', km ' + formatarKmRodovia(km);
    var props = resultado.feature.properties || {};

    adicionarAnotacao(L.marker(resultado.latlng, {
      pane: 'anotacoesPane',
      draggable: false,
      icon: criarIconeKmRodoviaAnotacao(texto, estiloPontoForma, estiloPonto, estiloTexto, resultado.latlng)
    }), 'ponto', {
      estilo: estiloFormaDaCamada({ options: estiloPontoForma }),
      estiloPonto: estiloPonto,
      estiloTexto: estiloTexto,
      rotuloKm: texto,
      nomeLegenda: texto,
      rodoviaKm: rodovia,
      km: km,
      latitude: Number(resultado.latlng.lat.toFixed(6)),
      longitude: Number(resultado.latlng.lng.toFixed(6)),
      sre: props.sre || props.SRE || '',
      trecho: props.trecho || props.TRECHO || ''
    });

    map.setView(resultado.latlng, Math.max(map.getZoom(), 13));
    setStatusAnotacao(texto + ' marcado no SRE ' + (props.sre || props.SRE || ''));
  }

  function ativarFerramentaAnotacao(tipo) {
    var ferramentaAnterior = anotacaoFerramenta;
    limparPreviewAnotacao();
    if (ferramentaAnterior === 'malha') limparMalha();
    anotacaoMedicaoFormaModo = tipo === 'medicao' && ['linha', 'poligono', 'ponto', 'retangulo', 'circulo'].indexOf(ferramentaAnterior) !== -1 ?
      ferramentaAnterior :
      null;
    anotacaoFerramenta = anotacaoFerramenta === tipo ? null : tipo;
    if (!anotacaoFerramenta) anotacaoMedicaoFormaModo = null;
    atualizarBotoesAnotacao();

    if (!anotacaoFerramenta) {
      map.dragging.enable();
      map.doubleClickZoom.enable();
      setStatusAnotacao('Sem ferramenta ativa');
      return;
    }

    map.dragging.disable();
    map.doubleClickZoom.disable();

    if (tipo === 'linha') {
      setStatusAnotacao('Linha: clique nos pontos e dê duplo clique para finalizar');
      return;
    }
    if (tipo === 'poligono') {
      setStatusAnotacao('Polígono: clique nos vértices e dê duplo clique para finalizar');
      return;
    }
    if (tipo === 'medicao') {
      if (anotacaoMedicaoFormaModo === 'ponto') setStatusAnotacao('Medição de ponto: clique no local para inserir as coordenadas');
      else if (anotacaoMedicaoFormaModo === 'linha') setStatusAnotacao('Medição de linha: clique nos pontos e dê duplo clique para finalizar');
      else if (anotacaoMedicaoFormaModo === 'poligono') setStatusAnotacao('Medição de polígono: clique nos vértices e dê duplo clique para finalizar');
      else if (anotacaoMedicaoFormaModo === 'retangulo') setStatusAnotacao('Medição de retângulo: clique em dois cantos para medir os lados');
      else if (anotacaoMedicaoFormaModo === 'circulo') setStatusAnotacao('Medição de círculo: clique no centro e depois no raio');
      else setStatusAnotacao('Medição: clique nos pontos e dê duplo clique para finalizar');
      return;
    }
    if (tipo === 'ponto') {
      setStatusAnotacao('Ponto: clique no local da anotação');
      return;
    }
    if (tipo === 'retangulo') {
      setStatusAnotacao('Retângulo: clique em dois cantos do retângulo');
      return;
    }
    if (tipo === 'circulo') {
      setStatusAnotacao('Círculo: clique no centro e depois no raio');
      return;
    }
    if (tipo === 'texto') {
      setStatusAnotacao('Texto: clique no local, mova para escolher a rotação e clique para digitar');
      return;
    }
    if (tipo === 'malha') {
      desenharSelecaoMalha();
      return;
    }
  }

  function finalizarLinhaAnotacao() {
    if (anotacaoLinhaPontos.length < 2) return;
    if (anotacaoPreview) map.removeLayer(anotacaoPreview);
    var medirSegmentosLinha = anotacaoFerramenta === 'medicao' && anotacaoMedicaoFormaModo === 'linha';
    var medirPoligono = anotacaoFerramenta === 'medicao' && anotacaoMedicaoFormaModo === 'poligono';
    var tipoPoligono = anotacaoFerramenta === 'poligono' || medirPoligono;
    if (tipoPoligono && anotacaoLinhaPontos.length < 3) return;
    var tipoLinha = anotacaoFerramenta === 'medicao' && !medirSegmentosLinha ? 'medicao' : 'linha';
    if (tipoPoligono) tipoLinha = 'poligono';
    var estiloLinha = lerEstiloFormaAnotacao();
    if (tipoLinha === 'medicao') estiloLinha.dashArray = '8,6';
    var nomeLegenda = solicitarNomeLegendaAnotacao(tipoLinha, '');
    var extra = {
      estilo: estiloFormaDaCamada({ options: estiloLinha }),
      nomeLegenda: nomeLegenda
    };
    if (medirSegmentosLinha || medirPoligono) {
      extra.estiloTexto = lerEstiloTextoAnotacao();
      extra.medirForma = true;
    }
    if (tipoLinha === 'medicao') {
      extra.texto = formatarDistanciaMedicao(distanciaTotalMedicao(anotacaoLinhaPontos));
      extra.estiloTexto = lerEstiloTextoAnotacao();
    }
    adicionarAnotacao(tipoPoligono ? L.polygon(anotacaoLinhaPontos, estiloLinha) : L.polyline(anotacaoLinhaPontos, estiloLinha), tipoLinha, extra);
    limparPreviewAnotacao();
    ativarFerramentaAnotacao((medirSegmentosLinha || medirPoligono) ? 'medicao' : tipoLinha);
  }

  function processarCliqueAnotacao(e) {
    if (!anotacaoFerramenta) return;
    if (e.originalEvent) {
      L.DomEvent.preventDefault(e.originalEvent);
      L.DomEvent.stopPropagation(e.originalEvent);
    }

    if (anotacaoFerramenta === 'texto') {
      if (!anotacaoInicio) {
        anotacaoInicio = e.latlng;
        setStatusAnotacao('Texto: mova o mouse para escolher a rotação e clique para digitar');
        return;
      }
      var rotacaoTexto = anguloEntreLatLngs(anotacaoInicio, e.latlng);
      if (anotacaoPreview) {
        map.removeLayer(anotacaoPreview);
        anotacaoPreview = null;
      }
      var textoRotacionado = window.prompt('Texto da anotação:');
      if (textoRotacionado && textoRotacionado.trim()) {
        var estiloTextoRotacionado = lerEstiloTextoAnotacao();
        estiloTextoRotacionado.rotacao = rotacaoTexto;
        adicionarAnotacao(L.marker(anotacaoInicio, {
          pane: 'anotacoesTextoPane',
          draggable: true,
          icon: criarIconeTextoAnotacao(textoRotacionado.trim(), estiloTextoRotacionado)
        }), 'texto', { texto: textoRotacionado.trim(), estiloTexto: estiloTextoRotacionado });
      }
      limparPreviewAnotacao();
      ativarFerramentaAnotacao('texto');
      return;
    }
    if (anotacaoFerramenta === 'ponto') {
      var estiloPontoForma = lerEstiloFormaAnotacao();
      var estiloPonto = lerEstiloPontoAnotacao();
      var nomeLegendaPonto = solicitarNomeLegendaAnotacao('ponto', '');
      adicionarAnotacao(L.marker(e.latlng, {
        pane: 'anotacoesPane',
        draggable: false,
        icon: criarIconePontoAnotacao(estiloPontoForma, estiloPonto)
      }), 'ponto', {
        estilo: estiloFormaDaCamada({ options: estiloPontoForma }),
        estiloPonto: estiloPonto,
        nomeLegenda: nomeLegendaPonto
      });
      ativarFerramentaAnotacao('ponto');
      return;
    }

    if (anotacaoFerramenta === 'medicao' && anotacaoMedicaoFormaModo === 'ponto') {
      var estiloPontoMedicaoForma = lerEstiloFormaAnotacao();
      var estiloPontoMedicao = lerEstiloPontoAnotacao();
      var nomeLegendaPontoMedicao = solicitarNomeLegendaAnotacao('ponto', '');
      adicionarAnotacao(L.marker(e.latlng, {
        pane: 'anotacoesPane',
        draggable: false,
        icon: criarIconePontoAnotacao(estiloPontoMedicaoForma, estiloPontoMedicao)
      }), 'ponto', {
        estilo: estiloFormaDaCamada({ options: estiloPontoMedicaoForma }),
        estiloPonto: estiloPontoMedicao,
        estiloTexto: lerEstiloTextoAnotacao(),
        medirForma: true,
        nomeLegenda: nomeLegendaPontoMedicao
      });
      limparPreviewAnotacao();
      ativarFerramentaAnotacao('medicao');
      return;
    }

    if (anotacaoFerramenta === 'medicao' && (anotacaoMedicaoFormaModo === 'retangulo' || anotacaoMedicaoFormaModo === 'circulo')) {
      if (!anotacaoInicio) {
        anotacaoInicio = e.latlng;
        return;
      }

      if (anotacaoMedicaoFormaModo === 'retangulo') {
        if (anotacaoPreview) map.removeLayer(anotacaoPreview);
        var estiloRetanguloMedicao = lerEstiloFormaAnotacao();
        var nomeLegendaRetanguloMedicao = solicitarNomeLegendaAnotacao('retangulo', '');
        adicionarAnotacao(L.rectangle(L.latLngBounds(anotacaoInicio, e.latlng), estiloRetanguloMedicao), 'retangulo', {
          estilo: estiloFormaDaCamada({ options: estiloRetanguloMedicao }),
          estiloTexto: lerEstiloTextoAnotacao(),
          medirForma: true,
          nomeLegenda: nomeLegendaRetanguloMedicao
        });
      }

      if (anotacaoMedicaoFormaModo === 'circulo') {
        var raioMedicao = anotacaoInicio.distanceTo(e.latlng);
        if (raioMedicao > 0) {
          if (anotacaoPreview) map.removeLayer(anotacaoPreview);
          var estiloCirculoMedicao = lerEstiloFormaAnotacao();
          var nomeLegendaCirculoMedicao = solicitarNomeLegendaAnotacao('circulo', '');
          adicionarAnotacao(L.circle(anotacaoInicio, Object.assign({}, estiloCirculoMedicao, {
            radius: raioMedicao
          })), 'circulo', {
            estilo: estiloFormaDaCamada({ options: estiloCirculoMedicao }),
            estiloTexto: lerEstiloTextoAnotacao(),
            medirForma: true,
            pontoRaio: [e.latlng.lng, e.latlng.lat],
            nomeLegenda: nomeLegendaCirculoMedicao
          });
        }
      }

      limparPreviewAnotacao();
      ativarFerramentaAnotacao('medicao');
      return;
    }

    if (anotacaoFerramenta === 'linha' || anotacaoFerramenta === 'poligono' || anotacaoFerramenta === 'medicao') {
      if (e.originalEvent && e.originalEvent.detail >= 2) {
        finalizarLinhaAnotacao();
        return;
      }
      anotacaoLinhaPontos.push(e.latlng);
      if (anotacaoPreview) map.removeLayer(anotacaoPreview);
      var desenhandoPoligono = anotacaoFerramenta === 'poligono' || (anotacaoFerramenta === 'medicao' && anotacaoMedicaoFormaModo === 'poligono');
      anotacaoPreview = (desenhandoPoligono ? L.polygon : L.polyline)(anotacaoLinhaPontos, Object.assign({}, lerEstiloFormaAnotacao(), {
        dashArray: anotacaoFerramenta === 'medicao' ? '8,6' : '6,6'
      })).addTo(map);
      if (anotacaoFerramenta === 'medicao' && !anotacaoMedicaoFormaModo) atualizarPreviewMedicaoAnotacao(anotacaoLinhaPontos);
      else atualizarPreviewMedicoesForma(desenhandoPoligono ? 'poligono' : 'linha', anotacaoLinhaPontos, desenhandoPoligono);
      return;
    }

    if (!anotacaoInicio) {
      anotacaoInicio = e.latlng;
      return;
    }

    if (anotacaoFerramenta === 'retangulo') {
      if (anotacaoPreview) map.removeLayer(anotacaoPreview);
      var estiloRetangulo = lerEstiloFormaAnotacao();
      var nomeLegendaRetangulo = solicitarNomeLegendaAnotacao('retangulo', '');
      adicionarAnotacao(L.rectangle(L.latLngBounds(anotacaoInicio, e.latlng), estiloRetangulo), 'retangulo', {
        estilo: estiloFormaDaCamada({ options: estiloRetangulo }),
        nomeLegenda: nomeLegendaRetangulo
      });
      limparPreviewAnotacao();
      ativarFerramentaAnotacao('retangulo');
      return;
    }

    if (anotacaoFerramenta === 'circulo') {
      var raio = anotacaoInicio.distanceTo(e.latlng);
      if (raio > 0) {
        if (anotacaoPreview) map.removeLayer(anotacaoPreview);
        var estiloCirculo = lerEstiloFormaAnotacao();
        var nomeLegendaCirculo = solicitarNomeLegendaAnotacao('circulo', '');
        adicionarAnotacao(L.circle(anotacaoInicio, Object.assign({}, estiloCirculo, {
          radius: raio
        })), 'circulo', {
          estilo: estiloFormaDaCamada({ options: estiloCirculo }),
          nomeLegenda: nomeLegendaCirculo
        });
      }
      limparPreviewAnotacao();
      ativarFerramentaAnotacao('circulo');
    }
  }

  function processarMousemoveAnotacao(e) {
    if (!anotacaoFerramenta) return;

    if (anotacaoFerramenta === 'texto' && anotacaoInicio) {
      if (anotacaoPreview) map.removeLayer(anotacaoPreview);
      var estiloTextoPreview = lerEstiloTextoAnotacao();
      estiloTextoPreview.rotacao = anguloEntreLatLngs(anotacaoInicio, e.latlng);
      anotacaoPreview = L.marker(anotacaoInicio, {
        pane: 'anotacoesTextoPane',
        interactive: false,
        icon: criarIconeTextoAnotacao('Texto', estiloTextoPreview)
      }).addTo(map);
      return;
    }

    if ((anotacaoFerramenta === 'linha' || anotacaoFerramenta === 'poligono' || anotacaoFerramenta === 'medicao') && anotacaoLinhaPontos.length) {
      if (anotacaoPreview) map.removeLayer(anotacaoPreview);
      var pontosPreviewLinha = anotacaoLinhaPontos.concat([e.latlng]);
      var previewPoligono = anotacaoFerramenta === 'poligono' || (anotacaoFerramenta === 'medicao' && anotacaoMedicaoFormaModo === 'poligono');
      anotacaoPreview = (previewPoligono ? L.polygon : L.polyline)(pontosPreviewLinha, Object.assign({}, lerEstiloFormaAnotacao(), {
        dashArray: anotacaoFerramenta === 'medicao' ? '8,6' : '6,6'
      })).addTo(map);
      if (anotacaoFerramenta === 'medicao' && !anotacaoMedicaoFormaModo) atualizarPreviewMedicaoAnotacao(pontosPreviewLinha);
      else atualizarPreviewMedicoesForma(previewPoligono ? 'poligono' : 'linha', pontosPreviewLinha, previewPoligono);
      return;
    }

    if (!anotacaoInicio) return;
    if (anotacaoPreview) map.removeLayer(anotacaoPreview);

    if (anotacaoFerramenta === 'retangulo' || (anotacaoFerramenta === 'medicao' && anotacaoMedicaoFormaModo === 'retangulo')) {
      anotacaoPreview = L.rectangle(L.latLngBounds(anotacaoInicio, e.latlng), Object.assign({}, lerEstiloFormaAnotacao(), {
        dashArray: '6,6'
      })).addTo(map);
      atualizarPreviewMedicoesForma('retangulo', [anotacaoInicio, e.latlng], false);
    }

    if (anotacaoFerramenta === 'circulo' || (anotacaoFerramenta === 'medicao' && anotacaoMedicaoFormaModo === 'circulo')) {
      anotacaoPreview = L.circle(anotacaoInicio, Object.assign({}, lerEstiloFormaAnotacao(), {
        radius: anotacaoInicio.distanceTo(e.latlng),
        dashArray: '6,6'
      })).addTo(map);
      atualizarPreviewMedicoesForma('circulo', [anotacaoInicio, e.latlng], false);
    }
  }

  // ---------- Linha pela malha (VER. 3.19, 25/11/2026) ----------
  // Clique nos segmentos da malha estadual (SRE) e da malha complementar: cada clique acrescenta o segmento inteiro,
  // clicar de novo tira. Enter ou duplo clique conclui (vira uma anotação de linha comum); Esc cancela.
  var malhaSelecao = [];
  var malhaCamadaSelecao = null;
  var malhaCamadaHover = null;
  var malhaIndice = null;
  var malhaHoverPendente = null;
  var MALHA_TOLERANCIA_PX = 10;

  function linhasDaGeometriaMalha(g) {
    if (!g) return [];
    if (g.type === 'LineString') return [coordsParaLatLngs(g.coordinates)];
    if (g.type === 'MultiLineString') return g.coordinates.map(coordsParaLatLngs);
    return [];
  }

  function indiceMalha() {
    if (malhaIndice && malhaIndice.sre === sreBaseData && malhaIndice.extra === extraBaseData) return malhaIndice.itens;
    var itens = [];
    function incluir(fc, fonte) {
      if (!fc || !fc.features) return;
      fc.features.forEach(function(f) {
        var p = f.properties || {};
        var linhas = linhasDaGeometriaMalha(f.geometry);
        if (!linhas.length) return;
        var codigo = p.GEOCOD || p.sre || p.SRE || '';
        var km = Number(fonte === 'sre' ? p.ext : p.EXT_KM);
        itens.push({
          chave: fonte + ':' + codigo, fonte: fonte, codigo: codigo, rodovia: p.rodovia || '',
          trecho: p.trecho || '', km: isFinite(km) ? km : 0, linhas: linhas,
          limites: L.latLngBounds([].concat.apply([], linhas))
        });
      });
    }
    incluir(sreBaseData, 'sre');
    incluir(extraBaseData, 'extra');
    malhaIndice = { sre: sreBaseData, extra: extraBaseData, itens: itens };
    return itens;
  }

  // Segmento mais perto do ponto (até 10 px). Empate: o da SRE (vem antes na lista).
  function segmentoMalhaNoPonto(latlng) {
    var p = map.latLngToLayerPoint(latlng);
    var canto = map.layerPointToLatLng(p.add([MALHA_TOLERANCIA_PX, MALHA_TOLERANCIA_PX]));
    var dLat = Math.abs(canto.lat - latlng.lat), dLng = Math.abs(canto.lng - latlng.lng);
    var area = L.latLngBounds([latlng.lat - dLat, latlng.lng - dLng], [latlng.lat + dLat, latlng.lng + dLng]);
    var melhor = null, melhorDist = MALHA_TOLERANCIA_PX;
    indiceMalha().forEach(function(it) {
      if (!it.limites.intersects(area)) return;
      it.linhas.forEach(function(linha) {
        var anterior = null;
        for (var i = 0; i < linha.length; i++) {
          var atual = map.latLngToLayerPoint(linha[i]);
          if (anterior) {
            var d = L.LineUtil.pointToSegmentDistance(p, anterior, atual);
            if (d < melhorDist) { melhorDist = d; melhor = it; }
          }
          anterior = atual;
        }
      });
    });
    return melhor;
  }

  function formatarKmMalha(km) {
    return (Number(km) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km';
  }

  function posicaoNaSelecaoMalha(it) {
    for (var i = 0; i < malhaSelecao.length; i++) if (malhaSelecao[i].chave === it.chave) return i;
    return -1;
  }

  function desenharSelecaoMalha() {
    if (!malhaCamadaSelecao) malhaCamadaSelecao = L.layerGroup().addTo(map);
    malhaCamadaSelecao.clearLayers();
    var estilo = lerEstiloFormaAnotacao();
    malhaSelecao.forEach(function(it) {
      L.polyline(it.linhas, { pane: 'anotacoesPane', color: estilo.color, weight: estilo.weight + 2, opacity: 0.9, interactive: false }).addTo(malhaCamadaSelecao);
    });
    var km = malhaSelecao.reduce(function(s, it) { return s + it.km; }, 0);
    setStatusAnotacao(malhaSelecao.length ?
      'Linha pela malha: ' + malhaSelecao.length + ' segmento(s), ' + formatarKmMalha(km) + '. Enter ou duplo clique conclui; Esc cancela.' :
      'Linha pela malha: clique nos segmentos da malha estadual ou complementar (clicar de novo tira). Esc cancela.');
  }

  function mostrarHoverMalha(latlng) {
    if (!malhaCamadaHover) malhaCamadaHover = L.layerGroup().addTo(map);
    malhaCamadaHover.clearLayers();
    var it = latlng && segmentoMalhaNoPonto(latlng);
    map.getContainer().classList.toggle('malha-sobre-segmento', !!it);
    if (!it) return;
    var escolhido = posicaoNaSelecaoMalha(it) >= 0;
    L.polyline(it.linhas, { pane: 'anotacoesPane', color: '#f59e0b', weight: 9, opacity: 0.5, interactive: false }).addTo(malhaCamadaHover);
    L.tooltip({ direction: 'top', offset: [0, -10], className: 'malha-tooltip' })
      .setLatLng(latlng)
      .setContent('<b>' + escaparHtml(it.codigo) + '</b> · ' + escaparHtml(it.rodovia) + ' · ' + formatarKmMalha(it.km) +
        (it.trecho ? '<br>' + escaparHtml(it.trecho) : '') + '<br><i>' + (escolhido ? 'clique para tirar' : 'clique para incluir') + '</i>')
      .addTo(malhaCamadaHover);
  }

  function agendarHoverMalha(latlng) {
    var agendado = malhaHoverPendente;
    malhaHoverPendente = latlng;
    if (agendado) return;
    window.requestAnimationFrame(function() {
      var alvo = malhaHoverPendente;
      malhaHoverPendente = null;
      if (anotacaoFerramenta === 'malha') mostrarHoverMalha(alvo);
    });
  }

  function cliqueMalha(latlng) {
    var it = segmentoMalhaNoPonto(latlng);
    if (!it) {
      setStatusAnotacao('Linha pela malha: nenhum segmento perto do clique. Clique em cima da rodovia (se preciso, aproxime o zoom).');
      return;
    }
    var i = posicaoNaSelecaoMalha(it);
    if (i >= 0) malhaSelecao.splice(i, 1); else malhaSelecao.push(it);
    desenharSelecaoMalha();
    mostrarHoverMalha(latlng);
  }

  function limparMalha() {
    malhaSelecao = [];
    malhaHoverPendente = null;
    if (malhaCamadaSelecao) malhaCamadaSelecao.clearLayers();
    if (malhaCamadaHover) malhaCamadaHover.clearLayers();
    map.getContainer().classList.remove('malha-sobre-segmento');
  }

  function concluirMalha() {
    if (!malhaSelecao.length) return;
    var linhas = [], rodovias = [], codigos = [], km = 0;
    malhaSelecao.forEach(function(it) {
      linhas = linhas.concat(it.linhas);
      if (it.rodovia && rodovias.indexOf(it.rodovia) < 0) rodovias.push(it.rodovia);
      codigos.push(it.codigo);
      km += it.km;
    });
    var estilo = lerEstiloFormaAnotacao();
    var nome = solicitarNomeLegendaAnotacao('linha', (rodovias.join(', ') || 'Malha') + ' (' + formatarKmMalha(km) + ')');
    limparMalha();
    adicionarAnotacao(L.polyline(linhas.length === 1 ? linhas[0] : linhas, estilo), 'linha', {
      estilo: estiloFormaDaCamada({ options: estilo }),
      nomeLegenda: nome,
      malha: codigos,
      km_malha: Math.round(km * 1000) / 1000
    });
    ativarFerramentaAnotacao('malha');   // desliga a ferramenta, como nas outras
  }

  // ---------- Editar anotação pronta (VER. 3.19): nome, cor, espessura, traço, preenchimento, ponto e texto ----------
  var TRACOS_ANOTACAO = [['', 'Cheio'], ['10,8', 'Tracejado'], ['2,7', 'Pontilhado'], ['14,6,2,6', 'Traço e ponto']];

  function abrirEditorAnotacao(layer, latlng) {
    var tipo = layer._anotacaoTipo;
    var ex = layer._anotacaoExtra || (layer._anotacaoExtra = {});
    var forma = ['linha', 'poligono', 'retangulo', 'circulo'].indexOf(tipo) >= 0;
    var div = L.DomUtil.create('div', 'anotacao-editor');
    var h = '<div class="anotacao-editor-titulo">' + escaparHtml(nomeTipoAnotacao(tipo)) + (ex.malha ? ' pela malha' : '') + '</div>';
    if (tipo === 'texto') h += '<label>Texto<input type="text" data-c="texto"></label>';
    else h += '<label>Nome na legenda<input type="text" data-c="nome" placeholder="(sem legenda)"></label>';
    if (forma) {
      h += '<label class="anotacao-editor-linha">Cor<input type="color" data-c="cor"></label>' +
        '<label>Espessura: <span data-v="esp"></span><input type="range" min="1" max="12" step="1" data-c="esp"></label>' +
        '<label>Traço<select data-c="traco">' + TRACOS_ANOTACAO.map(function(t) { return '<option value="' + t[0] + '">' + t[1] + '</option>'; }).join('') + '</select></label>';
      if (tipo !== 'linha') h += '<label>Preenchimento: <span data-v="pre"></span><input type="range" min="0" max="100" step="1" data-c="pre"></label>';
    } else if (tipo === 'ponto') {
      h += '<label class="anotacao-editor-linha">Cor<input type="color" data-c="cor"></label>' +
        '<label>Formato<select data-c="formato"><option value="circulo">Círculo</option><option value="quadrado">Quadrado</option>' +
        '<option value="losango">Losango</option><option value="triangulo">Triângulo</option></select></label>' +
        '<label>Tamanho: <span data-v="tam"></span><input type="range" min="6" max="34" step="1" data-c="tam"></label>';
    } else if (tipo === 'texto') {
      h += '<label class="anotacao-editor-linha">Cor<input type="color" data-c="cor"></label>' +
        '<label>Tamanho: <span data-v="tam"></span><input type="range" min="8" max="36" step="1" data-c="tam"></label>';
    }
    if (ex.malha) {
      h += '<div class="anotacao-editor-info">' + ex.malha.length + ' segmento(s) · ' + formatarKmMalha(ex.km_malha) +
        '<br><small>' + escaparHtml(ex.malha.join(', ')) + '</small></div>';
    }
    h += '<div class="anotacao-editor-botoes"><button type="button" data-acao="excluir" class="anotacao-editor-excluir">Excluir</button>' +
      '<button type="button" data-acao="fechar">Fechar</button></div>';
    div.innerHTML = h;
    function campo(c) { return div.querySelector('[data-c="' + c + '"]'); }
    function mostrar(v, texto) { var s = div.querySelector('[data-v="' + v + '"]'); if (s) s.textContent = texto; }
    function hexCor(c) { return /^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : '#e11d48'; }

    // Valores atuais
    if (campo('nome')) campo('nome').value = ex.nomeLegenda || '';
    if (forma) {
      var st = estiloFormaDaCamada(layer);
      campo('cor').value = hexCor(st.color);
      campo('esp').value = st.weight;
      campo('traco').value = TRACOS_ANOTACAO.some(function(t) { return t[0] === (st.dashArray || ''); }) ? (st.dashArray || '') : '';
      if (campo('pre')) campo('pre').value = Math.round((st.fillOpacity || 0) * 100);
    } else if (tipo === 'ponto') {
      var sf = estiloFormaPorProps(ex), sp = estiloPontoPorProps(ex);
      campo('cor').value = hexCor(sf.color);
      campo('formato').value = sp.formato;
      campo('tam').value = sp.tamanho;
    } else if (tipo === 'texto') {
      var stx = estiloTextoPorProps(ex);
      campo('texto').value = ex.texto || '';
      campo('cor').value = hexCor(stx.cor);
      campo('tam').value = stx.tamanho;
    }

    function rotulos() {
      if (campo('esp')) mostrar('esp', campo('esp').value + ' px');
      if (campo('pre')) mostrar('pre', campo('pre').value + '%');
      if (campo('tam')) mostrar('tam', campo('tam').value + ' px');
    }
    function aplicar() {
      rotulos();
      if (campo('nome')) {
        ex.nomeLegenda = campo('nome').value.trim();
        if (ex.nomeLegenda && !legendaAnotacoesAtiva) { legendaAnotacoesAtiva = true; atualizarBotaoLegendaAnotacoes(); }
      }
      if (forma) {
        var novo = { color: campo('cor').value, fillColor: campo('cor').value, weight: Number(campo('esp').value), dashArray: campo('traco').value || null };
        if (campo('pre')) novo.fillOpacity = Number(campo('pre').value) / 100;
        layer.setStyle(novo);
        ex.estilo = estiloFormaDaCamada(layer);
        if (ex.medirForma) sincronizarMedicoesFormaAnotacao(layer);
      } else if (tipo === 'ponto') {
        ex.estilo = Object.assign({}, ex.estilo, { color: campo('cor').value, fillColor: campo('cor').value });
        ex.estiloPonto = Object.assign({}, ex.estiloPonto, { formato: campo('formato').value, tamanho: Number(campo('tam').value) });
        layer.setIcon(ex.rotuloKm ?
          criarIconeKmRodoviaAnotacao(ex.rotuloKm, estiloFormaPorProps(ex), estiloPontoPorProps(ex), estiloTextoPorProps(ex), layer.getLatLng()) :
          criarIconePontoAnotacao(estiloFormaPorProps(ex), estiloPontoPorProps(ex)));
      } else if (tipo === 'texto') {
        var texto = campo('texto').value.trim();
        if (texto) ex.texto = texto;
        ex.estiloTexto = Object.assign({}, ex.estiloTexto, { cor: campo('cor').value, tamanho: Number(campo('tam').value) });
        layer.setIcon(criarIconeTextoAnotacao(ex.texto || '', estiloTextoPorProps(ex)));
      }
      salvarAnotacoesLocal();
    }
    rotulos();
    div.addEventListener('input', aplicar);
    div.addEventListener('change', aplicar);
    div.addEventListener('click', function(ev) {
      var acao = ev.target && ev.target.getAttribute('data-acao');
      if (acao === 'fechar') map.closePopup();
      if (acao === 'excluir' && window.confirm('Excluir esta anotação?')) { map.closePopup(); removerAnotacao(layer); }
    });
    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);
    L.popup({ className: 'anotacao-editor-popup', minWidth: 220, maxWidth: 250, autoPanPaddingTopLeft: [20, 70], autoPanPaddingBottomRight: [20, 20] })
      .setLatLng(latlng)
      .setContent(div)
      .openOn(map);
  }

  function cliqueEditarAnotacao(layer) {
    return function(e) {
      if (anotacaoFerramenta) return;
      if (e) L.DomEvent.stop(e);
      abrirEditorAnotacao(layer, (e && e.latlng) || (layer.getLatLng ? layer.getLatLng() : layer.getBounds().getCenter()));
    };
  }

  function exportarArquivoAnotacoes() {
    var data = new Date().toISOString().slice(0, 10);
    var nomePadrao = 'anotacoes_mapa_pop2_' + data;
    var nomeInformado = window.prompt('Nome do arquivo GeoJSON:', nomePadrao);
    if (nomeInformado === null) return;
    var nomeArquivo = nomeArquivoSeguroAnotacao(nomeInformado) || nomePadrao;
    if (!/\.geojson$/i.test(nomeArquivo)) nomeArquivo += '.geojson';

    var blob = new Blob([JSON.stringify(exportarAnotacoesGeoJSON(), null, 2)], {
      type: 'application/geo+json'
    });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = nomeArquivo;
    document.body.appendChild(link);
    link.click();
    URL.revokeObjectURL(link.href);
    document.body.removeChild(link);
    setStatusAnotacao('Anotações exportadas em GeoJSON');
  }

  function inicializarAnotacoes() {
    map.on('mousemove', processarMousemoveAnotacao);
    // Cliques do desenho capturados no contêiner ANTES das camadas (VER. 3.19): antes, clicar em cima de uma rodovia,
    // obra ou outra camada clicável não marcava o ponto, porque a camada ficava com o clique. Mesmo jeito da ferramenta Perfil.
    var conteinerMapa = map.getContainer();
    function foraDoDesenho(ev) {
      return !!(ev.target && ev.target.closest && ev.target.closest('.leaflet-control, .leaflet-popup, .perfil-elev'));
    }
    conteinerMapa.addEventListener('click', function(ev) {
      if (!anotacaoFerramenta || foraDoDesenho(ev)) return;
      ev.stopPropagation();
      ev.preventDefault();
      if (ev.detail >= 2) return;   // segundo clique do duplo clique: quem conclui é o dblclick
      var latlng = map.mouseEventToLatLng(ev);
      if (anotacaoFerramenta === 'malha') cliqueMalha(latlng);
      else processarCliqueAnotacao({ latlng: latlng });
    }, true);
    conteinerMapa.addEventListener('dblclick', function(ev) {
      if (!anotacaoFerramenta || foraDoDesenho(ev)) return;
      ev.stopPropagation();
      ev.preventDefault();
      if (anotacaoFerramenta === 'malha') concluirMalha();
      else if (anotacaoFerramenta === 'linha' || anotacaoFerramenta === 'poligono' || anotacaoFerramenta === 'medicao') finalizarLinhaAnotacao();
    }, true);
    conteinerMapa.addEventListener('mousemove', function(ev) {
      if (anotacaoFerramenta === 'malha' && !foraDoDesenho(ev)) agendarHoverMalha(map.mouseEventToLatLng(ev));
    }, true);
    document.addEventListener('keydown', function(ev) {
      if (anotacaoFerramenta !== 'malha') return;
      if (ev.target && /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
      if (ev.key === 'Enter') { ev.preventDefault(); concluirMalha(); }
      if (ev.key === 'Escape') { ev.preventDefault(); ativarFerramentaAnotacao('malha'); }
    });
    map.getContainer().addEventListener('contextmenu', function(e) {
      if (!anotacaoFerramenta) return;
      e.preventDefault();
      e.stopPropagation();
      if (anotacaoFerramenta === 'linha' || anotacaoFerramenta === 'poligono' || anotacaoFerramenta === 'medicao') finalizarLinhaAnotacao();
    }, true);

    var botoes = [
      ['drawLinha', 'linha'],
      ['drawPoligono', 'poligono'],
      ['drawMedicao', 'medicao'],
      ['drawPonto', 'ponto'],
      ['drawRetangulo', 'retangulo'],
      ['drawCirculo', 'circulo'],
      ['drawTexto', 'texto'],
      ['drawMalha', 'malha']
    ];
    botoes.forEach(function(item) {
      var botao = document.getElementById(item[0]);
      if (botao) botao.addEventListener('click', function() {
        ativarFerramentaAnotacao(item[1]);
      });
    });

    var limpar = document.getElementById('drawLimpar');
    if (limpar) limpar.addEventListener('click', function() {
      if (!anotacoesLayer.getLayers().length) return;
      if (!window.confirm('Limpar todas as anotações salvas neste navegador?')) return;
      anotacoesLayer.eachLayer(function(layer) {
        if (layer._anotacaoMedicaoMarcador) map.removeLayer(layer._anotacaoMedicaoMarcador);
        removerMedicoesFormaAnotacao(layer);
        removerPontosExtremosMedicao(layer);
      });
      anotacoesLayer.clearLayers();
      anotacoesHistorico = [];
      salvarAnotacoesLocal();
      renderizarLegendaAnotacoes();
    });

    var exportar = document.getElementById('drawExportar');
    if (exportar) exportar.addEventListener('click', exportarArquivoAnotacoes);

    var localizarKm = document.getElementById('drawLocalizarKm');
    var campoKmRodovia = document.getElementById('drawKmRodovia');
    if (localizarKm) localizarKm.addEventListener('click', marcarKmRodoviaSelecionada);
    if (campoKmRodovia) {
      campoKmRodovia.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          marcarKmRodoviaSelecionada();
        }
      });
    }

    var botaoLegendaAnotacoes = document.getElementById('toggleLegendaAnotacoes');
    if (botaoLegendaAnotacoes) {
      botaoLegendaAnotacoes.addEventListener('click', function() {
        legendaAnotacoesAtiva = !legendaAnotacoesAtiva;
        atualizarBotaoLegendaAnotacoes();
        renderizarLegendaAnotacoes();
      });
      atualizarBotaoLegendaAnotacoes();
    }

    ['drawCorLinha', 'drawEspessuraLinha', 'drawOpacidadePreenchimento', 'drawFormatoPonto', 'drawTamanhoPonto', 'drawCorTexto', 'drawTamanhoTexto'].forEach(function(id) {
      var campo = document.getElementById(id);
      if (campo) campo.addEventListener('input', atualizarIndicadoresEstiloAnotacao);
    });
    atualizarIndicadoresEstiloAnotacao();

    var importar = document.getElementById('drawImportar');
    var arquivo = document.getElementById('drawImportArquivo');
    if (importar && arquivo) {
      importar.addEventListener('click', function() { arquivo.click(); });
      arquivo.addEventListener('change', function() {
        var file = arquivo.files && arquivo.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function() {
          try {
            carregarAnotacoesGeoJSON(JSON.parse(reader.result), false);
            setStatusAnotacao('Anotações importadas e acrescentadas ao mapa');
          } catch (erro) {
            setStatusAnotacao('Não foi possível importar o arquivo');
            console.warn('Falha ao importar anotações:', erro);
          }
          arquivo.value = '';
        };
        reader.readAsText(file);
      });
    }

    carregarAnotacoesLocal();
    renderizarLegendaAnotacoes();
    if (!anotacoesLayer.getLayers().length) setStatusAnotacao('Sem ferramenta ativa');
  }

  inicializarAnotacoes();

  var oaeFiltroAtivo = false;
  var sreBaseFiltroAtivo = true;
  var snvFiltroAtivo = true;
  var localidadeFiltroAtivo = true;
  var aeroFiltroAtivo = true;
  var municipioBaseFiltroAtivo = true;
  // Tabela de obras com "Filtrar o mapa" e filtro na coluna Município: nomes (normalizados) que ficam claros;
  // os demais municípios escurecem (window.destacarMunicipiosTabela, chamado por js/obras/painel.js).
  var municipiosDestaqueTabela = null;
  var areasAmbientaisFiltroAtivo = false;
  var areasUrbanasFiltroAtivo = false;
  var areaInfluenciaFiltroAtivo = false;
  var densidadeRotulos = 0;

  var obrasFundeinfraData = [];
  var obrasFundeinfraPorLink = {};
  var obrasDorData = [];
  var obrasDorPorLink = {};
  var obrasDmaData = [];
  var obrasDmaPorLink = {};
  var obrasDplData = [];
  var obrasDplPorLink = {};
  var obrasDpjData = [];
  var obrasDpjPorLink = {};
  var obrasTareData = [];
  var obrasTarePorLink = {};
  var dadosUnificadosPromise = null;
  var dadosUnificadosData = [];
  var dadosUnificadosPorGrupo = {};
  var obrasPontosTabelaData = [];
  var obrasPontosPorLink = {};
  // Registros das origens municipais (GMM, GMP) indexados pelo GEOCOD do municipio (campo REF).
  var obrasMunicipaisPorGeocod = {};

  function chaveGeocod(valor) {
    if (valor === null || valor === undefined || String(valor).trim() === '') return '';
    var numero = Number(String(valor).trim());
    return isFinite(numero) ? String(Math.round(numero)) : String(valor).trim();
  }

  function indexarRegistrosPorGeocod(registros) {
    var indice = {};
    for (var i = 0; i < registros.length; i++) {
      var chave = chaveGeocod(registros[i] && registros[i].REF);
      if (!chave) continue;
      if (!indice[chave]) indice[chave] = [];
      indice[chave].push(registros[i]);
    }
    return indice;
  }

  function geocodMunicipio(feature) {
    return chaveGeocod(valorSeguro(feature, 'GEOCOD') || valorSeguro(feature, 'CD_MUN'));
  }

  function dadosMunicipaisFiltrados(feature, origem) {
    var lista = (obrasMunicipaisPorGeocod[origem] || {})[geocodMunicipio(feature)] || [];
    if (!servicoFiltroAtivo) return lista;
    return lista.filter(function(item) { return valorIntervencaoDados(item) === servicoFiltroAtivo; });
  }

  // Filtros de rodovia, SRE e proposta FUNDEINFRA nao se aplicam a municipios: com eles ativos, as origens municipais somem.
  function filtrosLinearesAtivos() {
    var proposta = document.getElementById('propostaSelect');
    return !!(document.getElementById('rodoviaSelect').value || document.getElementById('sreSelect').value || (proposta && proposta.value));
  }

  function municipiosComOrigem(origem, featuresMunicipios) {
    if (!servicosAtivos[origem] || filtrosLinearesAtivos()) return [];
    return (featuresMunicipios || []).filter(function(f) {
      return dadosMunicipaisFiltrados(f, origem).length > 0;
    });
  }

  function indexarObrasPorLink(registros, camposLink) {
    var indice = {};
    for (var i = 0; i < registros.length; i++) {
      var item = registros[i];
      var link = '';
      for (var c = 0; c < camposLink.length; c++) {
        link = item && item[camposLink[c]];
        if (link) break;
      }
      if (link) {
        var chave = String(link);
        if (!indice[chave]) indice[chave] = [];
        indice[chave].push(item);
      }
    }
    return indice;
  }
  function tipoRegistroDados(item) {
    return String((item && item.TIPO) || '').trim().toUpperCase();
  }

  function valorIntervencaoDados(dados) {
    return String((dados && dados.INTERVENCAO) || '').trim();
  }

  function normalizarRegistroDados(item) {
    var normalizado = Object.assign({}, item || {});
    normalizado.ORIGEM = origemNormalizadaObraPonto(normalizado);
    normalizado.INTERVENCAO = valorIntervencaoDados(normalizado);
    normalizado.SERVICO = normalizado.INTERVENCAO;
    // TARE e sempre obra linear (vinculada ao SRE pelos vínculos), mesmo sem TIPO preenchido.
    if (normalizado.ORIGEM === 'TARE' && !tipoRegistroDados(normalizado)) normalizado.TIPO = 'Link';
    if (normalizado.ITEM === null || normalizado.ITEM === undefined || String(normalizado.ITEM).trim() === '') {
      normalizado.ITEM = normalizado.REF || normalizado.IDCOD || '';
    }
    if (!normalizado.PROCESSO_SEI_CONTRATACAO && normalizado.SEI_OBRA_CONTRATO) {
      normalizado.PROCESSO_SEI_CONTRATACAO = normalizado.SEI_OBRA_CONTRATO;
    }
    return normalizado;
  }

  function carregarDadosUnificados() {
    if (!dadosUnificadosPromise) {
      dadosUnificadosPromise = DadosBanco.registros()
        .then(function(resultado) {
          return Array.isArray(resultado) ? resultado.map(normalizarRegistroDados) : [];
        });
    }
    return dadosUnificadosPromise;
  }

  function registrosDadosPorTipo(registros, tipo) {
    var tipoNormalizado = String(tipo || '').trim().toUpperCase();
    return registros.filter(function(item) {
      return tipoRegistroDados(item) === tipoNormalizado;
    });
  }

  // FUNDEINFRA deixou de ser camada própria (10/11/2026): é um filtro das obras com fonte Fundeinfra/Associativo.
  // A obra continua da sua origem (DOR, DPJ...) e aparece também com o botão FUNDEINFRA ligado.
  function ehObraFundeinfra(item) {
    return !!(item && item.FONTE_FUNDEINFRA);
  }

  // Obra pontual visível com as origens ligadas: a própria origem ou, se for do Fundeinfra, o botão FUNDEINFRA.
  function origemPontoAtiva(item) {
    if (item && item.SO_FUNDEINFRA) return !!servicosAtivos.FUNDEINFRA;   // concluída/inaugurada: só no FUNDEINFRA
    return !!(servicosAtivos[origemObraPonto(item)] || (servicosAtivos.FUNDEINFRA && ehObraFundeinfra(item)) ||
      (servicosAtivos.TARE && item && item.FONTE_TARE) ||
      (item && (item.EXTRAS || []).some(function(a) { return servicosAtivos[a]; })));   // DPJ Fundeinfra em licitação: também com a DPL
  }

  // Obras da origem + as de outra origem que ela também mostra (DPL: DPJ Fundeinfra em licitação, 02/12/2026;
  // Acesso.areasExtrasDaObra, campo EXTRAS de js/dados_banco.js).
  function registrosDadosPorUnidade(registros, unidade) {
    var unidadeNormalizada = String(unidade || '').trim().toUpperCase();
    return registros.filter(function(item) {
      if (item && item.SO_FUNDEINFRA) return false;   // concluída/inaugurada Fundeinfra: só no FUNDEINFRA
      return origemNormalizadaObraPonto(item) === unidadeNormalizada || (item.EXTRAS || []).indexOf(unidadeNormalizada) !== -1;
    });
  }
  // Com a origem real da obra também ligada (ex.: DPL e DPJ), a obra extra fica só na origem dela: não repete no mapa.
  function semExtrasRepetidas(dados, unidade) {
    return dados.filter(function(d) { return !d || origemNormalizadaObraPonto(d) === unidade || !servicosAtivos[origemNormalizadaObraPonto(d)]; });
  }

  function indexarDadosPorIdcod(registros) {
    var indice = {};
    for (var i = 0; i < registros.length; i++) {
      var item = registros[i];
      var idcod = item && item.IDCOD;
      if (idcod === null || idcod === undefined || String(idcod).trim() === '') continue;
      var chave = String(idcod).trim();
      if (!indice[chave]) indice[chave] = [];
      indice[chave].push(item);
    }
    return indice;
  }

  function chaveIdGrupo(dados) {
    var valor = dados && dados.IDGRUPO;
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
  }

  function chaveIdcod(dados) {
    var valor = dados && dados.IDCOD;
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
  }

  function indexarDadosPorGrupo(registros) {
    var indice = {};
    for (var i = 0; i < registros.length; i++) {
      var grupo = chaveIdGrupo(registros[i]);
      if (!grupo) continue;
      if (!indice[grupo]) indice[grupo] = [];
      indice[grupo].push(registros[i]);
    }
    return indice;
  }

  function expandirRegistrosPorGrupo(registros, opcoes) {
    if (!registros || !registros.length) return [];
    opcoes = opcoes || {};
    var selecionados = {};
    var resultado = [];
    var vistos = {};

    for (var s = 0; s < registros.length; s++) {
      var idSelecionado = chaveIdcod(registros[s]);
      if (idSelecionado && chaveIdGrupo(registros[s])) selecionados[idSelecionado] = true;
    }

    function adicionar(item) {
      if (!item) return;
      if (opcoes.tipo && tipoRegistroDados(item) !== String(opcoes.tipo).trim().toUpperCase()) return;
      if (opcoes.unidade && origemNormalizadaObraPonto(item) !== String(opcoes.unidade).trim().toUpperCase()) return;
      var id = chaveIdcod(item);
      var chave = (id || JSON.stringify(item)) + '|' + origemNormalizadaObraPonto(item) + '|' + tipoRegistroDados(item);
      if (vistos[chave]) return;
      vistos[chave] = true;
      var copia = Object.assign({}, item);
      if (chaveIdGrupo(item) && id && selecionados[id]) copia.__SELECIONADO_GRUPO = true;
      resultado.push(copia);
    }

    for (var i = 0; i < registros.length; i++) {
      var grupo = chaveIdGrupo(registros[i]);
      if (grupo && dadosUnificadosPorGrupo[grupo] && dadosUnificadosPorGrupo[grupo].length) {
        var membros = dadosUnificadosPorGrupo[grupo];
        for (var m = 0; m < membros.length; m++) adicionar(membros[m]);
      } else {
        adicionar(registros[i]);
      }
    }

    resultado.sort(function(a, b) {
      return String(chaveIdGrupo(a)).localeCompare(String(chaveIdGrupo(b)), 'pt-BR', { numeric: true }) ||
        String(chaveIdcod(a)).localeCompare(String(chaveIdcod(b)), 'pt-BR', { numeric: true });
    });
    return resultado;
  }

  function tabelaTemGrupo(registros) {
    if (!registros) return false;
    for (var i = 0; i < registros.length; i++) {
      if (chaveIdGrupo(registros[i])) return true;
    }
    return false;
  }

  function valorTituloGrupo(valor) {
    var exibicao = valorExibicao(valor);
    return exibicao === '' ? '' : String(exibicao);
  }

  function tituloTabelaComGrupo(titulo, registros) {
    var grupos = [];
    var extensoes = [];
    for (var i = 0; i < registros.length; i++) {
      var grupo = chaveIdGrupo(registros[i]);
      if (!grupo) continue;
      adicionarUnico(grupos, grupo);
      var ext = valorTituloGrupo(registros[i] && registros[i].EXT_CONTRATO_KM);
      if (ext) adicionarUnico(extensoes, ext);
    }
    if (!grupos.length) return titulo;
    var partes = [titulo + ' - Grupo ' + grupos.join(', ')];
    if (extensoes.length) partes.push('Ext. Contrato ' + extensoes.join(', ') + ' km');
    return partes.join(' - ');
  }

  function camposTabelaAjustadosPorGrupo(campos, registros) {
    return campos;
  }
  function carregarJsonOpcional(nome) {
    return fetch(nome)
      .then(function(r) {
        if (!r.ok) throw new Error('HTTP ' + r.status + ' em ' + nome);
        return r.json();
      })
      .catch(function(e) {
        console.warn('Tabela opcional nao carregada:', nome, e);
        return [];
      });
  }

  function origemNormalizadaObraPonto(dados) {
    var origem = String((dados && (dados.ORIGEM || dados.UNIDADE)) || 'FUNDEINFRA').trim().toUpperCase();
    return origem || 'FUNDEINFRA';
  }

  function numeroCoordenadaObraPonto(valor) {
    if (valor === null || valor === undefined || String(valor).trim() === '') return null;
    var numero = Number(String(valor).trim().replace(',', '.'));
    return isFinite(numero) ? numero : null;
  }

  // Origens cujos pontos sem LATITUDE/LONGITUDE usam a coordenada da localidade (campo LOCALIDADE).
  var ORIGENS_PONTO_COORDENADA_LOCALIDADE = ['GME', 'GMK'];
  var localidadesPromise = null;

  function carregarLocalidades() {
    if (!localidadesPromise) localidadesPromise = fetchGeoJSON('data/localidades.geojson', true);
    return localidadesPromise;
  }

  function indexarLocalidadesPorNome(geojson) {
    var indice = {};
    var features = geojson && geojson.features ? geojson.features : [];
    for (var i = 0; i < features.length; i++) {
      var nome = normalizar(valorSeguro(features[i], 'NOME_ACEN')).trim();
      if (!nome) continue;
      if (!indice[nome]) indice[nome] = [];
      indice[nome].push(features[i]);
    }
    // também pelo GEOCOD (vínculo "localidades:LOC0007" da obra)
    var porGeocod = {};
    features.forEach(function(f) { var g = valorSeguro(f, 'GEOCOD'); if (g) porGeocod[g] = f; });
    Object.defineProperty(indice, '__porGeocod', { value: porGeocod, enumerable: false });
    return indice;
  }

  // Retorna [lon, lat] da localidade do registro: 1º a localidade ligada (vínculo), 2º pelo nome (com nomes
  // repetidos, prefere a do mesmo município). 10/12/2026: as 111 obras do GME "Projeto em planejamento" só têm o
  // vínculo à sede (5 tinham o nome) e 106 não apareciam no mapa nem na contagem da legenda.
  function coordenadaLocalidadeObraPonto(item, indiceLocalidades) {
    if (!indiceLocalidades || ORIGENS_PONTO_COORDENADA_LOCALIDADE.indexOf(origemNormalizadaObraPonto(item)) === -1) return null;
    var ligada = item && item.LOCALIDADE_GEOCOD && indiceLocalidades.__porGeocod && indiceLocalidades.__porGeocod[item.LOCALIDADE_GEOCOD];
    var candidatas = ligada ? [ligada] : (indiceLocalidades[normalizar(item && item.LOCALIDADE).trim()] || []);
    if (!candidatas.length) return null;
    var municipio = normalizar(item && item.MUNICIPIO).trim();
    var escolhida = candidatas.filter(function(f) { return normalizar(valorSeguro(f, 'NM_MUN')).trim() === municipio; })[0] || candidatas[0];
    var geom = escolhida.geometry;
    if (!geom || !geom.coordinates) return null;
    var coords = geom.type === 'MultiPoint' ? geom.coordinates[0] : geom.coordinates;
    return coords && coords.length >= 2 ? coords : null;
  }

  function criarFeatureObraPontoCoordenada(item, indiceLocalidades) {
    var lat = numeroCoordenadaObraPonto(item && item.LATITUDE);
    var lon = numeroCoordenadaObraPonto(item && item.LONGITUDE);
    var coordenadaDaLocalidade = false;
    if (lat === null || lon === null) {
      var coordsLocalidade = coordenadaLocalidadeObraPonto(item, indiceLocalidades);
      if (!coordsLocalidade) return null;
      lon = Number(coordsLocalidade[0]);
      lat = Number(coordsLocalidade[1]);
      coordenadaDaLocalidade = true;
    }
    if ((lat < -35 || lat > 10) && lon >= -35 && lon <= 10 && lat >= -75 && lat <= -30) {
      var coordenadaInvertida = lat;
      lat = lon;
      lon = coordenadaInvertida;
    }
    if (lat < -35 || lat > 10 || lon < -75 || lon > -30) return null;

    var props = Object.assign({}, item || {});
    if (coordenadaDaLocalidade) {
      var locLigada = props.LOCALIDADE_GEOCOD && indiceLocalidades.__porGeocod && indiceLocalidades.__porGeocod[props.LOCALIDADE_GEOCOD];
      var nomeLoc = props.LOCALIDADE || (locLigada ? valorSeguro(locLigada, 'NOME_ACEN') : '') || props.MUNICIPIO || '';
      props.LOCALIZACAO = 'Aproximada (localidade ' + nomeLoc + ')';
    }
    props.ORIGEM = origemNormalizadaObraPonto(props);
    props.RODOVIA = props.RODOVIA || '';
    props.trecho = props.TRECHO || props.DESCRICAO || props.LOCALIDADE || '';
    var dadosObra = Object.assign({}, props);
    props.__PONTO_TABELA_COORDENADA = true;
    props.__CHAVE_AGREGADORA_PONTO = String(props.IDCOD || '').trim();
    props.__DADOS_OBRA_PONTO = dadosObra;

    return {
      type: 'Feature',
      properties: props,
      geometry: {
        type: 'Point',
        coordinates: [lon, lat]
      }
    };
  }

  function atualizarObrasPontosDataComCoordenadas() {
    var featuresBase = obrasPontosBaseData && obrasPontosBaseData.features ? obrasPontosBaseData.features : [];
    var featuresCoordenadas = obrasPontosCoordenadasData && obrasPontosCoordenadasData.features ? obrasPontosCoordenadasData.features : [];
    var origensCoordenadas = {};

    for (var i = 0; i < featuresCoordenadas.length; i++) {
      var dadosCoord = dadosObrasPontosDaFeature(featuresCoordenadas[i]);
      origensCoordenadas[origemObraPonto(dadosCoord)] = true;
    }

    var featuresFiltradas = featuresBase.filter(function(feature) {
      var dados = dadosObrasPontosDaFeatureTodos(feature);
      for (var d = 0; d < dados.length; d++) {
        if (origensCoordenadas[origemObraPonto(dados[d])]) return false;
      }
      return true;
    });

    obrasPontosData = {
      type: 'FeatureCollection',
      features: featuresFiltradas.concat(featuresCoordenadas)
    };
  }

  function carregarTabelaObrasPontos(opcoesFiltro) {
    return Promise.all([
      carregarDadosUnificados(),
      carregarLocalidades().catch(function() { return null; })
    ]).then(function(resultado) {
      var registros = resultado[0];
      var indiceLocalidades = indexarLocalidadesPorNome(resultado[1]);
      var tabelaLegada = [];
      var tabelaCoordenadas = registrosDadosPorTipo(registros, 'Ponto');
      var featuresCoordenadas = [];
      var origensCoordenadas = {};

      var featuresCoordenadasPorIdcod = {};
      for (var c = 0; c < tabelaCoordenadas.length; c++) {
        var itemCoord = Object.assign({}, tabelaCoordenadas[c]);
        itemCoord.ORIGEM = origemNormalizadaObraPonto(itemCoord);
        var chaveIdcod = String(itemCoord.IDCOD || '').trim();
        if (!chaveIdcod) continue;
        origensCoordenadas[itemCoord.ORIGEM] = true;
        if (featuresCoordenadasPorIdcod[chaveIdcod]) continue;
        var featureCoord = criarFeatureObraPontoCoordenada(itemCoord, indiceLocalidades);
        if (!featureCoord) continue;
        featuresCoordenadasPorIdcod[chaveIdcod] = featureCoord;
        featuresCoordenadas.push(featureCoord);
      }

      obrasPontosCoordenadasData = {
        type: 'FeatureCollection',
        features: featuresCoordenadas
      };

      obrasPontosTabelaData = tabelaLegada.filter(function(item) {
        return !origensCoordenadas[origemNormalizadaObraPonto(item)];
      }).concat(tabelaCoordenadas.map(function(item) {
        var normalizado = Object.assign({}, item);
        normalizado.ORIGEM = origemNormalizadaObraPonto(normalizado);
        var featureDoItem = featuresCoordenadasPorIdcod[String(item.IDCOD || '').trim()];
        if (featureDoItem && featureDoItem.properties.LOCALIZACAO) normalizado.LOCALIZACAO = featureDoItem.properties.LOCALIZACAO;
        return normalizado;
      }));

      obrasPontosPorLink = {};
      for (var i = 0; i < obrasPontosTabelaData.length; i++) {
        var item = obrasPontosTabelaData[i];
        var chave = item && (item.IDCOD || item.LINK);
        if (!chave) continue;
        chave = String(chave).trim();
        if (!obrasPontosPorLink[chave]) obrasPontosPorLink[chave] = [];
        obrasPontosPorLink[chave].push(item);
      }

      atualizarObrasPontosDataComCoordenadas();
      console.log('OBRAS_PONTOS/DADOS carregados:', obrasPontosTabelaData.length, 'registros; pontos por coordenada:', featuresCoordenadas.length);
      if (municipiosData) preencherPropostas();
      if (obrasPontosData && municipiosData) aplicarFiltros(opcoesFiltro);
    }).catch(function(e) {
      console.warn('Falha ao carregar tabelas de obras pontuais:', e);
    });
  }
  function atualizarDadosObrasUnificadas(registros, opcoesFiltro) {
    dadosUnificadosData = registros || [];
    dadosUnificadosPorGrupo = indexarDadosPorGrupo(dadosUnificadosData);
    var linhas = registrosDadosPorTipo(registros, 'Link');
    // FUNDEINFRA = filtro: obras das demais origens com recurso do Fundeinfra (js/dados_banco.js, FONTE_FUNDEINFRA).
    obrasFundeinfraData = linhas.filter(ehObraFundeinfra);
    obrasDorData = registrosDadosPorUnidade(linhas, 'DOR');
    obrasDmaData = registrosDadosPorUnidade(linhas, 'DMA');
    obrasDplData = registrosDadosPorUnidade(linhas, 'DPL');
    obrasDpjData = registrosDadosPorUnidade(linhas, 'DPJ');
    // TARE = filtro (17/11/2026): obras da DOR e da DPJ com fonte Tare (js/dados_banco.js, FONTE_TARE).
    obrasTareData = linhas.filter(function(x) { return !!(x && x.FONTE_TARE); });
    Object.keys(ORIGENS_MUNICIPAIS).forEach(function(origem) {
      obrasMunicipaisPorGeocod[origem] = indexarRegistrosPorGeocod(registrosDadosPorUnidade(linhas, origem));
    });

    var indiceFundeinfra = indexarDadosPorIdcod(obrasFundeinfraData);
    obrasFundeinfraPorLink = {};
    Object.keys(indiceFundeinfra).forEach(function(chave) {
      obrasFundeinfraPorLink[chave] = indiceFundeinfra[chave][0];
    });
    obrasDorPorLink = indexarDadosPorIdcod(obrasDorData);
    obrasDmaPorLink = indexarDadosPorIdcod(obrasDmaData);
    obrasDplPorLink = indexarDadosPorIdcod(obrasDplData);
    obrasDpjPorLink = indexarDadosPorIdcod(obrasDpjData);
    obrasTarePorLink = indexarDadosPorIdcod(obrasTareData);

    console.log('Obras carregadas (tabelas):', linhas.length);
    preencherIntervencaos();
    if (sreData && municipiosData) {
      preencherRodovias();
      preencherSREs();
      preencherPropostas();
      aplicarFiltros(opcoesFiltro);
    }
  }

  function carregarTabelasDadosUnificados() {
    carregarDadosUnificados()
      .then(atualizarDadosObrasUnificadas)
      .catch(function(e) {
        console.warn('Falha ao carregar dados unificados:', e);
      });
  }

  carregarTabelasDadosUnificados();
  carregarTabelaObrasPontos();
  
  
  function atualizarBotoesBase() {
    atualizarBotoesRegionais();
    var btnOAE = document.getElementById('toggleOAE');
    if (btnOAE) btnOAE.classList.toggle('ativo-filtro', oaeFiltroAtivo);
    document.getElementById('toggleSREBase').classList.toggle('ativo-filtro', sreBaseFiltroAtivo);
    document.getElementById('toggleSNV').classList.toggle('ativo-filtro', snvFiltroAtivo);
    var btnLocalidades = document.getElementById('toggleLocalidades');
    if (btnLocalidades) {
      btnLocalidades.classList.toggle('ativo-filtro', localidadeFiltroAtivo);
    }
    sincronizarBotoesAero();
    var btnPedagios = document.getElementById('togglePedagios');
    if (btnPedagios) {
      btnPedagios.classList.toggle('ativo-filtro', pedagiosFiltroAtivo);
      btnPedagios.setAttribute('aria-pressed', String(pedagiosFiltroAtivo));
      var resumoPed = document.getElementById('resumoPedagios');
      if (resumoPed) resumoPed.textContent = resumoRotasPedagio();
    }
    var btnMunicipios = document.getElementById('toggleMunicipiosBase');
    if (btnMunicipios) {
      btnMunicipios.classList.toggle('ativo-filtro', municipioBaseFiltroAtivo);
    }
    var btnAreasAmbientais = document.getElementById('toggleAreasAmbientais');
    if (btnAreasAmbientais) {
      btnAreasAmbientais.classList.toggle('ativo-filtro', areasAmbientaisFiltroAtivo);
    }
    var btnAreasUrbanas = document.getElementById('toggleAreasUrbanas');
    if (btnAreasUrbanas) {
      btnAreasUrbanas.classList.toggle('ativo-filtro', areasUrbanasFiltroAtivo);
    }
    var btnBuffer = document.getElementById('toggleBuffer');
    btnBuffer.classList.toggle('ativo-filtro', bufferFiltroAtivo);
    btnBuffer.setAttribute('aria-pressed', String(bufferFiltroAtivo));
    var btnFerrovias = document.getElementById('toggleFerrovias');
    if (btnFerrovias) {
      btnFerrovias.classList.toggle('ativo-filtro', ferroviasFiltroAtivo);
      btnFerrovias.setAttribute('aria-pressed', String(ferroviasFiltroAtivo));
      var resumoFer = document.getElementById('resumoFerrovias');
      if (resumoFer) resumoFer.textContent = resumoFerrovias();
    }
    var btnConcessoes = document.getElementById('toggleConcessoes');
    if (btnConcessoes) {
      btnConcessoes.classList.toggle('ativo-filtro', concessoesLigado);
      btnConcessoes.setAttribute('aria-pressed', String(concessoesLigado));
      var resumoConc = document.getElementById('resumoConcessoes');
      if (resumoConc) resumoConc.textContent = resumoItensConcessoes();
    }
    var btnEstradaParque = document.getElementById('toggleEstradaParque');
    if (btnEstradaParque) {
      btnEstradaParque.classList.toggle('ativo-filtro', estradaParqueFiltroAtivo);
      btnEstradaParque.setAttribute('aria-pressed', String(estradaParqueFiltroAtivo));
    }
    var btnExtraBase = document.getElementById('toggleExtraBase');
    if (btnExtraBase) {
      btnExtraBase.classList.toggle('ativo-filtro', extraBaseFiltroAtivo);
      btnExtraBase.setAttribute('aria-pressed', String(extraBaseFiltroAtivo));
    }
    var btnHidrografia = document.getElementById('toggleHidrografia');
    if (btnHidrografia) {
      btnHidrografia.classList.toggle('ativo-filtro', hidrografiaFiltroAtivo);
      btnHidrografia.setAttribute('aria-pressed', String(hidrografiaFiltroAtivo));
    }
    var btnAreaInfluencia = document.getElementById('toggleAreaInfluencia');
    if (btnAreaInfluencia) {
      btnAreaInfluencia.classList.toggle('ativo-filtro', areaInfluenciaFiltroAtivo || areaInfluenciaSelecionada);
      btnAreaInfluencia.setAttribute('aria-pressed', String(areaInfluenciaFiltroAtivo || areaInfluenciaSelecionada));
    }
  }


  function limparCamadasRegras() {
    for (var i = 0; i < regraLayers.length; i++) {
      map.removeLayer(regraLayers[i]);
    }
    regraLayers = [];
    if (obrasLabelLayer) {
      map.removeLayer(obrasLabelLayer);
      obrasLabelLayer = null;
    }
    if (obrasPontosLayer) {
      map.removeLayer(obrasPontosLayer);
      obrasPontosLayer = null;
    }
    if (aeroObrasIconLayer) {
      map.removeLayer(aeroObrasIconLayer);
      aeroObrasIconLayer = null;
    }
    aeroObrasClusterRefs = [];
  }


  function valorSeguro(obj, campo) {
    if (obj == null || obj.properties == null) return '';
    var valor = obj.properties[campo];
    if (valor === null || valor === undefined) {
      var campoNormalizado = String(campo).toLowerCase();
      var chaves = Object.keys(obj.properties);
      for (var i = 0; i < chaves.length; i++) {
        if (String(chaves[i]).toLowerCase() === campoNormalizado) {
          valor = obj.properties[chaves[i]];
          break;
        }
      }
    }
    if (valor === null || valor === undefined) {
      var aliasesLinkIdcod = {
        LINK_FUND: 'IDCOD_FUND',
        LINK_DOR: 'IDCOD_DOR',
        LINK_DMA: 'IDCOD_DMA',
        LINK_DPL: 'IDCOD_DPL',
        LINK_DPJ: 'IDCOD_DPJ',
        LINK_DOC: 'IDCOD_DOC',
        LINK_DSV: 'IDCOD_DSV',
        LINK_TARE: 'IDCOD_TARE'
      };
      var alias = aliasesLinkIdcod[String(campo || '').toUpperCase()];
      if (alias) valor = valorSeguro(obj, alias);
    }
    if (valor === null || valor === undefined) return '';
    return typeof valor === 'string' ? valor.trim() : valor;
  }

  function featureComOrigemIntervencao(feature, origem) {
    if (!feature) return feature;
    var props = Object.assign({}, feature.properties || {});
    props.__ORIGEM_INTERVENCAO = origem;

    return {
      type: feature.type || 'Feature',
      id: feature.id,
      properties: props,
      geometry: feature.geometry
    };
  }

  function origemIntervencaoFeature(feature) {
    return valorSeguro(feature, '__ORIGEM_INTERVENCAO');
  }

  function numeroSeguro(v) {
    if (v === null || v === undefined || String(v).trim() === '') return 0;
    return Number(v);
  }

  function formatarNumeroPopup(valor, casas) {
    var numero = Number(valor);
    if (!isFinite(numero)) return valor || '';
    return numero.toLocaleString('pt-BR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: casas
    });
  }

  function valorCampoAreaBase(feature, campo) {
    if (campo.nomes && campo.nomes.length) {
      for (var i = 0; i < campo.nomes.length; i++) {
        var valorAlternativo = valorSeguro(feature, campo.nomes[i]);
        if (valorAlternativo !== '') return valorAlternativo;
      }
      return '';
    }
    return valorSeguro(feature, campo.nome);
  }

  // Tabela de atributos das camadas de referência (js/tabela_camadas.js): botão no popup e filtro "Filtrar o mapa".
  // Os dois botões dos aeródromos (Camadas de referência e menu ORIGEM) acompanham aeroFiltroAtivo.
  function sincronizarBotoesAero() {
    ['toggleAero', 'origemAero'].forEach(function(id) {
      var b = document.getElementById(id);
      if (b) { b.classList.toggle('ativo-filtro', aeroFiltroAtivo); b.setAttribute('aria-pressed', aeroFiltroAtivo ? 'true' : 'false'); }
    });
  }

  function tcBotao(chave, feature) { return chave && window.TabelaCamadas ? TabelaCamadas.botao(chave, feature) : ''; }
  function tcPassa(chave, feature) { return !window.TabelaCamadas || TabelaCamadas.passa(chave, feature); }
  window.tcBotaoCamada = tcBotao;
  window.tcPassaCamada = tcPassa;

  function construirPopupAreaBase(feature, tituloFallback, campos, camadaTabela) {
    var html = '<b>' + escapeHtml(tituloFallback) + '</b>';
    campos.forEach(function(campo) {
      var valor = valorCampoAreaBase(feature, campo);
      if (valor === '') return;
      if (campo.tipo === 'numero') valor = formatarNumeroPopup(valor, campo.casas || 2);
      html += '<br><b>' + escapeHtml(campo.rotulo) + ':</b> ' + escapeHtml(valor);
    });
    return html + tcBotao(camadaTabela, feature);
  }

  function numeroPrograma(feature, campo) {
    return numeroSeguro(valorSeguro(feature, campo));
  }

  function corOAE(eixo) {
    eixo = Number(eixo);
    if (eixo === 1) return '#00ffff';
    if (eixo === 2) return '#ffff00';
    if (eixo === 3) return '#ff0000';
    if (eixo === 4) return '#2f80ed';
    if (eixo === 5) return '#00ff00';
    if (eixo === 6) return '#ff4dc4';
    if (eixo === 100) return '#8B5A00';
    if (eixo === 101) return '#999999';
    return '#cccccc';
  }

  function nomeTipoOAE(eixo) {
    eixo = Number(eixo);
    if (eixo === 1) return 'Eixo 1';
    if (eixo === 2) return 'Eixo 2';
    if (eixo === 3) return 'Eixo 3';
    if (eixo === 4) return 'Eixo 4';
    if (eixo === 5) return 'Eixo 5';
    if (eixo === 6) return 'Eixo 6';
    if (eixo === 100) return 'Bueiro';
    if (eixo === 101) return 'Viaduto';
    return 'Outro';
  }

  function marcadorLosango(latlng, cor) {
    return L.marker(latlng, {
      icon: L.divIcon({
        className: '',
        html:
          '<div style="' +
          'width:12px;' +
          'height:12px;' +
          'background:' + cor + ';' +
          'border:2px solid #000;' +
          'transform: rotate(45deg);' +
          'box-sizing:border-box;' +
          '"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      })
    });
  }


  function rotuloRodoviaCampos(feature) {
    return (
      valorSeguro(feature, 'rodovia') ||
      valorSeguro(feature, 'RODOVIA') ||
      valorSeguro(feature, 'sg_rodovia') ||
      valorSeguro(feature, 'SNV') ||
      ''
    );
  }

  function podeMostrarRotulo() {
    return map.getZoom() >= 9;
  }

  function preencherRGPlan() {
    var select = document.getElementById('rgPlanSelect');
    var valores = [];

    for (var i = 0; i < municipiosData.features.length; i++) {
      var rg = nomeRegiaoPlanejamento(municipiosData.features[i]);
      if (rg && valores.indexOf(rg) === -1) valores.push(rg);
    }

    valores.sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var j = 0; j < valores.length; j++) {
      var opt = document.createElement('option');
      opt.value = valores[j];
      opt.textContent = valores[j];
      select.appendChild(opt);
    }
  }


  function nomeRodoviaFeature(feature) {
    return (
      valorSeguro(feature, 'rodovia') ||
      valorSeguro(feature, 'RODOVIA') ||
      valorSeguro(feature, 'Rodovia') ||
      ''
    );
  }


  function nomeSREFeature(feature) {
    return (
      valorSeguro(feature, 'sre') ||
      valorSeguro(feature, 'SRE') ||
      ''
    );
  }
  function valorTrechoFeature(feature) {
    return (
      valorSeguro(feature, 'trecho') ||
      valorSeguro(feature, 'trecho_go') ||
      valorSeguro(feature, 'TRECHO_GO') ||
      ''
    );
  }

  function valorExtensaoKmFeature(feature) {
    return (
      valorSeguro(feature, 'EXT_KM') ||
      valorSeguro(feature, 'ext_km') ||
      valorSeguro(feature, 'ext') ||
      valorSeguro(feature, 'EXTENSAO') ||
      valorSeguro(feature, 'Extensao') ||
      ''
    );
  }
  function numeroRodoviaParaOrdenacao(rodovia) {
    var match = String(rodovia || '').match(/\d+/);
    if (!match) return Infinity;
    var numero = Number(match[0]);
    return isFinite(numero) ? numero : Infinity;
  }

  function compararRodoviasPorMenorValor(a, b) {
    var numA = numeroRodoviaParaOrdenacao(a);
    var numB = numeroRodoviaParaOrdenacao(b);
    if (numA !== numB) return numA - numB;
    return String(a || '').localeCompare(String(b || ''), 'pt-BR');
  }

  function tokenCoordenadaSRE(coord) {
    if (!coord || coord.length < 2) return '';
    return Number(coord[0]).toFixed(7) + ',' + Number(coord[1]).toFixed(7);
  }

  function atualizarHashSRE(hash, texto) {
    for (var i = 0; i < texto.length; i++) {
      hash = ((hash << 5) - hash + texto.charCodeAt(i)) | 0;
    }
    return hash;
  }

  function chaveLinhaSRE(coords) {
    if (!coords || coords.length < 2) return '';
    var primeiro = tokenCoordenadaSRE(coords[0]);
    var ultimo = tokenCoordenadaSRE(coords[coords.length - 1]);
    var reverso = ultimo < primeiro;
    var hash = 0;
    for (var i = 0; i < coords.length; i++) {
      var indice = reverso ? coords.length - 1 - i : i;
      hash = atualizarHashSRE(hash, tokenCoordenadaSRE(coords[indice]) + '|');
    }
    return coords.length + ':' + (hash >>> 0).toString(36);
  }

  function chaveGeometriaSRE(feature) {
    if (!feature) return '';
    if (feature.__chaveGeometriaSRE !== undefined) return feature.__chaveGeometriaSRE;
    var geometry = feature.geometry;
    var chaveFinal = '';
    if (geometry && geometry.coordinates) {
      if (geometry.type === 'LineString') {
        chaveFinal = chaveLinhaSRE(geometry.coordinates);
      } else if (geometry.type === 'MultiLineString') {
        var partes = [];
        for (var i = 0; i < geometry.coordinates.length; i++) {
          var chave = chaveLinhaSRE(geometry.coordinates[i]);
          if (chave) partes.push(chave);
        }
        chaveFinal = partes.sort().join('||');
      }
    }
    feature.__chaveGeometriaSRE = chaveFinal;
    return chaveFinal;
  }

  function construirIndiceSREBaseCoincidencias() {
    sreBaseCoincidenciasIndex = {};
    if (!sreBaseData || !sreBaseData.features) return;

    for (var i = 0; i < sreBaseData.features.length; i++) {
      var feature = sreBaseData.features[i];
      var chave = chaveGeometriaSRE(feature);
      if (!chave) continue;
      if (!sreBaseCoincidenciasIndex[chave]) sreBaseCoincidenciasIndex[chave] = [];
      var rodovia = nomeRodoviaFeature(feature);
      var sre = nomeSREFeature(feature);
      if (!rodovia && !sre) continue;
      sreBaseCoincidenciasIndex[chave].push({ feature: feature, rodovia: rodovia, sre: sre });
    }

    Object.keys(sreBaseCoincidenciasIndex).forEach(function(chave) {
      sreBaseCoincidenciasIndex[chave].sort(function(a, b) {
        return compararRodoviasPorMenorValor(a.rodovia, b.rodovia) ||
          String(a.sre || '').localeCompare(String(b.sre || ''), 'pt-BR');
      });
    });
  }

  function featuresSRESobrepostas(feature) {
    var chave = chaveGeometriaSRE(feature);
    if (!chave) return [];
    if (!sreBaseCoincidenciasIndex) construirIndiceSREBaseCoincidencias();
    return sreBaseCoincidenciasIndex[chave] || [];
  }

  function featureRotuloMenorRodovia(features) {
    var escolhida = null;
    for (var i = 0; i < features.length; i++) {
      var feature = features[i];
      var rodovia = nomeRodoviaFeature(feature);
      if (!rodovia) continue;
      if (!escolhida || compararRodoviasPorMenorValor(rodovia, nomeRodoviaFeature(escolhida)) < 0) {
        escolhida = feature;
      }
    }
    return escolhida;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Clique na malha estadual (sre_base): dados do trecho SRE e as coincidências (estaduais coin_1/coin_2, federais
  // coin_f1/coin_f2 e as sobreposições achadas pela geometria). Prevalece a rodovia de menor número (fica no título,
  // a não ser que o filtro de rodovia/SRE escolha outra).
  var SITUACOES_SRE = { DUP: 'Duplicada', PAV: 'Pavimentada', EOD: 'Em obras de duplicação', EOP: 'Em obras de pavimentação',
    IMP: 'Implantada', LEN: 'Leito natural', PLA: 'Planejada' };
  function construirPopupRodoviaBase(feature) {
    var coincidentes = featuresSRESobrepostas(feature);
    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var sreSelecionado = document.getElementById('sreSelect').value;
    var usarMenorRodoviaComoPrincipal = !rodoviaSelecionada && !sreSelecionado && coincidentes.length > 1;
    var principal = usarMenorRodoviaComoPrincipal && coincidentes[0] && coincidentes[0].feature ? coincidentes[0].feature : feature;
    var p = principal.properties || {};
    var vazio = function(v) { return v === null || v === undefined || String(v).trim() === ''; };
    var num = function(v, casas) { return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }); };
    var srePrincipal = nomeSREFeature(principal);
    var rodoviaPrincipal = nomeRodoviaFeature(principal);

    // Coincidências: o próprio trecho + códigos dos campos coin_* + sobreposição pela geometria (sem repetir código).
    var lista = [], vistos = {};
    function incluir(codigo, rodovia, federal) {
      codigo = String(codigo || '').trim();
      if (!codigo || vistos[codigo]) return;
      vistos[codigo] = 1;
      if (!rodovia) {
        var m = codigo.match(/^(\d{3})/);
        rodovia = m ? (federal ? 'BR-' : 'GO-') + m[1] : codigo;
      }
      lista.push({ codigo: codigo, rodovia: rodovia, federal: !!federal });
    }
    [feature, principal].concat(coincidentes.map(function(c) { return c.feature; })).forEach(function(f) {
      if (!f) return;
      var q = f.properties || {};
      incluir(nomeSREFeature(f), nomeRodoviaFeature(f), false);
      incluir(q.coin_1, '', false);
      incluir(q.coin_2, '', false);
      incluir(q.coin_f1, '', true);
      incluir(q.coin_f2, '', true);
    });
    lista.sort(function(a, b) { return compararRodoviasPorMenorValor(a.rodovia, b.rodovia) || (a.federal - b.federal); });

    var linhas = [];
    function linha(rotulo, valor) { if (!vazio(valor)) linhas.push('<div><b>' + escapeHtml(rotulo) + ':</b> ' + escapeHtml(valor) + '</div>'); }
    var trecho = !vazio(p.inicio) || !vazio(p.fim) ? [p.inicio, p.fim].filter(function(v) { return !vazio(v); }).join(' – ') : p.trecho;
    linha('Trecho', trecho);
    var sit = String(p.situacao || '').toUpperCase();
    linha('Situação', sit ? sit + (SITUACOES_SRE[sit] ? ' – ' + SITUACOES_SRE[sit] : '') : '');
    linha('Revestimento', p.revest);
    if (!vazio(p.km_ini) || !vazio(p.km_fim)) linha('Km', num(p.km_ini || 0, 3) + ' a ' + num(p.km_fim || 0, 3));
    if (!vazio(p.ext)) linha('Extensão', num(p.ext, 2) + ' km');
    linha('Classe', p.classe);
    if (!vazio(p.perim_urb)) linha('Perímetro urbano', String(p.perim_urb).toLowerCase() === 's' ? 'Sim' : 'Não');
    if (!vazio(p.faixa_dom)) linha('Faixa de domínio', p.faixa_dom + ' m' + (vazio(p.decr_faixa) ? '' : ' (Decreto nº ' + String(p.decr_faixa).trim() + ')'));
    // VMDa - Bi = veículos/dia (dois sentidos); VMDa - Sta = origem do número (LEVANTADO / ESTIMADO)
    var vmda = String(p.vmda_bi || '').trim(), vmdaSta = String(p.vmda_sta || '').trim().toLowerCase();
    if (vmda) linha('VMDa', (isNaN(Number(vmda)) ? vmda : Number(vmda).toLocaleString('pt-BR')) + ' veículos/dia' + (vmdaSta ? ' (' + vmdaSta + ')' : ''));
    linha('Região de manutenção', vazio(p.reg_man) ? '' : String(p.reg_man));
    linha('Jurisdição', p.jurisdicao);

    var html = '<div class="popup-cabecalho"><div class="pc-sup">Malha estadual · SRE</div>' +
      '<div class="pc-titulo">' + escapeHtml(rodoviaPrincipal || rotuloRodoviaCampos(principal)) + '</div>' +
      (srePrincipal ? '<div class="pc-linha">SRE ' + escapeHtml(srePrincipal) + '</div>' : '') + '</div>' +
      '<div class="popup-sre">' + linhas.join('') + '</div>';

    if (lista.length > 1) {
      // em ordem de número (a primeira é a que prevalece), sem etiquetas
      html += '<div class="popup-sre-coin"><div class="psc-titulo">Trecho coincidente (' + lista.length + ' códigos)</div>' +
        lista.map(function(c) {
          var atual = c.codigo === srePrincipal ? ' psc-atual' : '';
          return '<div class="psc-item' + atual + '"><b>' + escapeHtml(c.rodovia) + '</b> <span class="psc-cod">' + escapeHtml(c.codigo) + '</span></div>';
        }).join('') + '</div>';
    }
    return html + tcBotao('sre_base', feature);
  }

  function preencherSREs() {
    var select = document.getElementById('sreSelect');
    var valorAtual = select.value;
    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var filtrarPorOrigemIntervencaoProposta = filtroOrigemIntervencaoPropostaAtivo();
    var sres = [];

    select.innerHTML = '<option value="">Todos</option>';

    function considerarFeature(feature) {
      if (!featureAtendeRegioes(feature)) return;
      var sre = nomeSREFeature(feature);
      var rodovia = nomeRodoviaFeature(feature);

      if (!sre) return;
      if (rodoviaSelecionada && rodovia !== rodoviaSelecionada) return;
      if (filtrarPorOrigemIntervencaoProposta && feature.geometry && !featureAtendeOrigemIntervencaoProposta(feature)) return;
      adicionarUnico(sres, sre);
    }

    if (sreData && sreData.features) {
      sreData.features.forEach(considerarFeature);
    }
    if (sreBaseData && sreBaseData.features) {
      sreBaseData.features.forEach(considerarFeature);
    }
    if (obrasPontosData && obrasPontosData.features) {
      obrasPontosData.features.forEach(considerarFeature);
    }

    sres.sort(function(a,b){ return String(a).localeCompare(String(b), 'pt-BR'); });
    sres.forEach(function(s) {
      var opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      select.appendChild(opt);
    });

    select.value = sres.indexOf(valorAtual) !== -1 ? valorAtual : '';
  }

  function preencherPropostas() {
    var select = document.getElementById('propostaSelect');
    if (!select) return;
    var valorAtual = select.value;

    var respeitarOrigem = algumaOrigemAtiva();
    var propostas = [];

    select.innerHTML = '<option value="">Todas</option>';

    function considerarFeature(feature) {
      var dadosFund = dadosFundeinfraDaFeature(feature);

      if (respeitarOrigem && !servicosAtivos.FUNDEINFRA) return;
      if (servicoFiltroAtivo && (!dadosFund || dadosFund.INTERVENCAO !== servicoFiltroAtivo)) return;

      if (dadosFund && dadosFund.PROPOSTA !== null && dadosFund.PROPOSTA !== undefined && String(dadosFund.PROPOSTA).trim() !== '') {
        adicionarUnico(propostas, String(dadosFund.PROPOSTA));
      }
    }

    if (sreData && sreData.features) {
      sreData.features.forEach(considerarFeature);
    }

    if (obrasPontosData && obrasPontosData.features && (!respeitarOrigem || servicosAtivos.FUNDEINFRA) && !servicoFiltroAtivo) {
      for (var p = 0; p < obrasPontosData.features.length; p++) {
        var featurePonto = obrasPontosData.features[p];
        var dadosPonto = dadosObrasPontosDaFeature(featurePonto);
        if (!dadosPonto || !ehObraFundeinfra(dadosPonto)) continue;
        if (dadosPonto && dadosPonto.PROPOSTA !== null && dadosPonto.PROPOSTA !== undefined && String(dadosPonto.PROPOSTA).trim() !== '') {
          adicionarUnico(propostas, String(dadosPonto.PROPOSTA));
        }
      }
    }

    // Propostas no formato da DOR ("018/2023"): ordem pelo número, depois o ano.
    propostas.sort(function(a, b) { return String(a).localeCompare(String(b), 'pt-BR', { numeric: true }); });
    propostas.forEach(function(p) {
      var opt = document.createElement('option');
      opt.value = p;
      opt.textContent = p;
      select.appendChild(opt);
    });

    select.value = propostas.indexOf(valorAtual) !== -1 ? valorAtual : '';
  }

  function preencherIntervencaos() {
    var select = document.getElementById('servicoSelect');
    if (!select) return;
    var valorAtual = select.value;
    select.innerHTML = '<option value="">Todos</option>';

    var servicos = [];

    function addIntervencaos(lista) {
      for (var i = 0; i < lista.length; i++) {
        var s = lista[i] && lista[i].INTERVENCAO;
        if (s && servicos.indexOf(s) === -1) servicos.push(s);
      }
    }

    function addIntervencaosPontos(lista) {
      for (var i = 0; i < lista.length; i++) {
        var item = lista[i];
        if (respeitarOrigem && !origemPontoAtiva(item)) continue;
        var s = valorFiltroObraPonto(item);
        if (s && servicos.indexOf(s) === -1) servicos.push(s);
      }
    }

    var respeitarOrigem = algumaOrigemAtiva();
    if (!respeitarOrigem || servicosAtivos.FUNDEINFRA) addIntervencaos(obrasFundeinfraData);
    if (!respeitarOrigem || servicosAtivos.DOR) addIntervencaos(obrasDorData);
    if (!respeitarOrigem || servicosAtivos.DMA) addIntervencaos(obrasDmaData);
    if (!respeitarOrigem || servicosAtivos.DPJ) addIntervencaos(obrasDpjData);
    if (!respeitarOrigem || servicosAtivos.DPL) addIntervencaos(obrasDplData);
    if (!respeitarOrigem || servicosAtivos.TARE) addIntervencaos(obrasTareData);
    addIntervencaosPontos(obrasPontosTabelaData);
    Object.keys(ORIGENS_MUNICIPAIS).forEach(function(origemMun) {
      if (respeitarOrigem && !servicosAtivos[origemMun]) return;
      var indice = obrasMunicipaisPorGeocod[origemMun] || {};
      Object.keys(indice).forEach(function(geocod) { addIntervencaos(indice[geocod]); });
    });

    servicos.sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    servicos.forEach(function(s) {
      var opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      select.appendChild(opt);
    });

    if (valorAtual && servicos.indexOf(valorAtual) !== -1) {
      select.value = valorAtual;
      servicoFiltroAtivo = valorAtual;
    } else {
      select.value = '';
      servicoFiltroAtivo = '';
    }
  }

  function obterFeaturesZoomIntervencaos() {
    var rgSelecionada = regioesSelecionadas('rgPlanSelect');
    var municipioSelecionado = document.getElementById('municipioSelect').value;
    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var sreSelecionado = document.getElementById('sreSelect').value;
    var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';

    var feats = [];
    var featuresMunicipios = municipiosFiltrados();

    function considerarFeature(f, base) {
      if (!featureAtendeRegioes(f)) return;
      var nmMun = valorSeguro(f, 'NM_MUN');
      var rgPlan = nomeRegiaoPlanejamento(f);
      var rodovia = nomeRodoviaFeature(f);
      var sre = nomeSREFeature(f);

      if (municipioSelecionado && nmMun && nmMun !== municipioSelecionado) return;
      if (!municipioSelecionado && rgSelecionada.length && rgPlan && !rgSelecionada.includes(rgPlan)) return;
      if (rodoviaSelecionada && rodovia !== rodoviaSelecionada) return;
      if (sreSelecionado && sre !== sreSelecionado) return;
      if (propostaSelecionada) {
        var dadosFund = servicosAtivos.FUNDEINFRA ? dadosFundeinfraDaFeatureFiltrado(f, propostaSelecionada) : null;
        if (!dadosFund) return;
      }

      feats.push(f);
    }

    if (sreData && sreData.features) {
      for (var i = 0; i < sreData.features.length; i++) considerarFeature(sreData.features[i]);
    }
    if (sreBaseData && sreBaseData.features && (rodoviaSelecionada || sreSelecionado) && !propostaSelecionada) {
      for (var j = 0; j < sreBaseData.features.length; j++) considerarFeature(sreBaseData.features[j], true);
    }
    if (snvData && snvData.features && rodoviaSelecionada && !propostaSelecionada) {
      for (var k = 0; k < snvData.features.length; k++) considerarFeature(snvData.features[k], true);
    }
    if (obrasPontosData && obrasPontosData.features && algumaOrigemObraPontoAtiva()) {
      for (var p = 0; p < obrasPontosData.features.length; p++) {
        var featurePonto = obrasPontosData.features[p];
        var coordsPonto = featurePonto.geometry && featurePonto.geometry.coordinates;
        if (!coordsPonto || coordsPonto.length < 2) continue;
        if (!pontoDentroSelecaoMunicipios(coordsPonto[0], coordsPonto[1], featuresMunicipios)) continue;
        if (rodoviaSelecionada && nomeRodoviaFeature(featurePonto) !== rodoviaSelecionada) continue;
        if (sreSelecionado && nomeSREFeature(featurePonto) !== sreSelecionado) continue;
        if (!dadosObrasPontosFiltrados(featurePonto, propostaSelecionada).length) continue;
        feats.push(featurePonto);
      }
    }
    return feats;
  }

  function obterFeaturesZoomPropostaFundeinfra(propostaSelecionada) {
    var rgSelecionada = regioesSelecionadas('rgPlanSelect');
    var municipioSelecionado = document.getElementById('municipioSelect').value;
    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var sreSelecionado = document.getElementById('sreSelect').value;
    var feats = [];

    if (!propostaSelecionada || !sreData || !sreData.features) return feats;

    for (var i = 0; i < sreData.features.length; i++) {
      var feature = sreData.features[i];
      if (!featureAtendeRegioes(feature)) continue;
      var dadosFund = dadosFundeinfraDaFeature(feature);
      if (!dadosFund || String(dadosFund.PROPOSTA) !== String(propostaSelecionada)) continue;
      if (servicoFiltroAtivo && dadosFund.INTERVENCAO !== servicoFiltroAtivo) continue;

      var nmMun = valorSeguro(feature, 'NM_MUN');
      var rgPlan = nomeRegiaoPlanejamento(feature);
      var rodovia = nomeRodoviaFeature(feature);
      var sre = nomeSREFeature(feature);

      if (municipioSelecionado && nmMun && nmMun !== municipioSelecionado) continue;
      if (!municipioSelecionado && rgSelecionada.length && rgPlan && !rgSelecionada.includes(rgPlan)) continue;
      if (rodoviaSelecionada && rodovia !== rodoviaSelecionada) continue;
      if (sreSelecionado && sre !== sreSelecionado) continue;

      feats.push(feature);
    }

    return feats;
  }

  function zoomParaPropostaFundeinfra() {
    var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
    if (!propostaSelecionada) return false;

    var featsProposta = obterFeaturesZoomPropostaFundeinfra(propostaSelecionada);
    if (!featsProposta.length) return false;

    zoomParaSelecao(featsProposta);
    return true;
  }

  function preencherRodovias() {
    var select = document.getElementById('rodoviaSelect');
    var valorAtual = select.value;
    var filtrarPorOrigemIntervencaoProposta = filtroOrigemIntervencaoPropostaAtivo();
    var rodovias = [];

    select.innerHTML = '<option value="">Todas</option>';

    function considerarFeature(feature) {
      if (!featureAtendeRegioes(feature)) return;
      var nome = nomeRodoviaFeature(feature);

      if (!nome) return;
      if (filtrarPorOrigemIntervencaoProposta && feature.geometry && !featureAtendeOrigemIntervencaoProposta(feature)) return;
      adicionarUnico(rodovias, nome);
    }

    if (sreData && sreData.features) {
      sreData.features.forEach(considerarFeature);
    }
    if (sreBaseData && sreBaseData.features) {
      sreBaseData.features.forEach(considerarFeature);
    }
    if (snvData && snvData.features) {
      snvData.features.forEach(considerarFeature);
    }
    if (obrasPontosData && obrasPontosData.features) {
      obrasPontosData.features.forEach(considerarFeature);
    }

    rodovias.sort(function(a,b){ return String(a).localeCompare(String(b), 'pt-BR'); });
    rodovias.forEach(function(r) {
      var opt = document.createElement('option');
      opt.value = r;
      opt.textContent = r;
      select.appendChild(opt);
    });

    select.value = rodovias.indexOf(valorAtual) !== -1 ? valorAtual : '';
  }

  function preencherMunicipios() {
    var select = document.getElementById('municipioSelect');
    var nomes = [];
    select.innerHTML = '<option value="">Todos</option>';

    for (var i = 0; i < municipiosData.features.length; i++) {
      var nome = valorSeguro(municipiosData.features[i], 'NM_MUN');
      if (nome && nomes.indexOf(nome) === -1) nomes.push(nome);
    }

    nomes.sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var j = 0; j < nomes.length; j++) {
      var opt = document.createElement('option');
      opt.value = nomes[j];
      opt.textContent = nomes[j];
      select.appendChild(opt);
    }
  }

  function atualizarMunicipiosPorRegiao() {
    var rgSelecionada = regioesSelecionadas('rgPlanSelect');
    var select = document.getElementById('municipioSelect');
    var nomes = [];
    select.innerHTML = '<option value="">Todos</option>';

    for (var i = 0; i < municipiosData.features.length; i++) {
      var f = municipiosData.features[i];
      var nome = valorSeguro(f, 'NM_MUN');
      var rg = nomeRegiaoPlanejamento(f);

      if (nome && (!rgSelecionada.length || rgSelecionada.includes(rg)) && featureAtendeRegioes(f) && nomes.indexOf(nome) === -1) {
        nomes.push(nome);
      }
    }

    nomes.sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var j = 0; j < nomes.length; j++) {
      var opt = document.createElement('option');
      opt.value = nomes[j];
      opt.textContent = nomes[j];
      select.appendChild(opt);
    }
  }

  function preencherLocalidades() {
    var select = document.getElementById('localidadeSelect');
    var nomes = [];
    select.innerHTML = '<option value="">Todas</option>';

    for (var i = 0; i < localidadesData.features.length; i++) {
      var nome = valorSeguro(localidadesData.features[i], 'NOME_ACEN');
      if (nome && nomes.indexOf(nome) === -1) nomes.push(nome);
    }

    nomes.sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var j = 0; j < nomes.length; j++) {
      var opt = document.createElement('option');
      opt.value = nomes[j];
      opt.textContent = nomes[j];
      select.appendChild(opt);
    }
  }

  function resetarBotoesPrograma() {
    var botoes = document.querySelectorAll('.programa-btn');
    for (var i = 0; i < botoes.length; i++) {
      botoes[i].classList.remove('ativo-filtro');
      botoes[i].classList.remove('ativo-municipio');
    }
  }

    function resetarBotoesIntervencao() {
    var botoes = document.querySelectorAll('.servico-btn');
    for (var i = 0; i < botoes.length; i++) {
      botoes[i].classList.remove('ativo-filtro');
      botoes[i].classList.remove('ativo-municipio');
    }
  }

  function resetarSelectIntervencao() {
    document.getElementById('servicoSelect').value = '';
    servicoFiltroAtivo = '';
  }

  function resetarBotaoOAE() {
    var botao = document.getElementById('toggleOAE');
    if (!botao) return;
    botao.classList.remove('ativo-filtro');
    botao.classList.remove('ativo-municipio');
  }

  function atualizarIndicadoresProgramaMunicipio(nomeMunicipio) {
    resetarBotoesPrograma();
  }

  function atualizarIndicadoresIntervencaoEOAE(nomeMunicipio) {
    resetarBotoesIntervencao();
    resetarBotaoOAE();

    var botoesIntervencaoGerais = document.querySelectorAll('.servico-btn');
    for (var x = 0; x < botoesIntervencaoGerais.length; x++) {
      var chaveGeral = botoesIntervencaoGerais[x].getAttribute('data-servico');
      if (servicosAtivos[chaveGeral]) {
        botoesIntervencaoGerais[x].classList.add('ativo-filtro');
      }
    }
  }

  function municipiosFiltrados() {
    var rg = regioesSelecionadas('rgPlanSelect');
    var municipio = document.getElementById('municipioSelect').value;
    var lista = [];

    for (var i = 0; i < municipiosData.features.length; i++) {
      var f = municipiosData.features[i];
      var nome = valorSeguro(f, 'NM_MUN');
      var rgPlan = nomeRegiaoPlanejamento(f);

      if (rg.length && !rg.includes(rgPlan)) continue;
      if (!featureAtendeRegioes(f)) continue;
      if (municipio && nome !== municipio) continue;

      lista.push(f);
    }

    return lista;
  }

  function ehGoias(feature) {
    var props = feature.properties || {};
    var candidatos = [
      props.SIGLA_UF, props.UF, props.SIGLA, props.sg_uf,
      props.NM_UF, props.nome, props.NOME, props.estado
    ];

    for (var i = 0; i < candidatos.length; i++) {
      var v = String(candidatos[i] || '').trim().toUpperCase();
      if (v === 'GO' || v === 'GOIÁS' || v === 'GOIAS') return true;
    }
    return false;
  }

  function desenharEstados() {
    if (!estadosData) return;
    if (estadosLayer) map.removeLayer(estadosLayer);

    estadosLayer = L.geoJSON(estadosData, {
      pane: 'limitesBasePane',
      style: function(feature) {
        if (ehGoias(feature)) {
          return {
            color: '#666666',
            weight: 1,
            fillColor: '#ffffff',
            fillOpacity: 0
          };
        }
        return {
          color: '#666666',
          weight: 1,
          fillColor: '#808080',
          fillOpacity: 0.28
        };
      }
    }).addTo(map);
  }

  function corPastelMunicipio(feature) {
    var regiao = parseInt(valorSeguro(feature, 'REGIAO'), 10);
    var base = isNaN(regiao) ? parseInt(valorSeguro(feature, 'ORD_MUN'), 10) : regiao;
    var hue = (Math.abs(base || 0) * 37) % 360;
    return 'hsl(' + hue + ', 15%, 75%)';
  }

  function desenharMunicipiosBase(featuresSelecionados) {
    if (municipiosLayer) map.removeLayer(municipiosLayer);

    var municipioSelecionadoFiltro = document.getElementById('municipioSelect').value;
    var rgSelecionadaFiltro = regioesSelecionadas('rgPlanSelect');

    var destaqueTabela = municipiosDestaqueTabela && municipiosDestaqueTabela.size ? municipiosDestaqueTabela : null;
    if (!municipioBaseFiltroAtivo && !municipioSelecionadoFiltro && !rgSelecionadaFiltro.length && !destaqueTabela) {
      municipiosLayer = null;
      return;
    }

    var selecionados = new Set(
      (featuresSelecionados || []).map(function(f) {
        return valorSeguro(f, 'NM_MUN');
      })
    );

    var haSelecao = !temFiltroRegional() && selecionados.size > 0 &&
                    selecionados.size < municipiosData.features.length;
    var mascaraMunicipioSelecionado = !!municipioSelecionadoFiltro;

    var estiloMunicipio = function(feature) {
        var nome = valorSeguro(feature, 'NM_MUN');
        var rgPlan = nomeRegiaoPlanejamento(feature);
        var selecionado = selecionados.has(nome);

        if (mascaraMunicipioSelecionado) {
          if (nome === municipioSelecionadoFiltro) {
            return {
              color: '#888888',
              weight: 2,
              dashArray: '8, 5, 1, 5',
              fillColor: '#ffffff',
              fillOpacity: 0
            };
          }

          return {
            color: '#888888',
            weight: 1,
            dashArray: '8, 5, 1, 5',
            fillColor: corPastelMunicipio(feature),
            fillOpacity: 1
          };
        }

        // Filtro da coluna Município na tabela de obras: os escolhidos ficam como estão, os outros escurecem.
        if (destaqueTabela) {
          if (destaqueTabela.has(normalizar(nome).trim())) {
            return { color: '#555555', weight: 2.2, dashArray: '8, 5, 1, 5', fillColor: '#ffffff', fillOpacity: 0 };
          }
          return { color: '#888888', weight: 1, dashArray: '8, 5, 1, 5', fillColor: '#374151', fillOpacity: 0.42 };
        }

        if (!haSelecao) {
          return {
            color: '#888888',
            weight: 1,
            dashArray: '8, 5, 1, 5',
            fillColor: '#ffffff',
            fillOpacity: (regioesBaseAtivas.manutencao || regioesBaseAtivas.planejamento || temFiltroRegional()) ? 0 : 0.6
          };
        }

        if (selecionado) {
          return {
            color: '#888888',
            weight: 1.5,
            dashArray: '8, 5, 1, 5',
            fillColor: '#ffffff',
            fillOpacity: 0
          };
        }

        return {
          color: '#888888',
          weight: 1.5,
          dashArray: '8, 5, 1, 5',
          fillColor: '#808080',
          fillOpacity: 0.28
        };
    };

    // Desenha todos os preenchimentos antes dos contornos para preservar as divisas compartilhadas.
    var soMunicipios = function(f) { return tcPassa('municipios', f); };
    var preenchimentos = L.geoJSON(municipiosData, {
      pane: 'municipiosPane', filter: soMunicipios,
      interactive: true,
      style: function(feature) {
        return Object.assign({}, estiloMunicipio(feature), { stroke: false });
      },
      onEachFeature: function(feature, layer) {
        vincularPopupComAreaClique(layer, function() {
          return construirPopupAreaBase(feature, 'Município de ' + valorSeguro(feature, 'NM_MUN'), [
            { rotulo: 'Código IBGE', nome: 'CD_MUN' },
            { rotulo: 'Região de Planejamento', nome: 'RG_PLAN' }
          ], 'municipios');
        });
      }
    });
    if (rgSelecionadaFiltro.length) {
      municipiosLayer = L.layerGroup([preenchimentos]).addTo(map);
      return;
    }
    var contornosBrancos = L.geoJSON(municipiosData, {
      pane: 'municipiosPane', filter: soMunicipios,
      interactive: false,
      style: ESTILO_CONTORNO_BRANCO_MUNICIPIOS
    });
    var contornosTracejados = L.geoJSON(municipiosData, {
      pane: 'municipiosPane', filter: soMunicipios,
      interactive: false,
      style: function(feature) {
        return Object.assign({}, estiloMunicipio(feature), { fill: false });
      }
    });
    municipiosLayer = L.layerGroup([preenchimentos, contornosBrancos, contornosTracejados]).addTo(map);
  }

  // Popup do ponto clicado: o que foi clicado (rodovia, obra, círculo...) e, em seguida, todas as
  // áreas visíveis que contêm o ponto (municípios, regiões, áreas urbanas/ambientais, áreas de
  // estudo/influência) e as fontes extras registradas (ex.: Unidades de Saúde no raio).
  var camadasAreasPopup = new Map();
  var fontesPopupNoPonto = [];

  function registrarFontePopupNoPonto(fonte) { fontesPopupNoPonto.push(fonte); }

  function conteudoPopupAreasSobrepostas(layerClicada, latlng) {
    var conteudos = [];
    function adicionar(layer, conteudo) {
      var html = typeof conteudo === 'function' ? conteudo(layer) : conteudo;
      if (html && conteudos.indexOf(html) === -1) conteudos.push(html);
    }
    if (camadasAreasPopup.has(layerClicada)) adicionar(layerClicada, camadasAreasPopup.get(layerClicada));
    camadasAreasPopup.forEach(function(conteudo, layer) {
      if (layer === layerClicada || !map.hasLayer(layer)) return;
      // Feição sem geometria desenhável tem limites vazios; antes isso quebrava o popup inteiro.
      var limites = layer.getBounds();
      if (!limites.isValid() || !limites.contains(latlng)) return;
      if (pontoEmPoligonoFeature(latlng.lng, latlng.lat, layer.feature)) adicionar(layer, conteudo);
    });
    return conteudos;
  }

  // linha (opcional): a linha clicada; o popup ganha o botão "Perfil de elevação" (js/perfil_elevacao.js).
  function abrirPopupNoPonto(latlng, principal, layerClicada, linha) {
    // Escolhendo o traçado de uma obra (js/obras/tracado.js) ou desenhando um perfil: o clique é da ferramenta.
    if (window.obrasSelecaoTracadoAtiva || window.perfilDesenhando) return;
    var secoes = [];
    function adicionar(html) { if (html && secoes.indexOf(html) === -1) secoes.push(html); }
    adicionar(principal);
    conteudoPopupAreasSobrepostas(layerClicada, latlng).forEach(adicionar);
    fontesPopupNoPonto.forEach(function(fonte) { adicionar(fonte(latlng)); });
    if (!secoes.length) return;
    var perfil = linha && typeof PerfilElevacao !== 'undefined' ? PerfilElevacao.botaoPopup(linha) : '';
    L.popup({ maxWidth: 380, maxHeight: 360 })
      .setLatLng(latlng)
      .setContent(perfil + secoes.map(function(html) {
        return '<section class="popup-area-sobreposta">' + html + '</section>';
      }).join(''))
      .openOn(map);
  }
  window.abrirPopupNoPonto = abrirPopupNoPonto;

  // Marcador (localidade, aeródromo, pedágio, obra pontual): ele primeiro, depois as áreas do ponto.
  function vincularPopupNoPonto(marker, conteudo) {
    marker.on('click', function() {
      abrirPopupNoPonto(marker.getLatLng(), typeof conteudo === 'function' ? conteudo(marker) : conteudo, null);
    });
  }
  window.registrarFontePopupNoPonto = registrarFontePopupNoPonto;

  function vincularPopupComAreaClique(layer, conteudo) {
    if (layer instanceof L.Polygon && layer.feature) {
      layer.on('add', function() { camadasAreasPopup.set(layer, conteudo); });
      layer.on('remove', function() { camadasAreasPopup.delete(layer); });
      if (map.hasLayer(layer)) camadasAreasPopup.set(layer, conteudo);
      layer.on('click', function(e) { abrirPopupNoPonto(e.latlng, null, layer); });
      return;
    }
    if (!(layer instanceof L.Polyline) || layer instanceof L.Polygon) {
      layer.bindPopup(conteudo);
      return;
    }
    layer.on('click', function(e) {
      abrirPopupNoPonto(e.latlng, typeof conteudo === 'function' ? conteudo(layer) : conteudo, null, layer);
    });
    var areaClique = null;
    layer.on('add', function() {
      if (areaClique) return;
      areaClique = L.polyline(layer.getLatLngs(), {
        pane: layer.options.pane,
        weight: Math.max(18, Number(layer.options.weight) || 0),
        opacity: 0,
        fill: false,
        dashArray: null,
        interactive: true,
        bubblingMouseEvents: false
      });
      areaClique.on('click', function(e) {
        // Preserva também os handlers que atualizam o painel de informações.
        layer.fire('click', { latlng: e.latlng, originalEvent: e.originalEvent }, true);
      });
      areaClique.addTo(map).bringToBack();
    });
    layer.on('remove', function() {
      if (areaClique) map.removeLayer(areaClique);
      areaClique = null;
    });
  }

  // Vínculo via vínculos das obras (GEOCOD/BASE/IDCOD), lidos do banco
  // (NATUREZA = 'Espacialização'), cruzado com sre_base/ferrovias/extra_base.
  function prepararBuffer(links, registrosPorIdcod, baseIndices) {
    bufferData.features = construirBufferDeLinks(links, registrosPorIdcod, baseIndices);
    var select = document.getElementById('bufferSelect');
    var selecionada = select.value;
    var descricoes = new Set();
    bufferData.features.forEach(function(feature) {
      if (feature.properties.DESCRICAO) descricoes.add(feature.properties.DESCRICAO);
    });
    select.innerHTML = '<option value="">Todos</option>';
    Array.from(descricoes).sort(function(a, b) { return a.localeCompare(b, 'pt-BR'); }).forEach(function(descricao) {
      var option = document.createElement('option');
      option.value = descricao;
      option.textContent = descricao;
      select.appendChild(option);
    });
    select.value = descricoes.has(selecionada) ? selecionada : '';
  }

  function atualizarLegendaAreaEstudo() {
    document.querySelectorAll('[data-area-estudo]').forEach(function(amostra) {
      var estilo = ESTILOS_AREA_ESTUDO[amostra.getAttribute('data-area-estudo')];
      amostra.setAttribute('stroke', estilo.color);
      amostra.setAttribute('stroke-opacity', estilo.opacity);
      amostra.setAttribute('stroke-width', estilo.weight);
      amostra.setAttribute('stroke-linecap', estilo.lineCap);
      amostra.setAttribute('stroke-linejoin', estilo.lineJoin);
      var altura = Math.max(18, estilo.weight);
      amostra.ownerSVGElement.setAttribute('height', altura);
      amostra.ownerSVGElement.setAttribute('viewBox', '0 0 48 ' + altura);
      amostra.setAttribute('d', 'M0 ' + altura / 2 + 'H48');
    });
  }

  function desenharBuffer() {
    atualizarLegendaAreaEstudo();
    if (bufferLayer) map.removeLayer(bufferLayer);
    bufferLayer = null;
    var descricao = document.getElementById('bufferSelect').value;
    var features = bufferData.features.filter(function(feature) {
      return (!descricao || feature.properties.DESCRICAO === descricao) && tcPassa('area_influencia', feature) &&
        passaFiltroLegenda('area_influencia', ESTILOS_AREA_ESTUDO[feature.properties.BASE] ? feature.properties.BASE : 'sre_base');
    });
    document.getElementById('blocoLegendaBuffer').style.display = bufferFiltroAtivo && features.length ? '' : 'none';
    if (!bufferFiltroAtivo || !features.length) return;
    bufferLayer = L.geoJSON({ type: 'FeatureCollection', features: features }, {
      pane: 'bufferPane',
      style: function(feature) {
        return ESTILOS_AREA_ESTUDO[feature.properties.BASE] || ESTILOS_AREA_ESTUDO.sre_base;
      },
      onEachFeature: function(feature, layer) {
        vincularPopupComAreaClique(layer, function() {
          return construirPopupAreaBase(feature, feature.properties.DESCRICAO || 'Área de Influência', [
            { rotulo: 'Código', nome: 'IDCOD' },
            { rotulo: 'Base', nome: 'BASE' },
            { rotulo: 'Trecho', nome: 'SRE' }
          ], 'area_influencia');
        });
      }
    }).addTo(map);
  }

  function preencherFerrovias() {
    var select = document.getElementById('ferroviaSelect');
    var selecionada = select.value;
    select.innerHTML = '<option value="">Todas</option>';
    var nomes = new Set();
    ((ferroviasData && ferroviasData.features) || []).forEach(function(feature) {
      var nome = valorSeguro(feature, 'nome');
      if (nome) nomes.add(nome);
    });
    Array.from(nomes).sort(function(a, b) { return a.localeCompare(b, 'pt-BR'); }).forEach(function(nome) {
      var option = document.createElement('option');
      option.value = nome;
      option.textContent = nome;
      select.appendChild(option);
    });
    select.value = nomes.has(selecionada) ? selecionada : '';
  }

  function desenharFerrovias() {
    if (ferroviasLayer) map.removeLayer(ferroviasLayer);
    ferroviasLayer = null;
    var legendaFerrovias = document.getElementById('blocoLegendaFerrovias');
    if (legendaFerrovias) legendaFerrovias.style.display = ferroviasFiltroAtivo && ferroviasData ? '' : 'none';
    if (!ferroviasFiltroAtivo || !ferroviasData) return;
    var selecionada = document.getElementById('ferroviaSelect').value;
    var dadosFiltrados = {
      type: 'FeatureCollection',
      features: (ferroviasData.features || []).filter(function(feature) {
        return (!selecionada || valorSeguro(feature, 'nome') === selecionada) && ferroviaMarcada(valorSeguro(feature, 'nome')) && tcPassa('ferrovias', feature);
      })
    };
    var linhaContinua = L.geoJSON(dadosFiltrados, {
      pane: 'ferroviasPane',
      style: { color: '#000000', weight: 2, opacity: 1 },
      onEachFeature: function(feature, layer) {
        vincularPopupComAreaClique(layer, function() {
          return construirPopupAreaBase(feature, valorSeguro(feature, 'nome') || 'Ferrovia', [
            { rotulo: 'Sigla', nome: 'sigla' },
            { rotulo: 'Situação', nome: 'tip_situac' },
            { rotulo: 'Bitola', nome: 'bitola' },
            { rotulo: 'Município', nome: 'municipio' }
          ], 'ferrovias');
        });
      }
    });
    // Segmentos curtos e largos formam os traços perpendiculares ao eixo da ferrovia.
    var travessas = L.geoJSON(dadosFiltrados, {
      pane: 'ferroviasPane',
      interactive: false,
      style: { color: '#000000', weight: 6, opacity: 1, dashArray: '1.2, 12', lineCap: 'butt' }
    });
    ferroviasLayer = L.layerGroup([linhaContinua, travessas]).addTo(map);
  }

  function carregarPoloGoiania() {
    if (!poloGoianiaCarga) poloGoianiaCarga = fetchGeoJSON('data/polo_goiania.geojson', false).then(function(d) { poloGoianiaData = d; return d; });
    return poloGoianiaCarga;
  }
  function desenharPoloGoiania() {
    if (poloGoianiaLayer) map.removeLayer(poloGoianiaLayer);
    poloGoianiaLayer = null;
    var bloco = document.getElementById('blocoLegendaPoloGoiania');
    if (bloco) bloco.style.display = poloGoianiaFiltroAtivo && poloGoianiaData ? '' : 'none';
    if (!poloGoianiaFiltroAtivo) return;
    if (!poloGoianiaData) { carregarPoloGoiania().then(function(d) { if (d && poloGoianiaFiltroAtivo) desenharPoloGoiania(); }); return; }
    var feicoes = poloGoianiaData.features || [];
    feicoes = feicoes.filter(function(f) { return trechoPoloMarcado(valorSeguro(f, 'GEOCOD')); });
    if (bloco && !feicoes.length) bloco.style.display = 'none';
    var leg = document.getElementById('legendaPoloGoiania');
    if (leg) {
      var total = feicoes.reduce(function(s, f) { return s + (Number(valorSeguro(f, 'ext_sre')) || 0); }, 0);
      leg.innerHTML = feicoes.map(function(f) {
        var cod = valorSeguro(f, 'GEOCOD');
        return '<div class="legenda-item" data-leg="polo_goiania|' + escapeHtml(cod) + '"><svg width="48" height="16" viewBox="0 0 48 16" aria-hidden="true">' +
          '<path d="M0 8H48" stroke="' + (CORES_POLO_GOIANIA[cod] || '#7c3aed') + '" stroke-width="9" stroke-opacity="0.5" fill="none"/>' +
          '<path d="M0 8H48" stroke="#cc0000" stroke-width="1.5" fill="none"/></svg>' +
          '<span>' + escapeHtml(valorSeguro(f, 'trecho')) + ' · ' + formatarNumeroPopup(valorSeguro(f, 'ext_sre'), 2) + ' km</span></div>';
      }).join('') + '<div class="legenda-nota-polo">Total ' + formatarNumeroPopup(total, 1) + ' km · Convênio de Delegação nº 08/2023</div>';
    }
    var dados = { type: 'FeatureCollection', features: feicoes.filter(function(f) {
      return tcPassa('polo_goiania', f) && passaFiltroLegenda('polo_goiania', valorSeguro(f, 'GEOCOD'));
    }) };
    poloGoianiaLayer = L.geoJSON(dados, {
      pane: 'poloGoianiaPane',
      style: function(f) {
        return { color: CORES_POLO_GOIANIA[valorSeguro(f, 'GEOCOD')] || '#7c3aed', weight: 14, opacity: 0.55, lineCap: 'round', lineJoin: 'round' };
      },
      onEachFeature: function(feature, layer) {
        vincularPopupComAreaClique(layer, function() { return popupPoloGoiania(feature); });
      }
    }).addTo(map);
  }
  function popupPoloGoiania(feature) {
    return construirPopupAreaBase(feature, 'Polo Goiânia · ' + valorSeguro(feature, 'trecho'), [
      { rotulo: 'Início', nome: 'inicio' },
      { rotulo: 'Fim', nome: 'fim' },
      { rotulo: 'Extensão no convênio (km)', nome: 'ext_convenio', tipo: 'numero' },
      { rotulo: 'Extensão na malha SRE (km)', nome: 'ext_sre', tipo: 'numero' },
      { rotulo: 'SRE inicial (malha atual)', nome: 'sre_inicio' },
      { rotulo: 'SRE final (malha atual)', nome: 'sre_fim' },
      { rotulo: 'Instrumento', nome: 'convenio' },
      { rotulo: 'Situação', nome: 'situacao' }
    ], 'polo_goiania');
  }
  // A faixa do Polo fica por baixo das rodovias: clicando no segmento SRE (ou em obra, localidade...) por cima dela, o
  // popup também traz o trecho do Polo que passa a até 10 px do clique (13/11/2026).
  registrarFontePopupNoPonto(function(latlng) {
    if (!poloGoianiaFiltroAtivo || !poloGoianiaLayer || !map.hasLayer(poloGoianiaLayer)) return '';
    var alvo = map.latLngToLayerPoint(latlng), achados = [];
    poloGoianiaLayer.eachLayer(function(camada) {
      var linhas = camada.getLatLngs();
      if (linhas.length && !Array.isArray(linhas[0])) linhas = [linhas];
      var perto = linhas.some(function(linha) {
        for (var i = 1; i < linha.length; i++) {
          var a = map.latLngToLayerPoint(linha[i - 1]), b = map.latLngToLayerPoint(linha[i]);
          if (L.LineUtil.pointToSegmentDistance(alvo, a, b) <= 10) return true;
        }
        return false;
      });
      if (perto) achados.push(popupPoloGoiania(camada.feature));
    });
    return achados.join('</section><section class="popup-area-sobreposta">');
  });

  function carregarEstradaParque() {
    if (!estradaParqueCarga) estradaParqueCarga = fetchGeoJSON('data/estrada_parque.geojson', false).then(function(d) { estradaParqueData = d; return d; });
    return estradaParqueCarga;
  }
  function desenharEstradaParque(enquadrar) {
    if (estradaParqueLayer) map.removeLayer(estradaParqueLayer);
    estradaParqueLayer = null;
    var bloco = document.getElementById('blocoLegendaEstradaParque');
    if (bloco) bloco.style.display = estradaParqueFiltroAtivo && estradaParqueData ? '' : 'none';
    if (!estradaParqueFiltroAtivo) return;
    if (!estradaParqueData) { carregarEstradaParque().then(function(d) { if (d && estradaParqueFiltroAtivo) desenharEstradaParque(enquadrar); }); return; }
    var feicoes = estradaParqueData.features || [];
    var leg = document.getElementById('legendaEstradaParque');
    if (leg && !leg.childElementCount) {
      leg.innerHTML = feicoes.map(function(f) {
        return '<div class="legenda-item" data-leg="estrada_parque|' + escapeHtml(valorSeguro(f, 'GEOCOD')) + '"><svg width="48" height="16" viewBox="0 0 48 16" aria-hidden="true">' +
          '<path d="M0 8H48" stroke="' + COR_ESTRADA_PARQUE + '" stroke-width="12" stroke-opacity="0.55" fill="none"/>' +
          '<path d="M0 8H48" stroke="#cc0000" stroke-width="1.5" fill="none"/></svg>' +
          '<span>' + escapeHtml(valorSeguro(f, 'nome')) + ' · ' + escapeHtml(valorSeguro(f, 'rodovia')) + ' km ' +
          formatarNumeroPopup(valorSeguro(f, 'km_ini'), 0) + '–' + formatarNumeroPopup(valorSeguro(f, 'km_fim'), 0) + '</span></div>';
      }).join('') + '<div class="legenda-nota-polo">Projeto de Lei nº 209/2026 (ALEGO), em tramitação</div>';
    }
    var dados = { type: 'FeatureCollection', features: feicoes.filter(function(f) {
      return tcPassa('estrada_parque', f) && passaFiltroLegenda('estrada_parque', valorSeguro(f, 'GEOCOD'));
    }) };
    // Faixa verde larga por baixo das rodovias (como o Polo Goiânia), larga o bastante para aparecer em volta das obras.
    estradaParqueLayer = L.geoJSON(dados, {
      pane: 'estradaParquePane',
      style: function() { return { color: COR_ESTRADA_PARQUE, weight: 22, opacity: 0.55, lineCap: 'round', lineJoin: 'round' }; },
      onEachFeature: function(feature, layer) {
        vincularPopupComAreaClique(layer, function() { return popupEstradaParque(feature); });
      }
    }).addTo(map);
    if (enquadrar && dados.features.length) map.fitBounds(estradaParqueLayer.getBounds(), { padding: [60, 60], maxZoom: 12 });
  }
  function popupEstradaParque(feature) {
    return construirPopupAreaBase(feature, 'Estrada Parque · ' + valorSeguro(feature, 'nome'), [
      { rotulo: 'Rodovia', nome: 'rodovia' },
      { rotulo: 'Km inicial (projeto de lei)', nome: 'km_ini', tipo: 'numero' },
      { rotulo: 'Km final (projeto de lei)', nome: 'km_fim', tipo: 'numero' },
      { rotulo: 'Extensão na lei (km)', nome: 'ext_lei', tipo: 'numero' },
      { rotulo: 'Km inicial na malha SRE', nome: 'km_sre_ini', tipo: 'numero' },
      { rotulo: 'Km final na malha SRE', nome: 'km_sre_fim', tipo: 'numero' },
      { rotulo: 'Extensão na malha SRE (km)', nome: 'ext_sre', tipo: 'numero' },
      { rotulo: 'Município', nome: 'municipio' },
      { rotulo: 'Segmentos SRE', nome: 'segmentos' },
      { rotulo: 'Instrumento', nome: 'ato' },
      { rotulo: 'Autoria', nome: 'autoria' },
      { rotulo: 'Situação', nome: 'situacao' },
      { rotulo: 'Diretrizes', nome: 'diretrizes' },
      { rotulo: 'Contexto', nome: 'contexto' }
    ], 'estrada_parque');
  }
  // Como no Polo Goiânia: clicando na rodovia por cima da faixa, o popup também traz a Estrada Parque.
  registrarFontePopupNoPonto(function(latlng) {
    if (!estradaParqueFiltroAtivo || !estradaParqueLayer || !map.hasLayer(estradaParqueLayer)) return '';
    var alvo = map.latLngToLayerPoint(latlng), achados = [];
    estradaParqueLayer.eachLayer(function(camada) {
      var linhas = camada.getLatLngs();
      if (linhas.length && !Array.isArray(linhas[0])) linhas = [linhas];
      var perto = linhas.some(function(linha) {
        for (var i = 1; i < linha.length; i++) {
          if (L.LineUtil.pointToSegmentDistance(alvo, map.latLngToLayerPoint(linha[i - 1]), map.latLngToLayerPoint(linha[i])) <= 12) return true;
        }
        return false;
      });
      if (perto) achados.push(popupEstradaParque(camada.feature));
    });
    return achados.join('</section><section class="popup-area-sobreposta">');
  });

  function carregarConcessoes() {
    if (!concessoesCarga) concessoesCarga = fetchGeoJSON('data/concessoes.geojson', false).then(function(d) { concessoesData = d; return d; });
    return concessoesCarga;
  }
  function desenharConcessoes() {
    if (concessoesLayer) map.removeLayer(concessoesLayer);
    concessoesLayer = null;
    var bloco = document.getElementById('blocoLegendaConcessoes');
    if (bloco) bloco.style.display = concessoesFiltroAtivo && concessoesData ? '' : 'none';
    if (!concessoesFiltroAtivo) return;
    if (!concessoesData) { carregarConcessoes().then(function(d) { if (d && concessoesFiltroAtivo) desenharConcessoes(); }); return; }
    var soAmpliacao = concessoesSoAmpliacao;
    var feicoes = feicoesConcessoesDoModo(concessoesData, soAmpliacao);
    var chaveTabela = soAmpliacao ? 'concessoes_ampliacao' : 'concessoes';
    var leg = document.getElementById('legendaConcessoes');
    var modoLegenda = soAmpliacao ? 'ampliacao' : 'todas';
    if (leg && leg.dataset.modo !== modoLegenda) {
      leg.dataset.modo = modoLegenda;
      var tituloLeg = document.getElementById('tituloLegendaConcessoes');
      if (tituloLeg) tituloLeg.textContent = soAmpliacao ? 'Concessões menos Polo Goiânia (ampliação)' : 'Concessões (Lotes 1 a 3)';
      // Um item por eixo (Tabela 23 do estudo), agrupado por lote. Extensão = soma das peças do estudo que entram no
      // estado (todas = extensão do eixo no estudo; ampliação = só as peças fora do Polo Goiânia original).
      var eixos = [], porEixo = {}, extEixo = {};
      feicoes.forEach(function(f) {
        var eixo = valorSeguro(f, 'eixo');
        if (!porEixo[eixo]) { porEixo[eixo] = f; eixos.push(eixo); extEixo[eixo] = 0; }
        extEixo[eixo] += Number(valorSeguro(f, 'ext_estudo')) || 0;
      });
      var total = 0, loteAtual = '', html = '', totalLote = {};
      eixos.forEach(function(eixo) { var l = valorSeguro(porEixo[eixo], 'lote'); totalLote[l] = (totalLote[l] || 0) + extEixo[eixo]; });
      eixos.forEach(function(eixo) {
        var f = porEixo[eixo], lote = valorSeguro(f, 'lote');
        total += extEixo[eixo];
        if (lote !== loteAtual) {
          loteAtual = lote;
          html += '<div class="legenda-lote-polo">' + escapeHtml(lote) + ' · ' + escapeHtml(valorSeguro(f, 'sistema')) + ' · ' + formatarNumeroPopup(totalLote[lote], 3) + ' km</div>';
        }
        html += '<div class="legenda-item" data-leg="concessoes|' + escapeHtml(eixo) + '"><svg width="48" height="16" viewBox="0 0 48 16" aria-hidden="true">' +
          '<path d="M0 8H48" stroke="' + (CORES_CONCESSOES[eixo] || '#7c3aed') + '" stroke-width="9" stroke-opacity="0.5" fill="none"/>' +
          '<path d="M0 8H48" stroke="#cc0000" stroke-width="1.5" fill="none"/></svg>' +
          '<span>' + escapeHtml(valorSeguro(f, 'eixo_nome')) + ' · ' + formatarNumeroPopup(extEixo[eixo], 3) + ' km</span></div>';
      });
      var todas = concessoesData.features || [];
      var kmPolo = todas.filter(ehTrechoDoPolo).reduce(function(s, f) { return s + (Number(valorSeguro(f, 'ext_estudo')) || 0); }, 0);
      var kmTodas = todas.reduce(function(s, f) { return s + (Number(valorSeguro(f, 'ext_estudo')) || 0); }, 0);
      leg.innerHTML = html + '<div class="legenda-nota-polo"><b>Total ' + formatarNumeroPopup(total, 3) + ' km</b> (extensões do estudo)' +
        (soAmpliacao
          ? ' = ' + formatarNumeroPopup(kmTodas, 3) + ' km das Concessões menos ' + formatarNumeroPopup(kmPolo, 3) + ' km do Polo Goiânia original (GO-020, GO-060, GO-070 e GO-080, Convênio nº 08/2023). Relatório Técnico 2026 (GOINFRA/DPL).'
          : ': ' + formatarNumeroPopup(kmPolo, 3) + ' km do Polo Goiânia original (GO-020, GO-060, GO-070 e GO-080, Convênio nº 08/2023) + ' +
            formatarNumeroPopup(kmTodas - kmPolo, 3) + ' km de ampliação. Relatório Técnico 2026 (GOINFRA/DPL); o popup diz se o trecho é do Polo ou ampliação.') + '</div>';
    }
    var dados = { type: 'FeatureCollection', features: feicoes.filter(function(f) {
      return tcPassa(chaveTabela, f) && passaFiltroLegenda('concessoes', valorSeguro(f, 'eixo'));
    }) };
    concessoesLayer = L.geoJSON(dados, {
      pane: 'concessoesPane',
      style: function(f) {
        return { color: CORES_CONCESSOES[valorSeguro(f, 'eixo')] || '#7c3aed', weight: 14, opacity: 0.55, lineCap: 'round', lineJoin: 'round' };
      },
      onEachFeature: function(feature, layer) {
        vincularPopupComAreaClique(layer, function() { return popupConcessoes(feature); });
      }
    }).addTo(map);
  }
  function popupConcessoes(feature) {
    return construirPopupAreaBase(feature, 'Concessões · ' + valorSeguro(feature, 'lote') + ' · ' + valorSeguro(feature, 'rodovia'), [
      { rotulo: 'Sistema', nome: 'sistema' },
      { rotulo: 'Eixo', nome: 'eixo_nome' },
      { rotulo: 'Trecho', nome: 'origem' },
      { rotulo: 'Início', nome: 'inicio' },
      { rotulo: 'Fim', nome: 'fim' },
      { rotulo: 'Extensão no estudo (km)', nome: 'ext_estudo', tipo: 'numero', casas: 3 },
      { rotulo: 'Extensão do eixo no estudo (km)', nome: 'ext_eixo_estudo', tipo: 'numero', casas: 3 },
      { rotulo: 'VMDA ponderado do eixo (veíc./dia)', nome: 'vmda_eixo', tipo: 'numero' },
      { rotulo: 'SRE inicial (malha atual)', nome: 'sre_inicio' },
      { rotulo: 'SRE final (malha atual)', nome: 'sre_fim' },
      { rotulo: 'Documento', nome: 'documento' },
      { rotulo: 'Situação', nome: 'situacao' }
    ], concessoesSoAmpliacao ? 'concessoes_ampliacao' : 'concessoes');
  }
  // A faixa das Concessões fica por baixo das rodovias: clicando no segmento SRE (ou em obra, localidade...) por cima dela, o
  // popup também traz a peça da concessão que passa a até 10 px do clique (13/11/2026).
  registrarFontePopupNoPonto(function(latlng) {
    if (!concessoesFiltroAtivo || !concessoesLayer || !map.hasLayer(concessoesLayer)) return '';
    var alvo = map.latLngToLayerPoint(latlng), achados = [];
    concessoesLayer.eachLayer(function(camada) {
      var linhas = camada.getLatLngs();
      if (linhas.length && !Array.isArray(linhas[0])) linhas = [linhas];
      var perto = linhas.some(function(linha) {
        for (var i = 1; i < linha.length; i++) {
          var a = map.latLngToLayerPoint(linha[i - 1]), b = map.latLngToLayerPoint(linha[i]);
          if (L.LineUtil.pointToSegmentDistance(alvo, a, b) <= 10) return true;
        }
        return false;
      });
      if (perto) achados.push(popupConcessoes(camada.feature));
    });
    return achados.join('</section><section class="popup-area-sobreposta">');
  });

  // Malha complementar (extra_base, do banco): camada de referência só para ver; edição continua em "Editar camadas"/Jurisdição.
  function desenharExtraBase() {
    if (extraBaseLayer) map.removeLayer(extraBaseLayer);
    extraBaseLayer = null;
    var temDados = extraBaseData && extraBaseData.features && extraBaseData.features.length;
    var legenda = document.getElementById('blocoLegendaExtraBase');
    if (legenda) legenda.style.display = extraBaseFiltroAtivo && temDados ? '' : 'none';
    if (!extraBaseFiltroAtivo || !temDados) return;
    var soExtra = function(f) { return tcPassa('extra_base', f); };
    var contorno = L.geoJSON(extraBaseData, { pane: 'sreBasePane', interactive: false, filter: soExtra, style: { color: '#ffffff', weight: 5, opacity: 0.9 } });
    var linha = L.geoJSON(extraBaseData, {
      pane: 'sreBasePane', filter: soExtra,
      style: { color: '#8c5a2b', weight: 2.5, opacity: 1 },
      onEachFeature: function(feature, layer) {
        vincularPopupComAreaClique(layer, function() {
          return construirPopupAreaBase(feature, valorSeguro(feature, 'trecho') || 'Malha complementar', [
            { rotulo: 'Rodovia', nome: 'rodovia' },
            { rotulo: 'Código', nome: 'GEOCOD' },
            { rotulo: 'Situação', nome: 'situacao' },
            { rotulo: 'Extensão (km)', nome: 'EXT_KM' }
          ], 'extra_base');
        });
      }
    });
    extraBaseLayer = L.layerGroup([contorno, linha]).addTo(map);
  }

  // Hidrografia (js/hidrografia.js): data/hidro_rodo_goias.geojson, cursos d'agua ate 2 km das rodovias (tracejado = continua
  // alem da faixa). Clique: o nome do curso entra no popup do ponto (fonte registrada abaixo).
  function desenharHidrografia() {
    var bloco = document.getElementById('blocoLegendaHidrografia');
    if (bloco) bloco.style.display = hidrografiaFiltroAtivo ? '' : 'none';
    if (!hidrografiaFiltroAtivo || !window.Hidrografia) {
      if (hidrografiaLayer && map.hasLayer(hidrografiaLayer)) map.removeLayer(hidrografiaLayer);
      if (window.Hidrografia) Hidrografia.destacar(map, null);
      return;
    }
    if (!hidrografiaLayer) hidrografiaLayer = Hidrografia.criarCamada('hidrografiaPane', { obstaculos: ['servicosPane', 'oaePane', 'markerPane'] });   // nomes não cobrem as obras
    if (!map.hasLayer(hidrografiaLayer)) hidrografiaLayer.addTo(map);
    atualizarLegendaHidrografia();
  }

  function atualizarLegendaHidrografia() {
    var alvo = document.getElementById('legendaHidrografia');
    if (alvo && hidrografiaFiltroAtivo && window.Hidrografia) alvo.innerHTML = Hidrografia.htmlLegenda(map.getZoom());
  }
  map.on('zoomend', atualizarLegendaHidrografia);

  registrarFontePopupNoPonto(function(latlng) {
    if (!hidrografiaFiltroAtivo || !hidrografiaLayer || !map.hasLayer(hidrografiaLayer)) return '';
    var achado = Hidrografia.consultar(hidrografiaLayer, latlng);
    return achado ? Hidrografia.htmlPopup(achado) + tcBotao('hidrografia', achado.__feicao) : '';
  });

  // Clique fora de qualquer feição clicável (13/11/2026): abre o popup com TODAS as camadas ativas que contêm o ponto
  // (município, área ambiental, área urbana, regiões, área de estudo, raio de saúde, curso d'água...). Antes só a
  // hidrografia respondia aqui, e as camadas de cima (SVG/canvas de outros panes) impediam o clique de chegar às áreas
  // de baixo: clicar num parque ou numa área sem obra não mostrava nada. As feições clicáveis continuam abrindo o
  // próprio popup (que já traz as áreas do ponto); o horário do último popup evita abrir dois.
  var ultimoPopupNoPontoEm = 0;
  map.on('popupopen', function() { ultimoPopupNoPontoEm = Date.now(); });
  map.on('click', function(e) {
    if (window.obrasSelecaoTracadoAtiva || window.perfilDesenhando || medicaoAtiva || (typeof anotacaoFerramenta !== 'undefined' && anotacaoFerramenta)) return;
    if (map.pm && map.pm.globalDrawModeEnabled && map.pm.globalDrawModeEnabled()) return;
    var alvo = e.originalEvent && e.originalEvent.target;
    if (alvo && alvo.closest && alvo.closest('path.leaflet-interactive, .leaflet-marker-icon, .leaflet-popup, .leaflet-control')) return;
    var momento = Date.now();
    setTimeout(function() {
      if (ultimoPopupNoPontoEm >= momento - 50) return;   // uma feição já abriu o popup neste clique
      abrirPopupNoPonto(e.latlng, null, null);
    }, 0);
  });

  // Busca de curso d'agua pelo nome (filtros, depois do municipio): liga a hidrografia, destaca os trechos com o nome
  // (halo laranja) e aproxima o mapa deles. Apagar o texto tira o destaque.
  var indiceSugestaoHidro = -1;
  function limparBuscaHidrografia() {
    var busca = document.getElementById('hidroBusca'), sug = document.getElementById('hidroSugestoes');
    if (busca) busca.value = '';
    if (sug) { sug.innerHTML = ''; sug.style.display = 'none'; }
    if (window.Hidrografia) Hidrografia.destacar(map, null);
  }
  function selecionarCursoDagua(nome) {
    var busca = document.getElementById('hidroBusca'), sug = document.getElementById('hidroSugestoes');
    busca.value = nome;
    sug.innerHTML = ''; sug.style.display = 'none'; indiceSugestaoHidro = -1;
    if (!hidrografiaFiltroAtivo) { hidrografiaFiltroAtivo = true; atualizarBotoesBase(); desenharHidrografia(); }
    Hidrografia.carregar().then(function() {
      var limites = Hidrografia.destacar(map, nome);
      if (limites && limites.isValid()) map.fitBounds(limites, { padding: [60, 60], maxZoom: 14 });
    });
  }
  function listarSugestoesHidro(texto) {
    var sug = document.getElementById('hidroSugestoes');
    sug.innerHTML = ''; indiceSugestaoHidro = -1;
    if (!String(texto || '').trim()) { sug.style.display = 'none'; Hidrografia.destacar(map, null); return; }
    Hidrografia.carregar().then(function() {
      var encontrados = Hidrografia.sugerir(texto, 10);
      sug.innerHTML = '';
      if (!encontrados.length) { sug.style.display = 'none'; return; }
      encontrados.forEach(function(nome) {
        var item = document.createElement('div');
        item.className = 'autocomplete-item';
        item.textContent = nome;
        item.addEventListener('mousedown', function() { selecionarCursoDagua(nome); });
        sug.appendChild(item);
      });
      sug.style.display = 'block';
    }).catch(function() { sug.style.display = 'none'; });
  }
  var campoHidroBusca = document.getElementById('hidroBusca');
  if (campoHidroBusca && window.Hidrografia) {
    campoHidroBusca.addEventListener('focus', function() { Hidrografia.carregar().catch(function() {}); });
    campoHidroBusca.addEventListener('input', function() { listarSugestoesHidro(this.value); });
    campoHidroBusca.addEventListener('keydown', function(e) {
      var sug = document.getElementById('hidroSugestoes');
      var itens = sug.querySelectorAll('.autocomplete-item');
      if (!itens.length || sug.style.display === 'none') return;
      if (e.key === 'ArrowDown') { e.preventDefault(); indiceSugestaoHidro = (indiceSugestaoHidro + 1) % itens.length; }
      if (e.key === 'ArrowUp') { e.preventDefault(); indiceSugestaoHidro = (indiceSugestaoHidro - 1 + itens.length) % itens.length; }
      if (e.key === 'Enter') {
        e.preventDefault();
        selecionarCursoDagua(itens[Math.max(0, indiceSugestaoHidro)].textContent);
        return;
      }
      itens.forEach(function(item, i) { item.classList.toggle('ativo', i === indiceSugestaoHidro); });
    });
  }

  function desenharAreaInfluencia() {
    if (areaInfluenciaLayer) {
      map.removeLayer(areaInfluenciaLayer);
      areaInfluenciaLayer = null;
    }
    if ((!areaInfluenciaFiltroAtivo && !areaInfluenciaSelecionada) || !areaInfluenciaData || !areaInfluenciaData.features) return;

    areaInfluenciaLayer = L.geoJSON(areaInfluenciaData, {
      pane: 'areaInfluenciaPane', filter: function(f) { return tcPassa('area_estudo', f); },
      interactive: true,
      style: ESTILO_AREA_INFLUENCIA,
      onEachFeature: function(feature, layer) {
        vincularPopupComAreaClique(layer, function() {
          return construirPopupAreaBase(feature, nomeExibicaoAreaInfluencia(feature, 0), [
            { rotulo: 'Área (km²)', nome: 'AREA_KM2', tipo: 'numero', casas: 2 }
          ], 'area_estudo');
        });
      }
    }).addTo(map);
  }

  function desenharAreasUrbanas() {
    if (areasUrbanasLayer) {
      map.removeLayer(areasUrbanasLayer);
      areasUrbanasLayer = null;
    }

    if (!areasUrbanasFiltroAtivo || !areasUrbanasData || !areasUrbanasData.features) return;

    areasUrbanasLayer = L.geoJSON(areasUrbanasData, {
      interactive: true, filter: function(f) { return tcPassa('areas_urbanas', f); },
      pane: 'areasUrbanasPane',
      style: function() {
        return {
          color: '#ffb5b5',
          weight: 1.5,
          opacity: 1,
          fillColor: '#ffb5b5',
          fillOpacity: 0.42
        };
      },
      onEachFeature: function(feature, layer) {
        var titulo = valorSeguro(feature, 'NOME_ACEN') || 'Área urbana';
        vincularPopupComAreaClique(layer, function() {
          return construirPopupAreaBase(feature, titulo, [
            { rotulo: 'Município', nome: 'NM_MUN' },
            { rotulo: 'Região de Planejamento', nome: 'RG_PLAN' },
            { rotulo: 'População', nome: 'POPULACAO', tipo: 'numero', casas: 0 },
            { rotulo: 'Área (km²)', nome: 'AREA_KM2', tipo: 'numero', casas: 3 }
          ], 'areas_urbanas');
        });
      }
    }).addTo(map);
  }

  function desenharAreasAmbientais() {
    if (areasAmbientaisLayer) {
      map.removeLayer(areasAmbientaisLayer);
      areasAmbientaisLayer = null;
    }

    if (!areasAmbientaisFiltroAtivo || !areasAmbientaisData || !areasAmbientaisData.features) return;

    areasAmbientaisLayer = L.geoJSON(areasAmbientaisData, {
      interactive: true, filter: function(f) { return tcPassa('areas_ambientais', f); },
      pane: 'areasAmbientaisPane',
      style: function() {
        return {
          color: '#729b2a',
          weight: 1.5,
          opacity: 1,
          fillColor: '#729b2a',
          fillOpacity: 0.42
        };
      },
      onEachFeature: function(feature, layer) {
        var titulo = valorSeguro(feature, 'NOME') || valorSeguro(feature, 'UNIDADE') || 'Área ambiental';
        vincularPopupComAreaClique(layer, function() {
          return construirPopupAreaBase(feature, titulo, [
            { rotulo: 'Categoria', nome: 'CATEGORIA' },
            { rotulo: 'Grupo', nome: 'GRUPO' },
            { rotulo: 'Jurisdição', nome: 'JURIS' },
            { rotulo: 'UF', nome: 'UF' },
            { rotulo: 'Municípios', nome: 'MUN' },
            { rotulo: 'Gestor', nome: 'GESTOR' },
            { rotulo: 'Criação', nome: 'ANO_CRIA' },
            { rotulo: 'Ato de criação', nome: 'CRIA_ATO' },
            { rotulo: 'Registro', nome: 'REGISTRO' },
            { rotulo: 'Parque', nome: 'PARQUE' },
            { rotulo: 'Área (ha)', nome: 'AREA_HA', tipo: 'numero', casas: 2 },
            { rotulo: 'Área (km²)', nome: 'AREA_KM2', tipo: 'numero', casas: 2 }
          ], 'areas_ambientais');
        });
      }
    }).addTo(map);
  }

  function desenharLocalidades() {
    if (!localidadeFiltroAtivo) {
      if (localidadesLayer) { map.removeLayer(localidadesLayer); localidadesLayer = null; }
      return;
    }

    if (localidadesLayer) map.removeLayer(localidadesLayer);

    var localidadeSelecionada = document.getElementById('localidadeSelect').value;

    var featuresFiltradas = localidadesData.features.filter(function(feature) {
      var nome = valorSeguro(feature, 'NOME_ACEN');
      if (localidadeSelecionada && nome !== localidadeSelecionada) return false;
      return tcPassa('localidades', feature);
    });

    // Ordenar por POPULACAO decrescente para priorizar rótulos
    featuresFiltradas.sort(function(a, b) {
      var popA = numeroSeguro(valorSeguro(a, 'POPULACAO'));
      var popB = numeroSeguro(valorSeguro(b, 'POPULACAO'));
      return popB - popA;
    });

    localidadesLayer = L.layerGroup();

    featuresFiltradas.forEach(function(feature) {
      var coords = feature.geometry.coordinates[0]; // MultiPoint, pegar primeiro ponto
      var latlng = [coords[1], coords[0]]; // GeoJSON é [lng, lat]
      var nome = valorSeguro(feature, 'NOME_ACEN');
      var populacao = numeroSeguro(valorSeguro(feature, 'POPULACAO'));

            // Criar marcador para o ponto
            var marker = L.circleMarker(latlng, {
              pane: 'rotulosBasePane',
              color: '#000000',
        fillColor: '#ffffff',
        fillOpacity: 1,
        radius: 5,
        weight: 1.5,
        populacao: populacao,
        nomeLocalidade: nome
      });

      // Adicionar popup
      vincularPopupNoPonto(marker, '<b>' + nome + '</b><br>População: ' + populacao.toLocaleString('pt-BR') + tcBotao('localidades', feature));

      localidadesLayer.addLayer(marker);

      // Adicionar rótulo baseado no zoom e população
      var label = L.marker(latlng, {
        pane: 'rotulosBasePane',
        interactive: false,
        icon: L.divIcon({
          className: 'localidade-label',
          html: '<div class="label-text">' + nome + '</div>',
          iconSize: [0, 0],
          iconAnchor: [-5, 20]
        }),
        populacao: populacao,
        nomeLocalidade: nome
      });

      localidadesLayer.addLayer(label);
    });

    localidadesLayer.addTo(map);

    // Atualizar visibilidade dos rótulos baseado no zoom
    atualizarVisibilidadeRotulos();
  }

  function tipoAeroFeature(feature) {
    var tipo = String(valorSeguro(feature, 'TIPO') || '').toLowerCase();
    if (tipo.indexOf('heliponto') >= 0) return 'heliponto';
    return tipo.indexOf('aeroporto') >= 0 ? 'aeroporto' : 'aerodromo';
  }

  // Aeródromos do despacho da GOINFRA (Despacho nº 997/2026, 27/11/2026): têm ITEM; abrem a tabela "Aeródromos GOINFRA".
  function aeroDoDespacho(feature) {
    var item = feature && feature.properties && feature.properties.ITEM;
    return item !== null && item !== undefined && item !== '';
  }

  function criarIconeAero(tipo) {
    var config = CONFIG_AERO[tipo] || CONFIG_AERO.aerodromo;
    var tamanho = config.tamanho;
    var icone = config.icone;
    return L.divIcon({
      className: 'aero-icon',
      html: '<img class="aero-simbolo" src="' + icone + '" alt="" aria-hidden="true" style="width:' + tamanho + 'px;height:' + tamanho + 'px;" />',
      iconSize: [tamanho, tamanho],
      iconAnchor: [tamanho / 2, tamanho / 2],
      popupAnchor: [0, -tamanho / 2]
    });
  }

  function construirPopupAero(feature) {
    var p = feature.properties || {};
    var linhas = [
      ['Tipo', p.TIPO],
      ['Código', p.COD],
      ['Situação', p.SITUACAO],
      ['Nome', p.NOME],
      ['Município', p.MUNICIPIO],
      ['Altitude', p.ALT_M ? p.ALT_M + ' m' : ''],
      ['Comprimento', p.COMP_M ? p.COMP_M + ' m' : ''],
      ['Largura', p.LARG_M ? p.LARG_M + ' m' : ''],
      ['Revestimento', p.REVESTIMENTO]
    ];
    var html = '<b>' + escaparHtml(p.NOME || p.TIPO || 'Aeródromo') + '</b>';
    for (var i = 0; i < linhas.length; i++) {
      if (linhas[i][1] === null || linhas[i][1] === undefined || linhas[i][1] === '') continue;
      html += '<br><b>' + escaparHtml(linhas[i][0]) + ':</b> ' + escaparHtml(linhas[i][1]);
    }
    return html + tcBotao(aeroDoDespacho(feature) ? 'aero_goinfra' : 'aero', feature);
  }

  function criarIconePedagio(cor) {
    var tamanho = CONFIG_PEDAGIO.tamanho;
    return L.divIcon({
      className: 'pedagio-icon',
      html: '<img class="pedagio-simbolo" src="' + urlIconePedagio(cor) + '" alt="""" aria-hidden="true" style="width:' + tamanho + 'px;height:' + tamanho + 'px;" />',
      iconSize: [tamanho, tamanho],
      iconAnchor: [tamanho / 2, tamanho / 2],
      popupAnchor: [0, -tamanho / 2]
    });
  }

  function construirPopupPedagio(feature) {
    var p = feature.properties || {};
    var linhas = [
      ['Rota', p.ROTA],
      ['Operador', p.OPERADOR],
      ['Rodovia', p.RODOVIA],
      ['Km', p.KM],
      ['Município', p.MUNICIPIO],
      ['Jurisdição', p.JURISDICAO],
      ['Tipo', p.TIPO],
      ['Contrato', p.CONTRATO],
      ['Observação', p.OBS]
    ];
    var html = '<b>' + escaparHtml(p.NOME || 'Praça de pedágio') + '</b>';
    for (var i = 0; i < linhas.length; i++) {
      if (linhas[i][1] === null || linhas[i][1] === undefined || linhas[i][1] === '') continue;
      html += '<br><b>' + escaparHtml(linhas[i][0]) + ':</b> ' + escaparHtml(linhas[i][1]);
    }
    return html + tcBotao('pedagios', feature);
  }

  function pedagioPassaFiltro(feature) {
    var p = feature.properties || {};
    if (pedagioTipoFiltro && p.TIPO !== pedagioTipoFiltro) return false;
    if (pedagioContratoFiltro && p.CONTRATO !== pedagioContratoFiltro) return false;
    if (!rotaMarcadaPedagio(p.ROTA)) return false;
    return true;
  }

  function desenharPedagios() {
    if (pedagiosLayer) {
      map.removeLayer(pedagiosLayer);
      pedagiosLayer = null;
    }
    if (pedagiosFaixaLayer) { map.removeLayer(pedagiosFaixaLayer); pedagiosFaixaLayer = null; }

    if (!pedagiosFiltroAtivo || !pedagiosData || !pedagiosData.features) { renderizarLegendaPedagios(); return; }
    if (svgPedagioTexto === null) {
      svgPedagioTexto = '';
      fetch(CONFIG_PEDAGIO.icone).then(function(r) { return r.ok ? r.text() : ''; }).then(function(t) {
        svgPedagioTexto = t || '';
        if (!t) return;
        desenharPedagios();
        var lista = document.getElementById('listaPedagios');
        if (lista && !lista.hidden) montarListaPedagios();
      }).catch(function() {});
    }

    pedagiosLayer = L.layerGroup();

    pedagiosData.features.forEach(function(feature) {
      if (!pedagioPassaFiltro(feature) || !tcPassa('pedagios', feature)) return;

      var coords = feature.geometry && feature.geometry.coordinates;
      if (!coords || coords.length < 2) return;

      var marker = L.marker([coords[1], coords[0]], {
        pane: 'pedagiosPane',
        icon: criarIconePedagio(corRotaPedagio(valorSeguro(feature, 'ROTA'))),
        title: valorSeguro(feature, 'NOME') || ''
      });

      marker.rotaPedagio = valorSeguro(feature, 'ROTA');
      vincularPopupNoPonto(marker, construirPopupPedagio(feature));
      pedagiosLayer.addLayer(marker);
    });

    if (pedagiosLayer.getLayers().length) pedagiosLayer.addTo(map);
    desenharFaixaPedagios();
    renderizarLegendaPedagios();
  }

  // Percurso de cada rota (22/12/2026): data/pedagios_rotas.geojson (gerado por DADOS/pedagios/gerar_rotas_pedagio.py)
  // liga as praças da rota pela Malha Federal, contínuo da primeira à última. Aparece a rota marcada com alguma praça
  // visível (mesmos filtros dos ícones), na cor da rota; sem clique (o clique vai para a rodovia).
  var pedagiosRotasData = null, pedagiosRotasCarga = null;
  function desenharFaixaPedagios() {
    if (!pedagioFaixaLigada) return;
    if (!pedagiosRotasData) {
      if (!pedagiosRotasCarga) pedagiosRotasCarga = fetchGeoJSON('data/pedagios_rotas.geojson?v=20261222b', false)
        .then(function(d) { pedagiosRotasData = d || { features: [] }; desenharPedagios(); })
        .catch(function() { pedagiosRotasData = { features: [] }; });
      return;
    }
    var visivel = {};
    pedagiosData.features.forEach(function(f) {
      if (pedagioPassaFiltro(f) && tcPassa('pedagios', f)) visivel[valorSeguro(f, 'ROTA')] = true;
    });
    var feicoes = (pedagiosRotasData.features || []).filter(function(f) { return visivel[valorSeguro(f, 'ROTA')]; });
    if (!feicoes.length) return;
    pedagiosFaixaLayer = L.geoJSON({ type: 'FeatureCollection', features: feicoes }, {
      pane: 'pedagiosFaixaPane',
      interactive: false,
      style: function(f) { return { color: corRotaPedagio(valorSeguro(f, 'ROTA')), weight: 14, opacity: 0.45, lineCap: 'round', lineJoin: 'round' }; }
    }).addTo(map);
    renderizarLegendaPedagios();
  }

  function renderizarLegendaPedagios() {
    var bloco = document.getElementById('blocoLegendaPedagios');
    var alvo = document.getElementById('legendaPedagios');
    if (!bloco || !alvo) return;

    alvo.innerHTML = '';
    if (!pedagiosLayer || !pedagiosLayer.getLayers().length) {
      bloco.style.display = 'none';
      return;
    }

    // Um item por rota que está no mapa, na ordem da lista, com a quantidade de praças.
    var qtd = {};
    pedagiosLayer.eachLayer(function(m) { if (m.rotaPedagio) qtd[m.rotaPedagio] = (qtd[m.rotaPedagio] || 0) + 1; });
    ROTAS_PEDAGIO.concat([['', '#9d55ff']]).forEach(function(r) {
      if (!qtd[r[0]]) return;
      var div = document.createElement('div');
      div.className = 'legenda-item';
      div.innerHTML = '<span class="legenda-aero-simbolo"><img class="aero-simbolo" src="' + urlIconePedagio(r[1]) +
        '" alt="" aria-hidden="true" /></span><div class="legenda-texto">' + escapeHtml(r[0] || 'Sem rota') + ' (' + qtd[r[0]] + ')</div>';
      alvo.appendChild(div);
    });
    if (pedagiosFaixaLayer) {
      var nota = document.createElement('div');
      nota.className = 'legenda-nota-polo';
      nota.textContent = 'Faixa colorida: percurso da rota pelas rodovias, ligando as praças';
      alvo.appendChild(nota);
    }

    bloco.style.display = '';
  }

  function desenharAero() {
    if (aeroLayer) {
      map.removeLayer(aeroLayer);
      aeroLayer = null;
    }

    renderizarLegendaAero({});

    if (!aeroFiltroAtivo || map.getZoom() < CONFIG_AERO.zoomMinimo || !aeroData || !aeroData.features) return;

    var tiposVisiveis = {};
    aeroLayer = L.layerGroup();

    aeroData.features.forEach(function(feature) {
      var coords = feature.geometry && feature.geometry.coordinates;
      if (!coords || coords.length < 2 || !tcPassa('aero', feature) || !tcPassa('aero_goinfra', feature)) return;

      var tipo = tipoAeroFeature(feature);
      tiposVisiveis[tipo] = true;
      if (!passaFiltroLegenda('aero', tipo)) return;

      var marker = L.marker([coords[1], coords[0]], {
        pane: 'aeroPane',
        icon: criarIconeAero(tipo),
        title: valorSeguro(feature, 'NOME') || valorSeguro(feature, 'TIPO') || '',
        zIndexOffset: tipo === 'aeroporto' ? 20 : tipo === 'heliponto' ? 15 : 10
      });

      vincularPopupNoPonto(marker, construirPopupAero(feature));
      aeroLayer.addLayer(marker);
    });

    if (aeroLayer.getLayers().length) aeroLayer.addTo(map);
    renderizarLegendaAero(tiposVisiveis);
  }

  function renderizarLegendaAero(tiposVisiveis) {
    var bloco = document.getElementById('blocoLegendaAero');
    var alvo = document.getElementById('legendaAero');
    if (!bloco || !alvo) return;

    alvo.innerHTML = '';
    if (!aeroFiltroAtivo || !tiposVisiveis) {
      bloco.style.display = 'none';
      return;
    }

    [
      ['aerodromo', 'Aeródromo'],
      ['aeroporto', 'Aeroporto'],
      ['heliponto', 'Heliponto']
    ].forEach(function(item) {
      if (!tiposVisiveis[item[0]]) return;
      var div = document.createElement('div');
      div.className = 'legenda-item';
      div.setAttribute('data-leg', 'aero|' + item[0]);
      div.innerHTML =
        '<span class="legenda-aero-simbolo"><img class="aero-simbolo" src="' +
        CONFIG_AERO[item[0]].icone +
        '" alt="" aria-hidden="true" /></span><div class="legenda-texto">' + item[1] + '</div>';
      alvo.appendChild(div);
    });

    bloco.style.display = alvo.children.length ? '' : 'none';
  }

  function valorDensidadeRotulos() {
    return Math.max(0, Math.min(4, Number(densidadeRotulos) || 0));
  }

  function adicionarUnico(lista, valor) {
    if (valor && lista.indexOf(valor) === -1) lista.push(valor);
  }

  function algumaOrigemAtiva() {
    for (var chave in servicosAtivos) {
      if (servicosAtivos[chave]) return true;
    }
    return false;
  }

  function filtroOrigemIntervencaoPropostaAtivo() {
    var propostaSelect = document.getElementById('propostaSelect');
    var propostaSelecionada = propostaSelect ? propostaSelect.value : '';
    return algumaOrigemAtiva() || !!servicoFiltroAtivo || !!propostaSelecionada;
  }

  function featureTemIntervencaoAtivo(feature) {
    var linkFund = valorSeguro(feature, 'LINK_FUND');
    var linkDor = valorSeguro(feature, 'LINK_DOR');
    var linkDma = valorSeguro(feature, 'LINK_DMA');
    var linkDpl = valorSeguro(feature, 'LINK_DPL');
    var linkDpj = valorSeguro(feature, 'LINK_DPJ');
    var linkTare = valorSeguro(feature, 'LINK_TARE');
    return (
      (servicosAtivos.FUNDEINFRA && linkFund && dadosFundeinfraDaFeature(feature)) ||
      (servicosAtivos.DOR && linkDor && dadosDorDaFeature(feature)) ||
      (servicosAtivos.DMA && linkDma && dadosDmaDaFeature(feature)) ||
      (servicosAtivos.DPL && linkDpl && dadosDplDaFeature(feature)) ||
      (servicosAtivos.DPJ && linkDpj && dadosDpjDaFeature(feature)) ||
      (servicosAtivos.TARE && linkTare && dadosTareDaFeature(feature))
    );
  }

  function featureAtendeOrigemIntervencaoProposta(feature) {
    var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
    var servico = servicoFiltroAtivo;
    var respeitarOrigem = algumaOrigemAtiva();

    if (propostaSelecionada) {
      if (respeitarOrigem && !servicosAtivos.FUNDEINFRA) return false;
      var dadosProposta = dadosFundeinfraDaFeature(feature);
      if (!dadosProposta) return false;
      if (String(dadosProposta.PROPOSTA) !== String(propostaSelecionada)) return false;
      if (servico && dadosProposta.INTERVENCAO !== servico) return false;
      return true;
    }

    if (!respeitarOrigem || servicosAtivos.FUNDEINFRA) {
      var dadosFund = dadosFundeinfraDaFeature(feature);
      if (dadosFund && (!servico || dadosFund.INTERVENCAO === servico)) return true;
    }

    if ((!respeitarOrigem || servicosAtivos.DOR) && dadosDorDaFeatureFiltrados(feature, servico, '').length) return true;
    if ((!respeitarOrigem || servicosAtivos.DMA) && dadosDmaDaFeatureFiltrados(feature, servico, '').length) return true;
    if ((!respeitarOrigem || servicosAtivos.DPL) && dadosDplDaFeatureFiltrados(feature, servico, '').length) return true;
    if ((!respeitarOrigem || servicosAtivos.DPJ) && dadosDpjDaFeatureFiltrados(feature, servico, '').length) return true;
    if ((!respeitarOrigem || servicosAtivos.TARE) && dadosTareDaFeatureFiltrados(feature, servico, '').length) return true;

    return false;
  }

  function textoDensidadeRotulos(valor) {
    return valor === 0 ? 'Automático' : String(valor);
  }

  function atualizarTextoDensidadeRotulos() {
    var alvo = document.getElementById('rotulosDensidadeValor');
    if (alvo) alvo.textContent = textoDensidadeRotulos(valorDensidadeRotulos());
  }

    function atualizarVisibilidadeRotulos() {
      atualizarVisibilidadeGrupoRotulos(localidadesLayer);
    }

    function atualizarVisibilidadeGrupoRotulos(grupo) {
    if (!grupo) return;

    var zoom = map.getZoom();
    var densidade = valorDensidadeRotulos();
    var labels = [];
    var pontos = [];

    // Coletar todos os layers separando rótulos e pontos
    grupo.eachLayer(function(layer) {
      if (layer.options && layer.options.icon && layer.options.icon.options.className === 'localidade-label') {
        var populacao = layer.options.populacao;
        var latlng = layer.getLatLng();
        var pixelPos = map.latLngToContainerPoint(latlng);

        labels.push({
          layer: layer,
          populacao: populacao,
          nomeLocalidade: layer.options.nomeLocalidade || '',
          pixelPos: pixelPos,
          visible: false
        });
      } else if (layer instanceof L.CircleMarker) {
        pontos.push({
          layer: layer,
          populacao: layer.options.populacao || 0,
          nomeLocalidade: layer.options.nomeLocalidade || '',
          latlng: layer.getLatLng()
        });
      }
    });

    // Ordenar por população decrescente
    labels.sort(function(a, b) {
      return b.populacao - a.populacao;
    });

    var occupiedAreas = [];

    labels.forEach(function(label) {
      var elLabel = label.layer.getElement();
      if (!elLabel) return;

      if (densidade === 4) {
        elLabel.style.display = 'block';
        return;
      }

      // Goiânia fica sempre visível
      if (label.nomeLocalidade === 'Goiânia') {
        elLabel.style.display = 'block';
        var labelRect = {
          left: label.pixelPos.x - 60,
          right: label.pixelPos.x + 60,
          top: label.pixelPos.y - 18,
          bottom: label.pixelPos.y + 6
        };
        occupiedAreas.push(labelRect);
        return;
      }

      var zoomNecessario;
      if (label.populacao > 0) {
        zoomNecessario = Math.max(8, 15 - Math.log10(label.populacao) * 2);
      } else {
        zoomNecessario = 12;
      }
      zoomNecessario = zoomNecessario - densidade;

      if (zoom < zoomNecessario) {
        elLabel.style.display = 'none';
        return;
      }

      // Verificar sobreposição
      var folga = densidade === 3 ? 0.55 : densidade === 2 ? 0.7 : densidade === 1 ? 0.85 : 1;
      var labelRect = {
        left: label.pixelPos.x - (60 * folga),
        right: label.pixelPos.x + (60 * folga),
        top: label.pixelPos.y - (18 * folga),
        bottom: label.pixelPos.y + (6 * folga)
      };

      var overlaps = densidade < 3 && occupiedAreas.some(function(area) {
        return !(labelRect.right < area.left || labelRect.left > area.right ||
                 labelRect.bottom < area.top || labelRect.top > area.bottom);
      });

      if (!overlaps) {
        elLabel.style.display = 'block';
        occupiedAreas.push(labelRect);
      } else {
        elLabel.style.display = 'none';
      }
    });

    // Controlar visibilidade dos pontos (bolinhas brancas) com a MESMA lógica dos rótulos
    pontos.forEach(function(ponto) {
      if (!ponto.layer.getElement()) return;

      if (densidade === 4) {
        ponto.layer.getElement().style.display = 'block';
        return;
      }

      // Goiânia fica sempre visível
      if (ponto.nomeLocalidade === 'Goiânia') {
        ponto.layer.getElement().style.display = 'block';
        return;
      }

      var zoomNecessario;
      if (ponto.populacao > 0) {
        zoomNecessario = Math.max(8, 15 - Math.log10(ponto.populacao) * 2);
      } else {
        zoomNecessario = 12;
      }
      zoomNecessario = zoomNecessario - densidade;

      if (zoom >= zoomNecessario) {
        ponto.layer.getElement().style.display = 'block';
      } else {
        ponto.layer.getElement().style.display = 'none';
      }
    });
  }

  function criarMarcadorLabel(latlng, texto, rodovia, tipo) {
    var federal = tipo === 'federal';
    var html = federal
      ? '<div class="snv-escudo-federal">' +
          '<svg viewBox="0 0 100 105" aria-hidden="true" focusable="false">' +
            '<path d="M50 9 C39 21 28 22 16 15 L5 29 C16 42 16 56 9 70 C4 82 12 92 27 94 C38 95 46 97 50 103 C54 97 62 95 73 94 C88 92 96 82 91 70 C84 56 84 42 95 29 L84 15 C72 22 61 21 50 9 Z"></path>' +
            '<text x="50" y="64">' + texto + '</text>' +
          '</svg>' +
        '</div>'
      : '<div class="sre-escudo-circular">' + texto + '</div>';

    return L.marker(latlng, {
      pane: 'rotulosBasePane',
      interactive: false,
      icon: L.divIcon({
        className: federal ? 'sre-label-escudo snv-label-escudo' : 'sre-label-escudo',
        html: html,
        iconSize: federal ? [26, 26] : [18, 18],
        iconAnchor: federal ? [13, 13] : [9, 9]
      }),
      rodovia: rodovia,
      tipoRotulo: tipo || 'estadual'
    });
  }

    function atualizarVisibilidadeRotulosSRE() {
    if (!sreBaseLabelLayer && !snvLabelLayer) return;

    var zoom = map.getZoom();
    var densidade = valorDensidadeRotulos();
    var labels = [];

    // --- COLETAR ÁREAS OCUPADAS PELOS RÓTULOS DE LOCALIDADES (prioridade) ---
    var occupiedAreas = [];

    if (localidadesLayer && localidadeFiltroAtivo && densidade < 3) {
      localidadesLayer.eachLayer(function(layer) {
        // Rótulos de localidades
        if (layer.options && layer.options.icon && layer.options.icon.options.className === 'localidade-label') {
          var el = layer.getElement();
          if (el && el.style.display !== 'none') {
            var latlngLoc = layer.getLatLng();
            var pixelPosLoc = map.latLngToContainerPoint(latlngLoc);
            occupiedAreas.push({
              left: pixelPosLoc.x - 60,
              right: pixelPosLoc.x + 60,
              top: pixelPosLoc.y - 18,
              bottom: pixelPosLoc.y + 6
            });
          }
        }
        // Pontos das localidades (bolinhas brancas)
        else if (layer instanceof L.CircleMarker) {
          var elPonto = layer.getElement();
          if (elPonto && elPonto.style.display !== 'none') {
            var latlngPonto = layer.getLatLng();
            var pixelPosPonto = map.latLngToContainerPoint(latlngPonto);
            occupiedAreas.push({
              left: pixelPosPonto.x - 5,
              right: pixelPosPonto.x + 5,
              top: pixelPosPonto.y - 5,
              bottom: pixelPosPonto.y + 5
            });
          }
        }
      });
    }

    // Coletar labels do SRE Base
    if (sreBaseLabelLayer) {
      sreBaseLabelLayer.eachLayer(function(layer) {
        var latlng = layer.getLatLng();
        var pixelPos = map.latLngToContainerPoint(latlng);
        labels.push({
          layer: layer,
          pixelPos: pixelPos,
          rodovia: layer.options.rodovia || '',
          tipoRotulo: layer.options.tipoRotulo || 'estadual'
        });
      });
    }

    // Coletar labels do SNV
    if (snvLabelLayer) {
      snvLabelLayer.eachLayer(function(layer) {
        var latlng = layer.getLatLng();
        var pixelPos = map.latLngToContainerPoint(latlng);
        labels.push({
          layer: layer,
          pixelPos: pixelPos,
          rodovia: layer.options.rodovia || '',
          tipoRotulo: layer.options.tipoRotulo || 'federal'
        });
      });
    }

    labels.forEach(function(label) {
      var elLabel = label.layer.getElement();
      if (!elLabel) return;

      if (densidade === 4) {
        elLabel.style.display = 'block';
        return;
      }

      var zoomNecessario;
      if (zoom >= 10) {
        zoomNecessario = 9;
      } else if (zoom >= 9) {
        zoomNecessario = 9;
      } else {
        zoomNecessario = 99;
      }
      if (densidade > 0) {
        zoomNecessario = Math.max(5, 9 - densidade);
      }
      if (zoom < zoomNecessario) {
        elLabel.style.display = 'none';
        return;
      }

      // Verificar sobreposição entre escudos e com labels de localidades
      var metade = label.tipoRotulo === 'federal' ? 22 : 18;
      var folga = densidade === 3 ? 0.55 : densidade === 2 ? 0.7 : densidade === 1 ? 0.85 : 1;
      var labelRect = {
        left: label.pixelPos.x - (metade * folga),
        right: label.pixelPos.x + (metade * folga),
        top: label.pixelPos.y - (metade * folga),
        bottom: label.pixelPos.y + (metade * folga)
      };

      var overlaps = densidade < 3 && occupiedAreas.some(function(area) {
        return !(labelRect.right < area.left || labelRect.left > area.right ||
                 labelRect.bottom < area.top || labelRect.top > area.bottom);
      });
      if (!overlaps) {
        elLabel.style.display = 'block';
        occupiedAreas.push(labelRect);
      } else {
        elLabel.style.display = 'none';
      }
    });
  }

  function desenharSREBase() {
    if (!sreBaseFiltroAtivo) {
      if (sreBaseLayer) { map.removeLayer(sreBaseLayer); sreBaseLayer = null; }
      if (sreBaseLabelLayer) { map.removeLayer(sreBaseLabelLayer); sreBaseLabelLayer = null; }
      return {};
    }
    if (!sreBaseData || !sreBaseData.features) return {};
    if (sreBaseLayer) map.removeLayer(sreBaseLayer);

    var dup = [];
    var eod = [];
    var eop = [];
    var pav = [];
    var imp = [];
    var len = [];
    var pla = [];

    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var sreSelecionado = document.getElementById('sreSelect').value;
    var visLegenda = {};

    for (var i = 0; i < sreBaseData.features.length; i++) {
      var f = sreBaseData.features[i];
      if (!featureAtendeRegioes(f)) continue;
      if (rodoviaSelecionada && nomeRodoviaFeature(f) !== rodoviaSelecionada) continue;
      if (sreSelecionado && nomeSREFeature(f) !== sreSelecionado) continue;
      if (!featureAtendeFiltrosSREBase(f)) continue;
      if (!tcPassa('sre_base', f)) continue;
      var s = String(valorSeguro(f, 'situacao') || valorSeguro(f, 'SITUACAO')).toUpperCase();
      if (['DUP', 'EOD', 'EOP', 'PAV', 'IMP', 'LEN', 'PLA'].indexOf(s) < 0) s = 'PAV';
      visLegenda[s] = true;   // a legenda mostra tudo o que existe; o mapa, só o que passa no filtro da legenda
      if (!passaFiltroLegenda('sre_base', s)) continue;
      if (s === 'DUP') dup.push(f);
      else if (s === 'EOD') eod.push(f);
      else if (s === 'EOP') eop.push(f);
      else if (s === 'PAV') pav.push(f);
      else if (s === 'IMP') imp.push(f);
      else if (s === 'LEN') len.push(f);
      else if (s === 'PLA') pla.push(f);
      else pav.push(f);
    }

    var grupo = L.layerGroup();

    function addSimple(features, style) {
      if (!features.length) return;
      grupo.addLayer(L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'sreBasePane',
        style: function() { return style; },
        onEachFeature: function(feature, layer) {
          vincularPopupComAreaClique(layer, function() { return construirPopupRodoviaBase(feature); });
        }
      }));
    }

    if (dup.length) {
      grupo.addLayer(L.geoJSON({
        type: 'FeatureCollection',
        features: dup
      }, {
        pane: 'sreBasePane',
        style: function() {
          return { color:'#ef2020', weight:4, opacity:0.95 };
        }
      }));
      grupo.addLayer(L.geoJSON({
        type: 'FeatureCollection',
        features: dup
      }, {
        pane: 'sreBasePane',
        style: function() {
          return { color:'#ffffff', weight:1, opacity:1 };
        },
        onEachFeature: function(feature, layer) {
          vincularPopupComAreaClique(layer, function() { return construirPopupRodoviaBase(feature); });
        }
      }));
    }

    if (eod.length) {
      grupo.addLayer(L.geoJSON({
        type: 'FeatureCollection',
        features: eod
      }, {
        pane: 'sreBasePane',
        style: function() {
          return { color:'#ef2020', weight:4, opacity:0.95, dashArray:'12,7', lineCap:'butt' };
        }
      }));
      grupo.addLayer(L.geoJSON({
        type: 'FeatureCollection',
        features: eod
      }, {
        pane: 'sreBasePane',
        style: function() {
          return { color:'#ffffff', weight:1, opacity:1, dashArray:'12,7', lineCap:'butt' };
        }
      }));
    }

    addSimple(eop, { color:'#ef2020', weight:2.2, opacity:0.95, dashArray:'12,8' });
    addSimple(pav, { color:'#ef2020', weight:2.2, opacity:0.95 });
    addSimple(imp, { color:'#f08a00', weight:2.2, opacity:0.95 });
    addSimple(len, { color:'#f08a00', weight:2.2, opacity:0.95 });
    addSimple(pla, { color:'#000000', weight:2.2, opacity:0.95 });

    sreBaseLayer = grupo.addTo(map);

    // --- CRIAR RÓTULOS EM FORMA DE CÍRCULO PARA OS TRECHOS ---
    if (sreBaseLabelLayer) {
      map.removeLayer(sreBaseLabelLayer);
      sreBaseLabelLayer = null;
    }
    sreBaseLabelLayer = L.layerGroup();

    var todosFeatures = [].concat(dup, eod, eop, pav, imp, len, pla);

    var gruposRotulo = {};
    todosFeatures.forEach(function(feature) {
      var chave = chaveGeometriaSRE(feature) || ('sem-chave-' + Object.keys(gruposRotulo).length);
      if (!gruposRotulo[chave]) gruposRotulo[chave] = [];
      gruposRotulo[chave].push(feature);
    });

    Object.keys(gruposRotulo).forEach(function(chave) {
      var feature = featureRotuloMenorRodovia(gruposRotulo[chave]);
      if (!feature) return;
      var rodovia = nomeRodoviaFeature(feature);
      if (!rodovia) return;

      // Extrair os 3 últimos dígitos (ex: GO-338 -> 338)
      var partes = rodovia.split('-');
      var numeroRodovia = partes.length > 1 ? partes[1] : rodovia;
      var ultimos3Digitos = numeroRodovia.slice(-3);

      // Obter o ponto médio da LineString para posicionar o label
      var coords = coordenadasLinhaPrincipal(feature.geometry);
      if (!coords || coords.length < 2) return;

      var midIndex = Math.floor(coords.length / 2);
      var midCoord = coords[midIndex];
      var latlng = [midCoord[1], midCoord[0]];

      var labelLayer = criarMarcadorLabel(latlng, ultimos3Digitos, rodovia);
      sreBaseLabelLayer.addLayer(labelLayer);

    });

    sreBaseLabelLayer.addTo(map);
    atualizarVisibilidadeRotulosSRE();

    return visLegenda;
  }

    function desenharSNV() {
    if (!snvFiltroAtivo) {
      if (snvLayer) { map.removeLayer(snvLayer); snvLayer = null; }
      if (snvLabelLayer) { map.removeLayer(snvLabelLayer); snvLabelLayer = null; }
      return {};
    }
    if (!snvData || !snvData.features) return {};
    if (snvLayer) map.removeLayer(snvLayer);

    function estiloSNV(feature) {
      var s = String(valorSeguro(feature, 'SITUACAO')).toUpperCase();

      if (s === 'LEN') {
        return {
          pane: 'snvPane',
          color: '#e59b00',
          weight: 1,
          opacity: 0.95
        };
      }

      if (s === 'EOP') {
        return {
          pane: 'snvPane',
          color: '#33a21a',
          weight: 1,
          opacity: 0.95,
          dashArray: '14,10'
        };
      }

      return {
        pane: 'snvPane',
        color: '#33a21a',
        weight: 1,
        opacity: 0.95
      };
    }

    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var sreSelecionado = document.getElementById('sreSelect').value;

    var pavLenEop = snvData.features.filter(function(f) {
      if (!featureAtendeRegioes(f) || !tcPassa('snv', f)) return false;
      if (rodoviaSelecionada && nomeRodoviaFeature(f) !== rodoviaSelecionada) return false;
      if (sreSelecionado && nomeSREFeature(f) !== sreSelecionado) return false;
      return String(valorSeguro(f, 'SITUACAO')).toUpperCase() !== 'DUP';
    });

    var dup = snvData.features.filter(function(f) {
      if (!featureAtendeRegioes(f) || !tcPassa('snv', f)) return false;
      if (rodoviaSelecionada && nomeRodoviaFeature(f) !== rodoviaSelecionada) return false;
      if (sreSelecionado && nomeSREFeature(f) !== sreSelecionado) return false;
      return String(valorSeguro(f, 'SITUACAO')).toUpperCase() === 'DUP';
    });

    // legenda com tudo o que existe; o mapa só com o que passa no filtro da legenda
    function codigoLegendaSnv(f) {
      var s = String(valorSeguro(f, 'SITUACAO')).toUpperCase();
      return ['DUP', 'LEN', 'EOP'].indexOf(s) >= 0 ? s : 'PAV';
    }
    var visLegenda = {};
    dup.concat(pavLenEop).forEach(function(f) { visLegenda[codigoLegendaSnv(f)] = true; });
    if (filtroLegendaAtivo('snv')) {
      var passaSnv = function(f) { return passaFiltroLegenda('snv', codigoLegendaSnv(f)); };
      dup = dup.filter(passaSnv);
      pavLenEop = pavLenEop.filter(passaSnv);
    }

    var grupo = L.layerGroup();

    if (pavLenEop.length) {
      var camadaBase = L.geoJSON({
        type: 'FeatureCollection',
        features: pavLenEop
      }, {
        style: estiloSNV,
        onEachFeature: function(feature, layer) {
          var p = feature.properties || {};
          var nome = p.RODOVIA || p.SNV || '';
          vincularPopupComAreaClique(layer,
            '<b>Rodovia:</b> ' + (p.RODOVIA || '') + '<br>' +
            '<b>SNV:</b> ' + (p.SNV || '') + '<br>' +
            '<b>Trecho:</b> ' + (p.TRECHO || '') + '<br>' +
            '<b>Extensão (km):</b> ' + (p.EXT_KM || '') + '<br>' +
            '<b>Situação:</b> ' + (p.SITUACAO || '') + tcBotao('snv', feature)
          );
        }
      });
      grupo.addLayer(camadaBase);
    }

    if (dup.length) {
      var dupBase = L.geoJSON({
        type: 'FeatureCollection',
        features: dup
      }, {
        style: function() {
          return {
            pane: 'snvPane',
            color: '#33a21a',
            weight: 3,
            opacity: 0.95
          };
        }
      });

      var dupMiolo = L.geoJSON({
        type: 'FeatureCollection',
        features: dup
      }, {
        style: function() {
          return {
            pane: 'snvPane',
            color: '#ffffff',
            weight: 1,
            opacity: 1
          };
        },
        onEachFeature: function(feature, layer) {
          var p = feature.properties || {};
          var nome = p.RODOVIA || p.SNV || '';
          vincularPopupComAreaClique(layer,
            '<b>Rodovia:</b> ' + (p.RODOVIA || '') + '<br>' +
            '<b>SNV:</b> ' + (p.SNV || '') + '<br>' +
            '<b>Trecho:</b> ' + (p.TRECHO || '') + '<br>' +
            '<b>Extensão (km):</b> ' + (p.EXT_KM || '') + '<br>' +
            '<b>Situação:</b> ' + (p.SITUACAO || '') + tcBotao('snv', feature)
          );
        }
      });

      grupo.addLayer(dupBase);
      grupo.addLayer(dupMiolo);
    }

    snvLayer = grupo.addTo(map);

    // --- CRIAR RÓTULOS EM FORMA DE CÍRCULO PARA OS TRECHOS SNV ---
    if (snvLabelLayer) {
      map.removeLayer(snvLabelLayer);
      snvLabelLayer = null;
    }
    snvLabelLayer = L.layerGroup();

    var todosSnvFeatures = [].concat(dup, pavLenEop);
    todosSnvFeatures.forEach(function(feature) {
      var rodovia = valorSeguro(feature, 'RODOVIA');
      if (!rodovia) rodovia = valorSeguro(feature, 'SNV');
      if (!rodovia) return;

      // Extrair os 3 últimos dígitos (ex: GO-338 -> 338)
      var partes = rodovia.split('-');
      var numeroRodovia = partes.length > 1 ? partes[1] : rodovia;
      var ultimos3Digitos = numeroRodovia.slice(-3);

      // Obter o ponto médio da LineString para posicionar o label
      var coords = feature.geometry.coordinates;
      if (!coords || coords.length < 2) return;

      var midIndex = Math.floor(coords.length / 2);
      var midCoord = coords[midIndex];
      var latlng = [midCoord[1], midCoord[0]];

      var labelLayer = criarMarcadorLabel(latlng, ultimos3Digitos, rodovia, 'federal');
      snvLabelLayer.addLayer(labelLayer);
    });

    snvLabelLayer.addTo(map);
    atualizarVisibilidadeRotulosSRE();

    return visLegenda;
  }

  function comparar(valorFeature, comparador, valorRegra) {
    if (comparador === '=') return String(valorFeature) === String(valorRegra);
    if (comparador === '>') return numeroSeguro(valorFeature) > numeroSeguro(valorRegra);
    if (comparador === '>=') return numeroSeguro(valorFeature) >= numeroSeguro(valorRegra);
    if (comparador === '<') return numeroSeguro(valorFeature) < numeroSeguro(valorRegra);
    if (comparador === '<=') return numeroSeguro(valorFeature) <= numeroSeguro(valorRegra);
    return false;
  }

  function regraAtendida(feature, regra) {
    var condicoes = regra.regra.condicoes || [];
    var op = regra.regra.op || 'AND';

    if (op === 'OR') {
      for (var i = 0; i < condicoes.length; i++) {
        var c = condicoes[i];
        if (!servicosAtivos[c.grupo]) continue;
        if (comparar(valorSeguro(feature, c.campo), c.comparador, c.valor)) return true;
      }
      return false;
    }

    for (var j = 0; j < condicoes.length; j++) {
      var c2 = condicoes[j];
      if (!servicosAtivos[c2.grupo]) return false;
      if (!comparar(valorSeguro(feature, c2.campo), c2.comparador, c2.valor)) return false;
    }
    return true;
  }


    function dadosFundeinfraDaFeature(feature) {
    var link = valorSeguro(feature, 'LINK_FUND');
    if (!link) return null;
    return obrasFundeinfraPorLink[String(link)] || null;
  }

  function dadosFundeinfraDaFeatureFiltrado(feature, proposta) {
    var dados = dadosFundeinfraDaFeature(feature);
    if (!dados) return null;
    if (!servicosAtivos.FUNDEINFRA) return null;
    if (servicoFiltroAtivo && dados.INTERVENCAO !== servicoFiltroAtivo) return null;
    if (proposta && String(dados.PROPOSTA) !== String(proposta)) return null;
    return dados;
  }

  function dadosDorDaFeature(feature) {
    var dados = dadosDorDaFeatureTodos(feature);
    return dados.length ? dados[0] : null;
  }

  function dadosDorDaFeatureTodos(feature) {
    var link = valorSeguro(feature, 'LINK_DOR');
    if (!link) return [];
    var dados = obrasDorPorLink[String(link)] || [];
    return Array.isArray(dados) ? dados : [dados];
  }

  function dadosDorDaFeatureFiltrados(feature, servico, proposta) {
    var todos = dadosDorDaFeatureTodos(feature);
    var filtrados = [];

    for (var i = 0; i < todos.length; i++) {
      var item = todos[i];
      if (servico && item.INTERVENCAO !== servico) continue;
      if (proposta && String(item.PROPOSTA) !== String(proposta)) continue;
      filtrados.push(item);
    }

    return filtrados;
  }

  function dadosDmaDaFeature(feature) {
    var dados = dadosDmaDaFeatureTodos(feature);
    return dados.length ? dados[0] : null;
  }

  function dadosDmaDaFeatureTodos(feature) {
    var link = valorSeguro(feature, 'LINK_DMA');
    if (!link) return [];
    var dados = obrasDmaPorLink[String(link)] || [];
    return Array.isArray(dados) ? dados : [dados];
  }

  function dadosDmaDaFeatureFiltrados(feature, servico, proposta) {
    var todos = dadosDmaDaFeatureTodos(feature);
    var filtrados = [];

    for (var i = 0; i < todos.length; i++) {
      var item = todos[i];
      if (servico && item.INTERVENCAO !== servico) continue;
      filtrados.push(item);
    }

    return filtrados;
  }

  function dadosDplDaFeature(feature) {
    var dados = dadosDplDaFeatureTodos(feature);
    return dados.length ? dados[0] : null;
  }

  function dadosDplDaFeatureTodos(feature) {
    var link = valorSeguro(feature, 'LINK_DPL');
    if (!link) return [];
    var dados = obrasDplPorLink[String(link)] || [];
    return semExtrasRepetidas(Array.isArray(dados) ? dados : [dados], 'DPL');
  }

  function dadosDplDaFeatureFiltrados(feature, servico, proposta) {
    var todos = dadosDplDaFeatureTodos(feature);
    var filtrados = [];

    for (var i = 0; i < todos.length; i++) {
      var item = todos[i];
      if (servico && item.INTERVENCAO !== servico) continue;
      filtrados.push(item);
    }

    return filtrados;
  }

  function dadosDpjDaFeature(feature) {
    var dados = dadosDpjDaFeatureTodos(feature);
    return dados.length ? dados[0] : null;
  }

  function dadosDpjDaFeatureTodos(feature) {
    var link = valorSeguro(feature, 'LINK_DPJ');
    if (!link) return [];
    var dados = obrasDpjPorLink[String(link)] || [];
    return Array.isArray(dados) ? dados : [dados];
  }

  function dadosDpjDaFeatureFiltrados(feature, servico, proposta) {
    var todos = dadosDpjDaFeatureTodos(feature);
    var filtrados = [];

    for (var i = 0; i < todos.length; i++) {
      var item = todos[i];
      if (servico && item.INTERVENCAO !== servico) continue;
      filtrados.push(item);
    }

    return filtrados;
  }

  function dadosTareDaFeature(feature) {
    var dados = dadosTareDaFeatureTodos(feature);
    return dados.length ? dados[0] : null;
  }

  function dadosTareDaFeatureTodos(feature) {
    var link = valorSeguro(feature, 'LINK_TARE');
    if (!link) return [];
    var dados = obrasTarePorLink[String(link)] || [];
    return Array.isArray(dados) ? dados : [dados];
  }

  // TARE ligada: a obra da DOR/DPJ com fonte Tare deste trecho é desenhada (e listada) uma vez só, como TARE.
  function obraEntraComoTare(feature, link) {
    var linkTare = valorSeguro(feature, 'LINK_TARE');
    return !!(servicosAtivos.TARE && link && linkTare && String(linkTare) === String(link) &&
      dadosTareDaFeatureFiltrados(feature, servicoFiltroAtivo, '').length);
  }
  function dadosTareDaFeatureFiltrados(feature, servico, proposta) {
    var todos = dadosTareDaFeatureTodos(feature);
    var filtrados = [];

    for (var i = 0; i < todos.length; i++) {
      var item = todos[i];
      if (servico && item.INTERVENCAO !== servico) continue;
      filtrados.push(item);
    }

    return filtrados;
  }

  function adicionarReferenciaProposta(lista, origem, proposta) {
    if (proposta === null || proposta === undefined || String(proposta).trim() === '') return;
    var chave = origem + '|' + String(proposta);
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].chave === chave) return;
    }
    lista.push({ origem: origem, proposta: proposta, chave: chave });
  }

  function adicionarReferenciaIdcod(lista, origem, idcod) {
    if (idcod === null || idcod === undefined || String(idcod).trim() === '') return;
    var chave = origem + '|IDCOD|' + String(idcod);
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].chave === chave) return;
    }
    lista.push({ origem: origem, idcod: idcod, chave: chave });
  }

  function referenciasPropostaDaFeature(feature, dadosFund, dadosDorTodos, dadosDmaTodos, dadosDplTodos, dadosDpjTodos, dadosTareTodos) {
    var referencias = [];
    if (dadosFund) adicionarReferenciaProposta(referencias, 'FUNDEINFRA', dadosFund.PROPOSTA);
    for (var i = 0; i < dadosDorTodos.length; i++) {
      adicionarReferenciaIdcod(referencias, 'DOR', dadosDorTodos[i].IDCOD);
    }
    for (var d = 0; d < dadosDmaTodos.length; d++) {
      adicionarReferenciaIdcod(referencias, 'DMA', dadosDmaTodos[d].IDCOD);
    }
    for (var p = 0; p < dadosDplTodos.length; p++) {
      adicionarReferenciaIdcod(referencias, 'DPL', dadosDplTodos[p].IDCOD);
    }
    for (var j = 0; j < dadosDpjTodos.length; j++) {
      adicionarReferenciaIdcod(referencias, 'DPJ', dadosDpjTodos[j].IDCOD);
    }
    for (var t = 0; t < (dadosTareTodos || []).length; t++) {
      adicionarReferenciaIdcod(referencias, 'TARE', dadosTareTodos[t].IDCOD);
    }
    return referencias;
  }

  function featureAtendeReferenciaProposta(feature, referencia) {
    if (!referencia) return false;
    if (referencia.origem === 'FUNDEINFRA') {
      return !!dadosFundeinfraDaFeatureFiltrado(feature, referencia.proposta);
    }
    if (referencia.origem === 'DOR') {
      var dadosDor = dadosDorDaFeatureFiltrados(feature, servicoFiltroAtivo, '');
      for (var i = 0; i < dadosDor.length; i++) {
        if (String(dadosDor[i].IDCOD) === String(referencia.idcod)) return true;
      }
    }
    if (referencia.origem === 'DMA') {
      var dadosDma = dadosDmaDaFeatureFiltrados(feature, servicoFiltroAtivo, '');
      for (var d = 0; d < dadosDma.length; d++) {
        if (String(dadosDma[d].IDCOD) === String(referencia.idcod)) return true;
      }
    }
    if (referencia.origem === 'DPL') {
      var dadosDpl = dadosDplDaFeatureFiltrados(feature, servicoFiltroAtivo, '');
      for (var p = 0; p < dadosDpl.length; p++) {
        if (String(dadosDpl[p].IDCOD) === String(referencia.idcod)) return true;
      }
    }
    if (referencia.origem === 'DPJ') {
      var dadosDpj = dadosDpjDaFeatureFiltrados(feature, servicoFiltroAtivo, '');
      for (var j = 0; j < dadosDpj.length; j++) {
        if (String(dadosDpj[j].IDCOD) === String(referencia.idcod)) return true;
      }
    }
    if (referencia.origem === 'TARE') {
      var dadosTare = dadosTareDaFeatureFiltrados(feature, servicoFiltroAtivo, '');
      for (var t = 0; t < dadosTare.length; t++) {
        if (String(dadosTare[t].IDCOD) === String(referencia.idcod)) return true;
      }
    }
    return false;
  }

  function featuresSrePorReferenciasProposta(featureClicada, referencias) {
    var features = [];
    var vistos = {};
    var origem = sreData && sreData.features ? sreData.features : [];

    for (var i = 0; i < origem.length; i++) {
      var feature = origem[i];
      var atende = false;
      for (var r = 0; r < referencias.length; r++) {
        if (featureAtendeReferenciaProposta(feature, referencias[r])) {
          atende = true;
          break;
        }
      }
      if (!atende) continue;

      var chave = [
        nomeSREFeature(feature),
        nomeRodoviaFeature(feature),
        valorTrechoFeature(feature),
        valorExtensaoKmFeature(feature)
      ].join('|');
      if (vistos[chave]) continue;
      vistos[chave] = true;
      features.push(feature);
    }

    if (!features.length && featureClicada) features.push(featureClicada);
    features.sort(function(a, b) {
      return String(nomeRodoviaFeature(a)).localeCompare(String(nomeRodoviaFeature(b)), 'pt-BR', { numeric: true }) ||
        String(nomeSREFeature(a)).localeCompare(String(nomeSREFeature(b)), 'pt-BR', { numeric: true });
    });
    return features;
  }

  function htmlTabelaDadosSre(features, referencias) {
    var propostas = [];
    var itensDor = [];
    var itensDma = [];
    var itensDpl = [];
    var itensDpj = [];
    var itensTare = [];
    for (var i = 0; i < referencias.length; i++) {
      if (referencias[i].origem === 'DOR') {
        adicionarUnico(itensDor, String(referencias[i].idcod));
      } else if (referencias[i].origem === 'DMA') {
        adicionarUnico(itensDma, String(referencias[i].idcod));
      } else if (referencias[i].origem === 'DPL') {
        adicionarUnico(itensDpl, String(referencias[i].idcod));
      } else if (referencias[i].origem === 'DPJ') {
        adicionarUnico(itensDpj, String(referencias[i].idcod));
      } else if (referencias[i].origem === 'TARE') {
        adicionarUnico(itensTare, String(referencias[i].idcod));
      } else {
        adicionarUnico(propostas, String(referencias[i].proposta));
      }
    }
    var titulo = 'Dados do SRE';
    if (propostas.length) titulo += ' - Proposta ' + propostas.join(', ');
    if (itensDor.length) titulo += ' - Código DOR ' + itensDor.join(', ');
    if (itensDma.length) titulo += ' - Código DMA ' + itensDma.join(', ');
    if (itensDpl.length) titulo += ' - Código DPL ' + itensDpl.join(', ');
    if (itensDpj.length) titulo += ' - Código DPJ ' + itensDpj.join(', ');
    if (itensTare.length) titulo += ' - Código TARE ' + itensTare.join(', ');

    var registros = [];
    var totalExtensao = 0;
    for (var f = 0; f < features.length; f++) {
      var p = features[f].properties || {};
      var extensao = valorExtensaoKmFeature(features[f]);
      var numeroExtensao = Number(String(extensao).replace(',', '.'));
      if (isFinite(numeroExtensao)) totalExtensao += numeroExtensao;
      registros.push({
        SRE: p.sre || p.SRE || '',
        RODOVIA: p.RODOVIA || p.rodovia || '',
        TRECHO: valorTrechoFeature(features[f]),
        EXTENSAO: extensao === '' ? '' : String(extensao) + ' km'
      });
    }

    if (features.length > 1) {
      registros.push({
        SRE: 'Total',
        EXTENSAO: totalExtensao.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' km'
      });
    }

    var html = tabelaRegistrosHtml(titulo, registros, [
      { chave: 'SRE', rotulo: 'SRE' },
      { chave: 'RODOVIA', rotulo: 'Rodovia' },
      { chave: 'TRECHO', rotulo: 'Trecho' },
      { chave: 'EXTENSAO', rotulo: 'Extensão' }
    ]);
    return html.replace('titulo-servico', 'titulo-servico titulo-cinza');
  }
  function dadosObrasPontosDaFeatureTodos(feature) {
    var props = feature && feature.properties ? feature.properties : {};
    var chave = props.__PONTO_TABELA_COORDENADA ? props.__CHAVE_AGREGADORA_PONTO : valorSeguro(feature, 'LINK');
    if (!chave) return [];
    var dados = obrasPontosPorLink[String(chave).trim()] || [];
    if (!dados.length && props.__PONTO_TABELA_COORDENADA && props.__DADOS_OBRA_PONTO) return [props.__DADOS_OBRA_PONTO];
    return Array.isArray(dados) ? dados : [dados];
  }

  function dadosObrasPontosDaFeature(feature) {
    var dados = dadosObrasPontosDaFeatureTodos(feature);
    return dados.length ? dados[0] : null;
  }

  // Obra que também aparece em outra origem (EXTRAS, 02/12/2026): com a origem dela desligada e a outra ligada
  // (ex.: só a DPL), o ponto entra como da origem ligada (legenda, rótulo).
  function origemObraPonto(dados) {
    var origem = origemNormalizadaObraPonto(dados);
    if (dados && dados.EXTRAS && dados.EXTRAS.length && !servicosAtivos[origem]) {
      var ligada = dados.EXTRAS.find(function(a) { return servicosAtivos[a]; });
      if (ligada) return ligada;
    }
    return origem;
  }

  function rotuloIdentificadorObraPonto(dados) {
    return origemObraPonto(dados) === 'FUNDEINFRA' ? 'Proposta' : 'Código';
  }

  function valorIdentificadorObraPonto(dados) {
    if (!dados) return '';
    return origemObraPonto(dados) === 'FUNDEINFRA' ? dados.PROPOSTA : (dados.IDCOD || dados.LINK || '');
  }

  function rotuloColunaIdentificadorObraPonto(dadosLista) {
    var temFundeinfra = false;
    var temOutrasOrigens = false;

    for (var i = 0; i < dadosLista.length; i++) {
      if (origemObraPonto(dadosLista[i]) === 'FUNDEINFRA') temFundeinfra = true;
      else temOutrasOrigens = true;
    }

    if (temFundeinfra && temOutrasOrigens) return 'Proposta/Código';
    return temFundeinfra ? 'Proposta' : 'Código';
  }

  function intervencaoEhOAE(dados) {
    return valorIntervencaoDados(dados).toUpperCase().indexOf('OAE') >= 0;
  }

  function tipoObraPonto(dados) {
    var tipo = String((dados && dados.TIPO) || '').trim().toUpperCase();
    if (tipo === 'PONTO' || tipo === 'LINHA') {
      if (intervencaoEhOAE(dados)) return 'OAE';
      return valorIntervencaoDados(dados).toUpperCase();
    }
    return tipo;
  }

  function valorFiltroObraPonto(dados) {
    return valorIntervencaoDados(dados);
  }

  function algumaOrigemObraPontoAtiva() {
    return !!(servicosAtivos.FUNDEINFRA || servicosAtivos.DOC || servicosAtivos.DSV || servicosAtivos.DOR || servicosAtivos.DMA || servicosAtivos.DPL || servicosAtivos.DPJ || servicosAtivos.GME || servicosAtivos.GMK ||
      servicosAtivos.PGE1 || servicosAtivos.GPP || servicosAtivos.PGE3 || servicosAtivos.PGE4);
  }

  function algumaOrigemObraAeroAtiva() {
    return !!(servicosAtivos.DOR || servicosAtivos.DMA || servicosAtivos.DPJ);
  }

  function dadosObrasPontosFiltrados(feature, proposta) {
    var todos = dadosObrasPontosDaFeatureTodos(feature);
    var filtrados = [];

    for (var i = 0; i < todos.length; i++) {
      var item = todos[i];
      if (!origemPontoAtiva(item)) continue;
      if (proposta && (!ehObraFundeinfra(item) || String(item.PROPOSTA) !== String(proposta))) continue;
      if (servicoFiltroAtivo && valorFiltroObraPonto(item) !== servicoFiltroAtivo) continue;
      filtrados.push(item);
    }

    return filtrados;
  }

  function dadosObrasAeroFiltrados(feature) {
    var filtrados = [];
    if (servicosAtivos.DOR) {
      var dadosDor = dadosDorDaFeatureFiltrados(feature, servicoFiltroAtivo, '');
      for (var i = 0; i < dadosDor.length; i++) {
        filtrados.push(Object.assign({}, dadosDor[i], {
          ORIGEM: 'DOR',
          __TIPO_PONTO_AERO: 'AERO_OBRA'
        }));
      }
    }
    if (servicosAtivos.DMA) {
      var dadosDma = dadosDmaDaFeatureFiltrados(feature, servicoFiltroAtivo, '');
      for (var d = 0; d < dadosDma.length; d++) {
        filtrados.push(Object.assign({}, dadosDma[d], {
          ORIGEM: 'DMA',
          ETAPA: dadosDma[d].ETAPA || 'Manutenção',
          __TIPO_PONTO_AERO: 'AERO_OBRA'
        }));
      }
    }
    if (servicosAtivos.DPJ) {
      var dadosDpj = dadosDpjDaFeatureFiltrados(feature, servicoFiltroAtivo, '');
      for (var j = 0; j < dadosDpj.length; j++) {
        filtrados.push(Object.assign({}, dadosDpj[j], {
          ORIGEM: 'DPJ',
          __TIPO_PONTO_AERO: 'AERO_OBRA'
        }));
      }
    }
    return filtrados;
  }

  // GME e GMK usam placas próprias (OAE/ponte e bueiro); as demais origens, as comuns.
  var PONTOS_PROGRAMA = {
    GME: { OaeProjeto: 'GmeOaeProjeto', PonteProjeto: 'GmePonteProjeto', OaeObra: 'GmeOaeObra', PonteObra: 'GmePonteObra', BueiroProjeto: 'GmeBueiroProjeto', BueiroObra: 'GmeBueiroObra' },
    GMK: { OaeProjeto: 'GmkOaeProjeto', PonteProjeto: 'GmkPonteProjeto', OaeObra: 'GmkOaeObra', PonteObra: 'GmkPonteObra', BueiroProjeto: 'GmkBueiroProjeto', BueiroObra: 'GmkBueiroObra' }
  };
  // Eixos 1 a 4 da Base Geral do PGE (18/11/2026): uma origem por eixo (EIXOS_PGE em estilos.js: PGE1, GPP, PGE3, PGE4),
  // cada uma com as placas da cor do eixo. Ponte/OAE e "OAE / OAC" = Oae.
  Object.keys(EIXOS_PGE).forEach(function(e) {
    var p = 'Pge' + e;
    PONTOS_PROGRAMA[EIXOS_PGE[e]] = { OaeProjeto: p + 'OaeProjeto', PonteProjeto: p + 'OaeProjeto', OaeObra: p + 'OaeObra', PonteObra: p + 'OaeObra', BueiroProjeto: p + 'BueiroProjeto', BueiroObra: p + 'BueiroObra' };
  });

  // Concluída (13/11/2026): etapa "Obra" (ou "Projeto + Obra") com status "Concluído" ganha a placa de concluída do programa.
  function obraPontoConcluida(dados) {
    var etapa = String((dados && dados.ETAPA) || '').toLowerCase();
    var status = String((dados && dados.STATUS) || '').toLowerCase();
    return etapa.indexOf('obra') >= 0 && status.indexOf('conclu') >= 0;
  }

  function estiloObraPonto(dados) {
    var estilo = estiloObraPontoBase(dados);
    var mapaPrograma = PONTOS_PROGRAMA[origemObraPonto(dados)];
    if (!mapaPrograma) return estilo;
    for (var chave in mapaPrograma) {
      if (OBRAS_PONTOS_INFO[chave] === estilo && OBRAS_PONTOS_INFO[mapaPrograma[chave]]) {
        var programa = mapaPrograma[chave];
        if (/(Obra|Projeto)$/.test(programa) && obraPontoConcluida(dados)) {
          var concluida = OBRAS_PONTOS_INFO[programa.replace(/(Obra|Projeto)$/, 'Concluido')];
          if (concluida) return concluida;
        }
        return OBRAS_PONTOS_INFO[programa];
      }
    }
    return estilo;
  }

  // Estudo Técnico Preliminar (ETP da DPJ, 13/11/2026), Indicação de Recurso (trechos estratégicos da DPL, 25/11/2026)
  // e Fase Preparatória (os mesmos trechos sem recurso, 26/11/2026) aparecem no mapa como planejamento.
  function ehEtapaPlanejamento(etapa) { return /planejamento|estudo t[eé]cnico|indica[cç][aã]o de recurso|fase preparat[oó]ria/.test(etapa); }
  // Publicado, Homologado e Termo Aditivo (trechos estratégicos da DPL, 26/11/2026) aparecem como Licitação.
  function ehEtapaLicitacao(etapa) { return /licita|publicado|homologado|termo aditivo/.test(etapa); }

  function estiloObraPontoBase(dados) {
    if (dados && dados.__TIPO_PONTO_AERO === 'AERO_OBRA') {
      if (origemObraPonto(dados) === 'DMA') return OBRAS_PONTOS_INFO.Manutencao;
      if (origemObraPonto(dados) === 'DPJ') return OBRAS_PONTOS_INFO.Projeto;
    }
    var etapa = String((dados && dados.ETAPA) || '').toLowerCase();
    var intervencao = valorIntervencaoDados(dados).toLowerCase();
    // Licitação usa o mesmo ícone de obra (por enquanto não há ícone próprio).
    if (ehEtapaLicitacao(etapa)) etapa = 'obra';
    // Bueiro = OAC; Ponte e Viaduto = OAE (13/11/2026, script 019): mesmas placas de antes.
    // "OAE / OAC" (Ponte/bueiro do GPP, 18/11/2026) fica com a placa de OAE.
    if (/bueiro|\boac\b/.test(intervencao) && !/\boae\b/.test(intervencao)) {
      if (etapa.indexOf('projeto') >= 0) return OBRAS_PONTOS_INFO.BueiroProjeto;
      if (etapa.indexOf('obra') >= 0) return OBRAS_PONTOS_INFO.BueiroObra;
    }
    if (/ponte|viaduto|\boae\b/.test(intervencao)) {
      if (etapa.indexOf('projeto') >= 0) return OBRAS_PONTOS_INFO.PonteProjeto;
      if (etapa.indexOf('obra') >= 0) return OBRAS_PONTOS_INFO.PonteObra;
    }
    if (tipoObraPonto(dados) === 'OAE') {
      if (ehEtapaPlanejamento(etapa)) return OBRAS_PONTOS_INFO.OaePlanejamento;
      if (etapa.indexOf('projeto') >= 0) return OBRAS_PONTOS_INFO.OaeProjeto;
      if (etapa.indexOf('obra') >= 0) return OBRAS_PONTOS_INFO.OaeObra;
    }
    if (ehEtapaPlanejamento(etapa)) return OBRAS_PONTOS_INFO.Planejamento;
    if (etapa.indexOf('projeto') >= 0) return OBRAS_PONTOS_INFO.Projeto;
    if (etapa.indexOf('obra') >= 0) return OBRAS_PONTOS_INFO.Obra;
    return OBRAS_PONTOS_INFO.Padrao;
  }

    function estiloDor(dados) {
      var servico = String((dados && dados.INTERVENCAO) || '').toLowerCase();
      var etapa = String((dados && dados.ETAPA) || '').toLowerCase();
      var cor = '#666666';
      var tipoLinha = 'NORMAL';

      // Terceira Faixa (27/11/2026): azul esverdeado escuro (também nos cadernos, js/obras/caderno.js)
      if (servico.indexOf('terceira faixa') >= 0) cor = '#0e5f6b';
      else if (servico.indexOf('pavimenta') >= 0) cor = '#dc0101';
      else if (servico.indexOf('duplica') >= 0) cor = '#001efe';
      else if (servico.indexOf('restaura') >= 0) cor = '#10a000';
      else if (servico.indexOf('revitaliza') >= 0) cor = '#7db0b4';
      else if (servico.indexOf('terraplenagem') >= 0) cor = '#91522d';
      else if (servico.indexOf('melhoria') >= 0) cor = '#ff9601';
      else if (servico === 'drenagem') cor = '#b398f3';
      else if (servico.indexOf('amplia') >= 0) cor = '#ff7bbd';
      else if (servico.indexOf('reforma') >= 0) cor = '#14b8a6';

      if (servico.indexOf('revitaliza') >= 0 && ehEtapaPlanejamento(etapa)) tipoLinha = 'COM LINHA BRANCA DOR';
      // Em licitação: mesma cor da intervenção, com tracejado branco (ainda não é obra em execução).
      if (ehEtapaLicitacao(etapa)) tipoLinha = 'COM LINHA BRANCA TRACEJADA';

      return {
        cor: cor,
        tipo_linha: tipoLinha,
        espessura: 7,
        legenda: ((dados && dados.INTERVENCAO) || 'Intervenção') + ' - ' + ((dados && dados.ETAPA) || 'Etapa')
      };
    }

  function estiloDma(dados) {
    return estiloDor(dados);
  }

  function estiloDpl(dados) {
    var estilo = estiloDor(dados);
    var etapa = String((dados && dados.ETAPA) || '').toLowerCase();
    if (ehEtapaPlanejamento(etapa)) estilo.tipo_linha = 'COM LINHA BRANCA TRACEJADA';
    // DPL (27/11/2026): todas na etapa Licitação; a legenda separa pelo status (Fase Preparatória, Publicado,
    // Homologado, Termo Aditivo): "Pavimentação - Publicado".
    var status = String((dados && dados.STATUS) || '').trim();
    if (status) estilo.legenda = ((dados && dados.INTERVENCAO) || 'Intervenção') + ' - ' + status;
    return estilo;
  }

  function estiloDpj(dados) {
    var estilo = estiloDpl(dados);
    var etapa = String((dados && dados.ETAPA) || '').toLowerCase();
    if (etapa.indexOf('projeto') >= 0) estilo.tipo_linha = 'COM LINHA BRANCA';
    return estilo;
  }

  // TARE: cor pela intervencao (mesma paleta da DOR), linha com tracejado branco.
  function estiloTare(dados) {
    var estilo = estiloDor(dados);
    var etapa = String((dados && dados.ETAPA) || '').trim();
    estilo.tipo_linha = 'COM LINHA BRANCA TRACEJADA';
    estilo.legenda = ((dados && dados.INTERVENCAO) || 'Interven\u00e7\u00e3o') + (etapa ? ' - ' + etapa : '');
    return estilo;
  }

  function estiloFundeinfra(dados) {
    var servico = String((dados && dados.INTERVENCAO) || '').toLowerCase();
    var etapa = String((dados && dados.ETAPA) || '').toLowerCase();
    var cor = '#666666';

    if (servico.indexOf('terceira faixa') >= 0) cor = '#0e5f6b';
    else if (servico.indexOf('pavimenta') >= 0) cor = '#dc0101';
    else if (servico.indexOf('duplica') >= 0) cor = '#001efe';
    else if (servico.indexOf('restaura') >= 0) cor = '#10a000';
    else if (servico.indexOf('melhoria') >= 0) cor = '#ff9601';

    return {
      cor: cor,
      tipo_linha: etapa.indexOf('projeto') >= 0 ? 'COM LINHA BRANCA' : 'NORMAL',
      espessura: 9,
      legenda: ((dados && dados.INTERVENCAO) || 'Intervenção') + ' - ' + ((dados && dados.ETAPA) || 'Etapa')
    };
  }

  function coordenadasLinhaPrincipal(geometry) {
    if (!geometry || !geometry.coordinates) return null;
    if (geometry.type === 'LineString') return geometry.coordinates;
    if (geometry.type === 'MultiLineString') {
      var maior = null;
      for (var i = 0; i < geometry.coordinates.length; i++) {
        var linha = geometry.coordinates[i];
        if (!maior || (linha && linha.length > maior.length)) maior = linha;
      }
      return maior;
    }
    return null;
  }

  function pontoMedioLinha(feature) {
    var coords = coordenadasLinhaPrincipal(feature && feature.geometry);
    if (!coords || coords.length < 2) return null;
    var midIndex = Math.floor(coords.length / 2);
    var midCoord = coords[midIndex];
    if (!midCoord || midCoord.length < 2) return null;
    return [midCoord[1], midCoord[0]];
  }

  function segmentoMedioLinha(feature) {
    var coords = coordenadasLinhaPrincipal(feature && feature.geometry);
    if (!coords || coords.length < 2) return null;
    var midIndex = Math.floor(coords.length / 2);
    var anterior = coords[Math.max(0, midIndex - 1)];
    var proximo = coords[Math.min(coords.length - 1, midIndex + 1)];
    if (!anterior || !proximo || anterior.length < 2 || proximo.length < 2) return null;
    return {
      a: [anterior[1], anterior[0]],
      b: [proximo[1], proximo[0]]
    };
  }

  function anguloSegmentoMedio(feature) {
    var segmento = segmentoMedioLinha(feature);
    if (!segmento) return 0;
    var pontoA = map.latLngToLayerPoint(segmento.a);
    var pontoB = map.latLngToLayerPoint(segmento.b);
    return Math.atan2(pontoB.y - pontoA.y, pontoB.x - pontoA.x) * 180 / Math.PI;
  }

  function siglaOrigemEtapa(dados, origem, link) {
    var linkTxt = String(link || '');
    var prefixo = linkTxt.split('_')[0];
    if (origem === 'DMA' || prefixo === 'DMA') return 'Ma';
    if (origem === 'DPL' || prefixo === 'DPL') return 'Pl';
    if (origem === 'DPJ' || prefixo === 'DPJ') return 'Pj';
    if (origem === 'TARE' || prefixo === 'TARE') return 'Ta';
    if (prefixo && prefixo.length <= 3) {
      return prefixo.charAt(0).toUpperCase() + prefixo.slice(1).toLowerCase();
    }

    if (origem === 'DOR') return 'Do';

    var etapa = String((dados && dados.ETAPA) || '').toLowerCase();
    if (etapa.indexOf('projeto') >= 0) return 'Fp';
    return 'Fo';
  }

  function criarRotuloObra(latlng, dados, origem, link, cor, angulo) {
    var sigla = siglaOrigemEtapa(dados, origem, link);
    var identificador = '';
    if (origem === 'FUNDEINFRA') {
      identificador = dados && dados.PROPOSTA !== null && dados.PROPOSTA !== undefined ? String(dados.PROPOSTA) : '';
    } else {
      identificador = dados && dados.ITEM !== null && dados.ITEM !== undefined ? String(dados.ITEM) : '';
    }
    var titulo = origem + ' - ' + ((dados && dados.INTERVENCAO) || 'Intervencao') + ' - ' + ((dados && dados.ETAPA) || 'Etapa');
    var anguloOffset = isFinite(angulo) ? angulo + 90 : 0;

    return L.marker(latlng, {
      pane: 'rotulosServicosPane',
      interactive: false,
      anguloLinhaObra: isFinite(angulo) ? angulo : 0,
      anguloOffsetObra: anguloOffset,
      icon: L.divIcon({
        className: 'obra-label-icon',
        html:
          '<div class="obra-label-chamada" style="background:' + cor + ';"></div>' +
          '<div class="obra-label-offset">' +
          '<div class="obra-label" title="' + escapeHtml(titulo) + '">' +
            '<div class="obra-label-top">' + escapeHtml(sigla) + '</div>' +
            '<div class="obra-label-bottom" style="background:' + cor + ';">' + escapeHtml(identificador) + '</div>' +
          '</div>' +
          '</div>',
        iconSize: [42, 46],
        iconAnchor: [21, 23]
      })
    });
  }

  function adicionarRotuloObra(grupo, feature, dados, origem, link, cor) {
    var latlng = pontoMedioLinha(feature);
    if (!latlng) return;
    grupo.addLayer(criarRotuloObra(latlng, dados, origem, link, cor, anguloSegmentoMedio(feature)));
  }

  function retangulosOcupadosRotulosBase() {
    var ocupados = [];

    if (localidadesLayer && localidadeFiltroAtivo) {
      localidadesLayer.eachLayer(function(layer) {
        var el = layer.getElement && layer.getElement();
        if (!el || el.style.display === 'none') return;

        var p = map.latLngToContainerPoint(layer.getLatLng());
        if (layer.options && layer.options.icon && layer.options.icon.options.className === 'localidade-label') {
          ocupados.push({
            left: p.x - 66,
            right: p.x + 66,
            top: p.y - 22,
            bottom: p.y + 10,
            tipo: 'base'
          });
        } else if (layer instanceof L.CircleMarker) {
          ocupados.push({
            left: p.x - 8,
            right: p.x + 8,
            top: p.y - 8,
            bottom: p.y + 8,
            tipo: 'base'
          });
        }
      });
    }

    function adicionarEscudos(layerGroup) {
      if (!layerGroup) return;
      layerGroup.eachLayer(function(layer) {
        var el = layer.getElement && layer.getElement();
        if (!el || el.style.display === 'none') return;

        var p = map.latLngToContainerPoint(layer.getLatLng());
        var metade = layer.options && layer.options.tipoRotulo === 'federal' ? 24 : 20;
        ocupados.push({
          left: p.x - metade,
          right: p.x + metade,
          top: p.y - metade,
          bottom: p.y + metade,
          tipo: 'base'
        });
      });
    }

    adicionarEscudos(sreBaseLabelLayer);
    adicionarEscudos(snvLabelLayer);

    return ocupados;
  }

  function retangulosSobrepostos(a, b) {
    return !(a.right < b.left || a.left > b.right ||
             a.bottom < b.top || a.top > b.bottom);
  }

  function pontoDentroRetangulo(p, r) {
    return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
  }

  function orientacaoSegmento(a, b, c) {
    return (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);
  }

  function segmentosCruzam(a, b, c, d) {
    var o1 = orientacaoSegmento(a, b, c);
    var o2 = orientacaoSegmento(a, b, d);
    var o3 = orientacaoSegmento(c, d, a);
    var o4 = orientacaoSegmento(c, d, b);
    return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) &&
      ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
  }

  function segmentoCruzaRetangulo(a, b, r, margem) {
    var rect = {
      left: r.left - margem,
      right: r.right + margem,
      top: r.top - margem,
      bottom: r.bottom + margem
    };

    if (pontoDentroRetangulo(a, rect) || pontoDentroRetangulo(b, rect)) return true;

    var tl = { x: rect.left, y: rect.top };
    var tr = { x: rect.right, y: rect.top };
    var br = { x: rect.right, y: rect.bottom };
    var bl = { x: rect.left, y: rect.bottom };
    return segmentosCruzam(a, b, tl, tr) ||
      segmentosCruzam(a, b, tr, br) ||
      segmentosCruzam(a, b, br, bl) ||
      segmentosCruzam(a, b, bl, tl);
  }

  function atualizarVisibilidadeRotulosObras() {
    if (!obrasLabelLayer) return;
    var mostrar = document.body.classList.contains('modo-impressao') &&
      rotulosObrasPrintAtivos;
    var ocupados = retangulosOcupadosRotulosBase();

    obrasLabelLayer.eachLayer(function(layer) {
      var el = layer.getElement && layer.getElement();
      if (!el) return;

      el.style.display = mostrar ? 'block' : 'none';
      if (!mostrar) return;

      var offsetEl = el.querySelector('.obra-label-offset');
      var chamadaEl = el.querySelector('.obra-label-chamada');
      if (!offsetEl) return;

      var base = map.latLngToContainerPoint(layer.getLatLng());
      var anguloLinha = layer.options.anguloLinhaObra || 0;
      var anguloPerp = layer.options.anguloOffsetObra || 90;
      var radPerp = anguloPerp * Math.PI / 180;
      var radLinha = anguloLinha * Math.PI / 180;
      var largura = 50;
      var altura = 54;
      var raioRotulo = 21;
      var folga = 5;
      var distanciaInicial = 24;
      var distancias = [distanciaInicial, 29, 34, 40, 47, 55, 64, 74, 86, 100, 116];
      var deslocamentos = [0, 14, -14, 28, -28, 42, -42, 56, -56, 72, -72, 90, -90];
      var angulosRadiais = [90, -90, 67, -67, 112, -112, 45, -45, 135, -135];
      var melhor = null;

      function avaliarCandidato(cx, cy, prioridade, distancia, deslocamento) {
        var rect = {
          left: cx - largura / 2 - folga,
          right: cx + largura / 2 + folga,
          top: cy - altura / 2 - folga,
          bottom: cy + altura / 2 + folga
        };
        var centro = { x: cx, y: cy };
        var pontuacao = prioridade + distancia * 1.8 + Math.abs(deslocamento) * 0.7;
        var temSobreposicao = false;

        for (var oi = 0; oi < ocupados.length; oi++) {
          var area = ocupados[oi];
          if (retangulosSobrepostos(rect, area)) {
            temSobreposicao = true;
            pontuacao += area.tipo === 'base' ? 50000 : 120000;
          }
          if (segmentoCruzaRetangulo(base, centro, area, area.tipo === 'base' ? 5 : 2)) {
            pontuacao += area.tipo === 'base' ? 8000 : 4500;
          }
        }

        if (temSobreposicao) pontuacao += 20000;

        if (!melhor || pontuacao < melhor.pontuacao) {
          melhor = {
            pontuacao: pontuacao,
            rect: rect,
            dx: cx - base.x,
            dy: cy - base.y
          };
        }
      }

      for (var di = 0; di < distancias.length; di++) {
        for (var li = 0; li < deslocamentos.length; li++) {
          for (var ladoTentativa = 0; ladoTentativa < 2; ladoTentativa++) {
            var lado = ladoTentativa === 0 ? 1 : -1;
            var distanciaPerp = distancias[di];
            var deslocamentoLinha = deslocamentos[li];
            avaliarCandidato(
              base.x + Math.cos(radPerp) * distanciaPerp * lado + Math.cos(radLinha) * deslocamentoLinha,
              base.y + Math.sin(radPerp) * distanciaPerp * lado + Math.sin(radLinha) * deslocamentoLinha,
              ladoTentativa * 8,
              distanciaPerp,
              deslocamentoLinha
            );
          }
        }
      }

      for (var ai = 0; ai < angulosRadiais.length; ai++) {
        var rad = (anguloLinha + angulosRadiais[ai]) * Math.PI / 180;
        for (var ri = 0; ri < 6; ri++) {
          avaliarCandidato(
            base.x + Math.cos(rad) * distancias[ri],
            base.y + Math.sin(rad) * distancias[ri],
            18 + Math.abs(90 - Math.abs(angulosRadiais[ai])) * 0.25,
            distancias[ri],
            0
          );
        }
      }

      var escolhido = melhor || {
        rect: {
          left: base.x - largura / 2,
          right: base.x + largura / 2,
          top: base.y - altura / 2,
          bottom: base.y + altura / 2
        },
        dx: Math.cos(radPerp) * distanciaInicial,
        dy: Math.sin(radPerp) * distanciaInicial
      };

      offsetEl.style.transform =
        'translate(' + escolhido.dx.toFixed(1) + 'px, ' + escolhido.dy.toFixed(1) + 'px)';
      if (chamadaEl) {
        var comprimentoCentro = Math.sqrt(escolhido.dx * escolhido.dx + escolhido.dy * escolhido.dy);
        var comprimentoLinha = Math.max(0, comprimentoCentro - raioRotulo);
        var anguloChamada = Math.atan2(escolhido.dy, escolhido.dx) * 180 / Math.PI;
        chamadaEl.style.display = comprimentoLinha > 6 ? 'block' : 'none';
        chamadaEl.style.width = comprimentoLinha.toFixed(1) + 'px';
        chamadaEl.style.transform = 'rotate(' + anguloChamada.toFixed(2) + 'deg)';
      }
      ocupados.push(escolhido.rect);
    });
  }

  function valorExibicao(valor) {
    if (valor === null || valor === undefined) return '';
    if (typeof valor === 'string') return valor.trim();
    return valor;
  }

  function campoPreenchido(valor) {
    return valorExibicao(valor) !== '';
  }

  function htmlCampoPopup(rotulo, valor, sufixo) {
    var exibicao = valorExibicao(valor);
    if (exibicao === '') return '';
    return '<b>' + escapeHtml(rotulo) + ':</b> ' + escapeHtml(exibicao) + (sufixo || '') + '<br>';
  }

  // ---------- Popup das obras (cartao no padrao do popup da Jurisdicao) ----------
  // Linha superior (origem, codigo, proposta), intervencao como titulo, descricao, selo de etapa/status
  // e so os campos preenchidos numa grade rotulo/valor.
  var CORES_ETAPA_POPUP = {
    'Estudo Técnico Preliminar': '#c98a0c', 'Planejamento': '#c98a0c', 'Indicação de Recurso': '#b45309', 'Fase Preparatória': '#0284c7', 'Projeto': '#2b7bd6', 'Licitação': '#ea580c',
    'Publicado': '#f97316', 'Homologado': '#ca8a04', 'Termo Aditivo': '#4d7c0f',   /* etapas da DPL (anotações de 26/11/2026) */ 'Obra': '#1e9538', 'Manutenção': '#7c3aed', 'Integrada': '#0891b2',
    'Projeto + Obra': '#0f766e'
  };
  var CAMPOS_CARTAO_OBRA = [
    { chave: 'FASE', rotulo: 'Fase' },
    // Base Geral do PGE (GME, GMK, PGE; 18/11/2026)
    { chave: 'ETAPA_FASE', rotulo: 'Observação da fase' },
    { chave: 'OBRAS_VINCULADAS', rotulo: 'Obras vinculadas' },
    { chave: 'CODIGO_PGE', rotulo: 'Código PGE' },
    { chave: 'ESTRUTURA', rotulo: 'Estrutura prevista' },
    { chave: 'PONTO', rotulo: 'Nº do ponto' },
    { chave: 'CURSO_DAGUA', rotulo: "Curso d'água" },
    { chave: 'EXTENSAO_M', rotulo: 'Extensão', sufixo: ' m' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'PROCESSO_SEI_CONTRATACAO', rotulo: 'Processo de contratação' },
    { chave: 'CONTRATO', rotulo: 'Contrato' },
    { chave: 'EMPRESA', rotulo: 'Empresa' },
    { chave: 'MODALIDADE', rotulo: 'Modalidade' },
    { chave: 'FONTE', rotulo: 'Fonte' },
    // Valor aprovado e do contrato: não aparecem no popup (pedido do usuário, 13/11/2026); só na ficha e nos cadernos.
    { chave: 'CONCLUSAO', rotulo: 'Previsão de conclusão' },
    { chave: 'RODOVIA', rotulo: 'Rodovia' },
    { chave: 'MUNICIPIO', rotulo: 'Município' },
    { chave: 'LOCALIDADE', rotulo: 'Localidade' },
    { chave: 'LOCALIZACAO', rotulo: 'Localização' },
    { chave: 'LOTE', rotulo: 'Lote' },
    { chave: 'AREA_CONTRATADA_M2', rotulo: 'Área contratada', sufixo: ' m²' },
    { chave: 'AREA_EXECUTADA_M2', rotulo: 'Área executada', sufixo: ' m²' },
    { chave: 'HORAS_PAGAS', rotulo: 'Horas pagas' },
    { chave: 'ATUALIZACAO', rotulo: 'Atualizado em' }
  ];
  var MESES_POPUP = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function valorCartaoObra(dados, campo) {
    var v = valorExibicao(dados && dados[campo.chave]);
    if (v === '') return '';
    if (campo.chave === 'ATUALIZACAO' && /^\d{4}-\d{2}/.test(String(v))) {
      return MESES_POPUP[Number(String(v).slice(5, 7)) - 1] + '/' + String(v).slice(0, 4);
    }
    if (campo.moeda && isFinite(Number(v))) return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    if (typeof v === 'number') v = v.toLocaleString('pt-BR');
    return String(v) + (campo.sufixo || '');
  }

  // opcoes.ocultar: chaves que o cabecalho do popup ja mostra (ex.: RODOVIA no trecho da malha).
  function cartaoObraPopup(dados, opcoes) {
    if (!dados) return '';
    opcoes = opcoes || {};
    var ocultar = opcoes.ocultar || [];
    var origem = origemNormalizadaObraPonto(dados);
    var sup = '<span class="po-origem">' + escapeHtml(origem) + '</span>' +
      (dados.IDCOD ? '<span>' + escapeHtml(dados.IDCOD) + '</span>' : '') +
      (valorExibicao(dados.PROPOSTA) !== '' ? '<span>Proposta ' + escapeHtml(dados.PROPOSTA) + '</span>' : '');
    var intervencao = valorExibicao(dados.INTERVENCAO);
    var descricao = valorExibicao(dados.DESCRICAO);
    var titulo = intervencao || descricao;
    var etapa = valorExibicao(dados.ETAPA), status = valorExibicao(dados.STATUS);
    var selo = etapa || status
      ? '<div class="po-situacao">' + (etapa ? '<span class="po-etapa" style="--c:' + (CORES_ETAPA_POPUP[etapa] || '#64748b') + '">' + escapeHtml(etapa) + '</span>' : '') +
        (status ? '<span class="po-status">' + escapeHtml(status) + '</span>' : '') + '</div>'
      : '';
    var campos = CAMPOS_CARTAO_OBRA.filter(function(c) { return ocultar.indexOf(c.chave) === -1; }).map(function(c) {
      var v = valorCartaoObra(dados, c);
      return v === '' ? '' : '<dt>' + escapeHtml(c.rotulo) + '</dt><dd>' + escapeHtml(v) + '</dd>';
    }).join('');
    return '<div class="popup-obra">' +
      '<div class="po-sup">' + sup + '</div>' +
      (titulo ? '<div class="po-titulo">' + escapeHtml(titulo) + '</div>' : '') +
      (descricao && descricao !== titulo ? '<div class="po-desc">' + escapeHtml(descricao) + '</div>' : '') +
      selo +
      (campos ? '<dl class="po-campos">' + campos + '</dl>' : '') +
      botaoAbrirObraPopup(origem, dados.IDCOD, dados) +
      '</div>';
  }

  // Atalho do cartao para a ficha da obra na tabela (como o "Abrir detalhes" da Jurisdicao). So para obras do
  // banco (codigo OB..) de origens que o usuario pode ver; o clique e tratado em abrirObraDoPopup.
  // Obra dos filtros FUNDEINFRA/TARE (DOR/DPJ por fonte do recurso) e pessoa sem a origem dela: abre na tabela do filtro.
  function botaoAbrirObraPopup(origem, codigo, dados) {
    if (!origem || !/^OB\d/.test(String(codigo || ''))) return '';
    if (!window.Acesso || !Acesso.podeVer) return '';
    if (!Acesso.podeVer(origem)) {
      var filtro = dados && dados.FONTE_FUNDEINFRA && Acesso.podeVer('FUNDEINFRA') ? 'FUNDEINFRA'
        : dados && dados.FONTE_TARE && Acesso.podeVer('TARE') ? 'TARE' : '';
      if (!filtro) return '';
      origem = filtro;
    }
    return '<button type="button" class="po-abrir" data-obra-origem="' + escapeHtml(origem) + '" data-obra-codigo="' + escapeHtml(codigo) + '">Abrir na tabela</button>';
  }

  document.addEventListener('click', function(e) {
    var b = e.target.closest && e.target.closest('[data-obra-codigo]');
    if (!b) return;
    var origem = b.dataset.obraOrigem, codigo = b.dataset.obraCodigo;
    if (window.ObrasPainel && ObrasPainel.abrirObra) { map.closePopup(); ObrasPainel.abrirObra(origem, codigo); return; }
    // Mapa sem tabela (geral, rodoviario): abre o mapa da origem em outra aba, ja com a ficha da obra.
    window.open('mapa.html?origem=' + encodeURIComponent(origem) + '&tabela=dividida&obra=' + encodeURIComponent(codigo), '_blank');
  });

  // Cabecalho do elemento clicado (trecho da malha, aerodromo, municipio) acima dos cartoes.
  function cabecalhoPopup(sup, titulo, linha) {
    return '<div class="popup-cabecalho">' +
      (sup ? '<div class="pc-sup">' + escapeHtml(sup) + '</div>' : '') +
      '<div class="pc-titulo">' + escapeHtml(titulo || '') + '</div>' +
      (linha ? '<div class="pc-linha">' + escapeHtml(linha) + '</div>' : '') +
      '</div>';
  }

  function contagemObrasPopup(n, onde) {
    return n > 1 ? '<div class="po-contagem">' + n + ' obras ' + onde + '</div>' : '';
  }

  function htmlCamposPopup(dados, campos) {
    var html = '';
    for (var i = 0; i < campos.length; i++) {
      html += htmlCampoPopup(campos[i].rotulo, dados && dados[campos[i].chave]);
    }
    return html.replace(/<br>$/, '');
  }

  function camposVisiveisTabela(registros, campos) {
    var visiveis = [];
    for (var c = 0; c < campos.length; c++) {
      var campo = campos[c];
      for (var i = 0; i < registros.length; i++) {
        if (campoPreenchido(registros[i] && registros[i][campo.chave])) {
          visiveis.push(campo);
          break;
        }
      }
    }
    return visiveis;
  }

  function tabelaRegistrosHtml(titulo, registros, campos) {
    if (!registros || !registros.length) return '';
    var camposVisiveis = camposVisiveisTabela(registros, campos);
    if (!camposVisiveis.length) return '';

    var html = '<div class="bloco-servico">' +
      '<div class="titulo-servico">' + escapeHtml(titulo) + '</div>' +
      '<table class="tabela-servico"><tr>';

    for (var c = 0; c < camposVisiveis.length; c++) {
      html += '<th>' + escapeHtml(camposVisiveis[c].rotulo) + '</th>';
    }

    html += '</tr>';
    for (var i = 0; i < registros.length; i++) {
      var classeLinha = registros[i] && registros[i].__SELECIONADO_GRUPO ? ' class="linha-selecionada-grupo"' : '';
      html += '<tr' + classeLinha + '>';
      for (var d = 0; d < camposVisiveis.length; d++) {
        html += '<td>' + escapeHtml(valorExibicao(registros[i][camposVisiveis[d].chave])) + '</td>';
      }
      html += '</tr>';
    }

    return html + '</table></div>';
  }

  var CAMPOS_LINHA_FUNDEINFRA = [
    { chave: 'IDCOD', rotulo: 'Código' },
    { chave: 'PROPOSTA', rotulo: 'Proposta' },
    { chave: 'INTERVENCAO', rotulo: 'Intervenção' },
    { chave: 'ETAPA', rotulo: 'Etapa' },
    { chave: 'STATUS', rotulo: 'Status' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'CONCLUSAO', rotulo: 'Previsão de conclusão' },
    { chave: 'MODALIDADE', rotulo: 'Modalidade' },
    { chave: 'EMPRESA', rotulo: 'Empresa' },
    { chave: 'CONTRATO', rotulo: 'Contrato' },
    { chave: 'PROCESSO_SEI_CONTRATACAO', rotulo: 'Processo de contratação' }
  ];

  var CAMPOS_LINHA_FUNDEINFRA_TABELA = CAMPOS_LINHA_FUNDEINFRA.concat([
    { chave: 'DESCRICAO', rotulo: 'Trecho' },
    { chave: 'ATUALIZACAO', rotulo: 'Atualização' }
  ]);

  var CAMPOS_LINHA_UNIDADE = [
    { chave: 'IDCOD', rotulo: 'Código' },
    { chave: 'INTERVENCAO', rotulo: 'Intervenção' },
    { chave: 'ETAPA', rotulo: 'Etapa' },
    { chave: 'STATUS', rotulo: 'Status' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'CONCLUSAO', rotulo: 'Previsão de conclusão' }
  ];

  var CAMPOS_LINHA_UNIDADE_TABELA = CAMPOS_LINHA_UNIDADE.concat([
    { chave: 'DESCRICAO', rotulo: 'Trecho' },
    { chave: 'ATUALIZACAO', rotulo: 'Atualização' }
  ]);

  var CAMPOS_LISTA_LINHAS_FILTRADAS = [
    { chave: '__ORIGEM_LISTA', rotulo: 'Origem' },
    { chave: 'IDCOD', rotulo: 'Código' },
    { chave: 'PROPOSTA', rotulo: 'Proposta' },
    { chave: 'INTERVENCAO', rotulo: 'Interven\u00e7\u00e3o' },
    { chave: 'ETAPA', rotulo: 'Etapa' },
    { chave: 'STATUS', rotulo: 'Status' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'DESCRICAO', rotulo: 'Descri\u00e7\u00e3o' },
    { chave: 'ATUALIZACAO', rotulo: 'Atualiza\u00e7\u00e3o' }
  ];

  var CAMPOS_LISTA_PONTOS_FILTRADOS = [
    { chave: '__ORIGEM_LISTA', rotulo: 'Origem' },
    { chave: 'IDCOD', rotulo: 'Código' },
    { chave: 'PROPOSTA', rotulo: 'Proposta' },
    { chave: 'LOCALIDADE', rotulo: 'Localidade' },
    { chave: 'INTERVENCAO', rotulo: 'Interven\u00e7\u00e3o' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'CONTRATO', rotulo: 'Contrato' },
    { chave: 'RODOVIA', rotulo: 'Rodovia' },
    { chave: 'ETAPA', rotulo: 'Etapa' },
    { chave: 'STATUS', rotulo: 'Status' },
    { chave: 'DESCRICAO', rotulo: 'Descri\u00e7\u00e3o' },
    { chave: 'ATUALIZACAO', rotulo: 'Atualiza\u00e7\u00e3o' }
  ];

  function htmlAcoesTabelaCompleta(tipo) {
    return '<div class="painel-tabela-acoes">' +
      '<button type="button" class="btn-tabela-acao" data-lista-filtrada="' + tipo + '">Mostrar todos registros</button>' +
      '</div>';
  }

  function limparDestaqueTabelaCompleta() {
    if (destaqueTabelaCompletaTimerId) {
      clearInterval(destaqueTabelaCompletaTimerId);
      destaqueTabelaCompletaTimerId = null;
    }
    if (destaqueTabelaCompletaLayer) {
      map.removeLayer(destaqueTabelaCompletaLayer);
      destaqueTabelaCompletaLayer = null;
    }
  }

  function limparDestaqueClique() {
    if (destaqueCliqueTimerId) {
      clearInterval(destaqueCliqueTimerId);
      destaqueCliqueTimerId = null;
    }
    if (destaqueCliqueLayer) {
      map.removeLayer(destaqueCliqueLayer);
      destaqueCliqueLayer = null;
    }
  }

  // Piscada de destaque sobre a linha/ponto clicado no mapa, para indicar
  // visualmente qual elemento originou as informações exibidas no painel.
  // Usa um pane próprio (acima do popupPane do Leaflet) para não ficar
  // escondida atrás do popup que abre no mesmo clique.
  function piscarFeatureClicada(feature) {
    limparDestaqueClique();
    if (!feature || !feature.geometry) return;
    destaqueCliqueLayer = L.geoJSON(feature, {
      pane: 'destaqueCliquePane',
      interactive: false,
      pointToLayer: function(f, latlng) {
        return L.circleMarker(latlng, { radius: 16, color: '#facc15', weight: 5, fillColor: '#fef9c3', fillOpacity: 0.55 });
      },
      style: function() {
        return { color: '#facc15', weight: 11, opacity: 0.9, lineCap: 'round', lineJoin: 'round' };
      }
    }).addTo(map);

    var visivel = true;
    var repeticoes = 0;
    destaqueCliqueTimerId = setInterval(function() {
      visivel = !visivel;
      var estilo = { opacity: visivel ? 0.9 : 0, fillOpacity: visivel ? 0.55 : 0 };
      destaqueCliqueLayer.eachLayer(function(l) {
        if (l.setStyle) l.setStyle(estilo);
      });
      repeticoes++;
      if (repeticoes >= 4) limparDestaqueClique();
    }, 180);
  }

  function registrarZoomTabelaCompleta(features, tipo) {
    var id = registrosZoomTabelaCompleta.length;
    registrosZoomTabelaCompleta.push({ features: features, tipo: tipo });
    return id;
  }

  // 'features' pode ser uma única feature ou um array de features (quando o
  // mesmo registro/obra abrange vários trechos/segmentos, ex.: várias SREs).
  function prepararRegistroListaCompleta(dados, origem, features, tipo) {
    var registro = Object.assign({}, dados || {});
    registro.__ORIGEM_LISTA = origem || '';
    registro.__ZOOM_ID = registrarZoomTabelaCompleta(Array.isArray(features) ? features : [features], tipo);
    return registro;
  }

  function rotuloCampoListaCompleta(chave) {
    if (chave === '__ORIGEM_LISTA') return 'Origem';
    return String(chave).replace(/_/g, ' ');
  }

  function camposTodosPreenchidosTabelaCompleta(registros) {
    var ordem = [];
    var vistos = {};
    function adicionar(chave) {
      if (!chave || chave === '__ZOOM_ID' || chave === '__SELECIONADO_GRUPO' || vistos[chave]) return;
      vistos[chave] = true;
      ordem.push(chave);
    }
    adicionar('__ORIGEM_LISTA');
    for (var i = 0; i < registros.length; i++) {
      var chaves = Object.keys(registros[i] || {});
      for (var c = 0; c < chaves.length; c++) adicionar(chaves[c]);
    }
    var campos = [];
    for (var o = 0; o < ordem.length; o++) {
      var chave = ordem[o];
      for (var r = 0; r < registros.length; r++) {
        if (campoPreenchido(registros[r][chave])) {
          campos.push({ chave: chave, rotulo: rotuloCampoListaCompleta(chave) });
          break;
        }
      }
    }
    return campos;
  }

  function tabelaRegistrosComZoomHtml(titulo, registros, campos) {
    if (!registros || !registros.length) return '';
    var camposVisiveis = camposTodosPreenchidosTabelaCompleta(registros);
    var html = '<div class="bloco-servico bloco-lista-filtrada">' +
      '<div class="titulo-servico">' + escapeHtml(titulo) + '</div>' +
      '<div class="busca-lista-filtrada-wrap"><input id="buscaListaFiltrada" class="busca-lista-filtrada" type="search" placeholder="Pesquisar nesta tabela" autocomplete="off" /></div>' +
      '<table class="tabela-servico tabela-lista-filtrada"><tr><th>Zoom</th>';
    for (var c = 0; c < camposVisiveis.length; c++) html += '<th>' + escapeHtml(camposVisiveis[c].rotulo) + '</th>';
    html += '</tr>';
    for (var i = 0; i < registros.length; i++) {
      html += '<tr data-linha-zoom="' + registros[i].__ZOOM_ID + '"><td><button type="button" class="btn-zoom-registro" data-zoom-registro="' + registros[i].__ZOOM_ID + '">Zoom</button></td>';
      for (var d = 0; d < camposVisiveis.length; d++) html += '<td>' + escapeHtml(valorExibicao(registros[i][camposVisiveis[d].chave])) + '</td>';
      html += '</tr>';
    }
    return html + '</table></div>';
  }

  function featureAtendeFiltrosLinhaLista(feature, rodoviaSelecionada, sreSelecionado) {
    if (!featureAtendeRegioes(feature)) return false;
    if (rodoviaSelecionada && nomeRodoviaFeature(feature) !== rodoviaSelecionada) return false;
    if (sreSelecionado && nomeSREFeature(feature) !== sreSelecionado) return false;
    return true;
  }

  function coletarLinhasFiltradasParaTabela() {
    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var sreSelecionado = document.getElementById('sreSelect').value;
    var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
    var linksFundIncluidos = {};
    if (!sreData || !sreData.features) return [];

    // O mesmo registro (IDCOD) pode estar vinculado a vários trechos/SREs.
    // Agrupamos por IDCOD para exibir uma única linha na tabela, mas
    // guardamos todas as features associadas para o Zoom abranger o
    // trecho inteiro (todas as SREs), não só o primeiro segmento.
    var gruposPorChave = {};
    var ordemChaves = [];
    function addAoGrupo(feature, origem, lista) {
      for (var i = 0; i < lista.length; i++) {
        var dados = lista[i];
        var idcod = dados && dados.IDCOD;
        var chave = origem + '|' + (idcod != null && idcod !== '' ? String(idcod) : ('__sem_idcod_' + ordemChaves.length));
        if (!gruposPorChave[chave]) {
          gruposPorChave[chave] = { dados: dados, origem: origem, features: [] };
          ordemChaves.push(chave);
        }
        gruposPorChave[chave].features.push(feature);
      }
    }
    if (servicosAtivos.FUNDEINFRA) {
      for (var f = 0; f < sreData.features.length; f++) {
        var featureFund = sreData.features[f];
        var linkFund = valorSeguro(featureFund, 'LINK_FUND');
        if (!linkFund) continue;
        if (!featureAtendeFiltrosLinhaLista(featureFund, rodoviaSelecionada, sreSelecionado)) continue;
        var dadosFund = dadosFundeinfraDaFeatureFiltrado(featureFund, propostaSelecionada);
        if (!dadosFund) continue;
        addAoGrupo(featureFund, 'FUNDEINFRA', [dadosFund]);
        linksFundIncluidos[String(linkFund)] = true;
      }
    }
    var configs = [
      { origem: 'DOR', campo: 'LINK_DOR', fn: dadosDorDaFeatureFiltrados },
      { origem: 'DMA', campo: 'LINK_DMA', fn: dadosDmaDaFeatureFiltrados },
      { origem: 'DPL', campo: 'LINK_DPL', fn: dadosDplDaFeatureFiltrados },
      { origem: 'DPJ', campo: 'LINK_DPJ', fn: dadosDpjDaFeatureFiltrados },
      { origem: 'TARE', campo: 'LINK_TARE', fn: dadosTareDaFeatureFiltrados }
    ];
    for (var c = 0; c < configs.length; c++) {
      var cfg = configs[c];
      if (!servicosAtivos[cfg.origem]) continue;
      for (var i = 0; i < sreData.features.length; i++) {
        var feature = sreData.features[i];
        if (!valorSeguro(feature, cfg.campo)) continue;
        if (servicosAtivos.FUNDEINFRA && valorSeguro(feature, 'LINK_FUND') && linksFundIncluidos[String(valorSeguro(feature, 'LINK_FUND'))]) continue;
        if (cfg.origem !== 'TARE' && obraEntraComoTare(feature, valorSeguro(feature, cfg.campo))) continue;
        if (!featureAtendeFiltrosLinhaLista(feature, rodoviaSelecionada, sreSelecionado)) continue;
        addAoGrupo(feature, cfg.origem, cfg.fn(feature, servicoFiltroAtivo, ''));
      }
    }

    var registros = [];
    for (var g = 0; g < ordemChaves.length; g++) {
      var grupo = gruposPorChave[ordemChaves[g]];
      registros.push(prepararRegistroListaCompleta(grupo.dados, grupo.origem, grupo.features, 'linha'));
    }
    return registros;
  }

  function coletarPontosFiltradosParaTabela() {
    var registros = [];
    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var sreSelecionado = document.getElementById('sreSelect').value;
    var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
    var featuresMunicipios = municipiosFiltrados();
    if (!obrasPontosData || !obrasPontosData.features || !algumaOrigemObraPontoAtiva()) return registros;
    for (var i = 0; i < obrasPontosData.features.length; i++) {
      var feature = obrasPontosData.features[i];
      if (rodoviaSelecionada && nomeRodoviaFeature(feature) !== rodoviaSelecionada) continue;
      if (sreSelecionado && nomeSREFeature(feature) !== sreSelecionado) continue;
      var coords = feature.geometry && feature.geometry.coordinates;
      if (!coords || coords.length < 2) continue;
      if (!pontoDentroSelecaoMunicipios(coords[0], coords[1], featuresMunicipios)) continue;
      var dadosFiltrados = dadosObrasPontosFiltrados(feature, propostaSelecionada);
      for (var d = 0; d < dadosFiltrados.length; d++) registros.push(prepararRegistroListaCompleta(dadosFiltrados[d], origemObraPonto(dadosFiltrados[d]), feature, 'ponto'));
    }
    return registros;
  }

  function coletarMunicipaisFiltradosParaTabela() {
    var registros = [];
    var featuresMunicipios = municipiosFiltrados();
    Object.keys(ORIGENS_MUNICIPAIS).forEach(function(origem) {
      var features = municipiosComOrigem(origem, featuresMunicipios);
      for (var i = 0; i < features.length; i++) {
        var dados = dadosMunicipaisFiltrados(features[i], origem);
        for (var d = 0; d < dados.length; d++) registros.push(prepararRegistroListaCompleta(dados[d], origem, features[i], 'municipal'));
      }
    });
    return registros;
  }

  function renderizarListaCompletaFiltrada(tipo) {
    var painel = document.getElementById('painelTabelaConteudo');
    htmlPainelAntesListaCompleta = painel ? painel.innerHTML : '';
    limparDestaqueTabelaCompleta();
    registrosZoomTabelaCompleta = [];
    var registros = [];
    var campos = [];
    var titulo = 'Registros filtrados';
    if (tipo === 'municipal') {
      registros = coletarMunicipaisFiltradosParaTabela();
      campos = CAMPOS_ORIGEM_MUNICIPAL;
      titulo = 'Registros municipais filtrados (' + registros.length + ')';
    } else if (tipo === 'ponto') {
      registros = coletarPontosFiltradosParaTabela();
      campos = CAMPOS_LISTA_PONTOS_FILTRADOS;
      titulo = 'Obras pontuais filtradas (' + registros.length + ')';
    } else {
      registros = coletarLinhasFiltradasParaTabela();
      campos = CAMPOS_LISTA_LINHAS_FILTRADAS;
      titulo = 'Obras lineares filtradas (' + registros.length + ')';
    }
    var html = '<div class="painel-tabela-acoes">' +
      '<button type="button" class="btn-tabela-acao" data-voltar-lista-filtrada="1">Voltar</button>' +
      '<span class="painel-tabela-info">Filtros atuais confirmados.</span>' +
      '</div>';
    html += registros.length ? tabelaRegistrosComZoomHtml(titulo, registros, campos) : '<em>Nenhum registro encontrado com os filtros atuais.</em>';
    document.getElementById('painelTabelaConteudo').innerHTML = html;
  }

  function zoomParaRegistroTabelaCompleta(id) {
    var item = registrosZoomTabelaCompleta[Number(id)];
    if (!item || !item.features || !item.features.length) return;
    limparDestaqueTabelaCompleta();
    // Destaque apenas temporário (pisca e some) e não interativo, para não
    // cobrir o trecho e bloquear o clique que abre o popup.
    destaqueTabelaCompletaLayer = L.geoJSON({ type: 'FeatureCollection', features: item.features }, {
      pane: 'destaqueCliquePane',
      interactive: false,
      pointToLayer: function(feature, latlng) {
        return L.circleMarker(latlng, { radius: 16, color: '#facc15', weight: 5, fillColor: '#fef9c3', fillOpacity: 0.55 });
      },
      style: function() {
        return { color: '#facc15', weight: 11, opacity: 0.9, lineCap: 'round', lineJoin: 'round' };
      }
    }).addTo(map);
    var bounds = destaqueTabelaCompletaLayer.getBounds && destaqueTabelaCompletaLayer.getBounds();
    if (bounds && bounds.isValid && bounds.isValid()) {
      map.fitBounds(bounds, { paddingTopLeft: [70, 70], paddingBottomRight: [70, 70], maxZoom: item.tipo === 'ponto' ? 13 : 11 });
    }

    var visivel = true;
    var repeticoes = 0;
    destaqueTabelaCompletaTimerId = setInterval(function() {
      visivel = !visivel;
      var estilo = { opacity: visivel ? 0.9 : 0, fillOpacity: visivel ? 0.55 : 0 };
      destaqueTabelaCompletaLayer.eachLayer(function(l) {
        if (l.setStyle) l.setStyle(estilo);
      });
      repeticoes++;
      if (repeticoes >= 8) limparDestaqueTabelaCompleta();
    }, 250);
  }

    function construirPopupLinha(feature) {
      var p = feature.properties || {};
      if (p.__OBRAS_TRECHO) return construirPopupSobrepostas(feature);
      var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
      var dadosFund = dadosFundeinfraDaFeatureFiltrado(feature, propostaSelecionada);
      var dadosDorTodos = servicosAtivos.DOR ? dadosDorDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var dadosDmaTodos = servicosAtivos.DMA ? dadosDmaDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var dadosDplTodos = servicosAtivos.DPL ? dadosDplDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var dadosDpjTodos = servicosAtivos.DPJ ? dadosDpjDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var dadosTareTodos = servicosAtivos.TARE ? dadosTareDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];

      // Cabecalho: o trecho da malha; abaixo, um cartao por obra (FUNDEINFRA, DOR, DMA, DPL, DPJ, TARE).
      var ext = valorExtensaoKmFeature(feature);
      var sre = p.sre || p.SRE;
      var cabecalho = cabecalhoPopup(
        'Trecho da malha' + (sre ? ' · SRE ' + sre : ''),
        p.RODOVIA || p.rodovia || 'Rodovia',
        [valorTrechoFeature(feature), valorExibicao(ext) !== '' ? Number(ext).toLocaleString('pt-BR') + ' km' : ''].filter(Boolean).join(' · ')
      );
      var vistasPopup = {};
      var obras = (dadosFund ? [dadosFund] : []).concat(dadosDorTodos, dadosDmaTodos, dadosDplTodos, dadosDpjTodos, dadosTareTodos)
        .filter(function(d) { var id = d && d.IDCOD; if (!id) return true; if (vistasPopup[id]) return false; vistasPopup[id] = true; return true; });
      var cartoes = obras.map(function(d) { return cartaoObraPopup(d, { ocultar: ['RODOVIA'] }); }).join('');
      return cabecalho + contagemObrasPopup(obras.length, 'neste trecho') + (cartoes || '<div class="po-vazio">Nenhuma obra encontrada com os filtros atuais.</div>');
    }
    function construirLayerNormal(features, cor, espessura) {
      var sombra = L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'servicosPane',
        interactive: false,
        style: function(feature) {
          return {
            color: '#111827',
            weight: espessura + 5,
            opacity: 0.24,
            lineCap: 'round',
            lineJoin: 'round'
          };
        }
      });

      var linha = L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'servicosPane',
        style: function(feature) {
          return {
            color: cor,
            weight: espessura,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round'
          };
        },
        onEachFeature: function(feature, layer) {
          vincularPopupComAreaClique(layer, construirPopupLinha(feature));

          layer.on('click', function() {
            piscarFeatureClicada(feature);
            atualizarPainelInferior(feature);
          });
        }
      });

      return L.layerGroup([sombra, linha]);
    }

    function construirLayerLinhaBranca(features, cor, espessura) {
      var pesoBase = 9;
      var pesoTopo = 3;

      var sombra = L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'servicosPane',
        interactive: false,
        style: function(feature) {
          return {
            color: '#111827',
            weight: pesoBase + 5,
            opacity: 0.24,
            lineCap: 'round',
            lineJoin: 'round'
          };
        }
      });

      var base = L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'servicosPane',
        style: function(feature) {
          return {
            color: cor,
            weight: pesoBase,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round'
          };
        },
        onEachFeature: function(feature, layer) {
          vincularPopupComAreaClique(layer, construirPopupLinha(feature));

          layer.on('click', function() {
            piscarFeatureClicada(feature);
            atualizarPainelInferior(feature);
          });
        }
      });

      var topo = L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'servicosPane',
        style: function(feature) {
          return {
            color: '#ffffff',
            weight: pesoTopo,
            opacity: 1,
            lineCap: 'round',
            lineJoin: 'round'
          };
        },
        onEachFeature: function(feature, layer) {
          vincularPopupComAreaClique(layer, construirPopupLinha(feature));

          layer.on('click', function() {
            piscarFeatureClicada(feature);
            atualizarPainelInferior(feature);
          });
        }
      });

      return L.layerGroup([sombra, base, topo]);
    }

    function construirLayerLinhaBrancaTracejada(features, cor, espessura) {
      var pesoBase = 9;
      var pesoTopo = 3;

      var sombra = L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'servicosPane',
        interactive: false,
        style: function(feature) {
          return {
            color: '#111827',
            weight: pesoBase + 5,
            opacity: 0.24,
            lineCap: 'round',
            lineJoin: 'round'
          };
        }
      });

      var base = L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'servicosPane',
        style: function(feature) {
          return {
            color: cor,
            weight: pesoBase,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round'
          };
        },
        onEachFeature: function(feature, layer) {
          vincularPopupComAreaClique(layer, construirPopupLinha(feature));

          layer.on('click', function() {
            piscarFeatureClicada(feature);
            atualizarPainelInferior(feature);
          });
        }
      });

      var topo = L.geoJSON({
        type: 'FeatureCollection',
        features: features
      }, {
        pane: 'servicosPane',
        style: function(feature) {
          return {
            color: '#ffffff',
            weight: pesoTopo,
            opacity: 1,
            dashArray: '8,6',
            lineCap: 'butt',
            lineJoin: 'round'
          };
        },
        onEachFeature: function(feature, layer) {
          vincularPopupComAreaClique(layer, construirPopupLinha(feature));

          layer.on('click', function() {
            piscarFeatureClicada(feature);
            atualizarPainelInferior(feature);
          });
        }
      });

      return L.layerGroup([sombra, base, topo]);
    }
  
  // Obras no mesmo trecho (tracejado alternado): o popup de qualquer uma lista todas as obras do trecho.
  function construirPopupSobrepostas(feature) {
    var p = feature.properties || {};
    var obras = p.__OBRAS_TRECHO || [];
    var ext = valorExtensaoKmFeature(feature);
    var sre = p.sre || p.SRE;
    var cabecalho = cabecalhoPopup(
      'Obras no mesmo trecho' + (sre ? ' · SRE ' + sre : ''),
      p.RODOVIA || p.rodovia || 'Rodovia',
      [valorTrechoFeature(feature), valorExibicao(ext) !== '' ? Number(ext).toLocaleString('pt-BR') + ' km' : ''].filter(Boolean).join(' · ')
    );
    return cabecalho + contagemObrasPopup(obras.length, 'neste trecho') +
      obras.map(function(d) { return cartaoObraPopup(d, { ocultar: ['RODOVIA'] }); }).join('');
  }
  function criarLegendaLinha(tipo, cor) {
    if (tipo === 'dup') {
      return '<span class="legenda-linha-wrap">' +
        '<span class="legenda-linha-dup-base" style="height:5px;background:' + cor + ';"></span>' +
        '<span class="legenda-linha-dup-miolo" style="height:2px;"></span>' +
      '</span>';
    }
    // Rodovia em obras (18/11/2026): duplicação = dupla tracejada (= = =); pavimentação = só tracejada (- - -),
    // como no mapa (desenharSREBase).
    if (tipo === 'dup-dashed') {
      return '<span class="legenda-linha-wrap"><svg width="42" height="14" viewBox="0 0 42 14" aria-hidden="true">' +
        '<path d="M0 7H42" stroke="' + cor + '" stroke-width="6" stroke-dasharray="9 5" fill="none"/>' +
        '<path d="M0 7H42" stroke="#ffffff" stroke-width="1.6" stroke-dasharray="9 5" fill="none"/></svg></span>';
    }
    if (tipo === 'dashed-red') {
      return '<span class="legenda-linha-wrap"><svg width="42" height="14" viewBox="0 0 42 14" aria-hidden="true">' +
        '<path d="M0 7H42" stroke="' + cor + '" stroke-width="3.5" stroke-dasharray="9 5" fill="none"/></svg></span>';
    }
    if (tipo === 'dashed-green') {
      return '<span class="legenda-linha-wrap">' +
        '<span class="legenda-linha legenda-linha-tracejada" style="border-top-color:' + cor + '; border-top-width:3px;"></span>' +
      '</span>';
    }
    return '<span class="legenda-linha-wrap">' +
      '<span class="legenda-linha" style="height:4px;background:' + cor + ';"></span>' +
    '</span>';
  }

  // --- FILTRO PELA LEGENDA: clicar num item da legenda mostra só ele no mapa; clicar em outros soma; clicar de novo
  // desmarca. Cada GRUPO filtra só a si mesmo: as origens de obras formam um grupo (FUNDEINFRA, DOR, ... GMP) e cada
  // camada de referência com mais de um item é outro (rodovias estaduais, federais, aeródromos, regiões, área de
  // influência, unidades de saúde). Chave = PREFIXO|item; obras: ORIGEM|nome da legenda (linhas) ou ORIGEM|P:rótulo
  // (pontos); camadas: camada|código (data-leg posto por quem desenha a legenda).
  var filtroLegendaSel = {};
  var ORIGENS_LEGENDA = ['FUNDEINFRA', 'DOR', 'DMA', 'DPL', 'DPJ', 'TARE', 'DOC', 'DSV', 'GME', 'GMK', 'GMM', 'GMP', 'PGE1', 'GPP', 'PGE3', 'PGE4'];
  var LEGENDAS_FILTRAVEIS = {
    legendaIntervencaos: 'FUNDEINFRA', legendaDor: 'DOR', legendaDma: 'DMA', legendaDpl: 'DPL', legendaDpj: 'DPJ',
    legendaTare: 'TARE', legendaDoc: 'DOC', legendaDsv: 'DSV', legendaGme: 'GME', legendaGmk: 'GMK',
    legendaPge1: 'PGE1', legendaGpp: 'GPP', legendaPge3: 'PGE3', legendaPge4: 'PGE4'
  };

  function grupoLegenda(prefixo) { return ORIGENS_LEGENDA.indexOf(prefixo) >= 0 ? 'obras' : prefixo; }
  function grupoDaChaveLegenda(chave) { return grupoLegenda(String(chave).split('|')[0]); }

  function filtroLegendaAtivo(grupo) {
    var chaves = Object.keys(filtroLegendaSel || {});
    if (!grupo) return chaves.length > 0;
    for (var i = 0; i < chaves.length; i++) if (grupoDaChaveLegenda(chaves[i]) === grupo) return true;
    return false;
  }

  // prefixo = origem da obra (FUNDEINFRA, DOR, ...) ou chave da camada (sre_base, snv, aero, ...)
  function passaFiltroLegenda(prefixo, chave) {
    if (!filtroLegendaSel || !Object.keys(filtroLegendaSel).length) return true;
    return !filtroLegendaAtivo(grupoLegenda(prefixo)) || !!filtroLegendaSel[prefixo + '|' + chave];
  }
  window.legendaPassaCamada = passaFiltroLegenda;

  // Tabela de obras segue a legenda (10/12/2026, pedido da equipe do PGE): cada desenho anota em qual item da legenda
  // cada obra cai (ANTES do filtro da legenda, para valer também para as escondidas), por visão do menu ORIGEM.
  // A anotação só cresce (um desenho com "Filtrar o mapa" não apaga as obras fora da tabela). Obra sem anotação = sem
  // traçado no mapa: não está em nenhum item da legenda, então some da tabela enquanto a legenda filtra.
  var chavesLegendaObras = {};
  function anotarLegendaObra(idcod, origem, chave) {
    if (!idcod || !origem) return;
    var visao = chavesLegendaObras[servicoFiltroAtivo || ''] || (chavesLegendaObras[servicoFiltroAtivo || ''] = {});
    visao[String(idcod)] = origem + '|' + chave;
  }
  window.legendaFiltrandoObras = function() { return filtroLegendaAtivo('obras'); };
  window.legendaPassaObra = function(codigo) {
    if (!filtroLegendaAtivo('obras')) return true;
    var k = (chavesLegendaObras[servicoFiltroAtivo || ''] || {})[String(codigo)];
    return !!(k && filtroLegendaSel[k]);
  };
  window.legendaMostrarTodasObras = function() {
    Object.keys(filtroLegendaSel).forEach(function(k) { if (grupoDaChaveLegenda(k) === 'obras') delete filtroLegendaSel[k]; });
    redesenharPorLegenda();
  };

  function origemLegendaObraPonto(item) {
    var o = origemObraPonto(item);
    return ['DOC', 'DSV', 'GME', 'GMK', 'PGE1', 'GPP', 'PGE3', 'PGE4', 'DOR', 'DMA', 'DPL', 'DPJ'].indexOf(o) >= 0 ? o : 'FUNDEINFRA';
  }

  function chaveLegendaPontoFiltro(item) {
    if (ORIGENS_FASE_PGE.indexOf(origemObraPonto(item)) >= 0) return 'P:' + chaveFaseLegendaPge(item);
    var info = OBRAS_PONTOS_INFO[chaveLegendaObraPonto(item)];
    return 'P:' + (info ? info.label : '');
  }

  // Legenda do PGE pela FASE (04/12/2026; FASES_PGE em js/estilos.js)
  function faseLegendaPge(item) {
    return String((item && item.FASE) || '').trim() || SEM_FASE_PGE;
  }

  // Eixo 4 (PGE4) com a legenda dividida por subeixo (10/12/2026): o subeixo está na Modalidade (= 3º número do código
  // PGE: 4.x.1 Plano de Obras GOINFRA, 4.x.2 Substituição de Balsas, 4.x.3 Passagens de Fauna; planilha PGE, coluna SUBEIXO).
  var ORIGENS_SUBEIXO_PGE = ['PGE4'];
  var SUBEIXOS_PGE = ['Plano de Obras GOINFRA', 'Substituição de Balsas', 'Passagens de Fauna'];
  var SEM_SUBEIXO_PGE = 'Sem subeixo';
  function subeixoLegendaPge(item) {
    if (ORIGENS_SUBEIXO_PGE.indexOf(origemObraPonto(item)) < 0) return '';
    return String((item && item.MODALIDADE) || '').trim() || SEM_SUBEIXO_PGE;
  }
  // chave do item na legenda (e no filtro): a fase; no Eixo 4, "subeixo · fase"
  function chaveFaseLegendaPge(item) {
    var sub = subeixoLegendaPge(item);
    return (sub ? sub + ' · ' : '') + faseLegendaPge(item);
  }

  // mapa: { chave: { n: nº de obras, fase, sub (subeixo ou ''), placas: { chave da placa: nº } } }
  function registrarFaseLegendaPge(mapa, item, chavePlaca) {
    var chave = chaveFaseLegendaPge(item);
    var r = mapa[chave] || (mapa[chave] = { n: 0, fase: faseLegendaPge(item), sub: subeixoLegendaPge(item), placas: {} });
    r.n++;
    r.placas[chavePlaca] = (r.placas[chavePlaca] || 0) + 1;
  }

  // Marca os itens clicáveis e realça os escolhidos. comLimpeza: grupo com escolha que sumiu da legenda (camada
  // desligada, outro filtro...) volta a mostrar tudo.
  function prepararLegendasFiltraveis(comLimpeza) {
    Object.keys(LEGENDAS_FILTRAVEIS).forEach(function(id) {
      var alvo = document.getElementById(id);
      if (!alvo) return;
      var origem = LEGENDAS_FILTRAVEIS[id];
      Array.prototype.forEach.call(alvo.children, function(item) {
        if (!item.classList.contains('legenda-item')) return;
        var ponto = item.querySelector('.legenda-ponto-simbolo');
        // data-leg-texto: o texto do filtro quando difere do mostrado (fases do Eixo 4 por subeixo)
        var texto = ponto ? 'P:' + (item.getAttribute('data-leg-texto') || (item.querySelector('.legenda-texto') || item).textContent.trim()) : item.textContent.trim();
        if (item.getAttribute('data-leg') !== origem + '|' + texto) item.setAttribute('data-leg', origem + '|' + texto);
      });
    });
    var presentes = {};
    document.querySelectorAll('#sidebar-right-content .legenda-item[data-leg]').forEach(function(item) {
      var chave = item.getAttribute('data-leg');
      var grupo = grupoDaChaveLegenda(chave);
      var sel = !!filtroLegendaSel[chave];
      var bloco = item.closest('.bloco');
      var visivel = !bloco || bloco.style.display !== 'none';   // não usar offsetParent: a barra pode estar recolhida
      if (sel && visivel) presentes[grupo] = true;
      if (!item.classList.contains('legenda-filtravel')) {
        item.classList.add('legenda-filtravel');
        item.title = 'Clique para mostrar só este item no mapa (clique de novo para desmarcar)';
      }
      item.classList.toggle('legenda-sel', sel);
      item.classList.toggle('legenda-apagada', !sel && filtroLegendaAtivo(grupo));
    });
    var botao = document.getElementById('legendaMostrarTodos');
    if (!botao) {
      var titulo = document.getElementById('blocoLegendaTitulo');
      if (titulo) {
        botao = document.createElement('button');
        botao.type = 'button';
        botao.id = 'legendaMostrarTodos';
        botao.className = 'legenda-mostrar-todos';
        botao.textContent = 'Mostrar todos';
        botao.addEventListener('click', function() { filtroLegendaSel = {}; redesenharPorLegenda(); });
        titulo.appendChild(botao);
      }
    }
    if (botao) botao.hidden = !filtroLegendaAtivo();
    if (comLimpeza) {
      var mudou = false;
      Object.keys(filtroLegendaSel).forEach(function(chave) {
        if (!presentes[grupoDaChaveLegenda(chave)]) { delete filtroLegendaSel[chave]; mudou = true; }
      });
      if (mudou) redesenharPorLegenda();
    }
  }

  function redesenharPorLegenda() {
    aplicarFiltros({ preservarZoom: true });
    document.dispatchEvent(new CustomEvent('legenda-filtro'));   // camadas desenhadas fora do aplicarFiltros (unidades de saúde)
  }

  document.addEventListener('click', function(e) {
    var item = e.target.closest && e.target.closest('#sidebar-right-content .legenda-item[data-leg]');
    if (!item) return;
    var chave = item.getAttribute('data-leg');
    if (filtroLegendaSel[chave]) delete filtroLegendaSel[chave];
    else filtroLegendaSel[chave] = true;
    redesenharPorLegenda();
  });

  // As legendas são refeitas a cada desenho (e algumas fora do aplicarFiltros: zoom, hidrografia, saúde).
  (function() {
    var alvo = document.getElementById('sidebar-right-content');
    if (!alvo || !window.MutationObserver) return;
    var espera = null;
    new MutationObserver(function() {
      clearTimeout(espera);
      espera = setTimeout(function() { prepararLegendasFiltraveis(true); }, 80);
    }).observe(alvo, { childList: true, subtree: true });
  })();
  // --- FIM FILTRO PELA LEGENDA ---

  function renderizarLegendaIntervencaos(legendasVisiveis) {
    var alvo = document.getElementById('legendaIntervencaos'); if(!alvo) return;
    var bloco = document.getElementById('legendaIntervencaos').closest('.bloco');
    alvo.innerHTML = '';

    var total = 0;
    var linhas = (legendasVisiveis && legendasVisiveis.linhas) || legendasVisiveis || {};
    var pontos = (legendasVisiveis && legendasVisiveis.pontos) || {};
    var nomes = Object.keys(linhas || {}).sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var i = 0; i < nomes.length; i++) {
      var legenda = nomes[i];
      var cor = linhas[legenda] || '#666666';
      var projeto = String(legenda).toLowerCase().indexOf('projeto') >= 0;
      var item = document.createElement('div');
      item.className = 'legenda-item';

      if (projeto) {
        item.innerHTML =
          '<span class="legenda-linha-wrap">' +
            '<span class="legenda-linha-projeto-base" style="height:9px;background:' + cor + ';"></span>' +
            '<span class="legenda-linha-projeto-topo" style="height:4.5px;"></span>' +
          '</span>' +
          legenda;
      } else {
        item.innerHTML =
          '<span class="legenda-linha-wrap">' +
            '<span class="legenda-linha" style="height:9px;background:' + cor + ';"></span>' +
          '</span>' +
          legenda;
      }

      alvo.appendChild(item);
      total++;
    }

    var ordemPontos = ORDEM_LEGENDA_PONTOS;
    for (var p = 0; p < ordemPontos.length; p++) {
      var chavePonto = ordemPontos[p];
      if (!pontos[chavePonto]) continue;
      var info = OBRAS_PONTOS_INFO[chavePonto];
      var itemPonto = document.createElement('div');
      itemPonto.className = 'legenda-item';
      itemPonto.innerHTML =
        criarHtmlSimboloObraPonto(info.classe, 'legenda-ponto-simbolo', info.icone) +
        '<div class="legenda-texto">' + escapeHtml(info.label) + '</div>';
      alvo.appendChild(itemPonto);
      total++;
    }

    bloco.style.display = total > 0 ? '' : 'none';
  }

  function renderizarLegendaPontos(alvoId, pontos) {
    var alvo = document.getElementById(alvoId); if(!alvo) return;
    var bloco = alvo.closest('.bloco');
    alvo.innerHTML = '';

    var total = 0;
    var ordemPontos = ORDEM_LEGENDA_PONTOS;
    for (var p = 0; p < ordemPontos.length; p++) {
      var chavePonto = ordemPontos[p];
      if (!pontos || !pontos[chavePonto]) continue;
      var info = OBRAS_PONTOS_INFO[chavePonto];
      var itemPonto = document.createElement('div');
      itemPonto.className = 'legenda-item';
      itemPonto.innerHTML =
        criarHtmlSimboloObraPonto(info.classe, 'legenda-ponto-simbolo', info.icone) +
        '<div class="legenda-texto">' + escapeHtml(info.label) + '</div>';
      alvo.appendChild(itemPonto);
      total++;
    }

    bloco.style.display = total > 0 ? '' : 'none';
  }

  function renderizarLegendaDoc(legendasVisiveis) {
    renderizarLegendaPontos('legendaDoc', legendasVisiveis || {});
  }

  function renderizarLegendaDsv(legendasVisiveis) {
    renderizarLegendaPontos('legendaDsv', legendasVisiveis || {});
  }

  // Legenda das origens do PGE pela FASE (04/12/2026): uma linha por fase, na ordem de FASES_PGE, com a placa mais
  // usada pelas obras daquela fase e o nº de obras. O nº fica fora de .legenda-texto: o filtro compara só o texto.
  function ordenarFasesPge(lista) {
    return FASES_PGE.filter(function(f) { return lista.indexOf(f) >= 0; })
      .concat(lista.filter(function(f) { return FASES_PGE.indexOf(f) < 0 && f !== SEM_FASE_PGE; }).sort())
      .concat(lista.indexOf(SEM_FASE_PGE) >= 0 ? [SEM_FASE_PGE] : []);
  }
  function itemLegendaFasePge(r, chaveFiltro) {
    var placa = Object.keys(r.placas).sort(function(a, b) { return r.placas[b] - r.placas[a]; })[0];
    var info = OBRAS_PONTOS_INFO[placa] || OBRAS_PONTOS_INFO.Padrao;
    var item = document.createElement('div');
    item.className = 'legenda-item' + (r.sub ? ' legenda-item-subeixo' : '');
    if (chaveFiltro !== r.fase) item.setAttribute('data-leg-texto', chaveFiltro);
    item.innerHTML =
      criarHtmlSimboloObraPonto(info.classe, 'legenda-ponto-simbolo', info.icone) +
      '<div class="legenda-texto">' + escapeHtml(r.fase) + '</div>' +
      '<span class="legenda-qtd">' + r.n.toLocaleString('pt-BR') + '</span>';
    return item;
  }
  function renderizarLegendaFasesPge(alvoId, fases) {
    var alvo = document.getElementById(alvoId); if (!alvo) return;
    var bloco = alvo.closest('.bloco');
    alvo.innerHTML = '';
    fases = fases || {};
    var chaves = Object.keys(fases);
    var subs = {};
    chaves.forEach(function(k) { if (fases[k].sub) (subs[fases[k].sub] = subs[fases[k].sub] || []).push(k); });
    if (!Object.keys(subs).length) {
      ordenarFasesPge(chaves).forEach(function(fase) { alvo.appendChild(itemLegendaFasePge(fases[fase], fase)); });
    } else {
      // Eixo 4: um subtítulo por subeixo (com o total) e as fases dele
      var ordemSubs = SUBEIXOS_PGE.filter(function(s) { return subs[s]; })
        .concat(Object.keys(subs).filter(function(s) { return SUBEIXOS_PGE.indexOf(s) < 0 && s !== SEM_SUBEIXO_PGE; }).sort())
        .concat(subs[SEM_SUBEIXO_PGE] ? [SEM_SUBEIXO_PGE] : []);
      ordemSubs.forEach(function(sub) {
        var porFase = {};
        subs[sub].forEach(function(k) { porFase[fases[k].fase] = k; });
        var total = subs[sub].reduce(function(t, k) { return t + fases[k].n; }, 0);
        var titulo = document.createElement('div');
        titulo.className = 'legenda-subeixo';
        titulo.innerHTML = '<span>' + escapeHtml(sub) + '</span><span class="legenda-qtd">' + total.toLocaleString('pt-BR') + '</span>';
        alvo.appendChild(titulo);
        ordenarFasesPge(Object.keys(porFase)).forEach(function(fase) { alvo.appendChild(itemLegendaFasePge(fases[porFase[fase]], porFase[fase])); });
      });
    }
    bloco.style.display = chaves.length ? '' : 'none';
  }

  function renderizarLegendaGme(legendasVisiveis) {
    renderizarLegendaFasesPge('legendaGme', legendasVisiveis);
  }

  function renderizarLegendaGmk(legendasVisiveis) {
    renderizarLegendaFasesPge('legendaGmk', legendasVisiveis);
  }

  // legendaPge: { PGE1: {...}, GPP: {...}, ... } -> blocos legendaPge1, legendaGpp, legendaPge3, legendaPge4
  function renderizarLegendaPge(legendaPge) {
    Object.keys(EIXOS_PGE).forEach(function(e) {
      var o = EIXOS_PGE[e];
      renderizarLegendaFasesPge('legenda' + o.charAt(0) + o.slice(1).toLowerCase(), (legendaPge || {})[o]);
    });
  }

  function corComOpacidade(hex, opacidade) {
    var m = String(hex || '').replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (!m) return hex;
    var alfa = opacidade === undefined ? 0.2 : opacidade;
    return 'rgba(' + parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16) + ',' + alfa + ')';
  }

  function renderizarLegendaOrigemMunicipal(alvoId, origem, total) {
    var alvo = document.getElementById(alvoId); if (!alvo) return;
    var bloco = alvo.closest('.bloco');
    var estilo = ORIGENS_MUNICIPAIS[origem];
    alvo.innerHTML = total ?
      '<div class="legenda-item" data-leg="' + origem + '|municipal"><span class="legenda-linha-wrap">' +
        '<span class="legenda-contorno-municipio" style="border-color:' + estilo.color + ';background:' + (estilo.fill ? corComOpacidade(estilo.fillColor || estilo.color, estilo.fillOpacity) : '#ffffff') + ';"></span>' +
      '</span><div class="legenda-texto">' + escapeHtml(estilo.label) + ' (' + total + ')</div></div>' : '';
    bloco.style.display = total ? '' : 'none';
  }

  function adicionarItensLegendaPontos(alvo, pontos) {
    var total = 0;
    var ordemPontos = ORDEM_LEGENDA_PONTOS;
    for (var p = 0; p < ordemPontos.length; p++) {
      var chavePonto = ordemPontos[p];
      if (!pontos || !pontos[chavePonto]) continue;
      var info = OBRAS_PONTOS_INFO[chavePonto];
      var itemPonto = document.createElement('div');
      itemPonto.className = 'legenda-item';
      itemPonto.innerHTML =
        criarHtmlSimboloObraPonto(info.classe, 'legenda-ponto-simbolo', info.icone) +
        '<div class="legenda-texto">' + escapeHtml(info.label) + '</div>';
      alvo.appendChild(itemPonto);
      total++;
    }
    return total;
  }

  function corLegendaIntervencao(info) {
    if (info && typeof info === 'object') return info.cor || '#666666';
    return info || '#666666';
  }

  function tipoLinhaLegendaIntervencao(info) {
    if (info && typeof info === 'object') return info.tipo_linha || 'NORMAL';
    return 'NORMAL';
  }

  function htmlLegendaIntervencao(info) {
    var cor = corLegendaIntervencao(info);
    if (tipoLinhaLegendaIntervencao(info) === 'COM LINHA BRANCA TRACEJADA') {
      return '<span class="legenda-linha-wrap">' +
        '<span class="legenda-linha-projeto-base" style="height:9px;background:' + cor + ';"></span>' +
        '<span class="legenda-linha-projeto-topo" style="height:0;border-top:4.5px dashed #ffffff;background:transparent;"></span>' +
      '</span>';
    }
    if (tipoLinhaLegendaIntervencao(info) === 'COM LINHA BRANCA DOR' || tipoLinhaLegendaIntervencao(info) === 'COM LINHA BRANCA') {
      return '<span class="legenda-linha-wrap">' +
        '<span class="legenda-linha-projeto-base" style="height:9px;background:' + cor + ';"></span>' +
        '<span class="legenda-linha-projeto-topo" style="height:4.5px;"></span>' +
      '</span>';
    }
    return '<span class="legenda-linha-wrap">' +
      '<span class="legenda-linha" style="height:9px;background:' + cor + ';"></span>' +
    '</span>';
  }

  function renderizarLegendaDor(legendasVisiveis, pontosVisiveis) {
    var alvo = document.getElementById('legendaDor'); if(!alvo) return;
    var bloco = document.getElementById('legendaDor').closest('.bloco');
    alvo.innerHTML = '';

    var total = 0;
    var nomes = Object.keys(legendasVisiveis || {}).sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var i = 0; i < nomes.length; i++) {
      var legenda = nomes[i];
      var infoLegenda = legendasVisiveis[legenda] || '#666666';
      var item = document.createElement('div');
      item.className = 'legenda-item';
      item.innerHTML =
        htmlLegendaIntervencao(infoLegenda) +
        legenda;
      alvo.appendChild(item);
      total++;
    }

    total += adicionarItensLegendaPontos(alvo, pontosVisiveis);

    bloco.style.display = total > 0 ? '' : 'none';
  }

  function renderizarLegendaDma(legendasVisiveis, pontosVisiveis) {
    var alvo = document.getElementById('legendaDma'); if(!alvo) return;
    var bloco = document.getElementById('legendaDma').closest('.bloco');
    alvo.innerHTML = '';

    var total = 0;
    var nomes = Object.keys(legendasVisiveis || {}).sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var i = 0; i < nomes.length; i++) {
      var legenda = nomes[i];
      var infoLegenda = legendasVisiveis[legenda] || '#666666';
      var item = document.createElement('div');
      item.className = 'legenda-item';
      item.innerHTML =
        htmlLegendaIntervencao(infoLegenda) +
        legenda;
      alvo.appendChild(item);
      total++;
    }

    total += adicionarItensLegendaPontos(alvo, pontosVisiveis);

    bloco.style.display = total > 0 ? '' : 'none';
  }

  function renderizarLegendaTare(legendasVisiveis) {
    var alvo = document.getElementById('legendaTare'); if(!alvo) return;
    var bloco = alvo.closest('.bloco');
    alvo.innerHTML = '';

    var nomes = Object.keys(legendasVisiveis || {}).sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var i = 0; i < nomes.length; i++) {
      var item = document.createElement('div');
      item.className = 'legenda-item';
      item.innerHTML = htmlLegendaIntervencao(legendasVisiveis[nomes[i]] || '#666666') + nomes[i];
      alvo.appendChild(item);
    }

    bloco.style.display = nomes.length > 0 ? '' : 'none';
  }

  function renderizarLegendaDpl(legendasVisiveis, pontosVisiveis) {
    var alvo = document.getElementById('legendaDpl'); if(!alvo) return;
    var bloco = document.getElementById('legendaDpl').closest('.bloco');
    alvo.innerHTML = '';

    var total = 0;
    var nomes = Object.keys(legendasVisiveis || {}).sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var i = 0; i < nomes.length; i++) {
      var legenda = nomes[i];
      var infoLegenda = legendasVisiveis[legenda] || '#666666';
      var item = document.createElement('div');
      item.className = 'legenda-item';
      item.innerHTML =
        htmlLegendaIntervencao(infoLegenda) +
        legenda;
      alvo.appendChild(item);
      total++;
    }

    total += adicionarItensLegendaPontos(alvo, pontosVisiveis);

    bloco.style.display = total > 0 ? '' : 'none';
  }

  function renderizarLegendaDpj(legendasVisiveis, pontosVisiveis) {
    var alvo = document.getElementById('legendaDpj'); if(!alvo) return;
    var bloco = document.getElementById('legendaDpj').closest('.bloco');
    alvo.innerHTML = '';

    var total = 0;
    var nomes = Object.keys(legendasVisiveis || {}).sort(function(a, b) {
      return String(a).localeCompare(String(b), 'pt-BR');
    });

    for (var i = 0; i < nomes.length; i++) {
      var legenda = nomes[i];
      var infoLegenda = legendasVisiveis[legenda] || '#666666';
      var item = document.createElement('div');
      item.className = 'legenda-item';
      item.innerHTML =
        htmlLegendaIntervencao(infoLegenda) +
        legenda;
      alvo.appendChild(item);
      total++;
    }

    total += adicionarItensLegendaPontos(alvo, pontosVisiveis);

    bloco.style.display = total > 0 ? '' : 'none';
  }

  function renderizarLegendaOAE(eixosVisiveis) {
    var alvo = document.getElementById('legendaOAE'); if(!alvo) return;
    var bloco = document.getElementById('blocoLegendaOAE');
    alvo.innerHTML = '';
    var total = 0;
    var ordem = [1,2,3,4,5,6,100,101];
    for (var i = 0; i < ordem.length; i++) {
      var e = ordem[i];
      if (!eixosVisiveis || !eixosVisiveis[e]) continue;
      total++;
      var info = OAE_LEGENDA_INFO[e];
      var item = document.createElement('div');
      item.className = 'legenda-item';
      item.innerHTML = '<span class="legenda-simbolo" style="background:' + info.cor + ';"></span>' +
        '<div class="legenda-texto"><b>' + info.titulo + '</b>' + (info.desc ? ' — ' + info.desc : '') + '</div>';
      alvo.appendChild(item);
    }
    bloco.style.display = total > 0 ? '' : 'none';
  }

  function renderizarLegendaRodEst(situacoesVisiveis) {
    var bloco = document.getElementById('blocoLegendaRodEst');
    var alvo = document.getElementById('legendaRodEst');
    if (!bloco || !alvo) return;
    if (typeof sreBaseFiltroAtivo !== 'undefined' && !sreBaseFiltroAtivo) {
      alvo.innerHTML = '';
      bloco.style.display = 'none';
      return;
    }
    
    alvo.innerHTML = '';
    var ordem = ['DUP','PAV','EOD','EOP','IMP','LEN','PLA'];
    var total = 0;
    for (var i = 0; i < ordem.length; i++) {
      var s = ordem[i];
      if (!situacoesVisiveis || !situacoesVisiveis[s]) continue;
      total++;
      var info = ROD_EST_INFO[s];
      var item = document.createElement('div');
      item.className = 'legenda-item';
      item.setAttribute('data-leg', 'sre_base|' + s);
      item.innerHTML = criarLegendaLinha(info.tipo, info.cor) + '<div class="legenda-texto">' + info.label + '</div>';
      alvo.appendChild(item);
    }
    bloco.style.display = total > 0 ? '' : 'none';
  }

  function renderizarLegendaRodFed(situacoesVisiveis) {
    var bloco = document.getElementById('blocoLegendaRodFed');
    var alvo = document.getElementById('legendaRodFed');
    if (!bloco || !alvo) return;
    if (typeof snvFiltroAtivo !== 'undefined' && !snvFiltroAtivo) {
      alvo.innerHTML = '';
      bloco.style.display = 'none';
      return;
    }
    
    alvo.innerHTML = '';
    var ordem = ['DUP','LEN','EOP','PAV'];
    var total = 0;
    for (var i = 0; i < ordem.length; i++) {
      var s = ordem[i];
      if (!situacoesVisiveis || !situacoesVisiveis[s]) continue;
      total++;
      var info = ROD_FED_INFO[s];
      var item = document.createElement('div');
      item.className = 'legenda-item';
      item.setAttribute('data-leg', 'snv|' + s);
      item.innerHTML = criarLegendaLinha(info.tipo, info.cor) + '<div class="legenda-texto">' + info.label + '</div>';
      alvo.appendChild(item);
    }
    bloco.style.display = total > 0 ? '' : 'none';
  }


  function zoomParaGoias() {
    var bounds = L.geoJSON(municipiosData).getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, {
        paddingTopLeft: [20, 20],
        paddingBottomRight: [20, 20]
      });
    }
  }

  function zoomParaOriginal() {
    map.setView(originalCenter, originalZoom);
  }

  function zoomParaLocalidade(nomeLocalidade) {
    var feature = localidadesData.features.find(function(feature) {
      return valorSeguro(feature, 'NOME_ACEN') === nomeLocalidade;
    });

    if (!feature) {
      zoomParaGoias();
      return;
    }

    var coords = feature.geometry.coordinates[0];
    var latlng = [coords[1], coords[0]];
    var targetZoom = Math.min(map.getMaxZoom(), Math.round(originalZoom + Math.log2(70)));

    map.setView(latlng, targetZoom);
  }

  function zoomParaSelecao(features) {
    if (!features || !features.length) {
      zoomParaGoias();
      return;
    }

    var bounds = L.geoJSON({
      type: 'FeatureCollection',
      features: features
    }).getBounds();

    if (bounds.isValid()) {
      map.fitBounds(bounds, {
        paddingTopLeft: [60, 60],
        paddingBottomRight: [60, 60],
        maxZoom: 11
      });
    }
  }

  function tabelaHtmlObjeto(titulo, dados, classeTitulo) {
    dados = dados || {};
    var chaves = Object.keys(dados).filter(function(chave) {
      return campoPreenchido(dados[chave]);
    });
    if (!chaves.length) return '';

    var html = '<div class="bloco-servico">' +
      '<div class="titulo-servico ' + (classeTitulo || '') + '">' + escapeHtml(titulo) + '</div>' +
      '<table class="tabela-servico">';

    for (var i = 0; i < chaves.length; i++) {
      var chave = chaves[i];
      html += '<tr><th>' + escapeHtml(chave) + '</th><td>' + escapeHtml(valorExibicao(dados[chave])) + '</td></tr>';
    }

    html += '</table></div>';
    return html;
  }

  var CAMPOS_OBRA_PONTO_POPUP = [
    { chave: 'IDCOD', rotulo: 'Código' },
    { chave: 'UNIDADE', rotulo: 'Unidade' },
    { chave: 'PROPOSTA', rotulo: 'Proposta' },
    { chave: 'LOCALIDADE', rotulo: 'Localidade' },
    { chave: 'INTERVENCAO', rotulo: 'Intervenção' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'SEI_OBRA', rotulo: 'Processo da obra' },
    { chave: 'CONTRATO', rotulo: 'Contrato' },
    { chave: 'RODOVIA', rotulo: 'Rodovia' },
    { chave: 'ETAPA', rotulo: 'Etapa' },
    { chave: 'STATUS', rotulo: 'Status' },
    { chave: 'LOCALIZACAO', rotulo: 'Localização' }
  ];

  var CAMPOS_OBRA_PONTO_TABELA = CAMPOS_OBRA_PONTO_POPUP.concat([
    { chave: 'DESCRICAO', rotulo: 'Trecho' },
    { chave: 'ATUALIZACAO', rotulo: 'Atualização' }
  ]);

  function valorCampoTabelaObraPonto(dados, chave) {
    if (!dados) return '';
    var valor = dados[chave];
    if (valor === null || valor === undefined) return '';
    return typeof valor === 'string' ? valor.trim() : valor;
  }

  function htmlPopupCamposTabelaObraPonto(dados) {
    var html = '';
    for (var i = 0; i < CAMPOS_OBRA_PONTO_POPUP.length; i++) {
      var campo = CAMPOS_OBRA_PONTO_POPUP[i];
      var valor = valorCampoTabelaObraPonto(dados, campo.chave);
      if (valor === '') continue;
      html += '<b>' + escapeHtml(campo.rotulo) + ':</b> ' + escapeHtml(valor) + '<br>';
    }
    return html.replace(/<br>$/, '');
  }

  function construirPopupObraPonto(feature) {
    var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
    var dadosTodos = dadosObrasPontosFiltrados(feature, propostaSelecionada);
    var totalDados = dadosTodos.length;
    var dadosPopup = totalDados ? dadosTodos[0] : null;
    var html = dadosPopup ? cartaoObraPopup(dadosPopup) : '';

    if (totalDados > 1) {
      var restantes = totalDados - 1;
      html += '<div class="popup-obras-pontos-aviso">Existem mais ' +
        restantes + ' ' + (restantes === 1 ? 'obra' : 'obras') +
        ' neste ponto. Veja a lista completa no painel inferior.</div>';
    }

    return html || '<b>Nenhum dado encontrado</b>';
  }

  function atualizarPainelInferiorObraPonto(feature) {
    var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
    var dadosTodos = expandirRegistrosPorGrupo(dadosObrasPontosFiltrados(feature, propostaSelecionada), { tipo: 'Ponto' });
    var html = tabelaRegistrosHtml(tituloTabelaComGrupo('Dados das obras pontuais', dadosTodos), dadosTodos, camposTabelaAjustadosPorGrupo(CAMPOS_OBRA_PONTO_TABELA, dadosTodos));
    if (html) html += htmlAcoesTabelaCompleta('ponto');
    document.getElementById('painelTabelaConteudo').innerHTML = html || '<em>Nenhum dado encontrado para este ponto.</em>';
  }
  var CAMPOS_AERO_INFO = [
    { chave: 'COD', rotulo: 'Código' },
    { chave: 'TIPO', rotulo: 'Tipo' },
    { chave: 'SITUACAO', rotulo: 'Situação' },
    { chave: 'NOME', rotulo: 'Nome' },
    { chave: 'MUNICIPIO', rotulo: 'Município' },
    { chave: 'COMP_M', rotulo: 'Comprimento' },
    { chave: 'LARG_M', rotulo: 'Largura' },
    { chave: 'REVESTIMENTO', rotulo: 'Revestimento' }
  ];

  var CAMPOS_AERO_OBRA_POPUP = [
    { chave: 'IDCOD', rotulo: 'Código' },
    { chave: 'ETAPA', rotulo: 'Etapa' },
    { chave: 'STATUS', rotulo: 'Status' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'CONCLUSAO', rotulo: 'Previsão de conclusão' },
    { chave: 'INTERVENCAO', rotulo: 'Intervenção' }
  ];

  var CAMPOS_AERO_OBRA_TABELA = [
    { chave: 'IDCOD', rotulo: 'Código' },
    { chave: '__ORIGEM', rotulo: 'Origem' },
    { chave: '__IDENTIFICADOR', rotulo: 'Proposta' },
    { chave: 'ETAPA', rotulo: 'Etapa' },
    { chave: 'STATUS', rotulo: 'Status' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'CONCLUSAO', rotulo: 'Previsão de conclusão' },
    { chave: 'INTERVENCAO', rotulo: 'Intervenção' },
    { chave: 'DESCRICAO', rotulo: 'Trecho' },
    { chave: 'ATUALIZACAO', rotulo: 'Atualização' }
  ];
  function construirPopupObraAero(feature, dadosSelecionado) {
    var p = feature.properties || {};
    var dadosTodos = dadosObrasAeroFiltrados(feature);
    var totalDados = dadosTodos.length;
    var dadosPopup = dadosSelecionado || (totalDados ? dadosTodos[0] : null);
    var html = cabecalhoPopup(
      [valorExibicao(p.TIPO), valorExibicao(p.COD)].filter(Boolean).join(' · ') || 'Aeródromo',
      p.NOME || 'Aeródromo/Aeroporto',
      valorExibicao(p.MUNICIPIO)
    );

    if (dadosPopup) html += cartaoObraPopup(dadosPopup, { ocultar: ['MUNICIPIO'] });

    if (totalDados > 1) {
      var restantes = totalDados - 1;
      html += '<div class="popup-obras-pontos-aviso">Existem mais ' +
        restantes + ' ' + (restantes === 1 ? 'obra' : 'obras') +
        ' neste aeródromo/aeroporto. Veja a lista completa no painel inferior.</div>';
    }

    return html || '<b>Nenhum dado encontrado</b>';
  }

  function atualizarPainelInferiorObraAero(feature, dadosSelecionado) {
    var p = feature.properties || {};
    var dadosTodos = dadosObrasAeroFiltrados(feature);
    if (dadosSelecionado) {
      dadosTodos = [dadosSelecionado].concat(dadosTodos.filter(function(item) {
        return origemObraPonto(item) !== origemObraPonto(dadosSelecionado) ||
          String(item.IDCOD || '') !== String(dadosSelecionado.IDCOD || '');
      }));
    }
    dadosTodos = expandirRegistrosPorGrupo(dadosTodos);

    var dadosTabela = dadosTodos.map(function(item) {
      var normalizado = Object.assign({}, item);
      normalizado.__ORIGEM = origemObraPonto(item);
      normalizado.__IDENTIFICADOR = origemObraPonto(item) === 'FUNDEINFRA' ? valorIdentificadorObraPonto(item) : '';
      return normalizado;
    });

    var html = tabelaRegistrosHtml('Dados do aeródromo/aeroporto', [p], CAMPOS_AERO_INFO);
    html += tabelaRegistrosHtml(tituloTabelaComGrupo('Dados das obras em aeródromos/aeroportos', dadosTabela), dadosTabela, camposTabelaAjustadosPorGrupo(CAMPOS_AERO_OBRA_TABELA, dadosTabela));
    document.getElementById('painelTabelaConteudo').innerHTML = html || '<b>Nenhum dado encontrado</b>';
  }
  function criarIconeObraPonto(dados, quantidadeItens, opcoes) {
    opcoes = opcoes || {};
    var estilo = estiloObraPonto(dados);
    var usarIconeImagem = !!estilo.icone;
    if (usarIconeImagem) {
      var tamanhoIconeDoc = 28;
      var offsetDireita = opcoes.offset === 'direita';
      var indiceOffset = Math.max(0, Number(opcoes.indiceOffset || 0));
      var deslocamentoDireita = offsetDireita ? tamanhoIconeDoc * 0.4 : 0;
      return L.divIcon({
        className: 'obra-ponto-icon ' + (offsetDireita ? 'obra-ponto-icon-aero' : 'obra-ponto-icon-doc'),
        html: criarHtmlSimboloObraPonto(estilo.classe, null, estilo.icone, quantidadeItens),
        iconSize: [tamanhoIconeDoc, tamanhoIconeDoc],
        iconAnchor: offsetDireita ? [-(tamanhoIconeDoc * indiceOffset + deslocamentoDireita), tamanhoIconeDoc] : [tamanhoIconeDoc, tamanhoIconeDoc],
        popupAnchor: offsetDireita ? [tamanhoIconeDoc * (indiceOffset + 0.5) + deslocamentoDireita, -tamanhoIconeDoc * 1.5] : [-tamanhoIconeDoc, -tamanhoIconeDoc * 1.5]
      });
    }

    return L.divIcon({
      className: 'obra-ponto-icon',
      html: criarHtmlSimboloObraPonto(estilo.classe, null, null, quantidadeItens),
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -10]
    });
  }

  function chaveLegendaObraPonto(dados) {
    var estilo = estiloObraPonto(dados);
    for (var i = 0; i < ORDEM_LEGENDA_PONTOS.length; i++) {
      if (estilo === OBRAS_PONTOS_INFO[ORDEM_LEGENDA_PONTOS[i]]) return ORDEM_LEGENDA_PONTOS[i];
    }
    return 'Padrao';
  }

  function dadosPrincipalObraPonto(dadosLista) {
    if (!dadosLista || !dadosLista.length) return null;
    for (var i = 0; i < dadosLista.length; i++) {
      var chave = chaveLegendaObraPonto(dadosLista[i]);
      if (chave === 'OaeObra' || chave === 'PonteObra' || chave === 'BueiroObra' || chave === 'Obra' || /^(Gm[ek]|Pge\d)(Oae|Ponte|Bueiro)Obra$/.test(chave)) return dadosLista[i];
    }
    for (var j = 0; j < dadosLista.length; j++) {
      var chavePlanejamento = chaveLegendaObraPonto(dadosLista[j]);
      if (chavePlanejamento === 'OaePlanejamento' || chavePlanejamento === 'OaeProjeto' || chavePlanejamento === 'PonteProjeto' || chavePlanejamento === 'BueiroProjeto' || chavePlanejamento === 'Planejamento' || /^(Gm[ek]|Pge\d)(Oae|Ponte|Bueiro)Projeto$/.test(chavePlanejamento)) return dadosLista[j];
    }
    return dadosLista[0];
  }

  function criarHtmlSimboloObraPonto(classe, classeExtra, iconeSrc, quantidadeItens) {
    var classes = ['obra-ponto-simbolo'];
    if (classeExtra) classes.push(classeExtra);
    if (classe) classes.push(classe);
    var badge = quantidadeItens > 1 ?
      '<span class="obra-ponto-badge">' + escapeHtml(quantidadeItens) + '</span>' :
      '';

    if (iconeSrc) {
      return '<span class="' + classes.join(' ') + '">' +
        badge +
        '<img src="' + escapeHtml(iconeSrc) + '" alt="" aria-hidden="true" />' +
      '</span>';
    }

    return '<span class="' + classes.join(' ') + '">' +
      badge +
      '<svg viewBox="0 0 268.18307 268.18396" aria-hidden="true" focusable="false">' +
        '<g transform="translate(-511.05083,580.11813)">' +
          '<path fill="var(--obra-ponto-fill)" fill-opacity="1" d="m 640.89944,-312.84081 c -2.34343,-1.27137 -124.35457,-123.00021 -127.42572,-127.13088 -2.80683,-3.77514 -3.18674,-7.56496 -1.07818,-10.75574 2.27986,-3.45002 125.74826,-126.89418 128.24864,-128.22348 2.91343,-1.54889 6.08942,-1.55642 9.02824,-0.0214 2.6714,1.39535 126.92093,125.61018 128.51354,128.47769 1.49348,2.68893 1.3778,6.69768 -0.26493,9.18355 -2.27987,3.45003 -125.74824,126.89419 -128.24861,128.22349 -2.70759,1.43944 -6.38403,1.54285 -8.77298,0.24677 z"/>' +
          '<path fill="currentColor" d="m 643.55505,-568.15193 c -5.90332,0.84574 -9.46768,4.85646 -13.49375,8.88254 l -15.34583,15.34583 -67.73333,67.73334 -16.13959,16.13958 c -4.24629,4.2463 -8.66487,8.80651 -7.86176,15.34584 1.10312,8.98202 10.60192,15.44017 16.59301,21.43126 l 45.50833,45.50833 41.27501,41.27501 c 5.4398,5.43981 11.39237,13.69469 20.10833,12.62426 5.88756,-0.72307 9.49533,-4.6571 13.49375,-8.65551 l 15.34583,-15.34584 67.99792,-67.99792 16.13959,-16.13958 c 4.24199,-4.24199 8.66344,-8.81814 7.86176,-15.34585 -1.10311,-8.98201 -10.60192,-15.44016 -16.59301,-21.43125 l -45.50834,-45.50833 -41.53958,-41.53959 c -5.44571,-5.44571 -11.37568,-13.5732 -20.10834,-12.32212 m 0,5.79369 c 7.3523,-1.22774 13.18051,7.80269 17.72709,12.34926 l 41.80417,41.80417 43.12708,43.12709 10.58333,10.58333 c 2.05803,2.05803 4.34183,4.07899 4.7137,7.14375 0.60783,5.00942 -2.79632,7.87222 -6.03661,11.11251 l -17.72709,17.72709 -65.35208,65.35209 -16.66875,16.66875 c -2.57409,2.57408 -5.17675,6.15527 -8.99584,6.79301 -7.35228,1.22775 -13.18051,-7.80269 -17.72708,-12.34926 l -41.80417,-41.80417 -43.12708,-43.12709 -10.58333,-10.58333 c -2.05803,-2.05803 -4.34185,-4.07899 -4.71371,-7.14376 -0.60782,-5.00942 2.79632,-7.8722 6.03662,-11.1125 l 17.72708,-17.72709 65.35209,-65.35209 16.66875,-16.66875 c 2.57408,-2.57408 5.17676,-6.15528 8.99583,-6.79301 m -39.95209,62.88468 c 2.93303,7.04287 8.59625,13.56279 10.6793,20.90209 0.58852,2.07356 0.16862,4.73414 0.16862,6.87917 v 14.2875 29.63334 c 0,4.47941 0.84252,9.91225 -0.1033,14.2875 -1.62753,7.52868 -9.13138,13.6056 -10.48003,21.16667 l 17.72709,9.26042 c 3.09961,-5.31063 5.67266,-10.96561 8.54547,-16.40417 1.47757,-2.79721 3.74647,-5.92419 4.53629,-8.99583 0.56091,-2.18136 0.1474,-4.8998 0.1474,-7.14375 v -14.55209 -36.77709 c 0,-5.03062 1.10433,-11.53622 -0.1474,-16.40417 -0.4847,-1.885 -1.79726,-3.83585 -2.70503,-5.55625 -2.60262,-4.93247 -5.14262,-9.89825 -7.77418,-14.81667 -0.60566,-1.132 -1.57431,-4.46746 -2.92348,-4.81109 -1.30583,-0.3326 -3.57083,1.53045 -4.70616,2.09994 -4.36032,2.18717 -8.75263,4.48378 -12.96459,6.94448 m 82.81459,106.89169 c -1.47148,-5.09824 -5.1193,-10.3894 -7.62963,-15.08125 -0.96813,-1.80947 -2.41265,-3.79596 -2.85039,-5.82084 -0.94584,-4.37523 -0.10331,-9.8081 -0.10331,-14.2875 v -29.63334 -14.2875 c 0,-2.14503 -0.4199,-4.80561 0.16863,-6.87917 2.08395,-7.34238 7.73435,-13.86592 10.67929,-20.90209 -4.05973,-2.6774 -8.68629,-4.64701 -12.96459,-6.96083 -1.12735,-0.6097 -3.35538,-2.42816 -4.70615,-2.08359 -1.31102,0.33443 -2.20229,3.46045 -2.81446,4.54651 -2.67746,4.75011 -5.18228,9.67727 -7.62596,14.55208 -0.96123,1.91754 -2.48673,3.99286 -2.96963,6.08542 -0.53072,2.29979 -0.14005,5.05499 -0.14005,7.40833 v 14.55209 50.27084 c 2.5e-4,3.67019 1.99589,6.64159 3.74093,9.78959 2.0142,3.63356 3.83674,7.4088 5.71956,11.1125 0.75622,1.48757 2.25613,5.90761 3.82502,6.55089 1.23756,0.5074 3.66574,-1.35425 4.70616,-1.94069 4.26056,-2.4015 8.87905,-4.29704 12.96458,-6.99145 z"/>' +
        '</g>' +
      '</svg>' +
    '</span>';
  }

  function pontoEmAnel(lon, lat, anel) {
    var dentro = false;
    for (var i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      var xi = anel[i][0], yi = anel[i][1];
      var xj = anel[j][0], yj = anel[j][1];
      var cruza = ((yi > lat) !== (yj > lat)) &&
        (lon < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
      if (cruza) dentro = !dentro;
    }
    return dentro;
  }

  function pontoEmPoligonoFeature(lon, lat, feature) {
    var geom = feature && feature.geometry;
    if (!geom || !geom.coordinates) return false;
    var poligonos = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;

    for (var i = 0; i < poligonos.length; i++) {
      var poligono = poligonos[i];
      if (!poligono || !poligono.length) continue;
      if (!pontoEmAnel(lon, lat, poligono[0])) continue;

      var emBuraco = false;
      for (var j = 1; j < poligono.length; j++) {
        if (pontoEmAnel(lon, lat, poligono[j])) {
          emBuraco = true;
          break;
        }
      }

      if (!emBuraco) return true;
    }

    return false;
  }

  function pontoDentroSelecaoMunicipios(lon, lat, featuresMunicipios) {
    var manutencao = poligonosManutencaoSelecionados();
    if (regioesSelecionadas('rgManSelect').length && !manutencao.some(function(f) { return pontoEmPoligonoFeature(lon, lat, f); })) return false;
    if (temFiltroAreaInfluencia() && !featuresAreaInfluenciaSelecionada().some(function(f) { return pontoEmPoligonoFeature(lon, lat, f); })) return false;
    if (!featuresMunicipios || !featuresMunicipios.length) return !temFiltroGeografico() && !document.getElementById('municipioSelect').value;
    if (municipiosData && featuresMunicipios.length >= municipiosData.features.length) return true;

    for (var i = 0; i < featuresMunicipios.length; i++) {
      if (pontoEmPoligonoFeature(lon, lat, featuresMunicipios[i])) return true;
    }

    return false;
  }

  function criarCamadaObrasPontos() {
    if (L.markerClusterGroup) {
      var grupoCluster = L.markerClusterGroup({
        pane: 'oaePane',
        clusterPane: 'oaePane',
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        zoomToBoundsOnClick: true,
        disableClusteringAtZoom: 13,
        maxClusterRadius: function(zoom) {
          if (zoom <= 7) return 40;
          if (zoom <= 9) return 25;
          if (zoom <= 11) return 10;
          return 2;
        },
        iconCreateFunction: function(cluster) {
          var markers = cluster.getAllChildMarkers();
          var total = 0;
          for (var i = 0; i < markers.length; i++) {
            total += Number(markers[i]._quantidadeObrasPontos || 1);
          }
          var tamanho = total >= 100 ? 'grande' : total >= 10 ? 'medio' : 'pequeno';
          return L.divIcon({
            html: '<span>' + total + '</span>',
            className: 'obras-pontos-cluster obras-pontos-cluster-' + tamanho,
            iconSize: L.point(34, 34)
          });
        }
      });
      grupoCluster.on('animationend spiderfied unspiderfied clusterclick', agendarAtualizacaoIconesAeroObras);
      return grupoCluster;
    }

    return L.layerGroup();
  }

  function criarIconeClusterProxy() {
    return L.divIcon({
      className: 'obra-ponto-cluster-proxy',
      html: '',
      iconSize: [1, 1],
      iconAnchor: [0, 0]
    });
  }

  function atualizarVisibilidadeIconesAeroObras() {
    if (!aeroObrasIconLayer || !obrasPontosLayer || !obrasPontosLayer.getVisibleParent) return;

    for (var i = 0; i < aeroObrasClusterRefs.length; i++) {
      var ref = aeroObrasClusterRefs[i];
      var visivel = obrasPontosLayer.getVisibleParent(ref.proxy) === ref.proxy;
      for (var m = 0; m < ref.markers.length; m++) {
        var marker = ref.markers[m];
        if (visivel && !aeroObrasIconLayer.hasLayer(marker)) {
          aeroObrasIconLayer.addLayer(marker);
        } else if (!visivel && aeroObrasIconLayer.hasLayer(marker)) {
          aeroObrasIconLayer.removeLayer(marker);
        }
      }
    }
  }

  function agendarAtualizacaoIconesAeroObras() {
    setTimeout(atualizarVisibilidadeIconesAeroObras, 0);
    setTimeout(atualizarVisibilidadeIconesAeroObras, 160);
    setTimeout(atualizarVisibilidadeIconesAeroObras, 320);
  }

  function desenharObrasPontos(rodoviaSelecionada, sreSelecionado, propostaSelecionada, featuresMunicipios) {
    if (obrasPontosLayer) {
      map.removeLayer(obrasPontosLayer);
      obrasPontosLayer = null;
    }

    var tiposVisiveis = {};
    var tiposVisiveisDor = {};
    var tiposVisiveisDma = {};
    var tiposVisiveisDpl = {};
    var tiposVisiveisDpj = {};
    var tiposVisiveisDoc = {};
    var tiposVisiveisDsv = {};
    var tiposVisiveisGme = {};
    var tiposVisiveisGmk = {};
    // Origens da Base Geral do PGE (PGE1, GPP, PGE3, PGE4): legenda própria cada uma (legendaPge1, legendaGpp...).
    var tiposVisiveisPge = {};
    Object.keys(EIXOS_PGE).forEach(function(e) { tiposVisiveisPge[EIXOS_PGE[e]] = {}; });
    var total = 0;

    obrasPontosLayer = criarCamadaObrasPontos();

    if (!obrasPontosData || !obrasPontosData.features || !algumaOrigemObraPontoAtiva()) {
      return {
        total: total,
        legenda: tiposVisiveis,
        legendaDor: tiposVisiveisDor,
        legendaDma: tiposVisiveisDma,
        legendaDpl: tiposVisiveisDpl,
        legendaDpj: tiposVisiveisDpj,
        legendaDoc: tiposVisiveisDoc,
        legendaDsv: tiposVisiveisDsv,
        legendaGme: tiposVisiveisGme,
        legendaGmk: tiposVisiveisGmk,
        legendaPge: tiposVisiveisPge
      };
    }

    for (var i = 0; i < obrasPontosData.features.length; i++) {
      var feature = obrasPontosData.features[i];
      var p = feature.properties || {};
      var dadosFiltrados = dadosObrasPontosFiltrados(feature, propostaSelecionada);
      if (!dadosFiltrados.length) continue;
      if (rodoviaSelecionada && nomeRodoviaFeature(feature) !== rodoviaSelecionada) continue;
      if (sreSelecionado && nomeSREFeature(feature) !== sreSelecionado) continue;

      var coords = feature.geometry && feature.geometry.coordinates;
      if (!coords || coords.length < 2) continue;
      if (!pontoDentroSelecaoMunicipios(coords[0], coords[1], featuresMunicipios)) continue;

      for (var d = 0; d < dadosFiltrados.length; d++) {
        var itemFiltrado = dadosFiltrados[d];
        var tipoLegenda = chaveLegendaObraPonto(itemFiltrado);
        var origemLegenda = origemObraPonto(itemFiltrado);
        anotarLegendaObra(itemFiltrado.IDCOD, origemLegendaObraPonto(itemFiltrado), chaveLegendaPontoFiltro(itemFiltrado));
        if (origemLegenda === 'DOC') tiposVisiveisDoc[tipoLegenda] = true;
        else if (origemLegenda === 'DSV') tiposVisiveisDsv[tipoLegenda] = true;
        else if (origemLegenda === 'GME') registrarFaseLegendaPge(tiposVisiveisGme, itemFiltrado, tipoLegenda);
        else if (origemLegenda === 'GMK') registrarFaseLegendaPge(tiposVisiveisGmk, itemFiltrado, tipoLegenda);
        else if (tiposVisiveisPge[origemLegenda]) registrarFaseLegendaPge(tiposVisiveisPge[origemLegenda], itemFiltrado, tipoLegenda);
        else if (origemLegenda === 'DOR') tiposVisiveisDor[tipoLegenda] = true;
        else if (origemLegenda === 'DMA') tiposVisiveisDma[tipoLegenda] = true;
        else if (origemLegenda === 'DPL') tiposVisiveisDpl[tipoLegenda] = true;
        else if (origemLegenda === 'DPJ') tiposVisiveisDpj[tipoLegenda] = true;
        else tiposVisiveis[tipoLegenda] = true;
      }

      if (filtroLegendaAtivo()) {
        dadosFiltrados = dadosFiltrados.filter(function(it) { return passaFiltroLegenda(origemLegendaObraPonto(it), chaveLegendaPontoFiltro(it)); });
        if (!dadosFiltrados.length) continue;
      }

      var dados = dadosPrincipalObraPonto(dadosFiltrados);

      var marker = L.marker([coords[1], coords[0]], {
        pane: 'oaePane',
        icon: criarIconeObraPonto(dados, dadosFiltrados.length),
        title: valorSeguro(feature, 'trecho') + ' - ' + ((dados && dados.ETAPA) || '')
      });

      vincularPopupNoPonto(marker, construirPopupObraPonto(feature));
      marker._quantidadeObrasPontos = dadosFiltrados.length;
      marker.on('click', function(f) {
        return function() {
          piscarFeatureClicada(f);
          atualizarPainelInferiorObraPonto(f);
        };
      }(feature));

      obrasPontosLayer.addLayer(marker);
      total++;
    }

    return {
      total: total,
      legenda: tiposVisiveis,
      legendaDor: tiposVisiveisDor,
      legendaDma: tiposVisiveisDma,
      legendaDpl: tiposVisiveisDpl,
      legendaDpj: tiposVisiveisDpj,
      legendaDoc: tiposVisiveisDoc,
        legendaDsv: tiposVisiveisDsv,
        legendaGme: tiposVisiveisGme,
        legendaGmk: tiposVisiveisGmk,
        legendaPge: tiposVisiveisPge
    };
  }

  var CAMPOS_ORIGEM_MUNICIPAL = [
    { chave: 'IDCOD', rotulo: 'Código' },
    { chave: 'MUNICIPIO', rotulo: 'Município' },
    { chave: 'INTERVENCAO', rotulo: 'Intervenção' },
    { chave: 'ETAPA', rotulo: 'Etapa' },
    { chave: 'STATUS', rotulo: 'Status' },
    { chave: 'AREA_CONTRATADA_M2', rotulo: 'Área contratada (m²)' },
    { chave: 'AREA_EXECUTADA_M2', rotulo: 'Área executada (m²)' },
    { chave: 'HORAS_PAGAS', rotulo: 'Horas pagas' },
    { chave: 'LOTE', rotulo: 'Lote' },
    { chave: 'CONTRATO', rotulo: 'Contrato' },
    { chave: 'SEI', rotulo: 'Processo' },
    { chave: 'DESCRICAO', rotulo: 'Trecho' },
    { chave: 'ATUALIZACAO', rotulo: 'Atualização' }
  ];

  function construirPopupOrigemMunicipal(feature, origem) {
    var dados = dadosMunicipaisFiltrados(feature, origem);
    var html = cabecalhoPopup('Município atendido · ' + origem, valorSeguro(feature, 'NM_MUN'), '');
    html += contagemObrasPopup(dados.length, 'neste município');
    for (var i = 0; i < dados.length; i++) html += cartaoObraPopup(dados[i], { ocultar: ['MUNICIPIO'] });
    return html;
  }

  function atualizarPainelInferiorOrigemMunicipal(feature) {
    var html = '';
    Object.keys(ORIGENS_MUNICIPAIS).forEach(function(origem) {
      if (!servicosAtivos[origem]) return;
      var dados = dadosMunicipaisFiltrados(feature, origem);
      html += tabelaRegistrosHtml('Dados ' + origem + ' - ' + valorSeguro(feature, 'NM_MUN'), dados, CAMPOS_ORIGEM_MUNICIPAL);
    });
    if (html) html += htmlAcoesTabelaCompleta('municipal');
    document.getElementById('painelTabelaConteudo').innerHTML = html || '<em>Nenhum dado encontrado para este município.</em>';
  }

  // Contorno dos municipios com registros das origens municipais (GMM, GMP), respeitando os filtros de municipio e regioes.
  function desenharOrigensMunicipais(featuresMunicipios) {
    var totais = {};
    // GMP primeiro e GMM por cima quando o municipio tem as duas origens.
    ['GMP', 'GMM'].forEach(function(origem) {
      var features = municipiosComOrigem(origem, featuresMunicipios);
      totais[origem] = features.length;
      if (!features.length || !passaFiltroLegenda(origem, 'municipal')) return;
      var camada = L.geoJSON({ type: 'FeatureCollection', features: features }, {
        pane: 'origensMunicipaisPane',
        style: function() { return Object.assign({}, ORIGENS_MUNICIPAIS[origem]); },
        onEachFeature: function(feature, layer) {
          vincularPopupComAreaClique(layer, function() { return construirPopupOrigemMunicipal(feature, origem); });
          layer.on('click', function() { atualizarPainelInferiorOrigemMunicipal(feature); });
        }
      }).addTo(map);
      regraLayers.push(camada);
    });
    return totais;
  }

  function desenharObrasAero(featuresMunicipios) {
    var legendasDor = {};
    var legendasDma = {};
    var legendasDpj = {};
    var total = 0;
    var totalCluster = 0;
    var countDor = 0;
    var countDma = 0;
    var countDpj = 0;

    if (!aeroObrasData || !aeroObrasData.features || !algumaOrigemObraAeroAtiva()) {
      return { total: total, totalCluster: totalCluster, countDor: countDor, countDma: countDma, countDpj: countDpj, legendaDor: legendasDor, legendaDma: legendasDma, legendaDpj: legendasDpj };
    }

    if (!obrasPontosLayer) obrasPontosLayer = criarCamadaObrasPontos();
    aeroObrasIconLayer = L.layerGroup();
    aeroObrasClusterRefs = [];

    for (var i = 0; i < aeroObrasData.features.length; i++) {
      var feature = aeroObrasData.features[i];
      var p = feature.properties || {};
      var dadosFiltrados = dadosObrasAeroFiltrados(feature);
      if (!dadosFiltrados.length) continue;

      var coords = feature.geometry && feature.geometry.coordinates;
      if (!coords || coords.length < 2) continue;
      if (!pontoDentroSelecaoMunicipios(coords[0], coords[1], featuresMunicipios)) continue;

      var markersAero = [];

      for (var d = 0; d < dadosFiltrados.length; d++) {
        var dados = dadosFiltrados[d];
        var origem = origemObraPonto(dados);
        var tipoLegenda = chaveLegendaObraPonto(dados);
        if (origem === 'DOR') {
          legendasDor[tipoLegenda] = true;
          countDor++;
        } else if (origem === 'DMA') {
          legendasDma[tipoLegenda] = true;
          countDma++;
        } else if (origem === 'DPJ') {
          legendasDpj[tipoLegenda] = true;
          countDpj++;
        }
        anotarLegendaObra(dados.IDCOD, origem, chaveLegendaPontoFiltro(dados));
        if (!passaFiltroLegenda(origem, chaveLegendaPontoFiltro(dados))) continue;

        var marker = L.marker([coords[1], coords[0]], {
          pane: 'oaePane',
          icon: criarIconeObraPonto(dados, 1, {
            usarIconeImagem: true,
            offset: 'direita',
            indiceOffset: d
          }),
          title: (p.NOME || p.MUNICIPIO || '') + ' - ' + origem
        });

        vincularPopupNoPonto(marker, construirPopupObraAero(feature, dados));
        marker._quantidadeObrasPontos = 1;
        marker.on('click', function(f, item) {
          return function() {
            piscarFeatureClicada(f);
            atualizarPainelInferiorObraAero(f, item);
          };
        }(feature, dados));

        aeroObrasIconLayer.addLayer(marker);
        markersAero.push(marker);
        total++;
      }

      if (!markersAero.length) continue;   // todos fora do filtro da legenda
      var proxy = L.marker([coords[1], coords[0]], {
        pane: 'oaePane',
        interactive: false,
        icon: criarIconeClusterProxy()
      });
      proxy._quantidadeObrasPontos = 1;
      obrasPontosLayer.addLayer(proxy);
      aeroObrasClusterRefs.push({
        proxy: proxy,
        markers: markersAero
      });
      totalCluster++;
    }

    agendarAtualizacaoIconesAeroObras();
    return { total: total, totalCluster: totalCluster, countDor: countDor, countDma: countDma, countDpj: countDpj, legendaDor: legendasDor, legendaDma: legendasDma, legendaDpj: legendasDpj };
  }

  // --- OBRAS NO MESMO TRECHO: TRACEJADO ALTERNADO (VER. 3.9, 13/11/2026) ---
  // Antes cada trecho mostrava uma obra só por origem (a primeira da lista): numa sobreposição (ex.: OB26-01518
  // Duplicação e OB26-01574 Restauração no TRE0051) a outra só aparecia desligando a primeira. Agora cada obra do
  // trecho vira uma linha própria (__DADOS_IDX = qual registro desenhar) e as linhas do mesmo trecho, de qualquer
  // origem, se alternam em traços de TRACO_SOBREPOSICAO px sobre o mesmo traçado, cada traço com a cor e o estilo da
  // sua obra (__OFFSET_IDX/__OFFSET_N -> dashArray/dashOffset); sombra única por baixo (sombraDasFaixas) e popup
  // com todas as obras do trecho (__OBRAS_TRECHO). Testados e descartados na homologação: lado a lado (offset),
  // faixas coladas e linha única magenta.
  var TRACO_SOBREPOSICAO = 18;
  function copiaFeicaoLinha(f) {
    return { type: f.type || 'Feature', id: f.id, properties: Object.assign({}, f.properties || {}), geometry: f.geometry };
  }
  function escolherDadosLinha(lista, f) {
    var i = f && f.properties ? f.properties.__DADOS_IDX : null;
    return (i != null && lista[i]) || lista[0];
  }
  function fontesLinhasObras() {
    return {
      DOR: [dadosDorDaFeatureFiltrados, estiloDor], DMA: [dadosDmaDaFeatureFiltrados, estiloDma],
      DPL: [dadosDplDaFeatureFiltrados, estiloDpl], DPJ: [dadosDpjDaFeatureFiltrados, estiloDpj],
      TARE: [dadosTareDaFeatureFiltrados, estiloTare]
    };
  }
  // origem, registro e estilo que a linha desenha (o mesmo que o laço principal escolhe)
  function obraDaLinha(f) {
    var o = origemIntervencaoFeature(f);
    if (o === 'FUNDEINFRA') {
      var df = dadosFundeinfraDaFeature(f);
      return df ? { origem: o, dados: df, estilo: estiloFundeinfra(df) } : null;
    }
    var fonte = fontesLinhasObras()[o];
    if (!fonte) return null;
    var d = escolherDadosLinha(fonte[0](f, servicoFiltroAtivo, ''), f);
    return d ? { origem: o, dados: d, estilo: fonte[1](d) } : null;
  }
  // ordem fixa das obras no trecho (origem, tipo, código)
  var ORDEM_ORIGEM_FAIXA = { FUNDEINFRA: 0, DOR: 1, DMA: 2, DPJ: 3, DPL: 4, TARE: 5 };
  function chaveOrdemFaixa(ob) {
    return (ORDEM_ORIGEM_FAIXA[ob.origem] != null ? ORDEM_ORIGEM_FAIXA[ob.origem] : 9) + '|' + (ob.estilo.legenda || '') + '|' + (ob.dados.IDCOD || '');
  }
  function ajustarSobreposicao(grupo) {
    (function percorrer(camadas) {
      camadas.forEach(function(c) {
        if (c.getLayers) { percorrer(c.getLayers()); return; }
        var p = c.feature && c.feature.properties;
        if (!p || !(p.__OFFSET_N > 1) || !c.setStyle) return;
        var n = p.__OFFSET_N, i = p.__OFFSET_IDX;
        if (c.options.color === '#111827') { c.setStyle({ opacity: 0 }); return; }   // sombra: uma só, em sombraDasFaixas
        // traço desta obra e espaço do tamanho dos traços das outras; o deslocamento põe cada obra na sua vez
        c.setStyle({ dashArray: TRACO_SOBREPOSICAO + ' ' + (TRACO_SOBREPOSICAO * (n - 1)), dashOffset: String(-i * TRACO_SOBREPOSICAO), lineCap: 'butt' });
      });
    })(grupo.getLayers ? grupo.getLayers() : [grupo]);
  }
  // Sombra única de cada trecho sobreposto, numa camada abaixo de todas as obras (se ficasse na camada de uma das
  // obras, podia cobrir os traços da outra, desenhada antes).
  function sombraDasFaixas(grupos) {
    var feicoes = [];
    Object.keys(grupos).forEach(function(k) {
      grupos[k].features.forEach(function(f) { if (f.properties && f.properties.__OFFSET_N > 1 && f.properties.__OFFSET_IDX === 0) feicoes.push(f); });
    });
    if (!feicoes.length) return null;
    return L.geoJSON({ type: 'FeatureCollection', features: feicoes }, { pane: 'sombraFaixasPane', interactive: false,
      style: function() { return { color: '#111827', weight: 14, opacity: 0.24, lineCap: 'round', lineJoin: 'round' }; } });
  }
  function obrasLadoALado(linhas) {
    var fontes = fontesLinhasObras();
    var saida = [];
    linhas.forEach(function(f) {
      var o = origemIntervencaoFeature(f), fonte = fontes[o];
      if (!fonte || !servicosAtivos[o]) { saida.push(f); return; }
      var vistos = {}, indices = [];
      fonte[0](f, servicoFiltroAtivo, '').forEach(function(d, i) {
        var id = (d && d.IDCOD) || ('#' + i);
        if (vistos[id]) return;
        vistos[id] = true;
        anotarLegendaObra(d && d.IDCOD, o, fonte[1](d).legenda);
        if (passaFiltroLegenda(o, fonte[1](d).legenda)) indices.push(i);
      });
      if (indices.length < 2) {
        if (indices.length === 1 && indices[0] !== 0) { var u = copiaFeicaoLinha(f); u.properties.__DADOS_IDX = indices[0]; saida.push(u); }
        else saida.push(f);
        return;
      }
      indices.forEach(function(i) { var c = copiaFeicaoLinha(f); c.properties.__DADOS_IDX = i; saida.push(c); });
    });
    var porTrecho = {}, obraDe = {};
    saida.forEach(function(f, n) {
      var ob = obraDaLinha(f);
      if (!ob || !passaFiltroLegenda(ob.origem, ob.estilo.legenda)) return;   // a que não aparece não conta
      obraDe[n] = ob;
      var k = chaveGeometriaSRE(f) || valorSeguro(f, 'GEOCOD');
      if (k) (porTrecho[k] = porTrecho[k] || []).push(n);
    });
    Object.keys(porTrecho).forEach(function(k) {
      var g = porTrecho[k];
      if (g.length < 2) return;
      g.sort(function(a, b) { return chaveOrdemFaixa(obraDe[a]).localeCompare(chaveOrdemFaixa(obraDe[b])); });
      var obras = [], vistos = {};
      g.forEach(function(n) {
        var d = obraDe[n].dados, id = d.IDCOD || ('#' + n);
        if (!vistos[id]) { vistos[id] = true; obras.push(d); }
      });
      g.forEach(function(n, i) {
        var c = copiaFeicaoLinha(saida[n]);
        c.properties.__OFFSET_IDX = i; c.properties.__OFFSET_N = g.length;
        if (obras.length > 1) c.properties.__OBRAS_TRECHO = obras;   // popup com todas as obras do trecho
        saida[n] = c;
      });
    });
    return saida;
  }

    function desenharLinhasEPontos(featuresMunicipios) {
    limparCamadasRegras();

    if (oaeLayer) {
      map.removeLayer(oaeLayer);
      oaeLayer = null;
    }

    var situacoesFedVisiveis = desenharSNV();
    var situacoesEstVisiveis = desenharSREBase();

    var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
    var sreSelecionado = document.getElementById('sreSelect').value;
    var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
    var resultadoObrasPontos = desenharObrasPontos(rodoviaSelecionada, sreSelecionado, propostaSelecionada, featuresMunicipios);
    var resultadoObrasAero = desenharObrasAero(featuresMunicipios);
    var totalObrasPontos = resultadoObrasPontos.total;
    var totaisOrigensMunicipais = desenharOrigensMunicipais(featuresMunicipios);

    if (obrasPontosLayer && totalObrasPontos + resultadoObrasAero.totalCluster > 0) {
      obrasPontosLayer.addTo(map);
      if (aeroObrasIconLayer) aeroObrasIconLayer.addTo(map);
      atualizarVisibilidadeIconesAeroObras();
    }

    var linhasBase = [];
    var linksFundIncluidos = {};

        // --- FUNDEINFRA ---
    if (sreData && sreData.features && servicosAtivos.FUNDEINFRA) {
      for (var j = 0; j < sreData.features.length; j++) {
        var f = sreData.features[j];
        var link = valorSeguro(f, 'LINK_FUND');
        if (!link) continue;
        var dadosF = dadosFundeinfraDaFeature(f);
        if (!dadosF) continue;
        if (servicoFiltroAtivo && dadosF.INTERVENCAO !== servicoFiltroAtivo) continue;
        if (rodoviaSelecionada && nomeRodoviaFeature(f) !== rodoviaSelecionada) continue;
        if (sreSelecionado && nomeSREFeature(f) !== sreSelecionado) continue;
        if (propostaSelecionada) {
          if (!dadosF || String(dadosF.PROPOSTA) !== String(propostaSelecionada)) continue;
        }
        linhasBase.push(featureComOrigemIntervencao(f, 'FUNDEINFRA'));
        linksFundIncluidos[String(link)] = true;
      }
    }

    // --- DOR (não inclui features que já entraram como FUNDEINFRA) ---
    if (sreData && sreData.features && servicosAtivos.DOR) {
      for (var d = 0; d < sreData.features.length; d++) {
        var fd = sreData.features[d];
        var linkDor = valorSeguro(fd, 'LINK_DOR');
        if (!linkDor) continue;
        var dadosDFiltrados = dadosDorDaFeatureFiltrados(fd, servicoFiltroAtivo, '');
        if (!dadosDFiltrados.length) continue;
        // Se já tem LINK_FUND e FUNDEINFRA está ativo, pula (prioridade FUNDEINFRA)
        if (servicosAtivos.FUNDEINFRA && valorSeguro(fd, 'LINK_FUND') && linksFundIncluidos[String(valorSeguro(fd, 'LINK_FUND'))]) continue;
        if (obraEntraComoTare(fd, linkDor)) continue;
        if (rodoviaSelecionada && nomeRodoviaFeature(fd) !== rodoviaSelecionada) continue;
        if (sreSelecionado && nomeSREFeature(fd) !== sreSelecionado) continue;
        linhasBase.push(featureComOrigemIntervencao(fd, 'DOR'));
      }
    }

    // --- DMA (independente da DOR, mesmo quando compartilham a mesma geometria) ---
    if (sreData && sreData.features && servicosAtivos.DMA) {
      for (var dm = 0; dm < sreData.features.length; dm++) {
        var fdm = sreData.features[dm];
        var linkDma = valorSeguro(fdm, 'LINK_DMA');
        if (!linkDma) continue;
        var dadosDmaFiltrados = dadosDmaDaFeatureFiltrados(fdm, servicoFiltroAtivo, '');
        if (!dadosDmaFiltrados.length) continue;
        if (servicosAtivos.FUNDEINFRA && valorSeguro(fdm, 'LINK_FUND') && linksFundIncluidos[String(valorSeguro(fdm, 'LINK_FUND'))]) continue;
        if (rodoviaSelecionada && nomeRodoviaFeature(fdm) !== rodoviaSelecionada) continue;
        if (sreSelecionado && nomeSREFeature(fdm) !== sreSelecionado) continue;
        linhasBase.push(featureComOrigemIntervencao(fdm, 'DMA'));
      }
    }

    // --- DPL (independente das demais origens, mesmo quando compartilham a mesma geometria) ---
    if (sreData && sreData.features && servicosAtivos.DPL) {
      for (var dp = 0; dp < sreData.features.length; dp++) {
        var fdp = sreData.features[dp];
        var linkDpl = valorSeguro(fdp, 'LINK_DPL');
        if (!linkDpl) continue;
        var dadosDplFiltrados = dadosDplDaFeatureFiltrados(fdp, servicoFiltroAtivo, '');
        if (!dadosDplFiltrados.length) continue;
        if (servicosAtivos.FUNDEINFRA && valorSeguro(fdp, 'LINK_FUND') && linksFundIncluidos[String(valorSeguro(fdp, 'LINK_FUND'))]) continue;
        if (rodoviaSelecionada && nomeRodoviaFeature(fdp) !== rodoviaSelecionada) continue;
        if (sreSelecionado && nomeSREFeature(fdp) !== sreSelecionado) continue;
        linhasBase.push(featureComOrigemIntervencao(fdp, 'DPL'));
      }
    }

    // --- DPJ (independente das demais origens, mesmo quando compartilham a mesma geometria) ---
    if (sreData && sreData.features && servicosAtivos.DPJ) {
      for (var dj = 0; dj < sreData.features.length; dj++) {
        var fdj = sreData.features[dj];
        var linkDpj = valorSeguro(fdj, 'LINK_DPJ');
        if (!linkDpj) continue;
        var dadosDpjFiltrados = dadosDpjDaFeatureFiltrados(fdj, servicoFiltroAtivo, '');
        if (!dadosDpjFiltrados.length) continue;
        if (servicosAtivos.FUNDEINFRA && valorSeguro(fdj, 'LINK_FUND') && linksFundIncluidos[String(valorSeguro(fdj, 'LINK_FUND'))]) continue;
        if (obraEntraComoTare(fdj, linkDpj)) continue;
        if (rodoviaSelecionada && nomeRodoviaFeature(fdj) !== rodoviaSelecionada) continue;
        if (sreSelecionado && nomeSREFeature(fdj) !== sreSelecionado) continue;
        linhasBase.push(featureComOrigemIntervencao(fdj, 'DPJ'));
      }
    }

    // --- TARE (independente das demais origens, mesmo quando compartilham a mesma geometria) ---
    if (sreData && sreData.features && servicosAtivos.TARE) {
      for (var dt = 0; dt < sreData.features.length; dt++) {
        var fdt = sreData.features[dt];
        var linkTare = valorSeguro(fdt, 'LINK_TARE');
        if (!linkTare) continue;
        var dadosTareFiltrados = dadosTareDaFeatureFiltrados(fdt, servicoFiltroAtivo, '');
        if (!dadosTareFiltrados.length) continue;
        if (servicosAtivos.FUNDEINFRA && valorSeguro(fdt, 'LINK_FUND') && linksFundIncluidos[String(valorSeguro(fdt, 'LINK_FUND'))]) continue;
        if (rodoviaSelecionada && nomeRodoviaFeature(fdt) !== rodoviaSelecionada) continue;
        if (sreSelecionado && nomeSREFeature(fdt) !== sreSelecionado) continue;
        linhasBase.push(featureComOrigemIntervencao(fdt, 'TARE'));
      }
    }

    // Valores maiores são desenhados por último (ficam por cima). Ordem de
    // prioridade visual: FUNDEINFRA, DOR, DMA, DPJ, DPL, TARE (FUNDEINFRA acima de todas).
    var ordemOrigensLineares = { TARE: -1, DPL: 0, DPJ: 1, DMA: 2, DOR: 3, FUNDEINFRA: 4 };
    linhasBase = linhasBase.filter(featureAtendeRegioes);
    linhasBase.sort(function(a, b) {
      return ordemOrigensLineares[origemIntervencaoFeature(a)] - ordemOrigensLineares[origemIntervencaoFeature(b)];
    });
    var linhasOriginais = linhasBase;   // contadores das origens continuam por trecho
    linhasBase = obrasLadoALado(linhasBase);

        var grupos = {};
    var servicosVisiveis = {};
    var servicosVisiveisDor = {};
    var servicosVisiveisDma = {};
    var servicosVisiveisDpl = {};
    var servicosVisiveisDpj = {};
    var servicosVisiveisTare = {};
    var idsUnicos = {};

        for (var k = 0; k < linhasBase.length; k++) {
      var feat = linhasBase[k];
      var linkFund = valorSeguro(feat, 'LINK_FUND');
      var linkDor = valorSeguro(feat, 'LINK_DOR');
      var linkDma = valorSeguro(feat, 'LINK_DMA');
      var linkDpl = valorSeguro(feat, 'LINK_DPL');
      var linkDpj = valorSeguro(feat, 'LINK_DPJ');
      var linkTare = valorSeguro(feat, 'LINK_TARE');

      var dados, estilo, chaveId, origemDados;

      var origemPreferida = origemIntervencaoFeature(feat);

      if (origemPreferida === 'FUNDEINFRA' && linkFund && dadosFundeinfraDaFeature(feat) && servicosAtivos.FUNDEINFRA) {
        dados = dadosFundeinfraDaFeature(feat);
        estilo = estiloFundeinfra(dados);
        chaveId = 'FUND_' + String(linkFund) + '_' + k;
        origemDados = 'FUNDEINFRA';
      } else if (origemPreferida === 'DOR' && linkDor && dadosDorDaFeature(feat) && servicosAtivos.DOR) {
        dados = escolherDadosLinha(dadosDorDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosDorDaFeature(feat);
        estilo = estiloDor(dados);
        chaveId = 'DOR_' + String(linkDor) + '_' + k;
        origemDados = 'DOR';
      } else if (origemPreferida === 'DMA' && linkDma && dadosDmaDaFeature(feat) && servicosAtivos.DMA) {
        dados = escolherDadosLinha(dadosDmaDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosDmaDaFeature(feat);
        estilo = estiloDma(dados);
        chaveId = 'DMA_' + String(linkDma) + '_' + k;
        origemDados = 'DMA';
      } else if (origemPreferida === 'DPL' && linkDpl && dadosDplDaFeature(feat) && servicosAtivos.DPL) {
        dados = escolherDadosLinha(dadosDplDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosDplDaFeature(feat);
        estilo = estiloDpl(dados);
        chaveId = 'DPL_' + String(linkDpl) + '_' + k;
        origemDados = 'DPL';
      } else if (origemPreferida === 'DPJ' && linkDpj && dadosDpjDaFeature(feat) && servicosAtivos.DPJ) {
        dados = escolherDadosLinha(dadosDpjDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosDpjDaFeature(feat);
        estilo = estiloDpj(dados);
        chaveId = 'DPJ_' + String(linkDpj) + '_' + k;
        origemDados = 'DPJ';
      } else if (origemPreferida === 'TARE' && linkTare && dadosTareDaFeature(feat) && servicosAtivos.TARE) {
        dados = escolherDadosLinha(dadosTareDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosTareDaFeature(feat);
        estilo = estiloTare(dados);
        chaveId = 'TARE_' + String(linkTare) + '_' + k;
        origemDados = 'TARE';
      // Prioridade FUNDEINFRA se ambos existirem e FUNDEINFRA estiver ativo
      } else if (linkFund && dadosFundeinfraDaFeature(feat)) {
        dados = dadosFundeinfraDaFeature(feat);
        estilo = estiloFundeinfra(dados);
        chaveId = 'FUND_' + String(linkFund) + '_' + k;
        origemDados = 'FUNDEINFRA';
      } else if (linkDor && dadosDorDaFeature(feat)) {
        dados = escolherDadosLinha(dadosDorDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosDorDaFeature(feat);
        estilo = estiloDor(dados);
        chaveId = 'DOR_' + String(linkDor) + '_' + k;
        origemDados = 'DOR';
      } else if (linkDma && dadosDmaDaFeature(feat)) {
        dados = escolherDadosLinha(dadosDmaDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosDmaDaFeature(feat);
        estilo = estiloDma(dados);
        chaveId = 'DMA_' + String(linkDma) + '_' + k;
        origemDados = 'DMA';
      } else if (linkDpl && dadosDplDaFeature(feat)) {
        dados = escolherDadosLinha(dadosDplDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosDplDaFeature(feat);
        estilo = estiloDpl(dados);
        chaveId = 'DPL_' + String(linkDpl) + '_' + k;
        origemDados = 'DPL';
      } else if (linkDpj && dadosDpjDaFeature(feat)) {
        dados = escolherDadosLinha(dadosDpjDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosDpjDaFeature(feat);
        estilo = estiloDpj(dados);
        chaveId = 'DPJ_' + String(linkDpj) + '_' + k;
        origemDados = 'DPJ';
      } else if (linkTare && dadosTareDaFeature(feat)) {
        dados = escolherDadosLinha(dadosTareDaFeatureFiltrados(feat, servicoFiltroAtivo, ''), feat) || dadosTareDaFeature(feat);
        estilo = estiloTare(dados);
        chaveId = 'TARE_' + String(linkTare) + '_' + k;
        origemDados = 'TARE';
      } else {
        continue;
      }

      if (origemDados === 'FUNDEINFRA') {
        servicosVisiveis[estilo.legenda] = estilo.cor;
      } else if (origemDados === 'DMA') {
        servicosVisiveisDma[estilo.legenda] = estilo;
      } else if (origemDados === 'DPL') {
        servicosVisiveisDpl[estilo.legenda] = estilo;
      } else if (origemDados === 'DPJ') {
        servicosVisiveisDpj[estilo.legenda] = estilo;
      } else if (origemDados === 'TARE') {
        servicosVisiveisTare[estilo.legenda] = estilo;
      } else if (origemDados === 'DOR') {
        servicosVisiveisDor[estilo.legenda] = estilo;
      }
      // a legenda acima registra tudo (para poder clicar nos outros itens); o mapa só desenha o que passa no filtro
      anotarLegendaObra(dados && dados.IDCOD, origemDados, estilo.legenda);
      if (!passaFiltroLegenda(origemDados, estilo.legenda)) continue;
      var chave = estilo.legenda + '|' + estilo.cor + '|' + estilo.tipo_linha;
      if (!grupos[chave]) grupos[chave] = { features: [], estilo: estilo };
      grupos[chave].features.push(feat);
      idsUnicos[chaveId] = true;
    }

    Object.keys(grupos).forEach(function(chave) {
      var grupo = grupos[chave];
      var camada;
      if (grupo.estilo.tipo_linha === 'COM LINHA BRANCA') {
        camada = construirLayerLinhaBranca(grupo.features, grupo.estilo.cor, grupo.estilo.espessura);
      } else if (grupo.estilo.tipo_linha === 'COM LINHA BRANCA DOR') {
        camada = construirLayerLinhaBranca(grupo.features, grupo.estilo.cor, grupo.estilo.espessura);
      } else if (grupo.estilo.tipo_linha === 'COM LINHA BRANCA TRACEJADA') {
        camada = construirLayerLinhaBrancaTracejada(grupo.features, grupo.estilo.cor, grupo.estilo.espessura);
      } else {
        camada = construirLayerNormal(grupo.features, grupo.estilo.cor, grupo.estilo.espessura);
      }
      ajustarSobreposicao(camada);
      camada.addTo(map);
      regraLayers.push(camada);
    });
    var sombraFaixas = sombraDasFaixas(grupos);
    if (sombraFaixas) { sombraFaixas.addTo(map); regraLayers.push(sombraFaixas); }

    obrasLabelLayer = L.layerGroup();
    var rotulosIncluidos = {};
    for (var rl = 0; rl < linhasBase.length; rl++) {
      var featRotulo = linhasBase[rl];
      var linkFundRotulo = valorSeguro(featRotulo, 'LINK_FUND');
      var linkDorRotulo = valorSeguro(featRotulo, 'LINK_DOR');
      var linkDmaRotulo = valorSeguro(featRotulo, 'LINK_DMA');
      var linkDplRotulo = valorSeguro(featRotulo, 'LINK_DPL');
      var linkDpjRotulo = valorSeguro(featRotulo, 'LINK_DPJ');
      var linkTareRotulo = valorSeguro(featRotulo, 'LINK_TARE');
      var dadosRotulo = null;
      var estiloRotulo = null;
      var origemRotulo = '';
      var linkRotulo = '';
      var origemPreferidaRotulo = origemIntervencaoFeature(featRotulo);

      if (origemPreferidaRotulo === 'FUNDEINFRA' && linkFundRotulo && dadosFundeinfraDaFeature(featRotulo) && servicosAtivos.FUNDEINFRA) {
        dadosRotulo = dadosFundeinfraDaFeature(featRotulo);
        estiloRotulo = estiloFundeinfra(dadosRotulo);
        origemRotulo = 'FUNDEINFRA';
        linkRotulo = linkFundRotulo;
      } else if (origemPreferidaRotulo === 'DOR' && linkDorRotulo && dadosDorDaFeature(featRotulo) && servicosAtivos.DOR) {
        dadosRotulo = escolherDadosLinha(dadosDorDaFeatureFiltrados(featRotulo, servicoFiltroAtivo, ''), featRotulo) || dadosDorDaFeature(featRotulo);
        estiloRotulo = estiloDor(dadosRotulo);
        origemRotulo = 'DOR';
        linkRotulo = linkDorRotulo;
      } else if (origemPreferidaRotulo === 'DMA' && linkDmaRotulo && dadosDmaDaFeature(featRotulo) && servicosAtivos.DMA) {
        dadosRotulo = escolherDadosLinha(dadosDmaDaFeatureFiltrados(featRotulo, servicoFiltroAtivo, ''), featRotulo) || dadosDmaDaFeature(featRotulo);
        estiloRotulo = estiloDma(dadosRotulo);
        origemRotulo = 'DMA';
        linkRotulo = linkDmaRotulo;
      } else if (origemPreferidaRotulo === 'DPL' && linkDplRotulo && dadosDplDaFeature(featRotulo) && servicosAtivos.DPL) {
        dadosRotulo = escolherDadosLinha(dadosDplDaFeatureFiltrados(featRotulo, servicoFiltroAtivo, ''), featRotulo) || dadosDplDaFeature(featRotulo);
        estiloRotulo = estiloDpl(dadosRotulo);
        origemRotulo = 'DPL';
        linkRotulo = linkDplRotulo;
      } else if (origemPreferidaRotulo === 'DPJ' && linkDpjRotulo && dadosDpjDaFeature(featRotulo) && servicosAtivos.DPJ) {
        dadosRotulo = escolherDadosLinha(dadosDpjDaFeatureFiltrados(featRotulo, servicoFiltroAtivo, ''), featRotulo) || dadosDpjDaFeature(featRotulo);
        estiloRotulo = estiloDpj(dadosRotulo);
        origemRotulo = 'DPJ';
        linkRotulo = linkDpjRotulo;
      } else if (origemPreferidaRotulo === 'TARE' && linkTareRotulo && dadosTareDaFeature(featRotulo) && servicosAtivos.TARE) {
        dadosRotulo = escolherDadosLinha(dadosTareDaFeatureFiltrados(featRotulo, servicoFiltroAtivo, ''), featRotulo) || dadosTareDaFeature(featRotulo);
        estiloRotulo = estiloTare(dadosRotulo);
        origemRotulo = 'TARE';
        linkRotulo = linkTareRotulo;
      }

      if (!dadosRotulo || !estiloRotulo) continue;
      if (!passaFiltroLegenda(origemRotulo, estiloRotulo.legenda)) continue;

      var chaveRotulo = origemRotulo + '|' + String(linkRotulo) + '|' + String(dadosRotulo.PROPOSTA || '') + '|' + String(dadosRotulo.INTERVENCAO || '');
      if (rotulosIncluidos[chaveRotulo]) continue;
      rotulosIncluidos[chaveRotulo] = true;
      adicionarRotuloObra(obrasLabelLayer, featRotulo, dadosRotulo, origemRotulo, linkRotulo, estiloRotulo.cor);
    }
    obrasLabelLayer.addTo(map);
    atualizarVisibilidadeRotulosObras();

        document.getElementById('countMunicipios').textContent = featuresMunicipios.length;
    document.getElementById('countLinhas').textContent = Object.keys(idsUnicos).length;

    var countFund = 0;
    var countDor = 0;
    var countDma = 0;
    var countDpl = 0;
    var countDpj = 0;
    var countTare = 0;
    for (var ci = 0; ci < linhasOriginais.length; ci++) {
      var origemContador = origemIntervencaoFeature(linhasOriginais[ci]);
      if (origemContador === 'FUNDEINFRA') countFund++;
      else if (origemContador === 'DOR') countDor++;
      else if (origemContador === 'DMA') countDma++;
      else if (origemContador === 'DPL') countDpl++;
      else if (origemContador === 'DPJ') countDpj++;
      else if (origemContador === 'TARE') countTare++;
      else {
        if (valorSeguro(linhasOriginais[ci], 'LINK_FUND')) countFund++;
        if (valorSeguro(linhasOriginais[ci], 'LINK_DOR')) countDor++;
        if (valorSeguro(linhasOriginais[ci], 'LINK_DMA')) countDma++;
        if (valorSeguro(linhasOriginais[ci], 'LINK_DPL')) countDpl++;
        if (valorSeguro(linhasOriginais[ci], 'LINK_DPJ')) countDpj++;
        if (valorSeguro(linhasOriginais[ci], 'LINK_TARE')) countTare++;
      }
    }
    document.getElementById('countOAE').textContent = countFund;
    var contadorObrasPontos = document.getElementById('countObrasPontos');
    if (contadorObrasPontos) contadorObrasPontos.textContent = totalObrasPontos + resultadoObrasAero.totalCluster;
    document.getElementById('countDor').textContent = countDor + resultadoObrasAero.countDor;
    var contadorDma = document.getElementById('countDma');
    if (contadorDma) contadorDma.textContent = countDma + resultadoObrasAero.countDma;
    var contadorDpl = document.getElementById('countDpl');
    if (contadorDpl) contadorDpl.textContent = countDpl;
    var contadorDpj = document.getElementById('countDpj');
    if (contadorDpj) contadorDpj.textContent = countDpj + resultadoObrasAero.countDpj;
    var contadorTare = document.getElementById('countTare');
    if (contadorTare) contadorTare.textContent = countTare;

        renderizarLegendaIntervencaos({
      linhas: servicosVisiveis,
      pontos: resultadoObrasPontos.legenda
    });
    renderizarLegendaDor(servicosVisiveisDor, Object.assign({}, resultadoObrasPontos.legendaDor, resultadoObrasAero.legendaDor));
    renderizarLegendaDma(servicosVisiveisDma, Object.assign({}, resultadoObrasPontos.legendaDma, resultadoObrasAero.legendaDma));
    renderizarLegendaDpj(servicosVisiveisDpj, Object.assign({}, resultadoObrasPontos.legendaDpj, resultadoObrasAero.legendaDpj));
    renderizarLegendaDpl(servicosVisiveisDpl, resultadoObrasPontos.legendaDpl);
    renderizarLegendaTare(servicosVisiveisTare);
    renderizarLegendaDoc(resultadoObrasPontos.legendaDoc);
    renderizarLegendaDsv(resultadoObrasPontos.legendaDsv);
    renderizarLegendaGme(resultadoObrasPontos.legendaGme);
    renderizarLegendaGmk(resultadoObrasPontos.legendaGmk);
    renderizarLegendaPge(resultadoObrasPontos.legendaPge);
    renderizarLegendaOrigemMunicipal('legendaGmm', 'GMM', totaisOrigensMunicipais.GMM);
    renderizarLegendaOrigemMunicipal('legendaGmp', 'GMP', totaisOrigensMunicipais.GMP);
    renderizarLegendaOAE({});
    renderizarLegendaRodEst(situacoesEstVisiveis);
    renderizarLegendaRodFed(situacoesFedVisiveis);
    prepararLegendasFiltraveis();
  }
    function atualizarPainelInferior(feature) {
      var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
      var dadosFund = dadosFundeinfraDaFeatureFiltrado(feature, propostaSelecionada);
      var dadosDorTodos = servicosAtivos.DOR ? dadosDorDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var dadosDmaTodos = servicosAtivos.DMA ? dadosDmaDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var dadosDplTodos = servicosAtivos.DPL ? dadosDplDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var dadosDpjTodos = servicosAtivos.DPJ ? dadosDpjDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var dadosTareTodos = servicosAtivos.TARE ? dadosTareDaFeatureFiltrados(feature, servicoFiltroAtivo, '') : [];
      var referenciasProposta = referenciasPropostaDaFeature(feature, dadosFund, dadosDorTodos, dadosDmaTodos, dadosDplTodos, dadosDpjTodos, dadosTareTodos);
      var featuresSre = featuresSrePorReferenciasProposta(feature, referenciasProposta);

      var html = htmlTabelaDadosSre(featuresSre, referenciasProposta);
      var dadosFundTabela = expandirRegistrosPorGrupo(dadosFund ? [dadosFund] : [], { tipo: 'Link', unidade: 'FUNDEINFRA' });
      var dadosDorTabela = expandirRegistrosPorGrupo(dadosDorTodos, { tipo: 'Link', unidade: 'DOR' });
      var dadosDmaTabela = expandirRegistrosPorGrupo(dadosDmaTodos, { tipo: 'Link', unidade: 'DMA' });
      var dadosDplTabela = expandirRegistrosPorGrupo(dadosDplTodos, { tipo: 'Link', unidade: 'DPL' });
      var dadosDpjTabela = expandirRegistrosPorGrupo(dadosDpjTodos, { tipo: 'Link', unidade: 'DPJ' });
      var dadosTareTabela = expandirRegistrosPorGrupo(dadosTareTodos, { tipo: 'Link', unidade: 'TARE' });
      html += tabelaRegistrosHtml(tituloTabelaComGrupo('Dados FUNDEINFRA', dadosFundTabela), dadosFundTabela, camposTabelaAjustadosPorGrupo(CAMPOS_LINHA_FUNDEINFRA_TABELA, dadosFundTabela));
      html += tabelaRegistrosHtml(tituloTabelaComGrupo('Dados DOR', dadosDorTabela), dadosDorTabela, camposTabelaAjustadosPorGrupo(CAMPOS_LINHA_UNIDADE_TABELA, dadosDorTabela));
      html += tabelaRegistrosHtml(tituloTabelaComGrupo('Dados DMA', dadosDmaTabela), dadosDmaTabela, camposTabelaAjustadosPorGrupo(CAMPOS_LINHA_UNIDADE_TABELA, dadosDmaTabela));
      html += tabelaRegistrosHtml(tituloTabelaComGrupo('Dados DPL', dadosDplTabela), dadosDplTabela, camposTabelaAjustadosPorGrupo(CAMPOS_LINHA_UNIDADE_TABELA, dadosDplTabela));
      html += tabelaRegistrosHtml(tituloTabelaComGrupo('Dados DPJ', dadosDpjTabela), dadosDpjTabela, camposTabelaAjustadosPorGrupo(CAMPOS_LINHA_UNIDADE_TABELA, dadosDpjTabela));
      html += tabelaRegistrosHtml(tituloTabelaComGrupo('Dados TARE', dadosTareTabela), dadosTareTabela, camposTabelaAjustadosPorGrupo(CAMPOS_LINHA_UNIDADE_TABELA, dadosTareTabela));
      if (html) html += htmlAcoesTabelaCompleta('linha');

      document.getElementById('painelTabelaConteudo').innerHTML = html || '<em>Nenhum dado encontrado para este trecho.</em>';
    }
    function atualizarTituloTopBar() {
    var municipioSelecionado = document.getElementById('municipioSelect').value;
    var rgSelecionada = regioesSelecionadas('rgPlanSelect');
    var elementoTitulo = document.querySelector('.topbar-right span');
    
    var novoTitulo = 'ESTADO DE GOIÁS';
    
    if (municipioSelecionado) {
      novoTitulo = municipioSelecionado;
    } else if (temFiltroRegional()) {
      novoTitulo = rgSelecionada.concat(regioesSelecionadas('rgManSelect').map(function(id) { return 'Manutenção ' + id; })).join(' / ');
    } else if (temFiltroAreaInfluencia()) {
      novoTitulo = nomeExibicaoAreaInfluencia(featuresAreaInfluenciaSelecionada()[0], 0).toUpperCase();
    }
    
    if (elementoTitulo) {
      elementoTitulo.textContent = novoTitulo;
    }

    // Atualizar topbar-left conforme intervenções ativas
    var topbarLeft = document.querySelector('.topbar-left');
    if (topbarLeft) {
      var strong = topbarLeft.querySelector('strong');
      var span = topbarLeft.querySelector('span');
      var fundAtivo = servicosAtivos.FUNDEINFRA;
      var dorAtivo = servicosAtivos.DOR;
      var dmaAtivo = servicosAtivos.DMA;
      var dplAtivo = servicosAtivos.DPL;
      var dpjAtivo = servicosAtivos.DPJ;
      var docAtivo = servicosAtivos.DOC;
      var dsvAtivo = servicosAtivos.DSV;
      var novasOrigens = ['TARE', 'GME', 'GMK', 'GMM', 'GMP', 'PGE1', 'GPP', 'PGE3', 'PGE4'];
      var novasOrigensTodasAtivas = novasOrigens.every(function(o) { return servicosAtivos[o]; });

      strong.textContent = 'PLANO GOINFRA';
      if (fundAtivo && dorAtivo && dmaAtivo && dplAtivo && dpjAtivo && docAtivo && dsvAtivo && novasOrigensTodasAtivas) {
        span.textContent = '';
      } else {
        var origensAtivas = [];
        if (fundAtivo) origensAtivas.push('FUNDEINFRA');
        if (dorAtivo) origensAtivas.push('DOR');
        if (dmaAtivo) origensAtivas.push('DMA');
        if (dplAtivo) origensAtivas.push('DPL');
        if (dpjAtivo) origensAtivas.push('DPJ');
        if (docAtivo) origensAtivas.push('DOC');
        if (dsvAtivo) origensAtivas.push('DSV');
        // PGE: no título, o nome do programa (todos os eixos) ou "PGE – Eixo N / Eixo M", nunca os códigos (15/12/2026)
        var grupoPge = Acesso.gruposOrigens.PGE;
        var eixosPge = grupoPge.origens.filter(function(o) { return servicosAtivos[o]; });
        novasOrigens.forEach(function(o) { if (servicosAtivos[o] && grupoPge.origens.indexOf(o) < 0) origensAtivas.push(o); });
        if (eixosPge.length === grupoPge.origens.length) origensAtivas.push('PGE – ' + grupoPge.nome);
        else if (eixosPge.length) origensAtivas.push('PGE – ' + eixosPge.map(function(o) { return 'Eixo ' + grupoPge.eixos[o]; }).join(' / '));
        span.textContent = origensAtivas.length ? '- ' + origensAtivas.join(' / ') : '';
      }
      if (window.Jurisdicao && Jurisdicao.ativo()) span.textContent = '- JURISDIÇÃO';
    }
  }

  // --- ISOLAR SELEÇÃO (12/11/2026) ---
  // Ligado (padrão, como sempre foi): Rodovia, SRE, Ferrovia, Município, Regiões e Área de Estudo escondem o resto.
  // Desligado: o mapa desenha tudo (os filtros são soltos só durante o desenho) e a seleção ganha um destaque laranja;
  // o auto zoom continua indo para a seleção e os indicadores e o título continuam seguindo os filtros.
  var destaqueFiltroLayer = null;
  function isolarFiltroAtivo() {
    var t = document.getElementById('isolarFiltroToggle');
    return !t || t.checked;
  }
  (function() {
    var t = document.getElementById('isolarFiltroToggle');
    if (!t) return;
    try { if (localStorage.getItem('siplaweb.isolarFiltro') === '0') t.checked = false; } catch (e) { /* sem armazenamento */ }
    t.addEventListener('change', function() {
      try { localStorage.setItem('siplaweb.isolarFiltro', t.checked ? '1' : '0'); } catch (e) { /* ignora */ }
      aplicarFiltros({ preservarZoom: true });
    });
  })();

  function selecaoDosFiltros() {
    var v = function(id) { var el = document.getElementById(id); return el ? el.value : ''; };
    return { rodovia: v('rodoviaSelect'), sre: v('sreSelect'), municipio: v('municipioSelect'), ferrovia: v('ferroviaSelect'),
      rgPlan: regioesSelecionadas('rgPlanSelect'), rgMan: regioesSelecionadas('rgManSelect'), area: areaInfluenciaSelecionada };
  }
  function temSelecaoIsolavel(s) {
    return !!(s.rodovia || s.sre || s.municipio || s.ferrovia || s.rgPlan.length || s.rgMan.length || s.area);
  }
  function feicoesDaSelecao(s) {
    var f = [];
    function de(colecao, teste) { ((colecao && colecao.features) || []).forEach(function(x) { if (teste(x)) f.push(x); }); }
    if (s.sre) de(sreBaseData, function(x) { return nomeSREFeature(x) === s.sre; });
    else if (s.rodovia) {
      de(sreBaseData, function(x) { return nomeRodoviaFeature(x) === s.rodovia; });
      de(snvData, function(x) { return nomeRodoviaFeature(x) === s.rodovia; });
    }
    if (s.ferrovia) de(ferroviasData, function(x) { return valorSeguro(x, 'nome') === s.ferrovia; });
    if (s.municipio) de(municipiosData, function(x) { return valorSeguro(x, 'NM_MUN') === s.municipio; });
    if (s.rgMan.length) f = f.concat(poligonosManutencaoSelecionados());
    if (s.rgPlan.length) de(regioesPlanejamentoData, function(x) { return s.rgPlan.indexOf(x.properties && x.properties.nome) !== -1; });
    if (s.area) f = f.concat(featuresAreaInfluenciaSelecionada());
    return f;
  }
  // Solta os filtros de feição só enquanto o mapa é desenhado; devolve como estavam.
  function soltarSelecao(s) {
    ['rodoviaSelect', 'sreSelect', 'municipioSelect', 'ferroviaSelect'].forEach(function(id) { var el = document.getElementById(id); if (el) el.value = ''; });
    ['rgPlanSelect', 'rgManSelect'].forEach(function(id) {
      var el = document.getElementById(id); if (el) Array.from(el.options).forEach(function(o) { o.selected = false; });
    });
    areaInfluenciaSelecionada = false;
  }
  function devolverSelecao(s) {
    var put = function(id, val) { var el = document.getElementById(id); if (el) el.value = val; };
    put('rodoviaSelect', s.rodovia); put('sreSelect', s.sre); put('municipioSelect', s.municipio); put('ferroviaSelect', s.ferrovia);
    [['rgPlanSelect', s.rgPlan], ['rgManSelect', s.rgMan]].forEach(function(p) {
      var el = document.getElementById(p[0]); if (el) Array.from(el.options).forEach(function(o) { o.selected = p[1].indexOf(o.value) !== -1; });
    });
    areaInfluenciaSelecionada = s.area;
  }
  function desenharDestaqueFiltro(feicoes) {
    if (destaqueFiltroLayer) { map.removeLayer(destaqueFiltroLayer); destaqueFiltroLayer = null; }
    if (!feicoes || !feicoes.length) return;
    destaqueFiltroLayer = L.geoJSON({ type: 'FeatureCollection', features: feicoes }, {
      pane: 'destaqueFiltroPane', interactive: false,
      style: function(x) {
        return /Polygon/.test(x.geometry.type)
          ? { color: '#ea580c', weight: 3.5, opacity: 0.95, fill: true, fillColor: '#fb923c', fillOpacity: 0.12 }
          : { color: '#f97316', weight: 11, opacity: 0.55, lineCap: 'round', lineJoin: 'round' };
      }
    }).addTo(map);
  }

  function aplicarFiltros(opcoes) {
    opcoes = opcoes || {};
    var s = selecaoDosFiltros();
    if (isolarFiltroAtivo() || !temSelecaoIsolavel(s)) {
      desenharDestaqueFiltro(null);
      return aplicarFiltrosBase(opcoes);
    }
    var feicoes = feicoesDaSelecao(s);
    soltarSelecao(s);
    try {
      aplicarFiltrosBase(Object.assign({}, opcoes, { preservarZoom: true, zoomRegional: false, zoomAreaInfluencia: false }));
    } finally {
      devolverSelecao(s);
    }
    atualizarIndicadoresProgramaMunicipio(s.municipio);
    atualizarIndicadoresIntervencaoEOAE(s.municipio);
    atualizarTituloTopBar();
    desenharDestaqueFiltro(feicoes);
    var autoZoomToggle = document.getElementById('autoZoomToggle');
    if ((!autoZoomToggle || autoZoomToggle.checked) && !opcoes.preservarZoom && feicoes.length) zoomParaSelecao(feicoes);
  }
  // --- FIM ISOLAR SELEÇÃO ---

  function aplicarFiltrosBase(opcoes) {
    opcoes = opcoes || {};
    desenharMascaraBrasil();
    atualizarBotoesBase();
    var feats = municipiosFiltrados();
    var municipioSelecionado = document.getElementById('municipioSelect').value;

    desenharEstados();
    desenharMunicipiosBase(feats);
    desenharRegioesBase();
    desenharAreasAmbientais();
    desenharAreasUrbanas();
    desenharAreaInfluencia();
    atualizarLegendasRegionais();
    desenharFerrovias();
    desenharPoloGoiania();
    desenharConcessoes();
    desenharEstradaParque();
    desenharExtraBase();
    desenharBuffer();
    desenharLocalidades();
    desenharAero();
    desenharPedagios();
    desenharLinhasEPontos(feats);
    atualizarIndicadoresProgramaMunicipio(municipioSelecionado);
    atualizarIndicadoresIntervencaoEOAE(municipioSelecionado);

    var autoZoomToggle = document.getElementById('autoZoomToggle');
    var autoZoomAtivo = !autoZoomToggle || autoZoomToggle.checked;

    if (!autoZoomAtivo) {
      // Auto zoom desligado: mantém a visualização atual do mapa.
    } else if (opcoes.zoomRegional || opcoes.zoomAreaInfluencia) {
      if (temFiltroRegional()) zoomParaRegioesSelecionadas();
      else if (temFiltroAreaInfluencia()) zoomParaSelecao(featuresAreaInfluenciaSelecionada());
      else map.fitBounds(L.geoJSON(municipiosData).getBounds(), { padding: [20, 20], animate: false });
    } else if (!opcoes.preservarZoom) {
      var localidadeSelecionada = document.getElementById('localidadeSelect').value;
      if (localidadeFiltroAtivo && localidadeSelecionada) {
        zoomParaLocalidade(localidadeSelecionada);
      } else {
        var rodoviaSelecionada = document.getElementById('rodoviaSelect').value;
        var sreSelecionado = document.getElementById('sreSelect').value;
        var propostaSelecionada = document.getElementById('propostaSelect') ? document.getElementById('propostaSelect').value : '';
        var featsZoom = obterFeaturesZoomIntervencaos();

        if (propostaSelecionada && zoomParaPropostaFundeinfra()) {
          // Zoom aplicado ao trecho FUNDEINFRA da proposta.
        } else if ((rodoviaSelecionada || sreSelecionado || propostaSelecionada) && featsZoom.length > 0) {
          zoomParaSelecao(featsZoom);
        } else if (temFiltroRegional() && !municipioSelecionado) {
          zoomParaRegioesSelecionadas();
        } else if (temFiltroAreaInfluencia() && !municipioSelecionado) {
          zoomParaSelecao(featuresAreaInfluenciaSelecionada());
        } else if (feats.length > 0 && feats.length < municipiosData.features.length) {
          zoomParaSelecao(feats);
        } else {
          zoomParaGoias();
        }
      }
    }

    var blocoFed = document.getElementById('blocoLegendaRodFed');
    if (blocoFed && !snvFiltroAtivo) blocoFed.style.display = 'none';
    var blocoEst = document.getElementById('blocoLegendaRodEst');
    if (blocoEst && !sreBaseFiltroAtivo) blocoEst.style.display = 'none';

    atualizarTituloTopBar();
  }


  function desligarTudo() {
    programaAtivo = '';
    resetarBotoesPrograma();

    for (var chave in servicosAtivos) {
      servicosAtivos[chave] = false;
    }
    oaeFiltroAtivo = false;
        sreBaseFiltroAtivo = false;
    snvFiltroAtivo = false;
    areasAmbientaisFiltroAtivo = false;
    areasUrbanasFiltroAtivo = false;
    areaInfluenciaFiltroAtivo = false;
    ferroviasFiltroAtivo = false;
    poloGoianiaFiltroAtivo = false;
    concessoesFiltroAtivo = false;
    concessoesLigado = false;
    estradaParqueFiltroAtivo = false;
    extraBaseFiltroAtivo = false;
    hidrografiaFiltroAtivo = false;
    bufferFiltroAtivo = false;
    desenharAreaInfluencia();
    desenharFerrovias();
    desenharPoloGoiania();
    desenharConcessoes();
    desenharEstradaParque();
    desenharExtraBase();
    desenharHidrografia();
    desenharBuffer();
    atualizarBotoesBase();
    servicoFiltroAtivo = '';
    filtroLegendaSel = {};
    preencherIntervencaos();

    var btnOAEOff = document.getElementById('toggleOAE');
    if (btnOAEOff) btnOAEOff.classList.remove('ativo-filtro');
    document.getElementById('toggleSREBase').classList.remove('ativo-filtro');
    document.getElementById('toggleSNV').classList.remove('ativo-filtro');
    document.getElementById('toggleLocalidades').classList.remove('ativo-filtro');
    localidadeFiltroAtivo = false;
    aeroFiltroAtivo = false;
    sincronizarBotoesAero();
    pedagiosFiltroAtivo = false;
    var btnPedagiosOff = document.getElementById('togglePedagios');
    if (btnPedagiosOff) btnPedagiosOff.classList.remove('ativo-filtro');
    municipioBaseFiltroAtivo = false;
    regioesBaseAtivas.manutencao = false;
    regioesBaseAtivas.planejamento = false;
    var btnMunicipiosOff = document.getElementById('toggleMunicipiosBase');
    if (btnMunicipiosOff) btnMunicipiosOff.classList.remove('ativo-filtro');
    var btnAreasAmbientaisOff = document.getElementById('toggleAreasAmbientais');
    if (btnAreasAmbientaisOff) btnAreasAmbientaisOff.classList.remove('ativo-filtro');
    var btnAreasUrbanasOff = document.getElementById('toggleAreasUrbanas');
    if (btnAreasUrbanasOff) btnAreasUrbanasOff.classList.remove('ativo-filtro');
    document.getElementById('localidadeSelect').value = '';
    document.getElementById('localidadeBusca').value = '';

    resetarBotoesIntervencao();

    if (snvLayer) { map.removeLayer(snvLayer); snvLayer = null; }
    if (snvLabelLayer) { map.removeLayer(snvLabelLayer); snvLabelLayer = null; }
    if (sreBaseLayer) { map.removeLayer(sreBaseLayer); sreBaseLayer = null; }
    if (sreBaseLabelLayer) { map.removeLayer(sreBaseLabelLayer); sreBaseLabelLayer = null; }
    if (areasAmbientaisLayer) { map.removeLayer(areasAmbientaisLayer); areasAmbientaisLayer = null; }
    if (areasUrbanasLayer) { map.removeLayer(areasUrbanasLayer); areasUrbanasLayer = null; }
    if (aeroLayer) { map.removeLayer(aeroLayer); aeroLayer = null; }
    if (pedagiosLayer) { map.removeLayer(pedagiosLayer); pedagiosLayer = null; }
    if (pedagiosFaixaLayer) { map.removeLayer(pedagiosFaixaLayer); pedagiosFaixaLayer = null; }
    if (oaeLayer) { map.removeLayer(oaeLayer); oaeLayer = null; }
    limparCamadasRegras();

    var b1 = document.getElementById('blocoLegendaRodFed');
    var b2 = document.getElementById('blocoLegendaRodEst');
    var b3 = document.getElementById('blocoLegendaOAE');
        var b4 = document.getElementById('legendaIntervencaos') ? document.getElementById('legendaIntervencaos').closest('.bloco') : null;
    var b5 = document.getElementById('legendaDor') ? document.getElementById('legendaDor').closest('.bloco') : null;
    var bDma = document.getElementById('legendaDma') ? document.getElementById('legendaDma').closest('.bloco') : null;
    var bDpl = document.getElementById('legendaDpl') ? document.getElementById('legendaDpl').closest('.bloco') : null;
    var bDpj = document.getElementById('legendaDpj') ? document.getElementById('legendaDpj').closest('.bloco') : null;
    var bDoc = document.getElementById('legendaDoc') ? document.getElementById('legendaDoc').closest('.bloco') : null;
    var bDsv = document.getElementById('legendaDsv') ? document.getElementById('legendaDsv').closest('.bloco') : null;
    var bAero = document.getElementById('blocoLegendaAero');
    var bPedagios = document.getElementById('blocoLegendaPedagios');
    if (b1) b1.style.display = 'none';
    if (b2) b2.style.display = 'none';
    if (b3) b3.style.display = 'none';
    if (b4) b4.style.display = 'none';
    if (b5) b5.style.display = 'none';
    if (bDma) bDma.style.display = 'none';
    if (bDpl) bDpl.style.display = 'none';
    if (bDpj) bDpj.style.display = 'none';
    if (bDoc) bDoc.style.display = 'none';
    if (bDsv) bDsv.style.display = 'none';
    ['legendaTare', 'legendaGme', 'legendaGmk', 'legendaGmm', 'legendaGmp', 'legendaPge1', 'legendaGpp', 'legendaPge3', 'legendaPge4'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.closest('.bloco').style.display = 'none';
    });
    if (bAero) bAero.style.display = 'none';
    if (bPedagios) bPedagios.style.display = 'none';

    desenharEstados();
    desenharMunicipiosBase(municipiosFiltrados());
    desenharRegioesBase();

    document.getElementById('countMunicipios').textContent = municipiosFiltrados().length;
    document.getElementById('countLinhas').textContent = '0';
    document.getElementById('countOAE').textContent = '0';
    var contadorObrasPontosOff = document.getElementById('countObrasPontos');
    if (contadorObrasPontosOff) contadorObrasPontosOff.textContent = '0';
    document.getElementById('countDor').textContent = '0';
    var contadorDmaOff = document.getElementById('countDma');
    if (contadorDmaOff) contadorDmaOff.textContent = '0';
    var contadorDplOff = document.getElementById('countDpl');
    if (contadorDplOff) contadorDplOff.textContent = '0';
    var contadorDpjOff = document.getElementById('countDpj');
    if (contadorDpjOff) contadorDpjOff.textContent = '0';
    var contadorTareOff = document.getElementById('countTare');
    if (contadorTareOff) contadorTareOff.textContent = '0';

    atualizarTituloTopBar();
  }

  function limparTudo() {
    limparBuscaHidrografia();
    document.getElementById('bufferSelect').value = '';
    document.getElementById('ferroviaSelect').value = '';
    document.getElementById('rgPlanSelect').value = '';
    document.getElementById('rgManSelect').value = '';
    selecionarTodosFiltrosSREBase();
    areaInfluenciaSelecionada = false;
    document.getElementById('areaInfluenciaSelect').value = '';
    sincronizarListasRegionais();
    sincronizarFiltroAreaInfluencia();
    atualizarMapaBaseRegioes();
    document.getElementById('municipioSelect').value = '';
    document.getElementById('rodoviaSelect').value = '';
    document.getElementById('sreSelect').value = '';
        document.getElementById('propostaSelect').value = '';
    document.getElementById('servicoSelect').value = '';
    programaAtivo = '';
    resetarBotoesPrograma();

    for (var chave in servicosAtivos) {
      servicosAtivos[chave] = true;
    }
    oaeFiltroAtivo = true;
        sreBaseFiltroAtivo = true;
    snvFiltroAtivo = true;
    areasAmbientaisFiltroAtivo = false;
    areasUrbanasFiltroAtivo = false;
    areaInfluenciaFiltroAtivo = false;
    ferroviasFiltroAtivo = false;
    ferroviasSel = {};
    var listaFerReset = document.getElementById('listaFerrovias');
    if (listaFerReset && !listaFerReset.hidden) montarListaFerrovias();
    poloGoianiaFiltroAtivo = false;
    desenharPoloGoiania();
    concessoesFiltroAtivo = false;
    concessoesLigado = false;
    desenharConcessoes();
    estradaParqueFiltroAtivo = false;
    desenharEstradaParque();
    extraBaseFiltroAtivo = false;
    desenharExtraBase();
    hidrografiaFiltroAtivo = false;
    desenharHidrografia();
    bufferFiltroAtivo = false;
    servicoFiltroAtivo = '';
    filtroLegendaSel = {};
    preencherIntervencaos();

    var btnOAEOn = document.getElementById('toggleOAE');
    if (btnOAEOn) btnOAEOn.classList.add('ativo-filtro');
    document.getElementById('toggleSREBase').classList.add('ativo-filtro');
    document.getElementById('toggleSNV').classList.add('ativo-filtro');
    localidadeFiltroAtivo = true;
    document.getElementById('toggleLocalidades').classList.add('ativo-filtro');
    aeroFiltroAtivo = true;
    sincronizarBotoesAero();
    pedagiosFiltroAtivo = false;
    var btnPedagiosOn = document.getElementById('togglePedagios');
    if (btnPedagiosOn) btnPedagiosOn.classList.remove('ativo-filtro');
    pedagioTipoFiltro = '';
    pedagioContratoFiltro = '';
    pedagioRotasSel = {};
    pedagioFaixaLigada = true;
    montarListaPedagios();
    var selectPedagioTipoOn = document.getElementById('pedagioTipoSelect');
    if (selectPedagioTipoOn) selectPedagioTipoOn.value = '';
    var selectPedagioContratoOn = document.getElementById('pedagioContratoSelect');
    if (selectPedagioContratoOn) selectPedagioContratoOn.value = '';
    // Municípios começam desligados
    municipioBaseFiltroAtivo = false;
    var btnMunicipiosOn = document.getElementById('toggleMunicipiosBase');
    if (btnMunicipiosOn) btnMunicipiosOn.classList.remove('ativo-filtro');
    var btnAreasAmbientaisOn = document.getElementById('toggleAreasAmbientais');
    if (btnAreasAmbientaisOn) btnAreasAmbientaisOn.classList.remove('ativo-filtro');
    var btnAreasUrbanasOn = document.getElementById('toggleAreasUrbanas');
    if (btnAreasUrbanasOn) btnAreasUrbanasOn.classList.remove('ativo-filtro');
    document.getElementById('localidadeSelect').value = '';
    document.getElementById('localidadeBusca').value = '';
    atualizarBotoesBase();

    atualizarMunicipiosPorRegiao();
    preencherRodovias();
    preencherSREs();
    preencherPropostas();
    aplicarFiltros();
  }

  function parametrosEntradaMapa() {
    try {
      return new URLSearchParams(window.location.search || '');
    } catch (e) {
      return new URLSearchParams('');
    }
  }

  function limparCamposFiltroEntrada() {
    var campos = [
      'rgPlanSelect',
      'rgManSelect',
      'areaInfluenciaSelect',
      'municipioSelect',
      'rodoviaSelect',
      'sreSelect',
      'ferroviaSelect',
      'bufferSelect',
      'propostaSelect',
      'servicoSelect',
      'localidadeSelect',
      'localidadeBusca',
      'municipioBusca',
      'hidroBusca'
    ];

    campos.forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.value = '';
    });
    selecionarTodosFiltrosSREBase();

    programaAtivo = '';
    servicoFiltroAtivo = '';
    filtroLegendaSel = {};
    resetarBotoesPrograma();
  }

  function definirOrigensAtivas(origemAtiva) {
    for (var chave in servicosAtivos) {
      servicosAtivos[chave] = !origemAtiva || (Array.isArray(origemAtiva) ? origemAtiva.indexOf(chave) !== -1 : chave === origemAtiva);
    }

    preencherIntervencaos();
    resetarBotoesIntervencao();
    preencherPropostas();
    preencherRodovias();
    preencherSREs();
  }

  function definirSidebarRecolhida(sidebarId, appClass, btn, recolhida) {
    var sidebar = document.getElementById(sidebarId);
    var app = document.getElementById('app');
    if (!sidebar || !app || !btn) return;

    sidebar.classList.toggle('sidebar-colapsed', recolhida);
    app.classList.toggle(appClass, recolhida);
    btn.textContent = recolhida
      ? (sidebarId === 'sidebar-left' ? '»' : '«')
      : (sidebarId === 'sidebar-left' ? '«' : '»');

    setTimeout(function() {
      map.invalidateSize();
    }, 300);
  }

  function definirMapaBase(nomeBase) {
    if (!nomeBase || !mapasBase || !mapasBase[nomeBase]) return;

    Object.keys(mapasBase).forEach(function(nome) {
      if (map.hasLayer(mapasBase[nome])) map.removeLayer(mapasBase[nome]);
    });

    mapasBase[nomeBase].addTo(map);
  }

  // inicial = abertura da pagina (tambem recolhe a barra lateral se pedido no endereco);
  // sem ele, so restaura as origens/camadas da entrada (botao "Ligar Tudo / Limpar").
  function aplicarEntradaMapa(inicial) {
    var params = parametrosEntradaMapa();
    var origem = String(params.get('origem') || '').toUpperCase();
    var perfil = String(params.get('perfil') || '').toLowerCase();
    var origensValidas = ['FUNDEINFRA', 'DOR', 'DMA', 'DPL', 'DPJ', 'TARE', 'DOC', 'DSV', 'GME', 'GMK', 'GMM', 'GMP', 'PGE1', 'GPP', 'PGE3', 'PGE4', 'PGE'];

    if (origem && origensValidas.indexOf(origem) !== -1) {
      limparCamposFiltroEntrada();
      // PGE = Programa de Gestão de Estruturas (grupo): liga as 6 origens dele (a tabela única abre pela mesma URL).
      definirOrigensAtivas(window.Acesso && Acesso.ehGrupoOrigens(origem) ? Acesso.origensDoGrupo(origem) : origem);
      aplicarFiltros();
    } else if (params.get('modulo') === 'jurisdicao') {
      // Mesma base de uma origem (malhas, localidades, aeródromos), sem obras; os trechos vêm de js/jurisdicao/modulo.js.
      limparCamposFiltroEntrada();
      definirOrigensAtivas('JURISDICAO');
      aplicarFiltros();
    } else if (perfil === 'rodoviario') {
      limparCamposFiltroEntrada();
      definirOrigensAtivas(null);
      for (var chave in servicosAtivos) {
        servicosAtivos[chave] = false;
      }
      preencherIntervencaos();
      resetarBotoesIntervencao();

      oaeFiltroAtivo = true;
      sreBaseFiltroAtivo = true;
      snvFiltroAtivo = true;
      localidadeFiltroAtivo = true;
      aeroFiltroAtivo = true;
      pedagiosFiltroAtivo = false;   // praças de pedágio começam desligadas; o botão liga
      municipioBaseFiltroAtivo = true;
      areasAmbientaisFiltroAtivo = true;
      areasUrbanasFiltroAtivo = true;
      hidrografiaFiltroAtivo = true;   // hidrografia: ligada so no mapa rodoviario
      desenharHidrografia();
      densidadeRotulos = 1;

      var controleDensidade = document.getElementById('rotulosDensidade');
      if (controleDensidade) controleDensidade.value = '1';

      definirMapaBase('Padr\u00e3o');
      atualizarTextoDensidadeRotulos();
      atualizarBotoesBase();
      aplicarFiltros();
    } else {
      atualizarTextoDensidadeRotulos();
    }

    // Barra esquerda (ORIGEM e filtros): sempre aberta nas origens; só o mapa rodoviário pode abrir com ela recolhida
    // (11/11/2026, pedido do usuário). Links antigos com "&sidebar=fechada" numa origem abrem com ela aberta.
    if (inicial && params.get('sidebar') === 'fechada' && perfil === 'rodoviario') {
      definirSidebarRecolhida('sidebar-left', 'sidebar-left-collapsed', botaoSidebarLeft, true);
    }
  }

  configurarControlesRegionais();

  document.getElementById('municipioSelect').addEventListener('change', function() {
    preencherRodovias();
    preencherSREs();
    aplicarFiltros();
  });

  document.getElementById('rodoviaSelect').addEventListener('change', function() {
    document.getElementById('sreSelect').value = '';
    preencherSREs();
    aplicarFiltros();
  });

  document.getElementById('sreSelect').addEventListener('change', function() {
    aplicarFiltros();
  });

    document.getElementById('propostaSelect').addEventListener('change', function() {
    document.getElementById('rodoviaSelect').value = '';
    document.getElementById('sreSelect').value = '';
    preencherRodovias();
    preencherSREs();
    aplicarFiltros();
  });

  document.getElementById('servicoSelect').addEventListener('change', function() {
    servicoFiltroAtivo = this.value;
    document.getElementById('propostaSelect').value = '';
    document.getElementById('rodoviaSelect').value = '';
    document.getElementById('sreSelect').value = '';
    preencherPropostas();
    preencherRodovias();
    preencherSREs();
    aplicarFiltros();
  });

  document.getElementById('localidadeSelect').addEventListener('change', function() {
    document.getElementById('localidadeBusca').value = this.value;
    aplicarFiltros();
  });

  document.getElementById('desligarTudo').addEventListener('click', function() {
    desligarTudo();
  });

  // Volta ao estado em que o mapa abriu (ex.: so a origem escolhida na pagina inicial).
  document.getElementById('limparFiltro').addEventListener('click', function() {
    limparTudo();
    aplicarEntradaMapa(false);
  });

  function normalizar(texto) {
    return String(texto || '')
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  var indiceSugestaoMunicipio = -1;

  function selecionarMunicipio(nome) {
    var select = document.getElementById('municipioSelect');
    var busca = document.getElementById('municipioBusca');
    var sugestoes = document.getElementById('municipioSugestoes');

    select.value = nome;
    busca.value = nome;

    sugestoes.innerHTML = '';
    sugestoes.style.display = 'none';
    indiceSugestaoMunicipio = -1;

    document.getElementById('rodoviaSelect').value = '';
    document.getElementById('sreSelect').value = '';

    preencherRodovias();
    preencherSREs();
    aplicarFiltros();
  }

  var indiceSugestaoLocalidade = -1;

  function selecionarLocalidade(nome) {
    var select = document.getElementById('localidadeSelect');
    var busca = document.getElementById('localidadeBusca');
    var sugestoes = document.getElementById('localidadeSugestoes');

    select.value = nome;
    busca.value = nome;

    sugestoes.innerHTML = '';
    sugestoes.style.display = 'none';
    indiceSugestaoLocalidade = -1;

    aplicarFiltros();
  }

  function listarSugestoesLocalidade(textoDigitado) {
    var sugestoes = document.getElementById('localidadeSugestoes');
    var select = document.getElementById('localidadeSelect');

    var texto = normalizar(textoDigitado);
    sugestoes.innerHTML = '';
    indiceSugestaoLocalidade = -1;

    if (!texto) {
      sugestoes.style.display = 'none';
      select.value = '';
      aplicarFiltros();
      return;
    }

    var opcoes = Array.from(select.options)
      .map(function(opt) { return opt.value; })
      .filter(function(nome) { return nome; });

    var encontrados = opcoes
      .filter(function(nome) {
        return normalizar(nome).includes(texto);
      })
      .sort(function(a, b) {
        var na = normalizar(a);
        var nb = normalizar(b);

        var aComeca = na.startsWith(texto);
        var bComeca = nb.startsWith(texto);

        if (aComeca && !bComeca) return -1;
        if (!aComeca && bComeca) return 1;

        return a.localeCompare(b, 'pt-BR');
      })
      .slice(0, 8);

    if (!encontrados.length) {
      sugestoes.style.display = 'none';
      return;
    }

    encontrados.forEach(function(nome) {
      var item = document.createElement('div');
      item.className = 'autocomplete-item';
      item.textContent = nome;

      item.addEventListener('mousedown', function() {
        selecionarLocalidade(nome);
      });

      sugestoes.appendChild(item);
    });

    sugestoes.style.display = 'block';
  }

  function listarSugestoesMunicipio(textoDigitado) {
    var sugestoes = document.getElementById('municipioSugestoes');
    var select = document.getElementById('municipioSelect');

    var texto = normalizar(textoDigitado);
    sugestoes.innerHTML = '';
    indiceSugestaoMunicipio = -1;

    if (!texto) {
      sugestoes.style.display = 'none';
      select.value = '';
      aplicarFiltros();
      return;
    }

    var opcoes = Array.from(select.options)
      .map(function(opt) { return opt.value; })
      .filter(function(nome) { return nome; });

    var encontrados = opcoes
      .filter(function(nome) {
        return normalizar(nome).includes(texto);
      })
      .sort(function(a, b) {
        var na = normalizar(a);
        var nb = normalizar(b);

        var aComeca = na.startsWith(texto);
        var bComeca = nb.startsWith(texto);

        if (aComeca && !bComeca) return -1;
        if (!aComeca && bComeca) return 1;

        return a.localeCompare(b, 'pt-BR');
      })
      .slice(0, 8);

    if (!encontrados.length) {
      sugestoes.style.display = 'none';
      return;
    }

    encontrados.forEach(function(nome) {
      var item = document.createElement('div');
      item.className = 'autocomplete-item';
      item.textContent = nome;

      item.addEventListener('mousedown', function() {
        selecionarMunicipio(nome);
      });

      sugestoes.appendChild(item);
    });

    sugestoes.style.display = 'block';
  }

  document.getElementById('municipioBusca').addEventListener('input', function() {
    listarSugestoesMunicipio(this.value);
  });

  document.getElementById('municipioBusca').addEventListener('keydown', function(e) {
    var sugestoes = document.getElementById('municipioSugestoes');
    var itens = sugestoes.querySelectorAll('.autocomplete-item');

    if (!itens.length || sugestoes.style.display === 'none') return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      indiceSugestaoMunicipio++;

      if (indiceSugestaoMunicipio >= itens.length) {
        indiceSugestaoMunicipio = 0;
      }
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      indiceSugestaoMunicipio--;

      if (indiceSugestaoMunicipio < 0) {
        indiceSugestaoMunicipio = itens.length - 1;
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault();

      if (indiceSugestaoMunicipio >= 0 && itens[indiceSugestaoMunicipio]) {
        selecionarMunicipio(itens[indiceSugestaoMunicipio].textContent);
      }

      return;
    }

    itens.forEach(function(item) {
      item.classList.remove('ativo');
    });

    if (indiceSugestaoMunicipio >= 0 && itens[indiceSugestaoMunicipio]) {
      itens[indiceSugestaoMunicipio].classList.add('ativo');
    }
  });

  document.getElementById('localidadeBusca').addEventListener('input', function() {
    listarSugestoesLocalidade(this.value);
  });

  document.getElementById('localidadeBusca').addEventListener('keydown', function(e) {
    var sugestoes = document.getElementById('localidadeSugestoes');
    var itens = sugestoes.querySelectorAll('.autocomplete-item');

    if (!itens.length || sugestoes.style.display === 'none') return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      indiceSugestaoLocalidade++;

      if (indiceSugestaoLocalidade >= itens.length) {
        indiceSugestaoLocalidade = 0;
      }
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      indiceSugestaoLocalidade--;

      if (indiceSugestaoLocalidade < 0) {
        indiceSugestaoLocalidade = itens.length - 1;
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault();

      if (indiceSugestaoLocalidade >= 0 && itens[indiceSugestaoLocalidade]) {
        selecionarLocalidade(itens[indiceSugestaoLocalidade].textContent);
      }

      return;
    }

    itens.forEach(function(item) {
      item.classList.remove('ativo');
    });

    if (indiceSugestaoLocalidade >= 0 && itens[indiceSugestaoLocalidade]) {
      itens[indiceSugestaoLocalidade].classList.add('ativo');
    }
  });

  document.addEventListener('click', function(e) {
    var isInsideAutocomplete = !!e.target.closest('.autocomplete-wrap');
    var sugestoesMunicipio = document.getElementById('municipioSugestoes');
    var sugestoesLocalidade = document.getElementById('localidadeSugestoes');

    if (!isInsideAutocomplete) {
      sugestoesMunicipio.style.display = 'none';
      sugestoesLocalidade.style.display = 'none';
      var sugestoesHidro = document.getElementById('hidroSugestoes');
      if (sugestoesHidro) sugestoesHidro.style.display = 'none';
    }
  });

  var botoesPrograma = document.querySelectorAll('.programa-btn');
  for (var iBot = 0; iBot < botoesPrograma.length; iBot++) {
    botoesPrograma[iBot].addEventListener('click', function() {
      var prog = this.getAttribute('data-programa');

      if (programaAtivo === prog) {
        programaAtivo = '';
      } else {
        programaAtivo = prog;
      }

      resetarBotoesPrograma();

      if (programaAtivo) {
        var botao = document.querySelector('.programa-btn[data-programa="' + programaAtivo + '"]');
        if (botao) botao.classList.add('ativo-filtro');
      }

      aplicarFiltros();
    });
  }

  var botoesIntervencao = document.querySelectorAll('.servico-btn');
  for (var iServ = 0; iServ < botoesIntervencao.length; iServ++) {
    botoesIntervencao[iServ].addEventListener('click', function() {
      var chave = this.getAttribute('data-servico');
      servicosAtivos[chave] = !servicosAtivos[chave];
      preencherIntervencaos();
      document.getElementById('propostaSelect').value = '';
      document.getElementById('rodoviaSelect').value = '';
      document.getElementById('sreSelect').value = '';
      preencherPropostas();
      preencherRodovias();
      preencherSREs();
      aplicarFiltros({ preservarZoom: true });
      // Tabela de obras (js/obras/painel.js): a lista de origens acompanha e, se a origem da tabela foi desligada,
      // ela passa para a próxima ligada.
      if (window.ObrasPainel && ObrasPainel.origensMudaram) ObrasPainel.origensMudaram();
    });
  }

  // Origens ligadas no mapa (a tabela de obras lista só estas).
  window.origensAtivasMapa = function() {
    return Object.keys(servicosAtivos).filter(function(k) { return servicosAtivos[k]; });
  };

  var btnToggleOAE = document.getElementById('toggleOAE');
  if (btnToggleOAE) {
    btnToggleOAE.addEventListener('click', function() {
      oaeFiltroAtivo = !oaeFiltroAtivo;
      this.classList.toggle('ativo-filtro', oaeFiltroAtivo);
      if (!oaeFiltroAtivo && oaeLayer) { map.removeLayer(oaeLayer); oaeLayer = null; }
      aplicarFiltros({ preservarZoom: true });
    });
  }

  document.getElementById('toggleSREBase').addEventListener('click', function() {
    sreBaseFiltroAtivo = !sreBaseFiltroAtivo;
    atualizarBotoesBase();
    aplicarFiltros({ preservarZoom: true });
  });

  document.getElementById('toggleSNV').addEventListener('click', function() {
    snvFiltroAtivo = !snvFiltroAtivo;
    atualizarBotoesBase();
    aplicarFiltros({ preservarZoom: true });
  });

  document.getElementById('toggleLocalidades').addEventListener('click', function() {
    localidadeFiltroAtivo = !localidadeFiltroAtivo;
    atualizarBotoesBase();
    aplicarFiltros({ preservarZoom: true });
  });

  var btnToggleAero = document.getElementById('toggleAero');
  if (btnToggleAero) {
    btnToggleAero.addEventListener('click', function() {
      aeroFiltroAtivo = !aeroFiltroAtivo;
      atualizarBotoesBase();
      desenharAero();
    });
  }

  // Botão "Aeródromos" do menu ORIGEM (27/11/2026): o mesmo liga/desliga da camada de referência; o ícone de tabela
  // liga a camada e abre a tabela dos aeródromos e heliponto do despacho da GOINFRA (TabelaCamadas 'aero_goinfra').
  var btnOrigemAero = document.getElementById('origemAero');
  if (btnOrigemAero) {
    btnOrigemAero.addEventListener('click', function(e) {
      if (e.target.closest && e.target.closest('#origemAeroTabela')) {
        if (!aeroFiltroAtivo) { aeroFiltroAtivo = true; atualizarBotoesBase(); desenharAero(); }
        if (window.TabelaCamadas) TabelaCamadas.abrir('aero_goinfra', null);
        return;
      }
      aeroFiltroAtivo = !aeroFiltroAtivo;
      atualizarBotoesBase();
      desenharAero();
    });
    var iconeTabelaAero = document.getElementById('origemAeroTabela');
    if (iconeTabelaAero) iconeTabelaAero.addEventListener('keydown', function(e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); iconeTabelaAero.click(); }
    });
  }

  var btnTogglePedagios = document.getElementById('togglePedagios');
  if (btnTogglePedagios) {
    btnTogglePedagios.addEventListener('click', function() {
      pedagiosFiltroAtivo = !pedagiosFiltroAtivo;
      atualizarBotoesBase();
      desenharPedagios();
    });
  }
  var listaPedagiosEl = document.getElementById('listaPedagios');
  if (listaPedagiosEl) {
    listaPedagiosEl.addEventListener('change', function(e) {
      var chave = e.target && e.target.dataset && e.target.dataset.chave;
      if (!chave) return;
      pedagioRotasSel[chave] = e.target.checked;
      if (e.target.checked) pedagiosFiltroAtivo = true;
      atualizarBotoesBase();
      desenharPedagios();
    });
    listaPedagiosEl.addEventListener('click', function(e) {
      var acao = e.target && e.target.dataset && e.target.dataset.acao;
      if (!acao) return;
      if (acao === 'faixa') {
        pedagioFaixaLigada = !pedagioFaixaLigada;
        montarListaPedagios();
        desenharPedagios();
        return;
      }
      ROTAS_PEDAGIO.forEach(function(r) { pedagioRotasSel[r[0]] = acao === 'todos'; });
      if (acao === 'todos') pedagiosFiltroAtivo = true;
      montarListaPedagios();
      atualizarBotoesBase();
      desenharPedagios();
    });
  }
  ligarEngrenagem('configPedagios', 'listaPedagios', montarListaPedagios);

  var listaFerroviasEl = document.getElementById('listaFerrovias');
  if (listaFerroviasEl) {
    listaFerroviasEl.addEventListener('change', function(e) {
      var chave = e.target && e.target.dataset && e.target.dataset.chave;
      if (!chave) return;
      ferroviasSel[chave] = e.target.checked;
      if (e.target.checked) ferroviasFiltroAtivo = true;
      atualizarBotoesBase();
      desenharFerrovias();
    });
    listaFerroviasEl.addEventListener('click', function(e) {
      var acao = e.target && e.target.dataset && e.target.dataset.acao;
      if (!acao) return;
      ferroviasDaBase().forEach(function(f) { ferroviasSel[f.nome] = acao === 'todos'; });
      if (acao === 'todos') ferroviasFiltroAtivo = true;
      montarListaFerrovias();
      atualizarBotoesBase();
      desenharFerrovias();
    });
  }
  ligarEngrenagem('configFerrovias', 'listaFerrovias', montarListaFerrovias);

  var selectPedagioTipo = document.getElementById('pedagioTipoSelect');
  if (selectPedagioTipo) {
    selectPedagioTipo.addEventListener('change', function() {
      pedagioTipoFiltro = this.value;
      desenharPedagios();
    });
  }

  var selectPedagioContrato = document.getElementById('pedagioContratoSelect');
  if (selectPedagioContrato) {
    selectPedagioContrato.addEventListener('change', function() {
      pedagioContratoFiltro = this.value;
      desenharPedagios();
    });
  }

  var btnToggleMunicipios = document.getElementById('toggleMunicipiosBase');
  if (btnToggleMunicipios) {
    btnToggleMunicipios.addEventListener('click', function() {
      municipioBaseFiltroAtivo = !municipioBaseFiltroAtivo;
      atualizarBotoesBase();
      aplicarFiltros({ preservarZoom: true });
    });
  }

  document.getElementById('bufferSelect').addEventListener('change', function() {
    bufferFiltroAtivo = true;
    atualizarBotoesBase();
    desenharBuffer();
  });

  document.getElementById('toggleBuffer').addEventListener('click', function() {
    bufferFiltroAtivo = !bufferFiltroAtivo;
    atualizarBotoesBase();
    desenharBuffer();
  });

  document.getElementById('ferroviaSelect').addEventListener('change', function() {
    ferroviasFiltroAtivo = true;
    atualizarBotoesBase();
    if (!isolarFiltroAtivo()) { aplicarFiltros({}); return; }   // sem isolar: todas as ferrovias + destaque + zoom
    desenharFerrovias();
  });

  var btnToggleFerrovias = document.getElementById('toggleFerrovias');
  if (btnToggleFerrovias) {
    btnToggleFerrovias.addEventListener('click', function() {
      ferroviasFiltroAtivo = !ferroviasFiltroAtivo;
      atualizarBotoesBase();
      desenharFerrovias();
    });
  }

  var btnToggleEstradaParque = document.getElementById('toggleEstradaParque');
  if (btnToggleEstradaParque) {
    btnToggleEstradaParque.addEventListener('click', function() {
      estradaParqueFiltroAtivo = !estradaParqueFiltroAtivo;
      atualizarBotoesBase();
      desenharEstradaParque(estradaParqueFiltroAtivo);
      var tab = window.TabelaCamadas && TabelaCamadas.atual && TabelaCamadas.atual();
      if (tab === 'estrada_parque' && !estradaParqueFiltroAtivo) TabelaCamadas.fechar();
    });
  }

  // Botão grande Polo Goiânia/Concessões: liga/desliga com os itens marcados na engrenagem. Tabela de atributos aberta
  // numa dessas camadas acompanha (troca para a camada que continua ligada ou fecha).
  function redesenharConcessoesDoBotao() {
    aplicarItensConcessoes();
    atualizarBotoesBase();
    desenharPoloGoiania();
    desenharConcessoes();
    var tab = window.TabelaCamadas && TabelaCamadas.atual && TabelaCamadas.atual();
    if ((tab === 'polo_goiania' && !poloGoianiaFiltroAtivo) || tab === 'concessoes' || tab === 'concessoes_ampliacao') TabelaCamadas.fechar();
  }
  var btnToggleConcessoes = document.getElementById('toggleConcessoes');
  if (btnToggleConcessoes) {
    btnToggleConcessoes.addEventListener('click', function() {
      concessoesLigado = !concessoesLigado;
      redesenharConcessoesDoBotao();
    });
  }
  // Lista da engrenagem: caixas de marcar; marcar um item liga a camada.
  function caixaConfig(chave, rotulo, marcado, extra) {
    return '<label><input type="checkbox" data-chave="' + escapeHtml(chave) + '"' + (marcado ? ' checked' : '') + '>' +
      (extra && extra.cor ? (extra.cor.charAt(0) === '#' ? '<span class="cl-cor" style="background:' + extra.cor + '"></span>'
        : '<img class="cl-cor" style="border:0" src="' + extra.cor + '" alt="">') : '') +
      '<span>' + escapeHtml(rotulo) + '</span>' + (extra && extra.qtd != null ? '<span class="cl-qtd">' + extra.qtd + '</span>' : '') + '</label>';
  }
  function ligarEngrenagem(idBotao, idLista, montar) {
    var botao = document.getElementById(idBotao), lista = document.getElementById(idLista);
    if (!botao || !lista) return;
    botao.addEventListener('click', function(e) {
      e.stopPropagation();
      var abrir = lista.hidden;
      if (abrir) montar();
      lista.hidden = !abrir;
      botao.setAttribute('aria-expanded', String(abrir));
    });
  }
  function montarListaConcessoes() {
    var lista = document.getElementById('listaConcessoes');
    if (!lista) return;
    if (!poloGoianiaData) {
      lista.innerHTML = '<div class="cl-nota" style="margin:2px 0">Carregando os trechos…</div>';
      carregarPoloGoiania().then(function(d) { if (d) montarListaConcessoes(); });
      return;
    }
    lista.innerHTML = '<div class="cl-acoes"><button type="button" data-acao="todos">Marcar todos</button><button type="button" data-acao="nenhum">Desmarcar todos</button></div>' +
      (poloGoianiaData.features || []).map(function(f) {
        var cod = valorSeguro(f, 'GEOCOD');
        return caixaConfig(cod, valorSeguro(f, 'trecho'), trechoPoloMarcado(cod),
          { cor: CORES_POLO_GOIANIA[cod] || '#7c3aed', qtd: formatarNumeroPopup(valorSeguro(f, 'ext_sre'), 2) + ' km' });
      }).join('') + '<div class="cl-nota" style="margin-left:0">Convênio de Delegação nº 08/2023 (ANTT)</div>';
  }
  var listaConcessoesEl = document.getElementById('listaConcessoes');
  if (listaConcessoesEl) {
    listaConcessoesEl.addEventListener('change', function(e) {
      var chave = e.target && e.target.dataset && e.target.dataset.chave;
      if (!chave) return;
      poloTrechosSel[chave] = e.target.checked;
      if (e.target.checked) concessoesLigado = true;
      redesenharConcessoesDoBotao();
    });
    listaConcessoesEl.addEventListener('click', function(e) {
      var acao = e.target && e.target.dataset && e.target.dataset.acao;
      if (!acao) return;
      ((poloGoianiaData && poloGoianiaData.features) || []).forEach(function(f) { poloTrechosSel[valorSeguro(f, 'GEOCOD')] = acao === 'todos'; });
      if (acao === 'todos') concessoesLigado = true;
      montarListaConcessoes();
      redesenharConcessoesDoBotao();
    });
  }
  ligarEngrenagem('configConcessoes', 'listaConcessoes', montarListaConcessoes);

  var btnToggleExtraBase = document.getElementById('toggleExtraBase');
  if (btnToggleExtraBase) {
    btnToggleExtraBase.addEventListener('click', function() {
      extraBaseFiltroAtivo = !extraBaseFiltroAtivo;
      atualizarBotoesBase();
      desenharExtraBase();
    });
  }

  var btnToggleHidrografia = document.getElementById('toggleHidrografia');
  if (btnToggleHidrografia) {
    btnToggleHidrografia.addEventListener('click', function() {
      hidrografiaFiltroAtivo = !hidrografiaFiltroAtivo;
      atualizarBotoesBase();
      desenharHidrografia();
    });
  }

  var btnToggleAreaInfluencia = document.getElementById('toggleAreaInfluencia');
  if (btnToggleAreaInfluencia) {
    btnToggleAreaInfluencia.addEventListener('click', function() {
      areaInfluenciaFiltroAtivo = !areaInfluenciaFiltroAtivo;
      atualizarBotoesBase();
      desenharAreaInfluencia();
    });
  }

  var btnToggleAreasUrbanas = document.getElementById('toggleAreasUrbanas');
  if (btnToggleAreasUrbanas) {
    btnToggleAreasUrbanas.addEventListener('click', function() {
      areasUrbanasFiltroAtivo = !areasUrbanasFiltroAtivo;
      atualizarBotoesBase();
      desenharAreasUrbanas();
    });
  }

  var btnToggleAreasAmbientais = document.getElementById('toggleAreasAmbientais');
  if (btnToggleAreasAmbientais) {
    btnToggleAreasAmbientais.addEventListener('click', function() {
      areasAmbientaisFiltroAtivo = !areasAmbientaisFiltroAtivo;
      atualizarBotoesBase();
      desenharAreasAmbientais();
    });
  }



  function alturaPainelTabelaSalva() {
    try {
      var valor = Number(localStorage.getItem('painelTabelaAlturaPx'));
      return isFinite(valor) && valor > 0 ? valor : null;
    } catch (e) {
      return null;
    }
  }

  function aplicarAlturaPainelTabela(altura) {
    var painel = document.getElementById('painelTabela');
    if (!painel || painel.classList.contains('painel-fechado')) return;

    var centro = document.getElementById('centro-mapa');
    var limiteMax = centro ? Math.max(180, centro.clientHeight - 160) : 520;
    var alturaFinal = Math.max(120, Math.min(limiteMax, Math.round(altura)));
    painel.style.setProperty('--painel-tabela-altura', alturaFinal + 'px');

    try {
      localStorage.setItem('painelTabelaAlturaPx', String(alturaFinal));
    } catch (e) {}

    setTimeout(function() {
      map.invalidateSize();
    }, 0);
  }

  function inicializarRedimensionamentoPainelTabela() {
    var painel = document.getElementById('painelTabela');
    var handle = document.getElementById('painelTabelaResize');
    if (!painel || !handle) return;

    var alturaSalva = alturaPainelTabelaSalva();
    if (alturaSalva) painel.style.setProperty('--painel-tabela-altura', alturaSalva + 'px');

    var arrastando = false;
    var inicioY = 0;
    var alturaInicial = 0;

    handle.addEventListener('mousedown', function(e) {
      if (painel.classList.contains('painel-fechado')) return;
      arrastando = true;
      inicioY = e.clientY;
      alturaInicial = painel.getBoundingClientRect().height;
      document.body.classList.add('redimensionando-painel-tabela');
      e.preventDefault();
    });

    document.addEventListener('mousemove', function(e) {
      if (!arrastando) return;
      aplicarAlturaPainelTabela(alturaInicial + (inicioY - e.clientY));
    });

    document.addEventListener('mouseup', function() {
      if (!arrastando) return;
      arrastando = false;
      document.body.classList.remove('redimensionando-painel-tabela');
    });
  }

  inicializarRedimensionamentoPainelTabela();

  function alternarPainelTabela() {
    var painel = document.getElementById('painelTabela');
    var cabecalho = document.getElementById('painelTabelaHeader');
    if (!painel) return;

    painel.classList.toggle('painel-fechado');
    if (!painel.classList.contains('painel-fechado')) {
      var alturaSalva = alturaPainelTabelaSalva();
      if (alturaSalva) painel.style.setProperty('--painel-tabela-altura', alturaSalva + 'px');
    }

    if (cabecalho) {
      cabecalho.setAttribute('aria-expanded', painel.classList.contains('painel-fechado') ? 'false' : 'true');
    }

    setTimeout(function() {
      map.invalidateSize();
    }, 200);
  }

  var cabecalhoPainelTabela = document.getElementById('painelTabelaHeader');
  if (cabecalhoPainelTabela) {
    cabecalhoPainelTabela.addEventListener('click', alternarPainelTabela);
    cabecalhoPainelTabela.addEventListener('keydown', function(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      alternarPainelTabela();
    });
  }

  // ===== TOGGLE DAS SIDEBARS (Filtros e Legendas) =====

  function toggleSidebar(sidebarId, appClass, btn) {
    var sidebar = document.getElementById(sidebarId);
    var app = document.getElementById('app');
    if (!sidebar || !app) return;

    sidebar.classList.toggle('sidebar-colapsed');
    app.classList.toggle(appClass);

    btn.textContent = sidebar.classList.contains('sidebar-colapsed')
      ? (sidebarId === 'sidebar-left' ? '»' : '«')
      : (sidebarId === 'sidebar-left' ? '«' : '»');

    setTimeout(function() {
      map.invalidateSize();
    }, 300);
  }

  var botaoSidebarLeft = document.getElementById('toggleSidebarLeft');
  if (botaoSidebarLeft) {
    botaoSidebarLeft.addEventListener('click', function() {
      toggleSidebar('sidebar-left', 'sidebar-left-collapsed', this);
    });
  }

  var botaoSidebarRight = document.getElementById('toggleSidebarRight');
  if (botaoSidebarRight) {
    botaoSidebarRight.addEventListener('click', function() {
      toggleSidebar('sidebar-right', 'sidebar-right-collapsed', this);
    });
  }

  // Malha complementar (extra_base): vem do banco (editavel pelo site, js/jurisdicao/tracado.js);
  // so do banco (o arquivo data/extra_base.geojson saiu do repositorio publico em 26/10/2026).
  function carregarExtraBase() {
    return Acesso.pronto.then(function() { return Acesso.cliente.rpc('extra_base_geojson'); }).then(function(res) {
      if (res.error || !res.data) throw new Error(res.error ? res.error.message : 'sem dados');
      return res.data;
    }).catch(function(e) {
      console.warn('extra_base do banco falhou:', e.message);
      return { type: 'FeatureCollection', features: [] };
    });
  }
  window.recarregarExtraBase = function() {
    return carregarExtraBase().then(function(fc) {
      extraBaseData = fc;
      if (indicesBaseObras) indicesBaseObras.extra_base = indexarPorGeocod(fc);
      desenharExtraBase();
      return fc;
    });
  };
  // Camadas editáveis pelo site (supabase/014_camadas_editaveis.sql): áreas de estudo (geo_pol_base) e as bases
  // genéricas de pontos (geo_pt_base) e linhas (geo_lin_base) vêm do banco; servem de traçado para as obras.
  // Só do banco: os arquivos de reserva saíram do repositório público em 26/10/2026.
  var camadasEditaveisData = {};
  var VAZIA = { type: 'FeatureCollection', features: [] };
  function carregarCamadaBanco(nome, reserva) {
    return Acesso.pronto.then(function() { return Acesso.cliente.rpc('camada_geojson', { p_camada: nome }); }).then(function(res) {
      if (res.error || !res.data) throw new Error(res.error ? res.error.message : 'sem dados');
      return res.data;
    }).catch(function(e) {
      console.warn(nome + ' do banco falhou' + (reserva ? ', usando o arquivo' : '') + ':', e.message);
      return reserva ? fetchGeoJSON(reserva, false) : VAZIA;
    }).then(function(fc) { camadasEditaveisData[nome] = fc; return fc; });
  }
  // Depois de gravar uma feição (js/camadas_edicao.js): lê a camada de novo e redesenha as obras ligadas a ela.
  window.recarregarCamadaMapa = function(nome) {
    if (nome === 'extra_base') return window.recarregarExtraBase().then(function() { return recarregarObrasDoMapa(true); });
    return carregarCamadaBanco(nome, null).then(function(fc) {
      if (indicesBaseObras) indicesBaseObras[nome] = indexarPorGeocod(fc);
      return recarregarObrasDoMapa(true);   // relê as obras (e os pontos genéricos, em js/dados_banco.js)
    });
  };
  // Camadas de base cruas (GeoJSON) para o traçado da jurisdição e o editor de camadas.
  window.camadaBaseMapa = function(nome) {
    return nome === 'sre_base' ? sreBaseData : nome === 'extra_base' ? extraBaseData : camadasEditaveisData[nome] || null;
  };

  // Cadastro de estruturas (PGE, 15/12/2026): município, regional de manutenção e trecho SRE mais próximo de um ponto,
  // pelas camadas já carregadas no mapa. sre/rodovia só valem se o trecho estiver a até RAIO_SRE_M metros.
  var RAIO_SRE_M = 100;
  window.localizarPontoMapa = function(lat, lon) {
    var r = { municipio: null, regional: null, rodovia: null, sre: null, sreProxima: null, distanciaSre: null };
    (municipiosData && municipiosData.features || []).some(function(f) {
      return pontoEmPoligonoFeature(lon, lat, f) && (r.municipio = valorSeguro(f, 'NM_MUN') || null, true);
    });
    (regioesData && regioesData.features || []).some(function(f) {
      return pontoEmPoligonoFeature(lon, lat, f) && (r.regional = valorSeguro(f, 'REG') || null, true);
    });
    // Distância em metros (plano local; basta para "o trecho mais perto" e um raio de 100 m).
    var kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540, melhor = Infinity, alvo = null;
    function seg(a, b) {
      var ax = (a[0] - lon) * kx, ay = (a[1] - lat) * ky, bx = (b[0] - lon) * kx, by = (b[1] - lat) * ky;
      var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      var t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      var px = ax + t * dx, py = ay + t * dy;
      return Math.sqrt(px * px + py * py);
    }
    (sreBaseData && sreBaseData.features || []).forEach(function(f) {
      var g = f.geometry;
      if (!g) return;
      (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []).forEach(function(linha) {
        for (var i = 1; i < linha.length; i++) {
          var d = seg(linha[i - 1], linha[i]);
          if (d < melhor) { melhor = d; alvo = f; }
        }
      });
    });
    if (alvo) {
      var p = alvo.properties || {};
      r.distanciaSre = Math.round(melhor);
      r.sreProxima = { rodovia: p.rodovia || null, sre: p.sre || p.GEOCOD || null };
      if (melhor <= RAIO_SRE_M) { r.rodovia = r.sreProxima.rodovia; r.sre = r.sreProxima.sre; }
      if (!r.regional && p.reg_man != null) r.regional = String(p.reg_man);
    }
    return r;
  };
  // Listas para o cadastro: rodovias (GO-xxx) e trechos SRE da malha, municípios oficiais.
  window.listasBaseMapa = function() {
    var rod = {}, sre = [];
    (sreBaseData && sreBaseData.features || []).forEach(function(f) {
      var p = f.properties || {};
      if (p.rodovia) rod[p.rodovia] = true;
      if (p.sre || p.GEOCOD) sre.push({ sre: p.sre || p.GEOCOD, rodovia: p.rodovia || '', trecho: p.trecho || '' });
    });
    var mun = (municipiosData && municipiosData.features || []).map(function(f) { return valorSeguro(f, 'NM_MUN'); }).filter(Boolean);
    function ord(a, b) { return String(a).localeCompare(String(b), 'pt-BR', { numeric: true }); }
    return {
      rodovias: Object.keys(rod).sort(ord),
      sre: sre.sort(function(a, b) { return ord(a.sre, b.sre); }),
      municipios: mun.filter(function(m, i) { return mun.indexOf(m) === i; }).sort(ord)
    };
  };

  function fetchGeoJSON(nome, obrigatorio) {
    return fetch(nome)
      .then(function(r) {
        if (!r.ok) {
          var err = new Error('HTTP ' + r.status + ' em ' + nome);
          err.fileName = nome;
          throw err;
        }
        return r.json().catch(function(jsonErr) {
          var err = new Error('JSON inválido em ' + nome);
          err.fileName = nome;
          throw err;
        });
      })
      .catch(function(e) {
        if (!e.fileName) e.fileName = nome;
        if (obrigatorio) throw e;
        console.warn('Camada opcional não carregada:', nome, e);
        return null;
      });
  }

  var painelTabelaConteudoEl = document.getElementById('painelTabelaConteudo');
  if (painelTabelaConteudoEl) {
    painelTabelaConteudoEl.addEventListener('click', function(e) {
      var alvoLista = e.target && e.target.closest ? e.target.closest('[data-lista-filtrada]') : null;
      if (alvoLista) {
        renderizarListaCompletaFiltrada(alvoLista.getAttribute('data-lista-filtrada'));
        return;
      }
      var alvoVoltar = e.target && e.target.closest ? e.target.closest('[data-voltar-lista-filtrada]') : null;
      if (alvoVoltar) {
        limparDestaqueTabelaCompleta();
        if (htmlPainelAntesListaCompleta) painelTabelaConteudoEl.innerHTML = htmlPainelAntesListaCompleta;
        return;
      }
      var alvoZoom = e.target && e.target.closest ? e.target.closest('[data-zoom-registro]') : null;
      if (alvoZoom) {
        var linhas = painelTabelaConteudoEl.querySelectorAll('.tabela-lista-filtrada tr.linha-selecionada-grupo');
        for (var i = 0; i < linhas.length; i++) linhas[i].classList.remove('linha-selecionada-grupo');
        var linha = alvoZoom.closest('tr');
        if (linha) linha.classList.add('linha-selecionada-grupo');
        zoomParaRegistroTabelaCompleta(alvoZoom.getAttribute('data-zoom-registro'));
      }
    });
  }

  if (painelTabelaConteudoEl) {
    painelTabelaConteudoEl.addEventListener('input', function(e) {
      var busca = e.target && e.target.id === 'buscaListaFiltrada' ? e.target : null;
      if (!busca) return;
      var termo = busca.value.toLowerCase();
      var linhas = painelTabelaConteudoEl.querySelectorAll('.tabela-lista-filtrada tr[data-linha-zoom]');
      for (var i = 0; i < linhas.length; i++) {
        linhas[i].style.display = !termo || linhas[i].textContent.toLowerCase().indexOf(termo) >= 0 ? '' : 'none';
      }
    });
  }

  // --- Construção em memória de obras_linhas / aerodromos_obras ---
  // a partir de vínculos + obras do banco (js/dados_banco.js) cruzados com as bases geográficas
  // (sre_base, ferrovias, extra_base, AERO), substituindo os antigos arquivos
  // GeoJSON estáticos equivalentes sem alterar os campos que o restante do
  // código já espera encontrar em cada feature.

  function indexarPorGeocod(colecao) {
    var indice = {};
    if (!colecao || !colecao.features) return indice;
    for (var i = 0; i < colecao.features.length; i++) {
      var props = colecao.features[i].properties || {};
      var geocod = props.GEOCOD || props.geocod;
      if (geocod) indice[String(geocod)] = colecao.features[i];
    }
    return indice;
  }

  function indexarRegistrosPorIdcod(registros) {
    var indice = {};
    (registros || []).forEach(function(registro) {
      if (registro && registro.IDCOD !== null && registro.IDCOD !== undefined) {
        indice[String(registro.IDCOD)] = registro;
      }
    });
    return indice;
  }

  var LINK_FIELD_POR_UNIDADE = {
    FUNDEINFRA: 'LINK_FUND',
    DOR: 'LINK_DOR',
    DMA: 'LINK_DMA',
    DPL: 'LINK_DPL',
    DPJ: 'LINK_DPJ',
    TARE: 'LINK_TARE'
  };

  // Cada GEOCOD (dentro de uma BASE) gera UMA única feature, com um campo
  // LINK_x por unidade vinculada (mesmo padrão do antigo formato largo em
  // OBRAS_LINHAS.json). Isso é essencial para que obras de origens distintas
  // (ex.: FUNDEINFRA e DOR) sobre o mesmo trecho continuem sendo detectadas
  // e exibidas juntas (popup e tabelas inferiores), em vez de virarem
  // features separadas que só carregam uma origem cada.
  // Só bases de linha (na recarga o índice traz também pontos e áreas).
  var BASES_LINHA_OBRAS = { sre_base: 1, ferrovias: 1, extra_base: 1, geo_lin_base: 1, desenho: 1 };
  function construirSreDataDeLinks(links, registrosPorIdcod, baseIndices) {
    var featuresPorChave = {};
    (links || []).forEach(function(vinculo) {
      if (!BASES_LINHA_OBRAS[vinculo.BASE]) return;
      var registro = registrosPorIdcod[String(vinculo.IDCOD)];
      if (!registro) return;
      // Concluída/inaugurada Fundeinfra (27/11/2026): só a ligação do FUNDEINFRA, não a da origem.
      var linkField = registro.SO_FUNDEINFRA ? 'LINK_FUND' : LINK_FIELD_POR_UNIDADE[String(registro.UNIDADE || '').toUpperCase()];
      if (!linkField) return;
      var indice = baseIndices[vinculo.BASE];
      var baseFeature = indice && indice[String(vinculo.GEOCOD)];
      if (!baseFeature || !baseFeature.geometry) return;
      var chave = vinculo.BASE + '|' + vinculo.GEOCOD;
      var feature = featuresPorChave[chave];
      // Outra obra da MESMA origem neste segmento (13/11/2026): antes o campo de vínculo (ex.: LINK_DPJ) era
      // sobrescrito e só uma das obras ficava no mapa. Agora ela ganha uma feição própria no mesmo traçado, e as
      // linhas do trecho ficam lado a lado (obrasLadoALado).
      if (feature && feature.properties[linkField] && feature.properties[linkField] !== registro.IDCOD) {
        chave = chave + '#' + registro.IDCOD;
        feature = featuresPorChave[chave];
      }
      if (!feature) {
        var bp = baseFeature.properties || {};
        var props = {
          sre: bp.sre || '',
          rodovia: bp.rodovia || '',
          trecho: bp.trecho || bp.nome || bp.NOME || '',
          EXT_KM: bp.ext != null ? bp.ext : (bp.extensao != null ? bp.extensao : (bp.EXT_KM != null ? bp.EXT_KM : ''))
        };
        if (bp.reg_man != null) props.reg_man = bp.reg_man;
        feature = { type: 'Feature', properties: props, geometry: baseFeature.geometry };
        featuresPorChave[chave] = feature;
      }
      if (registro.MUNICIPIO && !feature.properties.NM_MUN) feature.properties.NM_MUN = registro.MUNICIPIO;
      feature.properties[linkField] = registro.IDCOD;
      if (registro.FONTE_FUNDEINFRA) feature.properties.LINK_FUND = registro.IDCOD;
      if (registro.FONTE_TARE) feature.properties.LINK_TARE = registro.IDCOD;
      ligarExtras(feature, registro);
    });
    return { type: 'FeatureCollection', features: Object.keys(featuresPorChave).map(function(chave) { return featuresPorChave[chave]; }) };
  }

  function construirAeroObrasDeLinks(links, registrosPorIdcod, aeroIndice) {
    var featuresPorGeocod = {};
    (links || []).forEach(function(vinculo) {
      if (vinculo.BASE !== 'aero') return;
      var registro = registrosPorIdcod[String(vinculo.IDCOD)];
      if (!registro) return;
      // Concluída/inaugurada Fundeinfra (27/11/2026): só a ligação do FUNDEINFRA, não a da origem.
      var linkField = registro.SO_FUNDEINFRA ? 'LINK_FUND' : LINK_FIELD_POR_UNIDADE[String(registro.UNIDADE || '').toUpperCase()];
      if (!linkField) return;
      var aeroFeature = aeroIndice[String(vinculo.GEOCOD)];
      if (!aeroFeature || !aeroFeature.geometry) return;
      var feature = featuresPorGeocod[vinculo.GEOCOD];
      if (!feature) {
        feature = { type: 'Feature', properties: Object.assign({}, aeroFeature.properties || {}), geometry: aeroFeature.geometry };
        featuresPorGeocod[vinculo.GEOCOD] = feature;
      }
      feature.properties[linkField] = registro.IDCOD;
      ligarExtras(feature, registro);
    });
    return { type: 'FeatureCollection', features: Object.keys(featuresPorGeocod).map(function(geocod) { return featuresPorGeocod[geocod]; }) };
  }

  // Obra que também aparece em outra origem (EXTRAS; DPL, 02/12/2026): liga o trecho também ao campo daquela origem
  // (LINK_DPL), sem tirar a obra própria dela que já esteja no mesmo trecho.
  function ligarExtras(feature, registro) {
    if (registro.SO_FUNDEINFRA) return;
    (registro.EXTRAS || []).forEach(function(a) {
      var campo = LINK_FIELD_POR_UNIDADE[a];
      if (campo && !feature.properties[campo]) feature.properties[campo] = registro.IDCOD;
    });
  }

  // --- Área de Estudo (polígono, base geo_pol_base) e Área de Influência ---
  // (buffer de linhas ao longo de rodovias/ferrovias) — ambas vinculadas via
  // obras do banco (NATUREZA = 'Espacialização') + vínculos.

  function construirAreaInfluenciaDeLinks(links, registrosPorIdcod, geoPolIndice) {
    var features = [];
    (links || []).forEach(function(vinculo) {
      if (vinculo.BASE !== 'geo_pol_base') return;
      var registro = registrosPorIdcod[String(vinculo.IDCOD)];
      if (!registro || registro.NATUREZA !== 'Espacialização') return;
      var baseFeature = geoPolIndice[String(vinculo.GEOCOD)];
      if (!baseFeature || !baseFeature.geometry) return;
      features.push({ type: 'Feature', properties: Object.assign({}, baseFeature.properties || {}), geometry: baseFeature.geometry });
    });
    return { type: 'FeatureCollection', features: features };
  }

  function construirBufferDeLinks(links, registrosPorIdcod, baseIndices) {
    var features = [];
    (links || []).forEach(function(vinculo) {
      if (!BASES_LINHA_OBRAS[vinculo.BASE]) return;
      var registro = registrosPorIdcod[String(vinculo.IDCOD)];
      if (!registro || registro.NATUREZA !== 'Espacialização') return;
      var indice = baseIndices[vinculo.BASE];
      var baseFeature = indice && indice[String(vinculo.GEOCOD)];
      if (!baseFeature || !baseFeature.geometry) return;
      features.push({
        type: 'Feature',
        geometry: baseFeature.geometry,
        properties: {
          IDCOD: registro.IDCOD,
          BASE: vinculo.BASE,
          SRE: vinculo.GEOCOD,
          DESCRICAO: registro.DESCRICAO
        }
      });
    });
    return features;
  }

  var indicesBaseObras = null;

  // Busca as obras de novo no banco e redesenha o mapa sem mexer no zoom (usado apos gravar na tabela de obras).
  // buscar = false: só remonta com o que já está em memória (ex.: troca de data na linha do tempo).
  function recarregarObrasDoMapa(buscar) {
    if (!indicesBaseObras) return Promise.resolve();
    dadosUnificadosPromise = null;
    var opcoes = { preservarZoom: true };
    return (buscar === false ? Promise.resolve() : DadosBanco.recarregar()).then(function() {
      return Promise.all([DadosBanco.registros(), DadosBanco.links(), carregarDadosUnificados(), DadosBanco.desenhos()]);
    }).then(function(r) {
      indicesBaseObras.desenho = r[3] || {};
      var registrosPorIdcod = indexarRegistrosPorIdcod(r[0]);
      var links = r[1];
      sreData = construirSreDataDeLinks(links, registrosPorIdcod, indicesBaseObras);
      aeroObrasData = construirAeroObrasDeLinks(links, registrosPorIdcod, indicesBaseObras.aero);
      areaInfluenciaData = construirAreaInfluenciaDeLinks(links, registrosPorIdcod, indicesBaseObras.geo_pol_base);
      prepararBuffer(links, registrosPorIdcod, indicesBaseObras);
      atualizarDadosObrasUnificadas(r[2], opcoes);
      return carregarTabelaObrasPontos(opcoes);
    });
  }
  window.recarregarObrasDoMapa = recarregarObrasDoMapa;
  window.indicesBaseObrasMapa = function() { return indicesBaseObras; };

  // Destaque dos municípios pela tabela de obras (filtro da coluna Município com "Filtrar o mapa").
  // nomes: valores marcados no filtro (uma célula pode ter mais de um município: "A / B", "A, B", "A e B")
  // ou null para tirar. Devolve os limites dos municípios encontrados (para o zoom) ou null.
  window.destacarMunicipiosTabela = function(nomes) {
    var conj = new Set();
    (nomes || []).forEach(function(v) {
      String(v || '').split(/\s*[,;\/]\s*|\s+-\s+|\s+e\s+/i).forEach(function(t) {
        t = normalizar(t).trim();
        if (t) conj.add(t);
      });
    });
    var antes = municipiosDestaqueTabela ? Array.from(municipiosDestaqueTabela).sort().join('|') : '';
    municipiosDestaqueTabela = conj.size ? conj : null;
    if (!municipiosData) return null;
    if (antes !== Array.from(conj).sort().join('|')) desenharMunicipiosBase(municipiosFiltrados());
    if (!conj.size) return null;
    var achados = municipiosData.features.filter(function(f) { return conj.has(normalizar(valorSeguro(f, 'NM_MUN')).trim()); });
    if (!achados.length) return null;
    var b = L.geoJSON({ type: 'FeatureCollection', features: achados }).getBounds();
    return b.isValid() ? b : null;
  };

  // Camadas de referência com tabela de atributos (js/tabela_camadas.js). dados(): a coleção carregada (ou promessa);
  // ligar(): liga o botão da camada (ao "Filtrar o mapa" com ela desligada); redesenhar(): aplica o recorte da tabela.
  (function registrarTabelasCamadas() {
    if (!window.TabelaCamadas) return;
    var redesenhar = function() { aplicarFiltros({ preservarZoom: true }); };
    function reg(chave, titulo, dados, ligar, rotulos, ordem) {
      TabelaCamadas.registrar(chave, { titulo: titulo, dados: dados, rotulos: rotulos || {}, ordem: ordem || [],
        ocultar: chave === 'sre_base' ? ['sre'] : [], ligar: function() { ligar(); atualizarBotoesBase(); }, redesenhar: redesenhar });
    }
    var ROTULOS_AERO = { ITEM: 'Item', TIPO: 'Tipo', COD: 'Código', NOME: 'Nome', SITUACAO: 'Situação', MUNICIPIO: 'Município',
      LAT_GMS: 'Latitude (GMS)', LONG_GMS: 'Longitude (GMS)', LATITUDE: 'Latitude (DD)', LONGITUDE: 'Longitude (DD)',
      ALT_M: 'Altitude (m)', COMP_M: 'Comprimento (m)', LARG_M: 'Largura (m)', REVESTIMENTO: 'Revestimento',
      COD_ANTERIOR: 'Código anterior', FONTE: 'Fonte', GEOCOD: 'Código (base)' };
    reg('aero', 'Aeródromos', function() { return aeroData; }, function() { aeroFiltroAtivo = true; }, ROTULOS_AERO,
      ['NOME', 'TIPO', 'COD', 'SITUACAO', 'MUNICIPIO', 'ALT_M', 'COMP_M', 'LARG_M', 'REVESTIMENTO']);
    // Tabela do botão "Aeródromos" do menu ORIGEM (27/11/2026): só os do despacho da GOINFRA, na ordem e com as colunas da planilha.
    reg('aero_goinfra', 'Aeródromos e heliponto (GOINFRA)', function() {
      var lista = ((aeroData && aeroData.features) || []).filter(aeroDoDespacho)
        .sort(function(a, b) { return Number(a.properties.ITEM) - Number(b.properties.ITEM); });
      return { type: 'FeatureCollection', features: lista };
    }, function() { aeroFiltroAtivo = true; }, ROTULOS_AERO,
      ['ITEM', 'NOME', 'TIPO', 'COD', 'SITUACAO', 'MUNICIPIO', 'LAT_GMS', 'LONG_GMS', 'LATITUDE', 'LONGITUDE']);
    reg('localidades', 'Localidades', function() { return localidadesData; }, function() { localidadeFiltroAtivo = true; },
      { NOME_ACEN: 'Nome', POPULACAO: 'População', NM_MUN: 'Município', RG_PLAN: 'Região de Planejamento' }, ['NOME_ACEN', 'NM_MUN', 'POPULACAO']);
    reg('municipios', 'Municípios', function() { return municipiosData; }, function() { municipioBaseFiltroAtivo = true; },
      { NM_MUN: 'Município', CD_MUN: 'Código IBGE', RG_PLAN: 'Região de Planejamento' }, ['NM_MUN', 'CD_MUN', 'RG_PLAN']);
    reg('sre_base', 'Malha Estadual (SRE)', function() { return sreBaseData; }, function() { sreBaseFiltroAtivo = true; },
      { GEOCOD: 'Código SRE', rodovia: 'Rodovia', trecho: 'Trecho', inicio: 'Início', fim: 'Fim', km_ini: 'Km inicial', km_fim: 'Km final', ext: 'Extensão (km)',
        situacao: 'Situação', revest: 'Revestimento', jurisdicao: 'Jurisdição', classe: 'Classe', reg_man: 'Região de Manutenção', principal: 'Principal',
        perim_urb: 'Perímetro urbano', faixa_dom: 'Faixa de domínio (m)', decr_faixa: 'Decreto da faixa', federal: 'Federal coincidente',
        coin_1: 'Coincidente estadual 1', coin_2: 'Coincidente estadual 2', coin_f1: 'Coincidente federal 1', coin_f2: 'Coincidente federal 2',
        vmda_bi: 'VMDA', vmda_sta: 'VMDA (origem)' },
      ['GEOCOD', 'rodovia', 'trecho', 'inicio', 'fim', 'km_ini', 'km_fim', 'ext', 'situacao', 'revest', 'jurisdicao', 'classe', 'reg_man']);
    reg('snv', 'Malha Federal (SNV)', function() { return snvData; }, function() { snvFiltroAtivo = true; },
      { RODOVIA: 'Rodovia', SNV: 'SNV', TRECHO: 'Trecho', EXT_KM: 'Extensão (km)', SITUACAO: 'Situação' }, ['RODOVIA', 'SNV', 'TRECHO', 'EXT_KM', 'SITUACAO']);
    reg('extra_base', 'Malha Complementar', function() { return extraBaseData; }, function() { extraBaseFiltroAtivo = true; },
      { rodovia: 'Rodovia', GEOCOD: 'Código', trecho: 'Trecho', situacao: 'Situação', EXT_KM: 'Extensão (km)' }, ['GEOCOD', 'rodovia', 'trecho', 'situacao', 'EXT_KM']);
    reg('ferrovias', 'Ferrovias', function() { return ferroviasData; }, function() { ferroviasFiltroAtivo = true; },
      { nome: 'Nome', sigla: 'Sigla', tip_situac: 'Situação', bitola: 'Bitola', municipio: 'Município' }, ['nome', 'sigla', 'tip_situac', 'bitola', 'municipio']);
    reg('polo_goiania', 'Polo Goiânia (ANTT)', function() { return poloGoianiaData || carregarPoloGoiania(); }, function() { definirModoConcessoes('polo'); },
      { trecho: 'Trecho', rodovia: 'Rodovia', inicio: 'Início', fim: 'Fim', ext_convenio: 'Extensão no convênio (km)', ext_sre: 'Extensão na malha SRE (km)',
        km_ini: 'Km inicial', km_fim: 'Km final', sre_inicio: 'SRE inicial', sre_fim: 'SRE final', sre_inicio_convenio: 'SRE inicial (convênio, 2023)',
        sre_fim_convenio: 'SRE final (convênio, 2023)', n_segmentos: 'Segmentos SRE', segmentos: 'Segmentos', convenio: 'Instrumento', situacao: 'Situação' },
      ['trecho', 'rodovia', 'inicio', 'fim', 'ext_convenio', 'ext_sre', 'sre_inicio', 'sre_fim', 'situacao']);
    var ROTULOS_CONCESSOES = { lote: 'Lote', sistema: 'Sistema', eixo_nome: 'Eixo', rodovias_eixo: 'Rodovias do eixo', rodovia: 'Rodovia', origem: 'Trecho',
        inicio: 'Início', fim: 'Fim', ext_estudo: 'Extensão no estudo (km)', ext_eixo_estudo: 'Extensão do eixo no estudo (km)',
        vmda_eixo: 'VMDA ponderado do eixo', ext_sre: 'Extensão na malha SRE (km)', sre_inicio: 'SRE inicial', sre_fim: 'SRE final',
        n_segmentos: 'Segmentos SRE', segmentos: 'Segmentos', documento: 'Documento', situacao: 'Situação' };
    var ORDEM_CONCESSOES = ['lote', 'eixo_nome', 'rodovia', 'origem', 'inicio', 'fim', 'ext_estudo', 'ext_eixo_estudo', 'vmda_eixo'];
    reg('concessoes', 'Concessões (Lotes 1 a 3)', function() { return concessoesData || carregarConcessoes(); }, function() { definirModoConcessoes('todas'); },
      ROTULOS_CONCESSOES, ORDEM_CONCESSOES);
    // Concessões menos o Polo Goiânia: só as peças de ampliação (o 3º estado do botão).
    reg('concessoes_ampliacao', 'Concessões menos Polo Goiânia (ampliação)', function() {
      return Promise.resolve(concessoesData || carregarConcessoes()).then(function(d) {
        return { type: 'FeatureCollection', features: feicoesConcessoesDoModo(d, true) };
      });
    }, function() { definirModoConcessoes('ampliacao'); }, ROTULOS_CONCESSOES, ORDEM_CONCESSOES);
    reg('estrada_parque', 'Estrada Parque', function() { return estradaParqueData || carregarEstradaParque(); }, function() { estradaParqueFiltroAtivo = true; },
      { nome: 'Nome', rodovia: 'Rodovia', km_ini: 'Km inicial', km_fim: 'Km final', ext_lei: 'Extensão na lei (km)', ext_sre: 'Extensão na malha SRE (km)',
        municipio: 'Município', segmentos: 'Segmentos SRE', ato: 'Instrumento', autoria: 'Autoria', situacao: 'Situação', diretrizes: 'Diretrizes', contexto: 'Contexto' },
      ['nome', 'rodovia', 'km_ini', 'km_fim', 'ext_lei', 'municipio', 'ato', 'situacao']);
    reg('pedagios', 'Pedágios', function() { return pedagiosData; }, function() { pedagiosFiltroAtivo = true; },
      { NOME: 'Nome', ROTA: 'Rota', OPERADOR: 'Operador', RODOVIA: 'Rodovia', KM: 'Km', MUNICIPIO: 'Município', JURISDICAO: 'Jurisdição', TIPO: 'Tipo', CONTRATO: 'Contrato', OBS: 'Observação' },
      ['NOME', 'ROTA', 'OPERADOR', 'RODOVIA', 'KM', 'MUNICIPIO', 'JURISDICAO', 'TIPO', 'CONTRATO', 'OBS']);
    reg('areas_ambientais', 'Áreas ambientais', function() { return areasAmbientaisData; }, function() { areasAmbientaisFiltroAtivo = true; },
      { NOME: 'Nome', UNIDADE: 'Unidade', CATEGORIA: 'Categoria', GRUPO: 'Grupo', JURIS: 'Jurisdição', UF: 'UF', MUN: 'Municípios', GESTOR: 'Gestor', ANO_CRIA: 'Criação',
        CRIA_ATO: 'Ato de criação', REGISTRO: 'Registro', PARQUE: 'Parque', AREA_HA: 'Área (ha)', AREA_KM2: 'Área (km²)' }, ['NOME', 'CATEGORIA', 'GRUPO', 'JURIS', 'MUN']);
    reg('areas_urbanas', 'Áreas urbanas', function() { return areasUrbanasData; }, function() { areasUrbanasFiltroAtivo = true; },
      { NOME_ACEN: 'Nome', NM_MUN: 'Município', RG_PLAN: 'Região de Planejamento', POPULACAO: 'População', AREA_KM2: 'Área (km²)' }, ['NOME_ACEN', 'NM_MUN', 'RG_PLAN', 'POPULACAO', 'AREA_KM2']);
    reg('area_estudo', 'Área de Estudo', function() { return areaInfluenciaData; }, function() { areaInfluenciaFiltroAtivo = true; }, { AREA_KM2: 'Área (km²)' });
    reg('area_influencia', 'Área de Influência', function() { return bufferData; }, function() { bufferFiltroAtivo = true; },
      { DESCRICAO: 'Descrição', IDCOD: 'Código', BASE: 'Base', SRE: 'Trecho' }, ['DESCRICAO', 'IDCOD', 'BASE', 'SRE']);
    reg('regioes_manutencao', 'Regiões de Manutenção', function() { return regioesData; }, function() { regioesBaseAtivas.manutencao = true; }, { REG: 'Região' });
    reg('regioes_planejamento', 'Regiões de Planejamento', function() { return regioesPlanejamentoData; }, function() { regioesBaseAtivas.planejamento = true; }, { nome: 'Região' });
    TabelaCamadas.registrar('hidrografia', {
      titulo: 'Hidrografia', dados: function() { return Hidrografia.carregar(); },
      rotulos: { nome: 'Nome', papel: 'Situação', rodovias: 'Rodovias', nuareamont: 'Área de drenagem (km²)', nustrahler: 'Ordem (Strahler)' },
      ordem: ['nome', 'papel', 'rodovias', 'nuareamont', 'nustrahler'],
      traduzir: { papel: { cruza_rodovia: 'Cruza a rodovia', junto_obra: 'Passa junto a obra', continuidade: 'Continuidade (até 2 km da rodovia ou obra)', continua_fora: 'Segue além da faixa de 2 km' } },
      ligar: function() { if (!hidrografiaFiltroAtivo) { hidrografiaFiltroAtivo = true; atualizarBotoesBase(); desenharHidrografia(); } },
      redesenhar: function() { if (hidrografiaLayer && hidrografiaLayer.refiltrar) hidrografiaLayer.refiltrar(); }
    });
    // Camadas que vêm do banco (pílula "Dados do banco" da tabela; o clique relê). As demais são arquivos do site.
    if (TabelaCamadas.fonte) {
      TabelaCamadas.fonte('extra_base', 'banco', function() { return window.recarregarExtraBase(); });
      TabelaCamadas.fonte('area_estudo', 'banco', function() { return window.recarregarCamadaMapa('geo_pol_base'); });
      TabelaCamadas.fonte('area_influencia', 'banco', function() { return recarregarObrasDoMapa(true); });
    }
  })();

  Promise.all([
    fetchGeoJSON('data/municipios.geojson', true),
    carregarLocalidades(),
    fetchGeoJSON('data/parques_go.geojson', false),
    fetchGeoJSON('data/areas_urbanas.geojson', false),
    fetchGeoJSON('data/sre_base.geojson', false),
    fetchGeoJSON('data/snv_goias.geojson', false),
    fetchGeoJSON('data/estados.geojson', false),
    fetchGeoJSON('data/estados.geojson', false),   // máscara: os outros 26 estados (sem Goiás)
    fetchGeoJSON('data/aero.geojson', false),
    carregarCamadaBanco('geo_pol_base', null),
    fetchGeoJSON('data/ferrovias.geojson', false),
    fetchGeoJSON('data/pedagios.geojson', false),
    carregarDadosUnificados(),
    fetchGeoJSON('data/regioes.geojson', true),
    carregarExtraBase(),
    DadosBanco.links(),
    DadosBanco.desenhos(),
    carregarCamadaBanco('geo_lin_base', null),
    carregarCamadaBanco('geo_pt_base', null)
  ]).then(function(resultado) {
    municipiosData = resultado[0];
    localidadesData = resultado[1];
    areasAmbientaisData = resultado[2];
    areasUrbanasData = resultado[3];
    sreBaseData = resultado[4];
    construirIndiceSREBaseCoincidencias();
    obrasPontosBaseData = null;
    oaeData = null;
    snvData = resultado[5];
    estadosData = resultado[6];
    mascaraBrasilData = resultado[7];
    aeroData = resultado[8];

    desenharMascaraBrasil();

    var geoPolBaseData = resultado[9];
    ferroviasData = resultado[10];
    preencherFerrovias();
    pedagiosData = resultado[11];

    regioesData = resultado[13];
    extraBaseData = resultado[14];

    var registros = resultado[12];
    var links = resultado[15];
    var registrosPorIdcod = indexarRegistrosPorIdcod(registros);
    var baseIndices = {
      sre_base: indexarPorGeocod(sreBaseData),
      ferrovias: indexarPorGeocod(ferroviasData),
      extra_base: indexarPorGeocod(extraBaseData),
      geo_lin_base: indexarPorGeocod(resultado[17]),
      desenho: resultado[16] || {}   // obras em linha com traçado desenhado (js/dados_banco.js)
    };
    var aeroIndice = indexarPorGeocod(aeroData);
    var geoPolIndice = indexarPorGeocod(geoPolBaseData);

    sreData = construirSreDataDeLinks(links, registrosPorIdcod, baseIndices);
    aeroObrasData = construirAeroObrasDeLinks(links, registrosPorIdcod, aeroIndice);
    areaInfluenciaData = construirAreaInfluenciaDeLinks(links, registrosPorIdcod, geoPolIndice);
    prepararFiltroAreaInfluencia();
    prepararBuffer(links, registrosPorIdcod, baseIndices);
    // Indices das camadas de base por GEOCOD (tabela de obras: "Ver no mapa" e recarga apos gravar).
    indicesBaseObras = Object.assign({}, baseIndices, {
      aero: aeroIndice,
      geo_pol_base: geoPolIndice,
      geo_pt_base: indexarPorGeocod(resultado[18]),
      municipios: indexarPorGeocod(municipiosData),
      localidades: indexarPorGeocod(localidadesData)
    });

    preencherRGPlan();
    prepararRegioes();
    preencherMunicipios();
    preencherLocalidades();
    preencherRodovias();
    preencherSREs();
    limparTudo();
    aplicarEntradaMapa(true);
  }).catch(function(e) {
    console.error('Falha detalhada no carregamento:', e);
    alert(
      'Falha ao carregar: ' + (e.fileName || 'arquivo desconhecido') +
      '\nDetalhe: ' + (e.message || e)
    );
  });











































  // Texto de ajuda dos botões de ORIGEM (pedido do usuário, 18/11/2026): com o mouse parado meio segundo sobre o botão,
  // mostra o que é a sigla (DESCRICAO_ORIGENS, js/estilos.js). Sem "title" no botão para não aparecer duas vezes.
  (function ajudaBotoesOrigem() {
    var ATRASO = 500, timer = null, caixa = null;
    function esconder() { clearTimeout(timer); timer = null; if (caixa) caixa.classList.remove('visivel'); }
    function mostrar(botao) {
      var texto = (window.DESCRICAO_ORIGENS || {})[botao.dataset.servico];
      if (!texto || !document.body.contains(botao)) return;
      if (!caixa) { caixa = document.createElement('div'); caixa.className = 'ajuda-origem'; caixa.setAttribute('role', 'tooltip'); document.body.appendChild(caixa); }
      caixa.textContent = texto;
      var r = botao.getBoundingClientRect(), largura = Math.min(300, window.innerWidth - 16);
      caixa.style.maxWidth = largura + 'px';
      var x = r.right + 8, y = r.top;
      caixa.style.left = '0px'; caixa.style.top = '0px';
      var w = caixa.offsetWidth, h = caixa.offsetHeight;
      if (x + w > window.innerWidth - 8) x = Math.max(8, r.left - w - 8);
      if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8);
      caixa.style.left = x + 'px'; caixa.style.top = y + 'px';
      caixa.classList.add('visivel');
    }
    document.addEventListener('mouseover', function(e) {
      var b = e.target.closest && e.target.closest('.servico-btn[data-servico]');
      if (!b || (e.relatedTarget && b.contains(e.relatedTarget))) return;
      esconder();
      timer = setTimeout(function() { mostrar(b); }, ATRASO);
    });
    document.addEventListener('mouseout', function(e) {
      var b = e.target.closest && e.target.closest('.servico-btn[data-servico]');
      if (b && !(e.relatedTarget && b.contains(e.relatedTarget))) esconder();
    });
    document.addEventListener('mousedown', esconder);
    window.addEventListener('scroll', esconder, true);
  })();
