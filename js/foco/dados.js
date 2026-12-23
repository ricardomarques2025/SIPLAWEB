/* Municípios em Foco (antigo Atlas SRE por Município; módulo do SIPLAWEB, a partir do painel do Luciano – LUC), 23/12/2026.
   Monta, a partir do BANCO do SIPLAWEB, o mesmo objeto que o painel original lia do atlas.json mensal:
     siplaweb.foco_malha() (script 037) = rateio da malha por município + atributos dos trechos + áreas;
     siplaweb.foco_obras() (script 038) = obras (DOR) e projetos (DPJ) com o km por município, pela permissão do usuário;
       FUNDEINFRA = obras/projetos com fonte Fundeinfra (Acesso.filtrosFonte): marcados, nunca contados duas vezes;
     as regras de soma, índices e textos são as do painel original (conferidas contra o atlas.json de nov/2026).
   Camadas do mapa: arquivos do próprio site (data/*.geojson), com os campos renomeados para os nomes do painel.
   Uso: FocoDados.carregar({ mapa: true }).then(({ A, GEO }) => ...). Só depois do login (Acesso.pronto). */
"use strict";
window.FocoDados = (function () {
  // base do SRE no banco (public.sre_base = SRE-GO_2026_AGO). Trocar junto com a sre_base (e rodar o recálculo do 037).
  const BASE = { id: "2026-08", rotulo: "agosto/2026" };
  const SITS = ["PAV", "DUP", "EOD", "EOP", "IMP", "LEN"];
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const br = (v, d = 1) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const km2 = v => br(v, 2) + " Km";
  const soma = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  const add2 = (o, k1, k2, v) => { add(o[k1] = o[k1] || {}, k2, v); };
  const r3 = v => Math.round(v * 1000) / 1000;
  const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
  const listaE = ls => ls.length <= 1 ? ls.join("") : ls.slice(0, -1).join(", ") + " e " + ls[ls.length - 1];
  // totais e gráficos: só os trechos estaduais principais (sem planejados); o quadro lista todos menos os planejados
  const principal = t => t.jurisdicao === "Estadual" && t.principal === "s" && t.situacao !== "PLA";

  // ---------- obras e projetos (038) ----------
  // fontes do FUNDEINFRA: a mesma regra do resto do site (js/acesso.js)
  const FONTES_FUND = new Set(((Acesso.filtrosFonte || {}).FUNDEINFRA || {}).fontes || ["Fundeinfra", "Associativo-Fundeinfra"]);
  const ehFund = f => FONTES_FUND.has(f || "");
  // placa da obra pontual (categorias do painel original; no SIPLAWEB bueiro = OAC, ponte/viaduto = OAE)
  function catPonto(o) {
    if (o.origem === "DOR") return o.intervencao === "OAC" ? "OAC em obra" : "OAE em obra";
    if (o.intervencao !== "OAE") return "Em planejamento";
    return /Planejamento|Estudo|Anteprojeto/.test(o.etapa || "") ? "OAE em planejamento" : o.etapa === "Projeto" ? "OAE em projeto" : "OAE em obra";
  }
  function lerObras(O) {
    const ob = {};
    (O.obras || []).forEach(([codigo, origem, tipo, rodovia, intervencao, etapa, status, fonte, kmc, sres, extras]) => {
      const o = ob[codigo] = { codigo, origem, pontual: tipo === "Ponto", rodovia: rodovia || "", intervencao: intervencao || "",
        etapa: etapa || "", situacao: status || "", fonte: fonte || "", fundeinfra: ehFund(fonte), km_contrato: kmc == null ? null : +kmc,
        sres: sres || [], extras: extras || [], muns: {}, pontos: [] };
      if (o.pontual) o.cat = catPonto(o);
    });
    (O.rateio || []).forEach(([c, mun, km]) => { if (ob[c]) ob[c].muns[mun] = +km; });
    (O.pontos || []).forEach(([c, x, y, mun]) => { if (ob[c]) { ob[c].pontos.push({ x, y, mun }); ob[c].muns[mun] = ob[c].muns[mun] || null; } });
    return ob;
  }
  // linha do quadro "Obras e projetos" de um município (campos do atlas.json original + fonte)
  const linhaObra = (o, km) => ({ mapa: o.codigo.replace(/^OB\d+-/, ""), codigo: o.codigo, rodovia: o.rodovia, intervencao: o.intervencao,
    tipo: o.pontual ? "Pontual" : "Trecho", km_mun: o.pontual ? null : r3(km), km_contrato: o.km_contrato, etapa: o.etapa,
    situacao: o.situacao, natureza: o.origem === "DOR" ? "Obra" : "Projeto", fonte: o.fonte, fundeinfra: o.fundeinfra,
    ...(o.pontual ? { cat: o.cat } : {}) });
  const ordemObras = (a, b) => (a.natureza !== "Obra") - (b.natureza !== "Obra") || String(a.mapa).localeCompare(String(b.mapa));
  function obrasPorMunicipio(ob, soFund) {
    const pm = {};
    Object.values(ob).forEach(o => { if (soFund && !o.fundeinfra) return;
      Object.entries(o.muns).forEach(([mun, km]) => (pm[mun] = pm[mun] || []).push(linhaObra(o, km))); });
    Object.values(pm).forEach(ls => ls.sort(ordemObras));
    return pm;
  }
  const dataBR = iso => iso ? new Date(iso).toLocaleDateString("pt-BR") : "";
  function notaObras(ls, data) {
    const nf = new Set(ls.filter(l => l.fundeinfra).map(l => l.codigo)).size;
    return `• Obras e projetos: cadastros do SIPLAWEB (DOR = obras, DPJ = projetos; sem as concluídas), atualizados em ${data}; ` +
      `o que cruza a divisa conta nos dois municípios; no mapa, o projeto aparece inteiro.` +
      (nf ? ` FUNDEINFRA: ${plural(nf, "obra/projeto com recurso do Fundeinfra", "obras/projetos com recurso do Fundeinfra")} (já contados na DOR ou na DPJ).` : "");
  }

  function montarAtlas(D, O) {
    const OB = lerObras(O || {}), OPM = obrasPorMunicipio(OB, false), dataOb = dataBR((O || {}).atualizado_em);
    const T = {};
    D.trechos.forEach(t => T[t[0]] = { sre: t[0], go: t[1], classe: t[2], inicio: t[3], fim: t[4], km_ini: t[5], km_fim: t[6],
      ext: t[7], situacao: t[8], jurisdicao: t[9], principal: t[10], perim_urb: t[11], lote: t[12] == null ? "" : String(t[12]),
      faixa: t[13], decreto: t[14] });
    const base = {};
    D.municipios.forEach(([cod, nome, ordem, area, x0, y0, x1, y1]) => base[cod] = { cod, nome, ordem, area, bbox: [x0, y0, x1, y1], rows: [] });
    D.rateio.forEach(([cod, sre, km]) => { if (base[cod] && T[sre]) base[cod].rows.push({ t: T[sre], km: +km }); });

    // 1ª passada: somas de cada município (o texto dos cartões precisa dos números de Goiás)
    const goSit = {}, lotes = {}; let areaGO = 0;
    Object.values(base).forEach(b => {
      b.sit = {}; b.goSit = {}; b.urb = {}; b.peso = {}; b.ids = []; b.fx = []; b.dc = []; b.faixa = 0; b.larg = new Set(); b.dec = new Set();
      b.rows.forEach(({ t, km }) => {
        if (!principal(t)) return;
        add(b.sit, t.situacao, km);
        add2(b.goSit, "GO-" + t.go, t.situacao, km);
        add2(b.urb, t.perim_urb === "s" ? "Urbano" : "Rural", t.situacao, km);
        add2(b.peso, t.lote, t.situacao, km);
        b.ids.push(t.sre);
        if (t.decreto) { b.dc.push(t.sre); b.dec.add(t.decreto); }
        else if (+t.faixa > 0) { b.fx.push(t.sre); b.faixa += km * t.faixa / 10; b.larg.add(+t.faixa); }   // Km × m = 0,1 ha
      });
      Object.entries(b.sit).forEach(([s, v]) => add(goSit, s, v));
      Object.entries(b.peso).forEach(([l, r]) => Object.entries(r).forEach(([s, v]) => add2(lotes, l, s, v)));
      areaGO += b.area;
    });
    const totGO = soma(goSit), pavGO = (goSit.PAV || 0) + (goSit.DUP || 0) + (goSit.EOD || 0);
    const goias = { situacao: goSit, total: totGO, area_km2: areaGO, idx_pav: 100 * pavGO / totGO, dens: 1000 * totGO / areaGO };

    // 2ª passada: o município no formato do painel
    const municipios = {};
    Object.values(base).forEach(b => {
      const tot = soma(b.sit), pav = (b.sit.PAV || 0) + (b.sit.DUP || 0) + (b.sit.EOD || 0), eop = b.sit.EOP || 0;
      const nRod = Object.keys(b.goSit).length;
      const larg = [...b.larg].sort((x, y) => x - y), dec = [...b.dec].sort();
      const trechos = b.rows.filter(({ t }) => t.situacao !== "PLA").map(({ t, km }) => ({
        sre: t.sre, go: t.go, classe: t.classe, inicio: t.inicio, fim: t.fim, km_ini: t.km_ini, km_fim: t.km_fim, ext: t.ext,
        situacao: t.situacao, jurisdicao: t.jurisdicao, perim_urb: t.perim_urb, ext_mun: r3(km),
        pct_mun: t.ext ? Math.round(1000 * km / t.ext) / 10 : "" })).sort((x, y) => x.sre.localeCompare(y.sre));
      const m = { nome: b.nome, municipio: b.nome.toLocaleUpperCase("pt-BR"), ordem: b.ordem, area_km2: b.area, bbox: b.bbox,
        situacao: b.sit, go_situacao: b.goSit, urbano_situacao: b.urb, peso: b.peso, faixa_ha: b.faixa,
        ids: b.ids.sort(), fx: b.fx.sort(), dc: b.dc.sort(), trechos, obras: OPM[b.cod] || [],
        tipo_obra: { Obra: { lineares: {}, pontuais: {} }, Projeto: { lineares: {}, pontuais: {} } } };
      const obrasNota = notaObras(m.obras, dataOb);
      if (!tot) {
        ["c1", "c2", "c3", "c4", "c5"].forEach(c => { m[c + "_val"] = "–"; m[c + "_sub"] = "nenhum trecho estadual"; });
        m.notas = `• Base: SRE-GO ${BASE.rotulo} recortado pelo limite municipal de ${b.nome} (IBGE ${b.cod}).\n` +
          `• Nenhum trecho do SRE-GO de ${BASE.rotulo} passa pelo município.\n` + obrasNota;
      } else {
        m.c1_val = km2(tot); m.c1_sub = `${plural(b.ids.length, "trecho", "trechos")}  |  ${plural(nRod, "rodovia", "rodovias")}`;
        m.c2_val = br(100 * pav / tot) + "%"; m.c2_sub = `Goiás: ${br(goias.idx_pav)}%`;
        m.c3_val = br(100 * (pav + eop) / tot) + "%"; m.c3_sub = eop > 0 ? `${km2(eop)} em obras` : "0 Km em obras";
        m.c4_val = br(1000 * tot / b.area); m.c4_sub = `Km/1.000 Km²  |  GO: ${br(goias.dens)}`;
        m.c5_val = br(b.faixa, 2) + " ha";
        m.c5_sub = `${plural(b.fx.length, "trecho", "trechos")}${larg.length === 1 ? ` (${larg[0]} m)` : ""}  |  ${b.dc.length} c/ decreto`;
        m.notas = `• Base: SRE-GO ${BASE.rotulo} recortado pelo limite municipal de ${b.nome} (IBGE ${b.cod}); extensões medidas sobre o elipsoide GRS80 (SIRGAS 2000).\n` +
          `• Totais e gráficos: só trechos estaduais principais; o quadro também lista os trechos coincidentes e federais.\n` +
          `• Índice de pavimentação = (Pavimentada + Duplicada + Em obras de duplicação) ÷ malha estadual. Densidade = malha estadual ÷ área do município (${br(b.area, 2)} Km²), em Km por 1.000 Km².\n` +
          `• Faixa de domínio: extensão × largura cadastrada${larg.length ? ` (${larg.map(v => v + " m").join(" ou ")})` : ""}. ` +
          (dec.length ? `${dec.length === 1 ? "Decreto" : "Decretos"} ${dec.join(", ")}.` : "Sem decreto cadastrado.") + "\n" + obrasNota;
      }
      municipios[b.cod] = m;
    });

    const quando = D.calculo && D.calculo.calculado_em ? new Date(D.calculo.calculado_em) : new Date();
    const mes = MESES[quando.getMonth()];
    return { mes: BASE.id, rotulo: BASE.rotulo, elaboracao: mes.charAt(0).toUpperCase() + mes.slice(1) + " de " + quando.getFullYear(),
      gerado: quando.toLocaleDateString("pt-BR"), obras_data: dataOb, calculo: D.calculo || {}, goias, lotes, municipios,
      _obras: OB, _notaObras: notaObras };
  }

  // ---------- camadas do mapa: arquivos do site com os nomes de campo do painel ----------
  const FC = features => ({ type: "FeatureCollection", features });
  const json = url => fetch(url).then(r => { if (!r.ok) throw new Error(url + ": " + r.status); return r.json(); });
  // classe da localidade como no painel original (o texto decide o tamanho do ponto e se o nome fica sempre visível)
  function tipoLocal(p) {
    const n = +p.POPULACAO || 0, sede = p.NOME_ACEN && p.NOME_ACEN === p.NM_MUN;
    if (sede && p.CD_MUN === "5208707") return "Capital estadual";
    const faixa = sede ? [[100000, ">100.000"], [50000, "100.000 - 50.000"], [20000, "50.000 - 20.000"], [5000, "20.000 - 5.000"], [2500, "5.000 - 2.500"], [0, "< 2.500"]]
      : [[2000, "> 2.000"], [1000, "2.000 - 1.000"], [500, "1.000 - 500"], [0, "< 500"]];
    const f = faixa.find(([lim]) => n >= lim);
    return (sede ? "Sede municipal " : "Localidade ") + f[1] + " habitantes";
  }
  // desenho das obras: trechos da sre_base (arquivo do site) + recortes da malha complementar (vindos do 038)
  function camadasObras(OB, extra, geoSre, soFund) {
    const lin = { DOR: [], DPJ: [] }, pon = { DOR: [], DPJ: [] };
    Object.values(OB).forEach(o => { if (soFund && !o.fundeinfra) return;
      const props = { codigo: o.codigo, intervencao: o.intervencao, etapa: o.etapa, rodovia: o.rodovia, fonte: o.fonte };
      if (o.pontual) { o.pontos.forEach(p => pon[o.origem].push({ type: "Feature", _ob: o,
        properties: { ...props, cod_ibge: p.mun, cat: o.cat }, geometry: { type: "Point", coordinates: [p.x, p.y] } })); return; }
      const partes = [];
      const junta = g => { if (!g) return; if (g.type === "LineString") partes.push(g.coordinates);
        else if (g.type === "MultiLineString") g.coordinates.forEach(c => partes.push(c)); };
      o.sres.forEach(s => (geoSre[s] || []).forEach(junta));
      o.extras.forEach(e => junta(extra[e]));
      if (partes.length) lin[o.origem].push({ type: "Feature", _ob: o, properties: { ...props, mun: Object.keys(o.muns) },
        geometry: { type: "MultiLineString", coordinates: partes } });
    });
    return { dor_linhas: FC(lin.DOR), dor_pontos: FC(pon.DOR), dpj_linhas: FC(lin.DPJ), dpj_pontos: FC(pon.DPJ) };
  }
  // "Só FUNDEINFRA" (painel de camadas): refaz o quadro de cada município e as camadas de obras com o recorte
  function filtrarFundeinfra(A, GEO, soFund) {
    const pm = obrasPorMunicipio(A._obras, soFund);
    Object.entries(A.municipios).forEach(([cod, m]) => {
      m.obras = pm[cod] || [];
      m.notas = m.notas.replace(/• Obras e projetos:[^\n]*$/, A._notaObras(m.obras, A.obras_data) +
        (soFund ? " Mostrando só o FUNDEINFRA." : ""));
    });
    if (GEO && GEO._obras) {
      const novo = camadasObras(A._obras, GEO._obras.extra, GEO._obras.geoSre, soFund);
      Object.keys(novo).forEach(k => { GEO[k].features = novo[k].features.map(f => GEO._obras.porChave.get(k + f.properties.codigo + (f.properties.cod_ibge || "")) || f); });
    }
  }

  function camadas(D, O) {
    const T = {}; D.trechos.forEach(t => T[t[0]] = t);
    return Promise.all(["municipios", "sre_base", "areas_urbanas", "localidades", "snv_goias", "regioes", "estados"]
      .map(n => json("data/" + n + ".geojson"))).then(([mun, sre, urb, loc, snv, reg, est]) => {
      const sreProps = f => { const p = f.properties, t = T[p.sre] || [];
        return { ...f, properties: { sre: p.sre, go: p.sre.slice(0, 3), sit: p.situacao, jur: p.jurisdicao, classe: p.classe,
          inicio: p.inicio, fim: p.fim, km_ini: p.km_ini, km_fim: p.km_fim, ext: p.ext, perim_urb: p.perim_urb,
          lote: p.reg_man == null ? "" : String(p.reg_man), faixa: p.faixa_dom, decreto: t[14] || "" } }; };
      const sreTodos = sre.features.filter(f => f.geometry).map(sreProps);
      const VIZ = new Set(["DF", "MG", "BA", "TO", "MT", "MS"]);
      return {
        municipios: FC(mun.features.map(f => ({ ...f, properties: { cod: f.properties.CD_MUN, nome: f.properties.NM_MUN, ordem: f.properties.ord_mun } }))),
        // mapa: estaduais principais sem planejados (os outros trechos do quadro vêm de sre_todos ao clicar)
        sre: FC(sreTodos.filter(f => f.properties.jur === "Estadual" && (T[f.properties.sre] || [])[10] === "s" && f.properties.sit !== "PLA")),
        sre_todos: FC(sreTodos),
        perimetro_urbano: FC(urb.features.map(f => ({ ...f, properties: { n: f.properties.NOME_ACEN } }))),
        localidades: FC(loc.features.flatMap(f => {
          const p = { n: f.properties.NOME_ACEN, t: tipoLocal(f.properties) }, g = f.geometry;
          return g.type === "MultiPoint" ? g.coordinates.map(c => ({ type: "Feature", properties: p, geometry: { type: "Point", coordinates: c } }))
            : [{ ...f, properties: p }]; })),
        snv_federal: FC(snv.features.map(f => { const p = f.properties;
          return { ...f, properties: { br: String(p.RODOVIA || "").replace(/^BR-/, ""), sup: p.SITUACAO, leg: p.SITUACAO } }; })),
        lotes: FC(reg.features.map(f => ({ ...f, properties: { lote: String(f.properties.REG) } }))),
        estados: FC(est.features.filter(f => VIZ.has(f.properties.SIGLA_UF))
          .map(f => ({ ...f, properties: { sigla: f.properties.SIGLA_UF, nome: f.properties.NM_UF } }))),
      };
    }).then(GEO => {
      // obras e projetos (DOR, DPJ; FUNDEINFRA marcado): desenho guardado para o filtro reaproveitar as mesmas feições
      const geoSre = {};
      GEO.sre_todos.features.forEach(f => (geoSre[f.properties.sre] = geoSre[f.properties.sre] || []).push(f.geometry));
      const ob = camadasObras(A_ATUAL._obras, (O || {}).extra || {}, geoSre, false), porChave = new Map();
      Object.entries(ob).forEach(([k, fc]) => { GEO[k] = fc; fc.features.forEach(f => porChave.set(k + f.properties.codigo + (f.properties.cod_ibge || ""), f)); });
      GEO._obras = { extra: (O || {}).extra || {}, geoSre, porChave };
      return GEO;
    });
  }
  let A_ATUAL = null;

  function carregar(op = {}) {
    return Acesso.pronto.then(() => Promise.all([Acesso.cliente.rpc("foco_malha"), Acesso.cliente.rpc("foco_obras")])).then(([r, ro]) => {
      if (r.error) throw new Error(r.error.message);
      if (ro.error) throw new Error(ro.error.message);
      const D = r.data, O = ro.data, A = A_ATUAL = montarAtlas(D, O);
      return op.mapa ? camadas(D, O).then(GEO => ({ A, GEO })) : { A, GEO: {} };
    });
  }
  return { carregar, filtrarFundeinfra, BASE };
})();
