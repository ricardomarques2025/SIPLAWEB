/* Versão do módulo Municípios em Foco (antigo Atlas SRE por Município, 23/12/2026). Numeração PRÓPRIA do módulo, separada da do SIPLAWEB
   (js/acesso.js): a cada mudança do módulo, nova linha no topo de VERSOES (a mais nova primeiro).
   Crédito: o módulo é o painel do Luciano (LUC) trazido para o SIPLAWEB; por isso o rodapé leva LUC (no SIPLAWEB, RPM).
   - [data-versao-foco]: escreve "GOINFRA / PL-GEREF / LUC / VER. x · data"; o clique abre as novidades.
   - #novid-btn (se a página tiver): abre/fecha as novidades.
   - Versão nova: o aviso aparece sozinho uma vez por navegador (como o aviso de novidades do painel original).
   Vem do novidades.js do painel original (mesmo visual). */
(() => {
  "use strict";
  const VERSOES = [
    ["1.0", "23/12/2026", [
      "O <b>Municípios em Foco</b> (o antigo Atlas SRE por Município, criado por Luciano – GEREF) passa a fazer parte do SIPLAWEB, com o mesmo login.",
      "A malha de cada município é calculada no banco do SIPLAWEB, com a base do <b>SRE de agosto/2026</b> (a mesma do mapa do " +
        "SIPLAWEB): a extensão oficial de cada trecho é dividida pela parte do traçado que fica dentro de cada município.",
      "O índice de pavimentação de vários municípios juntos passa a contar também as obras de duplicação, como no município e em Goiás.",
      "Obras da DOR e projetos da DPJ do SIPLAWEB em cada município (mapa, gráfico e quadro), sem os concluídos; o FUNDEINFRA " +
        "aparece marcado na coluna Fonte e tem a opção <b>Só FUNDEINFRA</b> no painel de camadas.",
      "A base do SRE é sempre a do banco do SIPLAWEB (sem escolha de mês): quando ela for atualizada, os números dos municípios são " +
        "recalculados. Ainda não incluído: o caderno impresso."
    ]],
    ["0", "até 22/12/2026", [
      "Painel original de Luciano (GEREF), publicado fora do SIPLAWEB, com o SRE mensal e o caderno gerado no QGIS."
    ]]
  ];
  const [VER, DATA] = VERSOES[0];
  const TEXTO = "GOINFRA / PL-GEREF / LUC / VER. " + VER + " · " + DATA;
  const CHAVE = "siplaweb.foco.versaoVista";
  const css = `
.novid { position: fixed; right: 18px; bottom: 18px; z-index: 5050; width: min(400px, calc(100vw - 32px)); box-sizing: border-box;
  max-height: calc(100vh - 60px); overflow: auto;
  background: #fff; color: #2b2b2b; border: 1px solid #d5dbd7; border-left: 5px solid #00923f; border-radius: 6px;
  box-shadow: 0 6px 24px rgba(0,0,0,.25); padding: 14px 16px 12px; font: 14px/1.45 Arial, sans-serif; text-align: left; }
.novid[hidden] { display: none; }
.novid-tit { font-weight: bold; font-size: 15px; color: #1f5b46; padding-right: 24px; margin-bottom: 6px; }
.novid-data { font-weight: normal; font-size: 13px; color: #898781; }
.novid-lista { margin: 0 0 10px; padding-left: 18px; }
.novid-lista li + li { margin-top: 5px; }
.novid-hist { margin: 0 0 10px; font-size: 13px; }
.novid-hist summary { cursor: pointer; color: #1f5b46; font-weight: bold; }
.novid-hist h4 { margin: 8px 0 2px; font-size: 13px; color: #1f5b46; }
.novid-x { position: absolute; top: 8px; right: 8px; border: 0; background: none; color: #52514e; font-size: 16px; cursor: pointer; padding: 2px 6px; }
.novid-ok { font: bold 13px Arial, sans-serif; color: #fff; background: #00923f; border: 0; border-radius: 4px; padding: 6px 14px; cursor: pointer; }
[data-tema=escuro] .novid { background: #24282a; color: #e4e4df; border-color: #363a3d; border-left-color: #6cc59a; box-shadow: 0 6px 24px rgba(0,0,0,.6); }
[data-tema=escuro] .novid-tit, [data-tema=escuro] .novid-hist summary, [data-tema=escuro] .novid-hist h4 { color: #6cc59a; }
[data-tema=escuro] .novid-x { color: #b7b6b0; }
html.apres .novid, html.apres-img .novid { display: none !important; }
@media print { .novid { display: none !important; } }`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const titulo = v => v[0] === "0" ? `Antes do SIPLAWEB <small>${v[1]}</small>` : `Versão ${v[0]} <small>${v[1]}</small>`;
  const c = document.createElement("aside");
  c.id = "novid"; c.className = "novid"; c.hidden = true; c.setAttribute("role", "dialog"); c.setAttribute("aria-labelledby", "novid-tit");
  c.innerHTML = `<button class="novid-x" type="button" aria-label="Fechar">✕</button>
    <div class="novid-tit" id="novid-tit">🔔 Novidades do Municípios em Foco <span class="novid-data">· versão ${VER} · ${DATA}</span></div>
    <ul class="novid-lista">${VERSOES[0][2].map(t => `<li>${t}</li>`).join("")}</ul>` +
    (VERSOES.length > 1 ? `<details class="novid-hist"><summary>Versões anteriores</summary>` +
      VERSOES.slice(1).map(v => `<h4>${titulo(v)}</h4><ul class="novid-lista">${v[2].map(t => `<li>${t}</li>`).join("")}</ul>`).join("") +
      `</details>` : "") +
    `<button class="novid-ok" type="button">Entendi</button>`;
  document.body.appendChild(c);
  const apres = () => /\bapres/.test(document.documentElement.className);
  function mostra(forcar) {
    if (apres()) return;
    if (!forcar) { try { if (localStorage.getItem(CHAVE) === VER) return; } catch (e) {} }
    c.hidden = false;
    try { localStorage.setItem(CHAVE, VER); } catch (e) {}   // uma vez por navegador, como as boas-vindas do SIPLAWEB
  }
  function fecha() { c.hidden = true; try { localStorage.setItem(CHAVE, VER); } catch (e) {} }
  c.querySelector(".novid-x").onclick = fecha;
  c.querySelector(".novid-ok").onclick = fecha;
  const alterna = () => c.hidden ? mostra(true) : fecha();
  const b = document.getElementById("novid-btn");
  if (b) b.onclick = alterna;
  document.querySelectorAll("[data-versao-foco]").forEach(el => {
    el.textContent = TEXTO; el.title = "Ver as novidades do módulo"; el.addEventListener("click", alterna);
  });
  window.mostraNovidades = mostra;
  window.FocoVersao = { numero: VER, data: DATA, texto: TEXTO };
  // depois do login (a tela de login do SIPLAWEB fica por cima de tudo)
  (window.Acesso ? Acesso.pronto : Promise.resolve()).then(() => setTimeout(() => mostra(false), 800));
})();
