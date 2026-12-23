// Acesso ao SIPLAWEB: login obrigatorio (Supabase Auth do projeto do ambiente: producao ou homologacao, abaixo).
// Permissoes por AREA (cada origem + JURISDICAO) no schema acesso do banco: cada area aponta para um PERFIL
// configuravel (acesso.perfis: exporta, propoe, grava direto, edita camadas, aprova propostas de quais perfis).
// Iniciais: visualizador, diretor, editor basico, editor pleno e gerenciador; administrador: tudo, em todas as areas;
// conta nova fica inativa ate o admin liberar. As paginas esperam Acesso.pronto antes de carregar
// dados. Elementos com data-servico ou data-area de uma area sem acesso sao escondidos (o banco
// ja nao entrega os dados dela; isso so limpa os menus).
//
// A chave "publishable" e publica por natureza: quem protege os dados e o login + as regras
// de acesso (RLS) no banco. O login vale tambem para o site do jurisdicao (mesmo projeto).

var Acesso = (function() {
  // Dois bancos (projetos Supabase em São Paulo), escolhidos pelo endereço do site:
  //   producao     banco-gis-dpl  -> ricardomarques2025.github.io/SIPLAWEB/ (desde 26/10/2026; antes banco-gis, Oregon)
  //   homologacao  banco-gis-homolog -> ricardomarques2025.github.io/SIPLAWEB_HOMOLOG/ e o site local (127.0.0.1/localhost);
  //                no local, ?banco=producao usa a produção (fica lembrado na aba; ?banco=homologacao volta).
  // Fora da produção aparece a faixa do ambiente no topo da página.
  var AMBIENTES = {
    producao: { nome: 'Produção', url: 'https://zeneqnnrlrmmmejchbrl.supabase.co', chave: 'sb_publishable_U8n8H8rjvsT8zTpQfZf1dQ_XtV8seBI' },
    homologacao: { nome: 'Homologação', url: 'https://lbhgjkhpxhihmuzapxui.supabase.co', chave: 'sb_publishable_HzhId9FCLmFz_TQrmoU2NQ_qJFEandU' }
  };
  function escolherAmbiente() {
    var local = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
    if (!local) return /^\/SIPLAWEB_HOMOLOG(\/|$)/i.test(location.pathname) ? 'homologacao' : 'producao';
    var pedido = new URLSearchParams(location.search).get('banco');
    try {
      if (pedido === 'producao' || pedido === 'homologacao') sessionStorage.setItem('siplaweb_banco', pedido);
      return sessionStorage.getItem('siplaweb_banco') || 'homologacao';
    } catch (e) { return pedido === 'producao' ? 'producao' : 'homologacao'; }
  }
  var AMBIENTE = escolherAmbiente();
  var SUPABASE = AMBIENTES[AMBIENTE];
  var sb = supabase.createClient(SUPABASE.url, SUPABASE.chave, { db: { schema: 'siplaweb' } });
  var perfil = null;
  var resolverPronto;
  var pronto = new Promise(function(resolve) { resolverPronto = resolve; });
  var tela = null;

  var CSS =
    '.acesso-tela{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;' +
    'background:linear-gradient(135deg,#0f2b46 0%,#1d4f7a 100%);font-family:Segoe UI,Arial,sans-serif;padding:16px}' +
    '.acesso-tela[hidden]{display:none}' +
    '.acesso-caixa{width:100%;max-width:360px;background:#fff;border-radius:12px;padding:28px 26px;' +
    'box-shadow:0 20px 50px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:10px;color:#1f2937}' +
    '.acesso-titulo{font-size:20px;font-weight:700;color:#0f2b46;margin:0}' +
    '.acesso-sub{font-size:12px;letter-spacing:.08em;color:#64748b;margin:-6px 0 6px;text-transform:uppercase}' +
    '.acesso-texto{font-size:13px;color:#475569;line-height:1.5;margin:0 0 4px}' +
    '.acesso-caixa label{font-size:12px;font-weight:600;color:#334155}' +
    '.acesso-caixa input{height:36px;border:1px solid #cbd5e1;border-radius:7px;padding:0 10px;font-size:14px}' +
    '.acesso-caixa input:focus{outline:2px solid #2563eb33;border-color:#2563eb}' +
    '.acesso-aviso{min-height:18px;font-size:13px;color:#b91c1c;margin:0;line-height:1.4}' +
    '.acesso-aviso.ok{color:#15803d}' +
    '.acesso-entrar{height:38px;border:0;border-radius:7px;background:#1d4f7a;color:#fff;font-size:14px;font-weight:600;cursor:pointer}' +
    '.acesso-entrar:disabled{opacity:.6;cursor:wait}' +
    '.acesso-link{background:none;border:0;color:#1d4f7a;font-size:13px;cursor:pointer;padding:2px;text-decoration:underline}' +
    '.acesso-link[hidden]{display:none}' +
    '[data-servico][hidden],[data-area][hidden]{display:none!important}' +
    '@media print{.acesso-usuario,.acesso-tela{display:none!important}}' +
    // Sem permissao de exportar: nada sai na impressao (Ctrl+P incluso), so o aviso.
    '[data-exportar][hidden]{display:none!important}' +
    '@media print{html.sem-exportar body>*{display:none!important}' +
    'html.sem-exportar body::before{content:"Impressão e exportação não liberadas para o seu perfil.";display:block;padding:40px;font:16px Segoe UI,Arial,sans-serif}}' +
    '.acesso-usuario{display:inline-flex;align-items:center;gap:6px;font-size:12px;white-space:nowrap}' +
    '.acesso-usuario .acesso-admin{color:inherit;border:1px solid currentColor;border-radius:5px;font-size:11px;padding:2px 7px;text-decoration:none;opacity:.85}' +
    '.acesso-usuario button{background:none;border:1px solid currentColor;border-radius:5px;color:inherit;font-size:11px;padding:2px 7px;cursor:pointer;opacity:.85}' +
    '.acesso-usuario-flutuante{position:fixed;top:10px;right:12px;z-index:9999;background:rgba(15,43,70,.85);color:#fff;padding:5px 10px;border-radius:7px}' +
    '.acesso-ambiente{position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:100001;pointer-events:auto;' +
    'font:800 11px/1 Inter,Segoe UI,Arial,sans-serif;letter-spacing:.12em;color:#fff;padding:5px 14px 6px;border-radius:0 0 9px 9px;' +
    'box-shadow:0 3px 10px rgba(0,0,0,.25);white-space:nowrap}' +
    '.acesso-versao{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:100002;display:flex;align-items:center;gap:10px;' +
    'flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 24px);background:#0f2a1a;color:#fff;padding:10px 12px 10px 16px;border-radius:12px;' +
    'box-shadow:0 10px 28px rgba(0,0,0,.3);font:13px Inter,Segoe UI,Arial,sans-serif}' +
    '.acesso-versao span{opacity:.85}' +
    '.acesso-versao button{border:0;border-radius:8px;padding:7px 12px;font:700 12.5px Inter,Segoe UI,Arial,sans-serif;cursor:pointer;background:#22c55e;color:#06260f}' +
    '.acesso-versao button.depois{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.4);font-weight:600}' +
    '.acesso-versao button:disabled{opacity:.7;cursor:wait}' +
    '@media print{.acesso-versao{display:none!important}}' +
    '.acesso-novidades{border:0;border-radius:14px;padding:0 18px 14px;width:min(520px,calc(100vw - 32px));box-shadow:0 20px 50px rgba(0,0,0,.3);' +
    'font:13.5px/1.5 Inter,Segoe UI,Arial,sans-serif;color:#1f2937}' +
    '.acesso-novidades::backdrop{background:rgba(15,23,42,.45)}' +
    '.acesso-novidades-topo{display:flex;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid #e5e7eb}' +
    '.acesso-novidades-topo button{border:0;background:none;font-size:22px;cursor:pointer;color:#64748b}' +
    '.acesso-novidades h4{margin:14px 0 4px;font-size:14px}.acesso-novidades h4 small{color:#64748b;font-weight:500;margin-left:6px}' +
    '.acesso-novidades ul{margin:0;padding-left:18px}' +
    '.acesso-boasvindas{padding:0;width:min(480px,calc(100vw - 32px))}' +
    '.acesso-bv-topo{background:linear-gradient(135deg,#15803d,#16a34a);color:#fff;padding:20px 22px 16px;border-radius:14px 14px 0 0}' +
    '.acesso-bv-topo small{display:block;opacity:.85;font-size:12px;letter-spacing:.04em;text-transform:uppercase}' +
    '.acesso-bv-topo b{display:block;font-size:19px;margin-top:2px}' +
    '.acesso-bv-corpo{padding:16px 22px 6px}.acesso-bv-corpo p{margin:0 0 8px;color:#475569}' +
    '.acesso-bv-ajuda{margin:10px 0 0!important;padding:10px 12px;background:#f0fdf4;border-radius:8px;color:#14532d!important}' +
    '.acesso-bv-ajuda a{color:#15803d;font-weight:600}' +
    '.acesso-bv-corpo ul{list-style:none;padding:0;margin:0}' +
    '.acesso-bv-corpo li{position:relative;padding:8px 0 8px 26px;border-bottom:1px solid #f1f5f9}.acesso-bv-corpo li:last-child{border-bottom:0}' +
    '.acesso-bv-corpo li:before{content:"\\2713";position:absolute;left:2px;top:8px;color:#16a34a;font-weight:700}' +
    '.acesso-bv-acoes{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 22px 18px}' +
    '.acesso-bv-acoes a{color:#15803d;font-size:12.5px;cursor:pointer;text-decoration:underline;white-space:nowrap}' +
    '.acesso-bv-acoes button{flex:none!important;width:auto!important;margin:0!important;box-shadow:none!important;border:0!important;border-radius:8px;background:#15803d;color:#fff;font:600 13.5px Inter,Segoe UI,Arial,sans-serif;padding:9px 22px;cursor:pointer}' +
    '.acesso-bv-acoes button:hover{background:#166534}' +
    '.acesso-ambiente-homologacao{background:#c2410c}' +
    '.acesso-ambiente-producao{background:#b91c1c}' +
    '@media print{.acesso-ambiente{display:block!important;position:absolute;-webkit-print-color-adjust:exact;print-color-adjust:exact}}';

  function $(id) { return document.getElementById(id); }

  function montarTela() {
    var estilo = document.createElement('style');
    estilo.textContent = CSS;
    document.head.appendChild(estilo);
    tela = document.createElement('div');
    tela.className = 'acesso-tela';
    tela.hidden = true;
    tela.innerHTML =
      '<form class="acesso-caixa" id="acessoForm" autocomplete="on">' +
        '<h1 class="acesso-titulo">Plano GOINFRA</h1>' +
        '<p class="acesso-sub">SIPLAWEB · Sistema de Monitoramento</p>' +
        '<div id="acessoEntrar">' +
          '<p class="acesso-texto">Acesso restrito. Entre com o e-mail e a senha fornecidos pelo administrador.</p>' +
          '<label for="acessoEmail">E-mail</label>' +
          '<input type="email" id="acessoEmail" autocomplete="username" style="width:100%;margin:4px 0 8px">' +
          '<label for="acessoSenha">Senha</label>' +
          '<input type="password" id="acessoSenha" autocomplete="current-password" style="width:100%;margin-top:4px">' +
        '</div>' +
        '<div id="acessoNovaSenha" hidden>' +
          '<p class="acesso-texto">Crie uma nova senha (mínimo 8 caracteres).</p>' +
          '<label for="acessoSenha1">Nova senha</label>' +
          '<input type="password" id="acessoSenha1" minlength="8" autocomplete="new-password" style="width:100%;margin:4px 0 8px">' +
          '<label for="acessoSenha2">Repita a nova senha</label>' +
          '<input type="password" id="acessoSenha2" minlength="8" autocomplete="new-password" style="width:100%;margin-top:4px">' +
        '</div>' +
        '<p class="acesso-aviso" id="acessoAviso"></p>' +
        '<button class="acesso-entrar" type="submit" id="acessoBotao">Entrar</button>' +
        '<button class="acesso-link" type="button" id="acessoEsqueci">Esqueci minha senha</button>' +
        '<button class="acesso-link" type="button" id="acessoOutra" hidden>Entrar com outra conta</button>' +
      '</form>';
    document.body.appendChild(tela);

    $('acessoForm').addEventListener('submit', function(e) {
      e.preventDefault();
      if (!$('acessoNovaSenha').hidden) salvarNovaSenha(); else entrar();
    });
    $('acessoEsqueci').addEventListener('click', esqueci);
    $('acessoOutra').addEventListener('click', function() {
      sb.auth.signOut().then(function() { mostrarTela(); });
    });
  }

  function aviso(texto, ok) {
    $('acessoAviso').textContent = texto || '';
    $('acessoAviso').classList.toggle('ok', !!ok);
  }

  function mostrarTela(texto, logado, novaSenha) {
    tela.hidden = false;
    $('acessoEntrar').hidden = !!novaSenha || !!logado;
    $('acessoNovaSenha').hidden = !novaSenha;
    $('acessoBotao').hidden = !!logado && !novaSenha;
    $('acessoBotao').textContent = novaSenha ? 'Salvar senha' : 'Entrar';
    $('acessoEsqueci').hidden = !!novaSenha || !!logado;
    $('acessoOutra').hidden = !logado || !!novaSenha;
    aviso(texto);
    setTimeout(function() { (novaSenha ? $('acessoSenha1') : $('acessoEmail')).focus(); }, 50);
  }

  function traduzir(e) {
    var msg = String((e && e.message) || e);
    var mapa = [
      [/Invalid login credentials/i, 'E-mail ou senha incorretos.'],
      [/Email not confirmed/i, 'E-mail ainda não confirmado.'],
      [/rate limit|too many/i, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'],
      [/Password should be at least/i, 'A senha precisa ter pelo menos 8 caracteres.'],
      [/New password should be different/i, 'A nova senha precisa ser diferente da atual.'],
      [/JWT expired|invalid JWT/i, 'Sessão expirada. Entre novamente.'],
      [/permission denied|row-level security|42501/i, 'Sem permissão para esta operação.'],
      [/Failed to fetch|NetworkError/i, 'Sem conexão com o banco de dados. Verifique a internet.']
    ];
    for (var i = 0; i < mapa.length; i++) if (mapa[i][0].test(msg)) return new Error(mapa[i][1]);
    return new Error(msg);
  }

  function entrar() {
    var email = $('acessoEmail').value.trim();
    var senha = $('acessoSenha').value;
    if (!email || !senha) { aviso('Informe e-mail e senha.'); return; }
    $('acessoBotao').disabled = true;
    aviso('Entrando…', true);
    sb.auth.signInWithPassword({ email: email, password: senha }).then(function(res) {
      if (res.error) throw traduzir(res.error);
      $('acessoSenha').value = '';
      return verificar(true);
    }).catch(function(err) {
      aviso(err.message);
    }).then(function() {
      $('acessoBotao').disabled = false;
    });
  }

  function esqueci() {
    var email = $('acessoEmail').value.trim();
    if (!email) { aviso('Digite seu e-mail acima e clique de novo em "Esqueci minha senha".'); return; }
    sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }).then(function(res) {
      if (res.error) throw traduzir(res.error);
      aviso('Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.', true);
    }).catch(function(err) { aviso(err.message); });
  }

  function salvarNovaSenha() {
    var s1 = $('acessoSenha1').value;
    if (s1.length < 8) { aviso('A senha precisa ter pelo menos 8 caracteres.'); return; }
    if (s1 !== $('acessoSenha2').value) { aviso('As senhas não conferem.'); return; }
    $('acessoBotao').disabled = true;
    sb.auth.updateUser({ password: s1 }).then(function(res) {
      if (res.error) throw traduzir(res.error);
      $('acessoSenha1').value = '';
      $('acessoSenha2').value = '';
      // Senha provisoria (conta criada ou senha redefinida pelo administrador): marca como trocada.
      return sb.rpc('senha_trocada');
    }).then(function() {
      return verificar(true);
    }).catch(function(err) {
      aviso(err.message);
    }).then(function() {
      $('acessoBotao').disabled = false;
    });
  }

  function registrarEvento(evento, detalhe) {
    return sb.rpc('registrar_evento', {
      p_evento: evento, p_detalhe: detalhe || null, p_navegador: navigator.userAgent
    }).then(function(res) {
      if (res.error) console.warn('Registro de acesso falhou:', res.error.message);
    });
  }

  // Confere sessao + perfil. Libera a pagina so para perfil ativo.
  function verificar(entrouAgora) {
    return sb.auth.getSession().then(function(res) {
      var sessao = res.data && res.data.session;
      if (!sessao) { mostrarTela(); return; }
      return sb.rpc('meu_acesso')
        .then(function(r) {
          if (r.error) throw traduzir(r.error);
          var p = r.data || { nome: sessao.user.email, email: sessao.user.email, admin: false, ativo: false, areas: {} };
          if (!p.ativo) {
            if (entrouAgora) registrarEvento('acesso_negado', 'conta inativa no SIPLAWEB');
            mostrarTela('Sua conta (' + p.email + ') ainda não foi liberada no SIPLAWEB. Peça ao administrador para ativá-la.', true);
            return;
          }
          if (p.trocar_senha) {
            mostrarTela('Você entrou com uma senha provisória. Crie a sua senha para continuar.', false, true);
            return;
          }
          perfil = p;
          tela.hidden = true;
          var chave = 'siplaweb_acesso_' + sessao.user.id;
          try {
            if (entrouAgora || !sessionStorage.getItem(chave)) {
              registrarEvento('acesso', location.pathname.split('/').pop() || 'index.html');
              sessionStorage.setItem(chave, '1');
            }
          } catch (e) { /* navegador sem sessionStorage: so deixa de evitar registros repetidos */ }
          mostrarUsuario();
          esconderSemAcesso();
          aplicarExportacao();
          resolverPronto(perfil);
        });
    }).catch(function(err) {
      mostrarTela('Não foi possível conectar ao banco: ' + err.message);
    });
  }

  // Perfis (acesso.perfis, supabase/015_perfis.sql): cada area da pessoa aponta para um perfil com chaves liga/desliga.
  // O banco confere tudo de novo; aqui so decide o que mostrar. Administrador: tudo, em todas as areas.
  var ADMIN = { nome: 'administrador', exportar: true, propor: true, gravar: true, camadas: true, aprova: [] };
  function def(area) {
    if (!perfil) return null;
    if (perfil.admin) return ADMIN;
    var codigo = perfil.areas[area];
    return codigo ? (perfil.perfis || {})[codigo] || null : null;
  }
  function nomePerfil(codigo) { var f = perfil && (perfil.perfis || {})[codigo]; return codigo === 'admin' ? 'administrador' : f ? f.nome : codigo || ''; }
  function podeVer(area) { return !!def(area); }
  function podeExportar(area) { var f = def(area); return !!(f && f.exportar); }
  function podePropor(area) { var f = def(area); return !!(f && (f.propor || f.gravar)); }   // edita na tela (vira proposta se nao grava)
  function podeEditar(area) { var f = def(area); return !!(f && f.gravar); }                // grava direto, sem aprovacao
  function podeCamadas(area) { var f = def(area); return !!(f && f.camadas); }
  // Aprova alguma proposta na area / aprova a proposta de quem tem perfilAutor (ninguem aprova a propria).
  function aprovaNaArea(area) { var f = def(area); return !!(f && (perfil.admin || (f.aprova || []).length)); }
  // Exportar o histórico de alterações (13/11/2026): quem participa da edição na área (propõe, grava ou aprova):
  // editor básico, editor pleno, gerenciador e administrador; não o visualizador nem o diretor.
  function podeExportarHistorico(area) { return podePropor(area) || aprovaNaArea(area); }
  function podeAprovar(area, perfilAutor, autor) {
    if (!perfil || autor === perfil.user_id) return false;
    if (perfil.admin) return true;
    var f = def(area);
    return !!(f && (f.aprova || []).indexOf(perfilAutor || 'editor_basico') !== -1);
  }

  // Exportar/imprimir na pagina atual: a origem aberta, o modulo da jurisdicao (e o caderno) ou, no mapa geral,
  // TODAS as origens que a pessoa ve (o mapa mistura todas). No rodoviario (so camadas de base) basta uma area.
  function areaDaPagina() {
    var q = new URLSearchParams(location.search);
    if (q.get('origem')) return String(q.get('origem')).toUpperCase();
    if (q.get('modulo') === 'jurisdicao' || /jurisdicao_caderno/.test(location.pathname)) return 'JURISDICAO';
    return null;
  }
  function podeExportarPagina() {
    if (!perfil) return false;
    if (perfil.admin) return true;
    // Caderno de obras (obras_caderno.html?origens=DOR,DPJ): precisa exportar em todas as origens escolhidas.
    var origens = new URLSearchParams(location.search).get('origens');
    if (origens) return origens.split(',').every(function(a) { return podeExportar(a.trim().toUpperCase()); });
    var area = areaDaPagina();
    if (area) return podeExportar(area);
    var areas = Object.keys(perfil.areas);
    if (String(new URLSearchParams(location.search).get('perfil')).toLowerCase() === 'rodoviario') return areas.some(podeExportar);
    return areas.length > 0 && areas.filter(function(a) { return a !== 'JURISDICAO'; }).every(podeExportar);
  }

  function aplicarExportacao() {
    var pode = podeExportarPagina();
    document.documentElement.classList.toggle('sem-exportar', !pode);
    document.querySelectorAll('[data-exportar]').forEach(function(el) { if (!pode) el.hidden = true; });
  }

  function esconderSemAcesso() {
    document.querySelectorAll('[data-servico], [data-area]').forEach(function(el) {
      if (!podeVer(el.getAttribute('data-area') || el.getAttribute('data-servico'))) el.hidden = true;
    });
  }

  function mostrarUsuario() {
    var alvo = $('acessoUsuario');
    var el = document.createElement('span');
    el.className = 'acesso-usuario' + (alvo ? '' : ' acesso-usuario-flutuante');
    var areas = Object.keys(perfil.areas);
    el.title = perfil.email + (perfil.admin ? ' · administrador' : ' · ' + (areas.length
      ? areas.map(function(a) { return a + ': ' + nomePerfil(perfil.areas[a]); }).join(', ') : 'sem áreas liberadas'));
    // Painel (painel.html): quem exporta ou aprova em alguma area.
    var painel = perfil.admin || areas.some(function(a) { return podeExportar(a) || aprovaNaArea(a); });
    el.innerHTML = '<span></span>' + (painel ? '<a class="acesso-admin" href="painel.html" title="Indicadores, avisos e aprovações">Painel</a>' : '') +
      (perfil.admin ? '<a class="acesso-admin" href="usuarios.html" title="Usuários e permissões">Usuários</a>' : '') +
      '<button type="button">Sair</button>';
    el.firstChild.textContent = perfil.nome;
    el.lastChild.addEventListener('click', sair);
    (alvo || document.body).appendChild(el);
  }

  function sair() {
    registrarEvento('saiu').then(function() { return sb.auth.signOut(); }).then(function() { location.reload(); });
  }

  // ---------- Versão do site ----------
  // A cada publicação, VERSAO_SITE (aqui) e versao.json (raiz do site) recebem o MESMO valor novo. A página confere
  // versao.json sem cache ao abrir, a cada 5 minutos e quando a aba volta a ficar visível; se o publicado for outro,
  // mostra o aviso "Nova versão" (uma aba esquecida aberta continuava rodando o código antigo por dias).
  var VERSAO_SITE = '2026-12-23.02';
  var conferidaEm = 0, avisoAdiadoAte = 0;
  // Versão que as pessoas veem (rodapé do mapa e Painel): sobe o número a cada mudança relevante, com a data e o que
  // mudou em NOVIDADES (a mais nova primeiro). Correção pequena troca só VERSAO_SITE.
  // 4º item (opcional) = BOAS-VINDAS: resumo curto, em linguagem simples (sem termos técnicos), mostrado uma vez por
  // navegador ao entrar no mapa ou no Painel depois de cada versão nova (número novo). Toda versão nova deve ter.
  var NOVIDADES = [
    ['3.44', '23/12/2026', [
      'Novo módulo Municípios em Foco (atalho na página inicial): a situação da malha rodoviária estadual de cada um dos 246 municípios, com indicadores (extensão, índice de pavimentação, densidade, faixa de domínio), gráficos, peso no lote de manutenção e em Goiás, quadro de trechos do SRE e comparação de vários municípios ou de um lote inteiro. É o painel do Luciano (GEREF), agora com o login do SIPLAWEB e numeração de versão própria (LUC no rodapé).',
      'Os números são calculados no banco do SIPLAWEB com a base do SRE de agosto/2026: a extensão oficial de cada trecho é dividida entre os municípios pela parte do traçado dentro de cada um.',
      'Obras da DOR e projetos da DPJ aparecem em cada município (mapa, gráfico e quadro), sem os concluídos, conforme as áreas liberadas para cada usuário; o FUNDEINFRA vem marcado na coluna Fonte e tem a opção Só FUNDEINFRA no painel de camadas.'
    ], [
      'Novo módulo Municípios em Foco, na página inicial: a malha estadual, os indicadores, as obras e os projetos de cada município.',
      'Dá para comparar vários municípios ou abrir um lote de manutenção inteiro.',
      'Marque Só FUNDEINFRA para ver apenas as obras e projetos do Fundeinfra.'
    ]],
    ['3.43', '22/12/2026', [
      'Pedágios: cada rota aparece como uma faixa colorida e semitransparente por baixo das rodovias, ligando as praças de ponta a ponta, e as rotas se encontram: Ecovias do Cerrado até Jataí, Rota Agro até Rio Verde, Rota Verde até Itumbiara, Rota Sertaneja até a divisa com Minas, Rota do Pequi de Alexânia por Anápolis e Goiânia até a Sertaneja, Ecovias Minas Goiás de Cristalina a Catalão e Ecovias do Araguaia pela BR-153, BR-080 e BR-414. A faixa vem ligada; o link "Ocultar faixa nas rodovias", na engrenagem do botão Pedágios, desliga.',
      'Ferrovias viraram botão grande com engrenagem: escolha quais ferrovias aparecem (Rumo Malha Central, Ferrovia Centro-Atlântica, FICO em obra e Rumo Malha Norte), com a extensão de cada uma em Goiás.',
      'Caderno de obras: título INDICADOR (verde, letra branca) na primeira coluna dos quadros de resumo; capa com a Diretoria de Planejamento (DPL) junto dos logos; separatrizes, página de abertura e índice sem a borda branca, com a arte até a beira da folha.'
    ], [
      'As rotas dos pedágios aparecem como faixas coloridas nas rodovias, de uma praça a outra.',
      'Agora dá para escolher quais ferrovias aparecem no mapa.',
      'No caderno de obras, a capa mostra a DPL e as páginas de abertura de capítulo ficam sem borda branca.'
    ]],
    ['3.42', '22/12/2026', [
      'Polo Goiânia e Pedágios viraram botões grandes em Camadas de referência, com uma engrenagem que abre a lista de itens: marcar ou desmarcar um item muda o mapa e a legenda na hora (marcar um item também liga a camada).',
      'Polo Goiânia: a engrenagem escolhe os trechos do convênio (GO-020, GO-060, GO-070, GO-080 Trecho 1 e Trecho 2), todos marcados de início; a legenda mostra só os marcados e o total em km. A camada Concessões saiu do mapa.',
      'Pedágios agrupados por rota, cada uma com cor própria no ícone: Rota do Pequi, Rota Verde, Rota Agro e Rota Sertaneja (nomes oficiais da ANTT) e, onde não há nome oficial, a concessionária (Ecovias do Araguaia, Ecovias do Cerrado, Ecovias Minas Goiás, Consórcio Caminho do Sol, Via 040 desativada). Legenda por rota com a quantidade, campo Rota no popup e na tabela. Três praças da Rota Verde que não apareciam (Indiara, Jandaia e Acreúna) agora estão no mapa: 32 ao todo.',
      'Símbolo do aeródromo em amarelo neon com contorno preto, para destacar no mapa.',
      'Caderno de obras (21/12): cada obra ocupa uma linha nas planilhas e as pranchas seguem o modelo da DPL (título verde, mapa de localização maior, logos, tabela verde e ícones novos).'
    ], [
      'Polo Goiânia e Pedágios têm uma engrenagem para escolher o que aparece no mapa.',
      'Os pedágios agora são separados por rota, cada uma com sua cor.',
      'O aeródromo ganhou um símbolo amarelo, mais fácil de ver.',
      'No caderno de obras, cada obra ocupa uma linha só e as pranchas seguem o modelo da DPL.'
    ]],
    ['3.41', '15/12/2026', [
      'Eixos do Programa de Gestão de Estruturas com os nomes do PGE em todo o site: seletor de origem da tabela ("Eixo 5: GME – Goiás em Movimento Estruturas"...), títulos da legenda, legenda das placas e dica dos botões (Eixo 1: Manutenção de OAE em rodovias estaduais pavimentadas; Eixo 2: GPP – Goiás de Ponta a Ponte; Eixo 3: Obras firmadas em parcerias com entes externos; Eixo 4: Novas obras estaduais; Eixo 5: GME – Goiás em Movimento Estruturas; Eixo 6: GMK – Goiás em Movimento Kalungas).'
    ], [
      'Os eixos do PGE aparecem com os nomes oficiais na tabela e na legenda.'
    ]],
    ['3.40', '15/12/2026', [
      'Programa de Gestão de Estruturas: a tela "Nova estrutura" agora tem todos os campos da tabela, nas seções pedidas pelo PGE: Caracterização do objeto (eixo, subeixo só no Eixo 4, estrutura existente, estrutura prevista, descrição, curso d\'água, latitude/longitude, rodovia, SRE, município, regional, extensão, altura, largura, área), Planejamento (lote, fase, observação da fase, custo estimado, recurso), Informações de projeto e Informações de obra (datas da O.S., valores, processos SEI, contratos, convênio, SISLOG, inclusão no PGE, avanço físico). Obrigatórios: eixo, estrutura existente, estrutura prevista, latitude, longitude, rodovia, município e fase. Saiu "Vincular ao contrato".',
      'Campo novo "Estrutura existente" (Ponte, Ponte de concreto, Ponte de madeira, Ponte mista, Viaduto, Bueiro, Passagem molhada, Não identificado), também na tabela do PGE e nas Listas de valores do Painel; as estruturas já cadastradas ficaram com "Não identificado". A "Estrutura prevista" continua como estava.',
      'Calculados sozinhos no PGE: código PGE (eixo.0.subeixo.próximo item), regional pela coordenada, área (extensão × largura), custo estimado (valor do projeto + valor da obra; sem os dois valores, continua digitado), trecho inicial, trecho final e situação da superfície pelo SRE e intervenção pela estrutura prevista. A área e o custo também se recalculam ao editar na tabela.'
    ], [
      'O cadastro de estruturas do PGE agora tem todos os campos da tabela, separados em quatro partes.',
      'Novo campo "Estrutura existente", para dizer o que existe hoje no local.',
      'Código PGE, área, custo estimado, regional e trecho se preenchem sozinhos.'
    ]],
    ['3.39', '15/12/2026', [
      'Programa de Gestão de Estruturas: "Nova obra" virou "Nova estrutura", com os campos do cadastro de estruturas do Atlas (Informações de localidade da estrutura): Eixo, Subeixo (só nos eixos que têm, como o Eixo 4), Estrutura existente (Bueiro, Ponte, Ponte/bueiro, Viaduto), Curso d\'água, Latitude e Longitude (o ponto da estrutura já entra no cadastro, sem precisar desenhar depois), Rodovia, SRE, Município, Regional de manutenção (01 a 20) e Vincular ao contrato, além do código da planilha. Depois vêm os dados da obra (tipo, intervenção, descrição, etapa, status, data e SEI).',
      'Com latitude e longitude, o cadastro preenche sozinho o município, a regional de manutenção e, se houver trecho SRE a até 100 m, a rodovia e o SRE (só os campos vazios; dá para trocar). Mostra também o trecho SRE mais próximo e a distância. A estrutura escolhida sugere a intervenção (Bueiro = OAC, Ponte e Viaduto = OAE). O cadastro confere ponto fora de Goiás, município fora da lista oficial e SRE de outra rodovia.',
      'Título do mapa com o PGE ligado: "PGE – Programa de Gestão de Estruturas" (todos os eixos) ou "PGE – Eixo 1 / Eixo 5" (alguns), no lugar dos códigos GME / GMK / PGE1 / GPP / PGE3 / PGE4.'
    ], [
      'No Programa de Gestão de Estruturas, o cadastro de estrutura ganhou os mesmos campos do Atlas, com latitude e longitude.',
      'Ao digitar a coordenada, o município, a regional, a rodovia e o SRE se preenchem sozinhos.',
      'O título do mapa mostra "PGE – Programa de Gestão de Estruturas" no lugar dos códigos dos eixos.'
    ]],
    ['3.38', '10/12/2026', [
      'Tabela de obras acompanha a legenda do mapa: ao clicar em itens da legenda de obras, a tabela mostra só as obras desses itens (aviso azul "Filtrada pela legenda" na barra da tabela; clicar nele mostra todas de novo, no mapa também). Com "Filtrar o mapa" ligado, a legenda continua com todos os itens para escolher.',
      'Filtros das colunas como no Excel: a lista de valores mostra só o que existe nas linhas que passam pelos outros filtros (busca, legenda, outras colunas, "Só as selecionadas"); o filtro da própria coluna não esconde os demais valores dela.',
      'Obras do PGE sem coordenada ligadas à sede do município (ex.: GME "Projeto em planejamento", municípios conveniados ainda sem projeto) agora aparecem no mapa no ponto da sede, com localização aproximada, e entram na contagem da legenda (eram 5 de 111).',
      'Programa de Gestão de Estruturas: botões e legendas dos eixos 1, 3 e 4 só com "Eixo 1", "Eixo 3" e "Eixo 4" (sem PGE1, PGE3 e PGE4). Legenda do Eixo 4 dividida por subeixo (Plano de Obras GOINFRA, Substituição de Balsas e Passagens de Fauna), cada um com o total e as suas fases; clicar numa fase filtra só aquele subeixo.'
    ], [
      'Clicar na legenda do mapa agora filtra também a tabela de obras.',
      'O filtro das colunas da tabela mostra só os valores que fazem sentido com os outros filtros, como no Excel.',
      'Obras ainda sem local exato aparecem no mapa na sede do município e entram na contagem da legenda.',
      'Os botões do Programa de Gestão de Estruturas mostram "Eixo 1", "Eixo 3" e "Eixo 4", e a legenda do Eixo 4 está separada por subeixo.'
    ]],
    ['3.37', '08/12/2026', [
      'Caderno FUNDEINFRA organizado pelo Status Fundeinfra, como no caderno da DPL de 08/12/2026: Projetos e obras rodoviárias concluídas (obras inauguradas, concluídas e concluídas municipal), em andamento (obras, integradas, projeto e anteprojeto em andamento) e em licitação (integradas em licitação, integradas em fase preparatória, projetos em licitação, projeto e anteprojeto em fase preparatória). Cada tabela tem o título "FUNDEINFRA - ...", a coluna STATUS mostra o Status Fundeinfra e os projetos da DPJ aparecem com valor aprovado e valor do contrato (no caderno da DPJ continuam sem).',
      'Caderno FUNDEINFRA: resumo em três blocos, Projetos e obras rodoviárias - Concluídas (concluídas e inauguradas), Contratadas (as demais obras e projetos) e Licitação (em licitação ou ETP, numa folha nova). Cada bloco tem o quadro do total (quantidade, extensão, valor aprovado e valor total contratado) e o quadro por intervenção. Valor total = valor do contrato ou, sem contrato, o valor planejado; os projetos da DPJ entram com os seus valores (nas planilhas continuam sem aprovado e contrato).'
    ], [
      'O caderno FUNDEINFRA agora segue o Status Fundeinfra de cada obra: concluídas, em andamento e em licitação, cada grupo com as suas tabelas.',
      'O resumo do caderno FUNDEINFRA agora mostra as obras concluídas, contratadas e em licitação, com totais e valores por tipo de obra.'
    ]],
    ['3.36', '08/12/2026', [
      'Cadernos: a fase passa a valer por cor da linha. Tipos seguidos da mesma cor (OAE e OAC em cinza; Pavimentação e Implantação em lilás) formam um bloco só: dentro dele vêm primeiro as obras e no fim as integradas (ex.: OAE Obra, OAC Obra e por último a OAE Integrada). A ordem das cores não muda.'
    ], [
      'No caderno de obras, as obras integradas ficam no fim de cada bloco de cor (por exemplo, a OAE integrada depois das OAC).'
    ]],
    ['3.35', '07/12/2026', [
      'Caderno de obras da DOR no modelo do Caderno de Obras Rodoviárias da GOINFRA de 26/11/2026: resumo com GOINFRA, TARE e FUNDEINFRA/IFAG (quantidade, extensão, valor aprovado e valor contratado) e quadros por intervenção com os valores; licitação numa folha própria.',
      'Planilhas da DOR com as colunas do caderno da GOINFRA, sempre presentes (vazias saem com "-"); obras das fontes "Tesouro / Convênio Exército" e "Tesouro / Funproduzir" agora na seção Tesouro (iam para Outras).',
      'Todos os cadernos: obras na ordem Duplicação, Pavimentação, Restauração, OAE e OAC (cores das linhas do caderno da GOINFRA); dentro de cada tipo, primeiro Obra e depois Integrada, e o tipo seguinte começa pela fase em que o anterior terminou (ex.: Duplicação Integrada seguida de Pavimentação Integrada).',
      'Índice só com os títulos (resumo, capítulos e seções), em uma coluna com pontilhado até a página; a última folha do caderno é a contracapa.',
      'Abertura do caderno como no da GOINFRA: depois da capa, a ficha (referência do caderno e tabela de revisões, que podem ser corrigidas na página antes de imprimir) e a página das autoridades (governo e diretorias); com uma origem só, o índice vem depois da divisória.',
      'Separatriz para impressão frente e verso: divisória e títulos de seção caem sempre em número ímpar, formando par com a folha seguinte; quando cairiam em número par, entra antes uma folha só com a arte da divisória (como as folhas 8 e 72 do caderno de 26/11).',
      'Mapa de cada obra da DOR: tabela de baixo com ID, Proposta, Fase, Rodovia, Intervenção, Descrição, Extensão, Status, Valor aprovado, Valor total, Fonte, Processo e Contrato. Em todos os cadernos, obras em licitação aparecem em tom claro, com itens próprios na legenda.'
    ], [
      'O caderno de obras da DOR ficou igual ao caderno oficial da GOINFRA: mesmo resumo, mesmas colunas, mesmas cores e mesma ordem das obras (Duplicação, Pavimentação, Restauração, OAE e OAC).',
      'O índice do caderno agora mostra só os títulos, e a última folha é a contracapa.',
      'No mapa de cada obra, a tabela de baixo agora mostra também proposta, fase e valores.',
      'Obras em licitação aparecem no mapa do caderno com cor mais clara.',
      'O caderno ganhou as páginas de abertura do caderno oficial: ficha com as revisões e a página das autoridades. Para imprimir frente e verso, entram folhas de separação para cada seção começar num par de páginas.'
    ]],
    ['3.34', '04/12/2026', [
      'Legenda do PGE (GME, GMK, PGE1, GPP, PGE3 e PGE4) pela FASE: cada origem lista as fases que tem (Projeto em planejamento, Projeto em licitação, Projeto em execução, Projeto concluído, Obra não iniciada, Obra em licitação, Obra em execução, Obra concluída, Integrada em licitação, Integrada contratada), com o número de obras e a placa usada no mapa. Clicar numa fase mostra só as obras dela. As placas no mapa não mudaram.',
      'Obras de arte do PGE atualizadas pela planilha de 04/12/2026 (636 obras: valores, nº do ponto, SEI, contratos, convênios, datas e coordenadas).'
    ], [
      'A legenda do PGE agora mostra a fase de cada obra, com o número de obras. Clique numa fase para ver só as obras dela.',
      'As obras de arte do PGE foram atualizadas pela planilha mais recente.'
    ]],
    ['3.33', '03/12/2026', [
      'Camada de referência nova "Estrada Parque" (botão em Camadas de referência): Estrada Parque Nascentes do Araguaia, GO-341 do km 82 ao km 105, em Mineiros (Projeto de Lei nº 209/2026, ALEGO, em tramitação). Traçado da GO-341 a partir da divisa com o MS (26,5 km; km 3,1 a 29,4 da malha SRE). Ao ligar, o mapa enquadra o trecho; faixa verde-clara sob a rodovia, legenda, popup (também ao clicar na rodovia por cima da faixa) e tabela de atributos.'
    ], [
      'Botão novo "Estrada Parque" nas camadas de referência: mostra a Estrada Parque Nascentes do Araguaia (GO-341, em Mineiros).'
    ]],
    ['3.32', '03/12/2026', [
      'Campo novo "Status Fundeinfra", com lista de 12 opções (de "Obra Inaugurada" a "Anteprojeto em Fase Preparatória"). Aparece na tabela FUNDEINFRA (nas demais origens, em "Colunas"), na ficha e nas exportações; edita-se e propõe-se como os demais atributos. Não muda a Etapa nem o Status.'
    ], [
      'Novo campo "Status Fundeinfra" nas obras, com lista de opções. Ele aparece na tabela FUNDEINFRA.'
    ]],
    ['3.31', '02/12/2026', [
      'Obras do Fundeinfra que estavam na DPL e na DPJ (19) viraram um registro só, o da DPJ; as observações das duas foram juntadas e a cópia da DPL ficou guardada no histórico.',
      'A DPL continua mostrando essas obras: além das suas, as da DPJ com recurso do Fundeinfra em etapa Licitação (mapa, cartão, tabela com a coluna Origem, caderno e Painel). Na tabela da DPL elas se editam pela permissão da DPJ; excluir, tramitar, notas e aprovar, só na DPJ.',
      'FUNDEINFRA: "Valor aprovado" passa a se chamar "Valor Aprovado C. G." (tabela, ficha, exportações, caderno e aprovações).',
      '"Valor do projeto" passa a se chamar "Valor planejado" (tabela, ficha, exportações e caderno; no PGE continua "VALOR DO PROJETO", como na planilha). Nas obras que estavam na DPL e na DPJ, o valor do contrato virou valor planejado: obra com valor do contrato não tem valor planejado. Na DPJ e no FUNDEINFRA as colunas Valor do contrato e Valor planejado ficam lado a lado; a DPL mostra o Valor planejado (o do contrato fica em "Colunas").'
    ], [
      'As obras do Fundeinfra que estavam repetidas na DPL e na DPJ agora são uma só (a da DPJ), e continuam aparecendo na DPL.',
      'No FUNDEINFRA, o valor aprovado agora se chama "Valor Aprovado C. G.".',
      'O "Valor do projeto" agora se chama "Valor planejado".'
    ]],
    ['3.30', '01/12/2026', [
      'Painel › Visão geral: Avisos e aprovações no topo; depois o filtro por origem e os indicadores. Os gráficos foram retirados por enquanto (e o histórico de 30 dias, que só servia a eles, não é mais carregado).'
    ], [
      'No Painel, os avisos e as aprovações agora ficam logo no topo.'
    ]],
    ['3.29', '01/12/2026', [
      'Painel mais rápido para aprovar: aprovar ou recusar não recarrega mais o Painel inteiro (de ~5 s para menos de 1 s), e as aprovações aparecem antes dos gráficos.',
      '"Para você aprovar" em blocos por área, que abrem e fecham, com "marcar da área" para aprovar ou recusar em lote; cartões compactos, com os botões ao lado.',
      '"Minhas propostas" mostra as que aguardam e as recusadas (com o motivo); as aprovadas ficam só na contagem e no kanban.',
      'Alterações e aprovações (kanban): Aprovadas, Recusadas e Canceladas mostram só as 3 mais recentes; clique em "Mostrar mais" para ver as outras. As decididas mostram os últimos 7 dias (escolha 15 ou 30), 25 cartões por vez ("Mostrar mais").',
      'Página inicial: os números do quadro Aprovações são links ("para você decidir" e "suas aguardando" abrem o Painel direto no ponto certo).'
    ], [
      'Aprovar pelo Painel ficou bem mais rápido, e as propostas aparecem agrupadas por área.',
      'Na página inicial, clique no número de aprovações para ir direto a elas.'
    ]],
    ['3.28', '01/12/2026', [
      'Obras do Fundeinfra concluídas ou inauguradas saem também da tabela de obras da DOR (e da DPJ): aparecem só na tabela do FUNDEINFRA, onde continuam editáveis, e no Painel.'
    ], [
      'Obras do Fundeinfra concluídas ou inauguradas agora ficam só na tabela do FUNDEINFRA.'
    ]],
    ['3.27', '01/12/2026', [
      'Obras de arte do PGE (GME, GMK, PGE1, GPP, PGE3, PGE4) atualizadas pela planilha nova (PGE_Ricardo.xlsx): tabelas com as colunas dela, na mesma ordem.',
      'FASE com 10 valores (Projeto em planejamento, em licitação, em execução, concluído; Obra não iniciada, em licitação, em execução, concluída; Integrada em licitação, contratada). Ao mudar a FASE, a etapa e o status mudam juntos (regra no banco, script 034), e o mapa acompanha.',
      '"Etapa da fase" passou a se chamar "Observação da fase".',
      'Campo novo Nº PONTO (Ponto 1, Ponto 2...), para os bueiros do mesmo município; aparece na tabela do PGE, na ficha e no popup.',
      'LOTE único na tabela do PGE (lote de projeto); SITUAÇÃO e LOTE DE OBRA saíram da tabela e continuam em "Colunas".'
    ], [
      'As tabelas das obras de arte (PGE) seguem a planilha nova: a FASE mostra onde cada obra está, e o mapa acompanha sozinho.'
    ]],
    ['3.26', '30/11/2026', [
      'Tabelas FUNDEINFRA e TARE editáveis: os atributos das obras (tabela, ficha, Editar atributos e traçado) podem ser alterados ali mesmo, e a mudança vai direto para a obra na origem dela (DOR ou DPJ).',
      'Vale a sua permissão na origem de cada obra: quem grava direto na DPJ grava; quem só propõe gera uma proposta para a DPJ aprovar; nas obras de uma origem em que você só consulta, a linha fica travada.',
      'Criar, excluir, tramitar, registrar notas e aprovar continuam na tabela da origem (DOR ou DPJ).',
      'DPJ: coluna "Valor do projeto" visível na tabela, com o mesmo valor da DPL nas obras que existem nas duas.',
      'Caderno: coluna "Valor do projeto" nas planilhas (DPL, DPJ e projetos da DPJ no FUNDEINFRA/TARE); as colunas opcionais só aparecem nas planilhas que têm o dado, sem colunas vazias.',
      'Caderno: obras de cada planilha ordenadas pelo tipo de intervenção (Duplicação, Terceira Faixa, Pavimentação, OAE, Restauração...) e linha de TOTAL com a soma dos valores; o mapa de cada obra mostra o valor do projeto na tabela de baixo, quando a obra tem.'
    ], [
      'Agora dá para editar as obras direto na tabela do FUNDEINFRA (e do TARE): a mudança vale na obra da DOR ou da DPJ, conforme a sua permissão em cada uma.'
    ]],
    ['3.25', '27/11/2026', [
      'Obras do Fundeinfra concluídas ou inauguradas aparecem só no FUNDEINFRA: saem do mapa, do cartão da página inicial e do caderno da origem (DOR ou DPJ). Continuam na tabela de obras da origem, para editar, e no Painel.',
      'Caderno do FUNDEINFRA com os capítulos "Obras inauguradas (DOR)" e "Obras concluídas (DOR)"; elas saem de "Obras rodoviárias em andamento".',
      'Barra do caderno completo sempre em duas linhas: em cima, Voltar, modos e Imprimir; embaixo, as opções (origens, seções, título, ano e Gerar caderno).',
      'DPL: todas as obras na etapa Licitação; o que era etapa (Fase Preparatória, Publicado, Homologado, Termo Aditivo) virou status, e a legenda do mapa da DPL mostra intervenção + status.',
      'Página inicial: faixa "Licitação" (laranja) nas barrinhas dos cartões.'
    ], [
      'As obras do Fundeinfra concluídas e inauguradas agora aparecem só no FUNDEINFRA. Na DPL, todas estão em licitação e a legenda mostra o status de cada uma. Os cartões da página inicial ganharam a faixa Licitação.'
    ]],
    ['3.24', '27/11/2026', [
      'Página inicial: nova faixa "Concluída" (roxa) nas barrinhas dos cartões das origens, com as obras de status Concluído ou Inaugurado, qualquer que seja a etapa. Ficam: Planejamento, Projeto, Obra, Concluída e Outras etapas. O número "em obra" do topo deixa de contar as concluídas.',
      'Status novo "Inaugurado" na lista de valores.',
      'As obras FUNDEINFRA inauguradas (3) e concluídas (14) estão na DOR com fonte Fundeinfra e aparecem no FUNDEINFRA.'
    ], [
      'Na página inicial, os cartões agora mostram também as obras concluídas (faixa roxa). As obras FUNDEINFRA concluídas e inauguradas voltaram para a DOR e aparecem no FUNDEINFRA.'
    ]],
    ['3.23', '27/11/2026', [
      'Aeródromos atualizados pelo Despacho nº 997/2026/GOINFRA (SEI 98815184, 23/11/2026): os 24 aeródromos e o heliponto da GOINFRA com código, situação (operacional 24h, diurno, com restrição para jatos, fechado, em homologação…) e coordenadas do despacho. Mineiros (não homologado) entra como ponto novo, ao lado do aeródromo atual. Os demais aeródromos continuam como estavam.',
      'Heliponto GOINFRA no mapa, com símbolo próprio (H dentro de um círculo) e na legenda.',
      'Botão "Aeródromos" no menu ORIGEM: liga e desliga os aeródromos; o ícone de tabela ao lado abre a lista do despacho (item, nome, tipo, código, situação e coordenadas), com busca, filtros, Excel e "Filtrar o mapa". O popup do aeródromo mostra a situação.',
      'Intervenção nova "Terceira Faixa" (lista de valores), em azul esverdeado escuro no mapa e nos cadernos em PDF, com item próprio na legenda.'
    ], [
      'Os aeródromos foram atualizados pelo despacho da GOINFRA e o heliponto apareceu no mapa. No menu Origem há um botão "Aeródromos": o ícone de tabela abre a lista com código e situação de cada um.'
    ]],
    ['3.22', '26/11/2026', [
      'Tabela de obras: linha de totais no rodapé, com o número de obras e a soma das colunas de números (extensão, valores, áreas, horas…). Os totais acompanham a busca, os filtros das colunas e "Só as selecionadas"; o Avanço físico (%) mostra a média; latitude, longitude e população ficam sem total. Alterações pendentes já entram na conta.'
    ], [
      'A tabela de obras agora tem uma linha de totais no rodapé, que acompanha os filtros: filtre e veja na hora quantas obras, quantos km e quanto em valores.'
    ]],
    ['3.21', '26/11/2026', [
      'Tabela de obras: seleção de obras pela caixa da primeira coluna (Shift+clique marca um intervalo; a caixa do título marca ou desmarca todas as que estão na tabela). Chave "Só as selecionadas" (com o número de marcadas): a tabela mostra só elas e, com "Filtrar o mapa" ligado, o mapa também. A seleção vale enquanto a página estiver aberta.',
      'Editar atributos: abre a ficha com as obras marcadas; onde os valores são diferentes aparece "vários". O que mudar vale para todas e passa por "Revisar e salvar/enviar" (do editor, uma proposta por obra).',
      'Caderno só com parte das obras: Exportar › "Caderno das obras filtradas ou selecionadas (PDF)", com as obras que estão na tabela, numeradas 1, 2, 3…',
      'Aprovar ou recusar em lote: caixas de marcar nas propostas que cabem a você, em Aprovações (tabela) e no Painel › Para você aprovar, com "Aprovar marcadas" e "Recusar marcadas" (um motivo para todas). As que estiverem em conflito ou derem erro ficam pendentes e aparecem num resumo.',
      'DPL: colunas Fonte e Valor do projeto visíveis na tabela.'
    ], [
      'Agora dá para marcar várias obras na tabela e ver só elas, na tabela e no mapa.',
      'Editar os atributos de várias obras de uma vez e aprovar ou recusar várias propostas de uma vez.',
      'Caderno em PDF só das obras filtradas ou selecionadas.'
    ]],
    ['3.20', '26/11/2026', [
      'DPL: a etapa dos 57 trechos estratégicos segue as anotações do relatório "Andamento dos trechos estratégicos" de 26/11/2026 (páginas 2 e 3): Fase Preparatória (36 trechos sem indicação de recurso; no mapa, no Painel e na página inicial conta como planejamento, no lugar de "Indicação de Recurso"), Publicado (8 ainda em licitação), Homologado (5 com licitação finalizada) e Termo Aditivo (8 com termo aditivo em elaboração). As três últimas aparecem no mapa como licitação (tracejado branco). Cada etapa tem selo próprio e capítulo próprio no caderno; status (Paralisado) e observações continuam como estavam.'
    ], [
      'Trechos estratégicos da DPL com a etapa atualizada: Fase Preparatória, Publicado, Homologado e Termo Aditivo.'
    ]],
    ['3.19', '25/11/2026', [
      'DPL: as obras de planejamento passam a ser os 57 trechos estratégicos do relatório "Andamento dos trechos estratégicos" de 24/11/2026 (páginas 2 e 3, 1.912 km), desenhados pela malha estadual (SRE). As 84 obras anteriores da DPL ficam só como backup no banco e não aparecem mais.',
      'Etapa nova "Indicação de Recurso" (trechos sem indicação de recurso): no mapa, no Painel e na página inicial conta como planejamento, com selo próprio e capítulo próprio no caderno. Os trechos em licitação, com licitação finalizada ou com termo aditivo em elaboração ficam na etapa Licitação, todos com status Paralisado; a situação de cada um está nas observações.',
      'Mapa: saiu o grupo "Exportação" do menu esquerdo (botão "Exportar tabela filtrada"). Para exportar, use o menu Exportar da tabela de obras (Excel, CSV, GeoJSON e cadernos) ou o da tabela de atributos das camadas.',
      'Anotações: ferramenta "Linha pela malha" (clique nos segmentos da malha estadual ou complementar; cada clique inclui o segmento inteiro, clicar de novo tira; Enter ou duplo clique conclui) e painel de edição ao clicar numa anotação pronta (nome na legenda, cor, espessura, traço, preenchimento; ponto e texto também). Com uma ferramenta de desenho ativa, o clique em cima de rodovias, obras e outras camadas agora marca o ponto do desenho.'
    ], [
      'A DPL agora mostra os 57 trechos estratégicos de 24/11/2026, com etapa, situação e orçamento de cada um.',
      'Nova etapa "Indicação de Recurso", para os trechos que ainda esperam recurso; no mapa aparece como planejamento.',
      'Anotações: desenhe seguindo as rodovias com "Linha pela malha" e mude a cor, a espessura e o traço clicando no desenho pronto.'
    ]],
    ['3.18', '19/11/2026', [
      'Perfil de elevação: no popup de qualquer linha (malha estadual, malha complementar, ferrovias, obras, Jurisdição e camadas editáveis) o botão "Perfil de elevação" abre, embaixo do mapa, o gráfico distância × altitude do trecho clicado, com extensão, altitude mínima e máxima, início e fim, subida e descida totais, rampa média e rampa máxima (com o km). Passando o mouse no gráfico aparecem o km, a altitude e a rampa, e um marcador anda no mapa. "Baixar CSV" leva km, latitude, longitude e altitude.',
      'Ferramenta "Perfil" (ao lado da Régua): marque os pontos no mapa (pode clicar em cima das estradas); duplo clique ou Enter conclui, Esc cancela.',
      'As altitudes são do terreno natural (modelo SRTM da NASA, um ponto a cada ~30 m, erro típico de 5 a 10 m), lidas na hora de um serviço público da Amazon: servem para planejamento, não para greide de projeto. Sem internet o perfil não abre; nada é gravado no banco.'
    ], [
      'Novo: perfil de elevação. Clique numa rodovia, obra ou trecho e escolha "Perfil de elevação" para ver as subidas, descidas e rampas.',
      'Também dá para desenhar uma linha qualquer com a ferramenta Perfil, ao lado da Régua.'
    ]],
    ['3.17', '19/11/2026', [
      'Quadros da Gerência (gerencia.html, atalho na página inicial): quadros no estilo Trello para as demandas do SIPLAWEB e outros assuntos da gerência, com o visual da página inicial (faixa com os números do quadro: abertos, atrasados, comigo e concluídos). Cartões com responsável, corresponsáveis, prazo, prioridade (faixa colorida no cartão), etiquetas, descrição, links (pastas da rede com botão "Copiar"), cartões ligados (de qualquer quadro, aparecem nos dois lados), vínculo opcional com obra, versão e processo SEI, comentários e histórico. Arraste o cartão entre as colunas para movê-lo (scripts 024 e 029).',
      'Prints no cartão: tire o print (Win+Shift+S), cole com Ctrl+V, anote com caneta, retângulo, seta ou texto e salve; a imagem é reduzida antes de ir para o banco.',
      'Quem vê os quadros: quem tem a área Gerência e os administradores. Quem criou o cartão e os administradores editam e movem; todos comentam e anexam prints. Quadros e colunas: só administradores. O quadro "Gerência – geral" já traz os cartões do antigo Trello GEREF-GOINFRA (com as colunas Arquivos e SEI - Importantes).',
      'Página inicial: widgets na faixa de boas-vindas. Padrão: Aprovações (para quem propõe ou aprova), Calendário com os prazos dos seus cartões (para quem tem a Gerência) e Bloco de notas com 5 notas coloridas; opcionais em "Personalizar": Meus cartões, Novidades do site e Alterações recentes. A escolha e as notas ficam guardadas na conta (script 030). Mapa geral, Mapa rodoviário, Jurisdição e Gerência na mesma linha.',
      'Aprovações (Painel e botões Aprovações das obras e da Jurisdição): quando a proposta mexe no traçado, o cartão mostra um mapa com o que entra (laranja), o que continua (verde) e o que sai (vermelho tracejado), também em obra nova, exclusão e camadas (script 031).'
    ], [
      'Novo: quadros da Gerência para organizar demandas e assuntos da equipe, com prints, comentários, corresponsáveis e cartões ligados.',
      'Na página inicial, quadros rápidos ao lado da saudação: aprovações, calendário de prazos e um bloco de notas. Clique em Personalizar para escolher.',
      'Ao aprovar uma mudança de traçado, agora aparece um mapa mostrando o que entra, o que continua e o que sai.'
    ]],
    ['3.16', '18/11/2026', [
      'Base Geral do Programa de Gestão de Estruturas (PGE, planilha de 18/11/2026): quatro origens novas, uma por eixo, com botão e legenda próprios: PGE1 Manutenção OAE (Eixo 1, 26 pontes em rodovias pavimentadas), GPP Goiás de Ponta a Ponte (Eixo 2, 344 estruturas em rodovias não pavimentadas), PGE3 Obras com Parcerias (Eixo 3) e PGE4 Novas Obras Estaduais (Eixo 4, 86; o subeixo fica na Modalidade: Plano de Obras GOINFRA, Substituição de Balsas, Passagens de Fauna).',
      'Placas como as do GME e do GMK (OAE e OAC em projeto, em obra e concluída), uma cor por eixo; a legenda de cada origem filtra o mapa. "Ponte/bueiro" do GPP entra como intervenção "OAE / OAC", com a placa de OAE.',
      'Programa de Gestão de Estruturas (cartão novo na página inicial): os 6 programas da Base Geral do PGE (PGE1, GPP, PGE3, PGE4, GME e GMK) numa tabela única, com a coluna ORIGEM, para um colaborador editar, adicionar e excluir sem trocar de origem. Obra nova: escolhe-se o EIXO, que define o programa; mudar o eixo de uma obra é pela ficha (Linha do tempo › Mudar de eixo), com histórico. No mapa, os 6 botões ficam juntos sob o título do programa; a tabela de cada origem continua.',
      'Área nova "PGE" (Programa de Gestão de Estruturas) para as permissões: quem a tem trabalha nos 6 programas com o perfil dado (script 028); se a pessoa tiver perfil direto numa dessas origens, vale o da origem. Na tela de usuários, fica em "Programas".',
      'Botões de origem: parando o mouse meio segundo sobre o botão aparece o que é a sigla (ex.: GMM Goiás em Movimento: Municípios, GMP Goiás em Movimento: Patrulhas, TARE Termo de Acordo de Regime Especial).',
      'Campo "Obras vinculadas" em todas as tabelas de obras (script 026): para ligar à mão a mesma obra cadastrada em duas origens (ex.: uma ponte do PGE que também está na DOR), escrevendo os códigos (OB26-00052; OB26-01431). O vínculo vale nos dois sentidos: vincular A a B grava A também em B, e tirar desfaz dos dois lados. Depois se decide qual código fica. Aparece também no popup.',
      'Tabelas GME, GMK, PGE1, GPP, PGE3 e PGE4 com as colunas na ordem e com os nomes da planilha (CÓDIGO, REGIONAL, CURSO D’ÁGUA, S.R.E ... FASE, ETAPA DA FASE, SITUAÇÃO ... Nº SISLOG, INCLUSÃO PGE), todas visíveis, para facilitar a edição; o Código da obra continua fixo à esquerda e os campos só do sistema ficam em "Colunas".',
      'GME (Eixo 5) e GMK (Eixo 6) atualizados pela mesma planilha: situação com os nomes dela ("A iniciar" no lugar de "Não iniciado"), Processo = SEI da obra (o do projeto ganhou campo próprio), fonte Tesouro, rodovia Vicinal e a descrição do GME mostra o que existe hoje no local (ex.: "Córrego X (hoje: Ponte Madeira)").',
      'Campos novos nas obras (script 025): Código PGE, Etapa da fase, Estrutura prevista, Curso d’água, Extensão, Largura, Altura e Área da estrutura, Custo preliminar, Regional, Superfície da rodovia, Trecho inicial e final, Lote, Processo, Contrato, datas e Valor do projeto, datas da obra, Avanço físico, Convênio e Processo do convênio, Nº SISLOG e Inclusão no PGE.',
      'Listas novas: status "A iniciar", "Em revisão" e "Paralisado", etapa "Projeto + Obra", fonte "Federal" e intervenção "OAE / OAC".',
      'Camadas de referência: Polo Goiânia e Concessões num botão só, que muda a cada clique (Polo Goiânia › Concessões › Concessões − Polo › desligado), com o nome ligado em negrito. Em "Concessões − Polo" ficam só os trechos de ampliação (os 3 lotes sem o Polo Goiânia original), com legenda, totais por eixo e lote (1.156,26 km) e tabela de atributos próprios.',
      '"Filtrar o mapa" da tabela de obras: o mapa passa a mostrar só as obras que estão na tabela (antes as outras origens ligadas continuavam no mapa).',
      'Tabelas do Programa de Gestão de Estruturas com LATITUDE e LONGITUDE (depois de RODOVIAS, como na planilha), calculadas do ponto da obra, só leitura; a busca acha a coordenada com ponto ou vírgula.',
      'Malha Estadual: em obras de duplicação = linha dupla tracejada (= = =); em obras de pavimentação = linha tracejada (- - -), no mapa e na legenda (antes as duas apareciam iguais na legenda). Botões do Programa de Gestão de Estruturas com o eixo (Eixo 1 a 6) abaixo da sigla.'
    ], [
      'Novas origens do Programa de Gestão de Estruturas: PGE1 (Manutenção OAE), GPP (Goiás de Ponta a Ponte), PGE3 (Obras com Parcerias) e PGE4 (Novas Obras Estaduais), cada uma com sua cor no mapa.',
      'Novo cartão Programa de Gestão de Estruturas: os 6 programas de pontes e bueiros numa tabela só.',
      'Pare o mouse sobre um botão de origem para ver o que é a sigla.',
      'Novo campo Obras vinculadas: ligue a mesma obra que aparece em duas origens; o vínculo aparece nas duas.',
      'GME e GMK foram atualizados pela mesma planilha, e as tabelas desses programas seguem a ordem das colunas da planilha.',
      'Polo Goiânia e Concessões agora são um botão só: cada clique mostra o Polo, as Concessões, as Concessões sem o Polo ou desliga.',
      'Com Filtrar o mapa ligado, o mapa mostra só as obras da tabela. As tabelas do PGE ganharam latitude e longitude.'
    ]],
    ['3.15', '17/11/2026', [
      'Nova camada de referência Concessões (botão próprio; a camada Polo Goiânia continua como antes, com os 572,9 km do Convênio 08/2023): proposta do Relatório Técnico 2026 (GOINFRA/DPL), 3 lotes, 1.728,4 km. Lote 1 Sistema Sudeste Integrado (Goiânia → Catalão 253,462 km; Luziânia → divisa MG 323,159 km), Lote 2 Sistema Oeste Agroindustrial (Goiânia → Piranhas 309,246 km; Iporá → Rio Verde 178,014 km) e Lote 3 Sistema Centro-Norte Estruturante (GO-070 até Itapirapuã 187,423 km; GO-164 até São Miguel do Araguaia 333,818 km; GO-080 até Goianésia 143,267 km).',
      'O traçado segue a malha SRE atual e as extensões mostradas são as do estudo. Legenda por eixo, agrupada por lote (filtra o mapa); o popup e a tabela de atributos dizem se o trecho é do Polo Goiânia original (Convênio de Delegação nº 08/2023) ou ampliação, e trazem o VMDA ponderado do eixo.'
    ], [
      'Nova camada Concessões: mostra os 3 lotes da nova proposta de concessão das rodovias estaduais. A camada Polo Goiânia continua como antes.'
    ]],
    ['3.13', '17/11/2026', [
      'FUNDEINFRA mostra só as obras da DOR e da DPJ com recurso do Fundeinfra (fonte Fundeinfra ou Associativo-Fundeinfra) em todo o site: mapa, cartão da página inicial, tabela de obras, caderno e Painel. As obras antigas cadastradas na origem FUNDEINFRA ficam no banco só como cópia de segurança e não aparecem em nenhuma tela.',
      'TARE passa a ser um filtro do mesmo jeito: mostra as obras da DOR e da DPJ com fonte TARE (o valor da lista "Tare" passou a se chamar "TARE", também nas obras já cadastradas). A obra antiga cadastrada na origem TARE (repetia uma obra da DOR) fica só como cópia de segurança. Com TARE e DOR (ou DPJ) ligadas, o trecho aparece uma vez só, no estilo TARE.',
      'Tabelas de obras FUNDEINFRA e TARE: listam as obras da DOR e da DPJ do filtro, com a coluna Origem; só consulta e exportação (para editar, abra na origem da obra). Quem tem só a área do filtro abre a obra por "Abrir na tabela" no popup.',
      'Cadernos FUNDEINFRA e TARE: obras em andamento e licitações da DOR e projetos da DPJ daquela fonte, com numeração própria.',
      'Painel: as linhas FUNDEINFRA e TARE contam as obras do filtro, sem somar em dobro no total. No popup do trecho, a mesma obra aparece uma vez só.'
    ], [
      'FUNDEINFRA e TARE agora mostram só as obras da DOR e da DPJ pagas com esses recursos: no mapa, na tabela, no caderno e no Painel.',
      'As obras antigas cadastradas nessas duas origens ficam guardadas, mas não aparecem mais.'
    ]],
    ['3.12', '13/11/2026', [
      'Camada de referência Polo Goiânia: trechos estaduais delegados à União para concessão pela ANTT (Convênio de Delegação nº 08/2023), GO-020, GO-060, GO-070 e GO-080 (dois trechos), 572,9 km, montados a partir da malha SRE atual. Faixa colorida por trecho, legenda que filtra, popup com início, fim, extensões e situação, e tabela de atributos. Clicando na rodovia (ou numa obra) por cima da faixa, o popup também traz o trecho do Polo.'
    ], [
      'Nova camada de referência: Polo Goiânia, com os 572,9 km de rodovias estaduais do projeto de concessão da ANTT.'
    ]],
    ['3.11', '13/11/2026', [
      'Campos das obras com os nomes e na ordem da planilha da DOR: ID, Proposta, Fase, Rodovia, Intervenção, Trecho, Extensão (km), Status, Valor aprovado, Valor do contrato, Fonte, Processo, Contrato, Previsão de conclusão (tabela, ficha, popup e exportações; vale para todas as origens).',
      'Novos campos Valor aprovado e Valor do contrato (R$), também no caderno quando a origem tem valores (script 019). Na tabela, ID, Tipo e os valores ficam ocultos até ligar em "Colunas" (o ID é só a ordem da planilha, usada no caderno). Os valores não aparecem no popup do mapa.',
      'Intervenção: Bueiro passa a ser OAC; Ponte e Viaduto passam a ser OAE, em todas as origens. O nome antigo ficou nas Observações; placas, ícones e legenda seguem a nova regra.',
      'DOR atualizada pela planilha de 13/11: ID, Fase (Obra/Integrada), Modalidade com o bloco da planilha (Tesouro, TARE, Fundeinfra, IFAG, Licitação Tesouro, Licitação Fundeinfra), valores, status, contrato e previsão.',
      'Status como na planilha: "Em execução" passa a ser "Em andamento" em todas as origens (também na linha do tempo) e entra "Publicado" (licitações da DOR) (script 020).',
      'DPJ atualizada pela planilha dpj_projetos_a0_10-2026: Fase (Projeto, Anteprojeto, Obra, Integrada), Status (Fase Preparatória, Em andamento), Modalidade com o bloco (ETP Tesouro, ETP Fundeinfra, ETP TARE, Tesouro Contratado, Tesouro Interno, Fundeinfra, Licitação Fundeinfra, Doação) e valores; o caderno da DPJ separa as seções por esses blocos e, por enquanto, numera os itens pela ordem dos municípios (o ID guarda o código TRC_/PNT_ do trecho) (script 021).',
      'Etapa nova "Estudo Técnico Preliminar" para os ETP da DPJ (antes Planejamento); no mapa e no Painel aparece como o planejamento.',
      'FUNDEINFRA: as obras da DOR e da DPJ com fonte Fundeinfra conferem com as duas planilhas (36 + 25); 22 obras antigas da origem FUNDEINFRA sem par ficam guardadas no banco, marcadas "ANTIGO (backup)" nas observações.'
    ], [
      'As colunas das obras agora têm os mesmos nomes e a mesma ordem da planilha de obras.',
      'Novos campos: Valor aprovado e Valor do contrato (na tabela, ligue em "Colunas" para ver).',
      'Bueiro agora se chama OAC; ponte e viaduto, OAE. O nome antigo ficou nas Observações.',
      'O status "Em execução" agora se chama "Em andamento", e as licitações publicadas aparecem como "Publicado".',
      'Projetos da DPJ atualizados pela planilha de outubro, com o caderno separado pelos mesmos blocos. A etapa ETP agora se chama Estudo Técnico Preliminar.'
    ]],
    ['3.10', '13/11/2026', [
      'Tabela de obras com "Filtrar o mapa" ligado e filtro na coluna Município: os municípios escolhidos ficam como estão, os demais escurecem e o mapa se aproxima deles (respeita o Zoom automático). Células com mais de um município ("A / B", "A, B", "A e B") destacam todos.'
    ], [
      'Na tabela de obras, filtre a coluna Município e ligue "Filtrar o mapa": os municípios escolhidos ficam em destaque e o mapa se aproxima deles.'
    ]],
    ['3.9', '13/11/2026', [
      'Obras no mesmo trecho em tracejado alternado: as linhas ficam sobre o mesmo traçado, em traços que se alternam, cada um com a cor e o estilo da sua obra, em qualquer zoom (substitui o lado a lado da 3.8); sombra única por baixo; o popup de qualquer delas lista todas as obras do trecho.',
      'Jurisdição: clicar num tipo da legenda (Estadualização, Federalização, Municipalização) mostra só ele no mapa — no módulo, é o mesmo filtro Tipo da barra esquerda; nos outros mapas, com a Jurisdição ligada como camada de referência, filtra só o desenho dela.',
      'GME e GMK: placas próprias para ponte/OAE e bueiro concluídos (etapa Obra com status Concluído), também na legenda.'
    ], [
      'Quando duas obras passam pelo mesmo trecho de rodovia, a linha alterna as cores das duas. Clique nela para ver todas as obras do trecho.',
      'Na Jurisdição, clique num tipo da legenda para ver só ele no mapa.',
      'No GME e no GMK, pontes e bueiros concluídos ganharam placa própria.'
    ]],
    ['3.8', '13/11/2026', [
      'Obras no mesmo trecho: quando duas ou mais obras usam o mesmo segmento (da mesma origem ou de origens diferentes), cada uma é desenhada com a sua simbologia, lado a lado, a partir do zoom 11. Antes o mapa ligava só uma obra por origem a cada segmento e a outra ficava escondida (ex.: OB26-01518 Duplicação e OB26-01574 Restauração no TRE0051).'
    ], [
      'Quando duas obras passam pelo mesmo trecho de rodovia, agora as duas aparecem lado a lado, cada uma com a sua cor. Aproxime o mapa para ver.'
    ]],
    ['3.7', '12/11/2026', [
      'Tabela de obras e tabela das camadas de referência com o mesmo menu Exportar da Jurisdição: Excel com todos ou só os filtrados, CSV, GeoJSON com atributos para o QGIS (obras com o traçado) e, nas obras, o caderno completo e o mapa A4 da obra selecionada. Só aparece para quem exporta.',
      'Filtros: nova opção "Isolar seleção", ao lado do Auto zoom. Ligada (padrão), Rodovia, SRE, Ferrovia, Município, Regiões e Área de Estudo mostram só o que foi escolhido; desligada, o mapa mostra tudo e destaca a escolha em laranja. Fica lembrada no navegador.',
      'Tabelas de obras e da Jurisdição: o Tab depois de editar uma célula passa para a próxima sem erro.',
      'Exportar › Histórico de alterações (período), nas tabelas de obras e da Jurisdição: planilha Excel com cada alteração gravada entre duas datas (campo, antes, depois, autor, quem propôs), de todos os registros ou só dos filtrados. Para quem edita ou aprova (editor básico, editor pleno, gerenciador, administrador).',
      'Tabela de obras e tabela das camadas com o indicador "Dados do banco" da Jurisdição: mostra Carregando/Salvando/Erro e, ao clicar, busca os dados de novo no banco. Nas camadas, indica se a camada vem do banco (malha complementar, área de estudo, área de influência) ou é uma camada de base publicada com o site.',
      'Clique num lugar sem obra (dentro de um parque, numa área vazia): o popup mostra as camadas ligadas que contêm o ponto (município, área ambiental, área urbana, regiões, área de estudo, raio de saúde, curso d’água). Antes as camadas de cima impediam o clique de chegar às áreas e nada abria.'
    ], [
      'Novo botão Exportar nas tabelas de obras e das camadas, como na Jurisdição: planilha Excel (todas ou só as filtradas), CSV e arquivo para o QGIS.',
      'Nos filtros do mapa, a opção "Isolar seleção": desligada, o mapa continua mostrando tudo e só destaca em laranja a rodovia, o município ou a região escolhida.',
      'Na tabela, a tecla Tab passa para a próxima célula sem problemas.',
      'Quem edita ou aprova pode exportar o histórico de alterações de um período: o que mudou, quando, o valor antes e depois e quem fez.',
      'Clicando em qualquer ponto do mapa, mesmo sem obra, você vê o município, o parque ou a área ambiental e as demais camadas ligadas naquele lugar.'
    ]],
    ['3.6', '12/11/2026', [
      'Legenda como filtro: clicar no nome de um item da legenda mostra no mapa só aquele item (clique em outros para somar, de novo para desmarcar; "Mostrar todos" desfaz). Vale para as obras e para as camadas de referência com mais de um item (rodovias estaduais e federais pela situação, aeródromos, regiões, área de influência, unidades de saúde); cada camada filtra só a si mesma.',
      'Os outros estados, fora de Goiás, aparecem num cinza mais claro.'
    ], [
      'A legenda, à direita do mapa, agora também filtra: clique no nome de um item para ver só ele no mapa. Clique em outros para somar e no mesmo de novo para desmarcar.',
      'Funciona nas obras e nas camadas de apoio, como as rodovias estaduais e federais, os aeródromos e as regiões.',
      'O botão "Mostrar todos", no alto da legenda, volta a mostrar tudo.',
      'Os estados vizinhos aparecem num cinza mais claro, deixando Goiás em destaque.'
    ]],
    ['3.5', '11/11/2026', [
      'Tabela de atributos das camadas de referência: no popup de um aeródromo, localidade, município, trecho da malha estadual, federal ou complementar, ferrovia, pedágio, área, região ou curso d’água, o botão "Tabela: …" abre a tabela daquela camada, já com a feição clicada selecionada e destacada no mapa.',
      'Na tabela: busca, filtro tipo Excel em cada coluna, ordenação, exportação para Excel, tela cheia ou dividida com o mapa e o botão "Filtrar o mapa" (o mapa mostra só as feições filtradas; um aviso no alto do mapa permite desfazer). Só consulta: as camadas editáveis continuam em "Editar camadas".'
    ]],
    ['3.4', '10/11/2026', [
      'FUNDEINFRA passa a ser um filtro: o botão e o cartão FUNDEINFRA mostram as obras da DOR, da DPJ e das demais origens com recurso do Fundeinfra (fonte Fundeinfra ou Associativo-Fundeinfra). Cada obra continua na sua origem; com as duas ligadas, o trecho aparece uma vez só.',
      'Painel › Configurações › Listas de valores (administrador): opções das listas suspensas das obras (etapa, status, intervenção, modalidade, fonte, fase). Incluir, renomear (atualiza as obras que usam o valor), juntar valores repetidos (\"Juntar com…\"), mudar a ordem, desativar e excluir valor sem uso.',
      'Obras DPJ atualizadas (camadas de 10/11/2026), no padrão da DOR: modalidade Projeto / Anteprojeto / Obra / Obra Integrada; etapa Projeto, Licitação (projeto em licitação) ou Planejamento (estudo técnico preliminar); "Nº na origem" com o código da DPJ (TRC_ / PNT_).',
      'Tabela de obras: novas posições das colunas (Nº na origem e Rodovia antes da Descrição, SRE logo depois; Fonte do recurso antes da Etapa) e a Fonte do recurso com cor, como a Etapa.',
      'Tabela de obras: botão "Filtrar o mapa". Ligado, o mapa mostra só as obras da origem da tabela que passam na busca e nos filtros das colunas (as das outras origens continuam) e se aproxima delas; vale também com a tabela fechada (o botão "Abrir tabela de obras" avisa).',
      'A barra lateral esquerda (ORIGEM, filtros, camadas) agora abre sempre aberta nas origens; só o mapa rodoviário abre com ela recolhida.'
    ]],
    ['3.3', '05/11/2026', [
      'Nova camada de referência "Hidrografia": cursos d’água que cruzam as rodovias estaduais e federais, até 2 km de cada lado (base da ANA). Onde o curso continua além da faixa, a linha fica tracejada. Clique para ver o nome, a área de drenagem e as rodovias que cruza.',
      'Nomes dos cursos d’água ao longo da linha (azul, sem sobreposição): os maiores primeiro, mais nomes ao aproximar o mapa.',
      'Filtro "Curso d’água" (depois do Município): busca pelo nome, destaca o curso e aproxima o mapa.',
      'Obras pontuais (com coordenadas) junto a um curso d’água, até 100 m, contam como cruzamento: o curso entra com a mesma regra das rodovias (2 km em volta da obra). A malha complementar (vicinais) também conta como rodovia.',
      'Malha complementar (vicinais) como camada de referência: botão "Malha Complementar", depois da Malha Federal.',
      'Cursos d’água em azul mais claro (os nomes continuam em azul escuro).',
      'Clique na malha estadual: mais dados do SRE (início e fim, situação, revestimento, km, classe, perímetro urbano, faixa de domínio, VMDa, região) e o trecho coincidente com os códigos sobrepostos, estaduais e federais, em ordem de número (prevalece a de menor número).',
      'Ligada por padrão só no mapa rodoviário; nos outros, botão "Hidrografia" das camadas de referência.',
      'Tabelas de obras e da Jurisdição: filtro em cada coluna, logo abaixo do título, como no Excel (ícone de funil, cheio quando a coluna está filtrada; lista dos valores com caixas de marcar, pesquisa, selecionar tudo e vazias). A busca geral continua no mesmo lugar.',
      'Mapa e pranchas dos cadernos com o limite dos estados vizinhos; nas pranchas, a sigla de cada estado aparece quando a folha mostra uma divisa.',
      'Pranchas dos cadernos sempre com a hidrografia (cursos d’água com o nome ao longo da linha) e o item na legenda.',
      'Nomes dos cursos d’água não cobrem as obras (no mapa e nas pranchas) nem os outros nomes da prancha.',
      'Pranchas: nomes dos cursos d’água com letra menor, em todos os cursos que couberem (abreviados, como Cór. e Rib., quando o nome inteiro não cabe), sem cobrir as rodovias.',
      'Pranchas de obras: ícones de viaduto (ciano), ponte (marrom), bueiro (cinza) e aeródromo (amarelo).'
    ]],
    ['3.2', '04/11/2026', [
      'Popup das obras no mapa: botão "Abrir na tabela", que abre a tabela de obras já na ficha da obra (como o "Abrir detalhes" da Jurisdição). No mapa geral, abre o mapa da origem em outra aba.',
      'GME e GMK com placas próprias para OAE/ponte e bueiro, em projeto e em obra.'
    ]],
    ['3.1', '29/10/2026', [
      'Caderno de obras em PDF (botão "Caderno PDF" da tabela de obras): capa, índice, resumo e, por seção, planilha e um mapa por obra, no formato dos cadernos de obras e de projetos da GOINFRA.',
      'Dá para juntar origens no mesmo caderno (ex.: DOR e depois DPJ). Na ficha, "Mapa A4" gera o mapa de uma obra.',
      'Nos mapas do caderno, obras pontuais com ícone (aeródromo, bueiro, duplicação, pavimentação, ponte, viaduto) e rodovias e localidades em toda a folha.'
    ]],
    ['3.0', '27/10/2026', [
      'Perfis de acesso configuráveis (Painel › Configurações, pelo administrador master); perfil novo: Diretor (vê e exporta).',
      'Aprovação em dois degraus: o editor pleno aprova o editor básico; o gerenciador aprova os dois, sem editar.',
      'Excluir, mudar a obra de origem e remover trâmite também passam por aprovação.',
      'Camadas: as alterações do editor pleno ficam tracejadas, aguardando aprovação, até o gerenciador decidir.',
      'Painel: quadro "Alterações e aprovações" (kanban) com tudo o que está aguardando ou foi decidido.'
    ]],
    ['2.4', '26/10/2026', ['Banco em São Paulo, ambiente de homologação e aviso de versão nova.']]
  ];
  function textoVersao() { return 'VER. ' + NOVIDADES[0][0] + ' · ' + NOVIDADES[0][1]; }
  function mostrarNovidades() {
    var dlg = $('acessoNovidades');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'acessoNovidades';
      dlg.className = 'acesso-novidades';
      dlg.innerHTML = '<div class="acesso-novidades-topo"><b>Novidades do site</b><button type="button" title="Fechar">×</button></div>' +
        NOVIDADES.map(function(n) {
          return '<h4>Versão ' + n[0] + ' <small>' + n[1] + '</small></h4><ul>' + n[2].map(function(t) { var li = document.createElement('li'); li.textContent = t; return li.outerHTML; }).join('') + '</ul>';
        }).join('');
      dlg.querySelector('button').addEventListener('click', function() { dlg.close(); });
      dlg.addEventListener('click', function(e) { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    dlg.showModal();
  }
  // Boas-vindas da versão nova: ao entrar num módulo (mapa, Painel) depois do login, uma vez por navegador e por
  // número de versão (NOVIDADES[0][0]), com o resumo simples da versão (NOVIDADES[0][3]).
  var CHAVE_BOAS_VINDAS = 'siplaweb.boasVindasVersao';
  // ?boasvindas=1 no endereço mostra de novo (lido ao carregar, antes que a página troque o endereço)
  var FORCAR_BOAS_VINDAS = /[?&]boasvindas=1(&|$)/.test(location.search);
  function mostrarBoasVindas() {
    var atual = NOVIDADES[0];
    if (!atual[3] || !atual[3].length || $('acessoBoasVindas')) return;
    if (!/(^|\/)(mapa|painel)\.html$/.test(location.pathname)) return;
    var vista = '';
    try { vista = localStorage.getItem(CHAVE_BOAS_VINDAS) || ''; } catch (e) { /* sem armazenamento: mostra */ }
    if (vista === atual[0] && !FORCAR_BOAS_VINDAS) return;
    var dlg = document.createElement('dialog');
    dlg.id = 'acessoBoasVindas';
    dlg.className = 'acesso-novidades acesso-boasvindas';
    var nome = perfil && perfil.nome ? String(perfil.nome).split(' ')[0] : '';
    var topo = document.createElement('div');
    topo.className = 'acesso-bv-topo';
    topo.innerHTML = '<small>Versão ' + atual[0] + ' · ' + atual[1] + '</small><b></b>';
    topo.querySelector('b').textContent = 'Bem-vindo' + (nome ? ', ' + nome : '') + '! Veja o que há de novo';
    var corpo = document.createElement('div');
    corpo.className = 'acesso-bv-corpo';
    var lista = document.createElement('ul');
    atual[3].forEach(function(t) { var li = document.createElement('li'); li.textContent = t; lista.appendChild(li); });
    corpo.appendChild(lista);
    var ajuda = document.createElement('p');
    ajuda.className = 'acesso-bv-ajuda';
    ajuda.innerHTML = 'Precisa de ajuda? <a href="ajuda.html#inicio" target="_blank" rel="noopener">Clique aqui para começar.</a>';
    ajuda.querySelector('a').addEventListener('click', function() { fechar(); });
    corpo.appendChild(ajuda);
    var acoes = document.createElement('div');
    acoes.className = 'acesso-bv-acoes';
    acoes.innerHTML = '<a data-todas>Ver todas as novidades</a><button type="button" data-ok autofocus>Entendi</button>';
    dlg.append(topo, corpo, acoes);
    function fechar() {
      try { localStorage.setItem(CHAVE_BOAS_VINDAS, atual[0]); } catch (e) { /* ignora */ }
      if (dlg.open) dlg.close();
    }
    dlg.addEventListener('close', fechar);
    dlg.addEventListener('click', function(e) { if (e.target === dlg) fechar(); });
    acoes.querySelector('[data-ok]').addEventListener('click', fechar);
    acoes.querySelector('[data-todas]').addEventListener('click', function() { fechar(); mostrarNovidades(); });
    document.body.appendChild(dlg);
    dlg.showModal();
  }

  // Onde a página tiver [data-versao-site] (rodapé do mapa, Painel), escreve a versão; clicar abre as novidades.
  function mostrarVersao() {
    document.querySelectorAll('[data-versao-site]').forEach(function(el) {
      el.textContent = (el.getAttribute('data-versao-site') || '') + textoVersao();
      el.title = 'Ver as novidades desta versão';
      el.style.cursor = 'pointer';
      el.addEventListener('click', mostrarNovidades);
    });
  }

  function conferirVersao() {
    conferidaEm = Date.now();
    return fetch('versao.json?t=' + Date.now(), { cache: 'no-store' }).then(function(r) { return r.ok ? r.json() : null; })
      .then(function(j) { if (j && j.versao && j.versao !== VERSAO_SITE && Date.now() > avisoAdiadoAte) mostrarAvisoVersao(j.versao); })
      .catch(function() { /* sem internet ou arquivo: tenta na próxima */ });
  }

  function mostrarAvisoVersao(nova) {
    if ($('acessoVersao')) return;
    var aviso = document.createElement('div');
    aviso.id = 'acessoVersao';
    aviso.className = 'acesso-versao';
    aviso.innerHTML = '<b>Nova versão do site publicada.</b><span>Atualize para usar a versão mais recente.</span>' +
      '<button type="button" data-atualizar>Atualizar agora</button><button type="button" class="depois" data-depois>Depois</button>';
    aviso.title = 'Versão aberta: ' + VERSAO_SITE + ' · publicada: ' + nova;
    aviso.querySelector('[data-atualizar]').addEventListener('click', atualizarSite);
    aviso.querySelector('[data-depois]').addEventListener('click', function() { avisoAdiadoAte = Date.now() + 30 * 60000; aviso.remove(); });
    document.body.appendChild(aviso);
  }

  function pendentesNaoSalvos() {
    var n = 0;
    try { if (typeof ObrasStore !== 'undefined' && ObrasStore.totalPendentes) n += ObrasStore.totalPendentes(); } catch (e) { /* módulo não carregado */ }
    try { if (typeof Store !== 'undefined' && Store.totalPendentes) n += Store.totalPendentes(); } catch (e) { /* idem */ }
    return n;
  }

  // Equivale ao Ctrl+F5: baixa de novo (sem cache) os scripts, estilos e camadas que esta página usou e recarrega.
  function atualizarSite() {
    var n = pendentesNaoSalvos();
    if (n && !confirm('Há ' + n + ' alteração(ões) não salvas nesta página. Atualizar agora descarta essas alterações.\n\nAtualizar mesmo assim?')) return;
    var botao = document.querySelector('#acessoVersao [data-atualizar]');
    if (botao) { botao.disabled = true; botao.textContent = 'Atualizando…'; }
    var urls = {};
    document.querySelectorAll('script[src], link[rel="stylesheet"][href]').forEach(function(el) { urls[el.src || el.href] = 1; });
    if (window.performance && performance.getEntriesByType) {
      performance.getEntriesByType('resource').forEach(function(r) { if (/\.(geojson|json|js|css|svg|png|jpe?g)(\?|$)/i.test(r.name)) urls[r.name] = 1; });
    }
    var proprias = Object.keys(urls).filter(function(u) { return u.indexOf(location.origin) === 0; });
    return Promise.all(proprias.map(function(u) { return fetch(u, { cache: 'reload' }).catch(function() {}); })).then(function() {
      var url = new URL(location.href);
      url.searchParams.set('_atualizar', Date.now());
      location.replace(url.toString());
    });
  }

  function vigiarVersao() {
    conferirVersao();
    setInterval(conferirVersao, 5 * 60000);
    document.addEventListener('visibilitychange', function() {
      if (document.visibilityState === 'visible' && Date.now() - conferidaEm > 60000) conferirVersao();
    });
  }

  // Faixa do ambiente: homologação (ou o site local usando a produção). Não some na impressão nem no login.
  function montarFaixa() {
    var local = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
    if (AMBIENTE === 'producao' && !local) return;
    var faixa = document.createElement('div');
    faixa.className = 'acesso-ambiente acesso-ambiente-' + AMBIENTE;
    faixa.textContent = AMBIENTE === 'producao' ? 'PRODUÇÃO · site local' : 'HOMOLOGAÇÃO · ambiente de teste';
    faixa.title = AMBIENTE === 'producao' ? 'Site local ligado ao banco de PRODUÇÃO: o que você gravar vale de verdade.'
      : 'Banco de homologação: dados de teste, nada aqui vale para a produção.';
    document.body.appendChild(faixa);
    document.documentElement.classList.add('amb-' + AMBIENTE);
    if (AMBIENTE !== 'producao') document.title = '[HOMOLOGAÇÃO] ' + document.title;
    // Data da última cópia da produção (tools/homologacao/recopiar_homologacao.ps1); a função só existe na homologação
    // e o esquema siplaweb só abre depois do login.
    if (AMBIENTE === 'homologacao') pronto.then(function() { return sb.rpc('homologacao_copia'); }).then(function(r) {
      var c = r && r.data;
      if (!c || !c.feita_em) return;
      var quando = function(v) { var d = new Date(v); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
      faixa.textContent = c.producao_lida_em ? 'HOMOLOGAÇÃO · dados de ' + quando(c.producao_lida_em)
        : 'HOMOLOGAÇÃO · restaurada em ' + quando(c.feita_em);
      faixa.title += '\nÚltima carga em ' + quando(c.feita_em) + ': ' + c.situacao + '.';
    });
  }

  function iniciar() {
    montarTela();
    montarFaixa();
    mostrarVersao();
    vigiarVersao();
    pronto.then(function() { setTimeout(mostrarBoasVindas, 1200); });   // depois do login, com a tela já montada
    sb.auth.onAuthStateChange(function(evento) {
      if (evento === 'PASSWORD_RECOVERY') setTimeout(function() { mostrarTela('', false, true); }, 0);
    });
    // Link de recuperacao de senha: espera o Supabase processar o token antes de conferir a sessao.
    if (/type=recovery/.test(location.hash)) return;
    verificar(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  // FUNDEINFRA e TARE são FILTROS pela fonte do recurso, não origens com obras próprias (FUNDEINFRA desde 10/11/2026,
  // regra fechada em 17/11/2026; TARE em 17/11/2026): só as obras da DOR e da DPJ com aquela fonte. As obras antigas
  // das origens FUNDEINFRA e TARE ficam no banco só como backup e não aparecem em nenhuma tela (mapa, tabela, caderno,
  // Painel, página inicial).
  var FILTROS_FONTE = {
    FUNDEINFRA: { origens: ['DOR', 'DPJ'], fontes: ['Fundeinfra', 'Associativo-Fundeinfra'] },
    // "TARE" desde 17/11/2026 (script 023); "Tare" é o nome antigo, aceito só para não quebrar durante a troca.
    TARE: { origens: ['DOR', 'DPJ'], fontes: ['TARE', 'Tare'] }
  };
  function ehFiltroFonte(area) { return Object.prototype.hasOwnProperty.call(FILTROS_FONTE, area); }
  // Filtros em que a obra (linha de siplaweb.obras: origem + fonte) entra: [] | ['FUNDEINFRA'] | ['TARE'].
  function filtrosDaObra(o) {
    if (!o) return [];
    return Object.keys(FILTROS_FONTE).filter(function(k) {
      var f = FILTROS_FONTE[k];
      return f.origens.indexOf(o.origem) !== -1 && f.fontes.indexOf(o.fonte) !== -1;
    });
  }
  function ehObraDoFiltro(area, o) { return filtrosDaObra(o).indexOf(area) !== -1; }
  function ehObraFundeinfra(o) { return ehObraDoFiltro('FUNDEINFRA', o); }
  // Obras Fundeinfra concluídas ou inauguradas (27/11/2026, decisão do usuário): aparecem só no FUNDEINFRA. Saem do
  // mapa, do cartão da página inicial, do caderno e (01/12/2026) da tabela da origem (DOR/DPJ); ficam na tabela FUNDEINFRA (para editar) e no Painel.
  function soNoFiltro(o) { return ehObraFundeinfra(o) && /conclu|inaugur/i.test((o && o.status) || ''); }

  // Obras de outra origem que TAMBÉM aparecem numa origem (02/12/2026, decisão do usuário). As obras Fundeinfra que
  // estavam na DPL e na DPJ viraram um registro só, o da DPJ; a DPL continua mostrando as obras da DPJ com fonte
  // Fundeinfra em etapa Licitação (mapa, tabela, caderno, página inicial, Painel). A obra continua da DPJ: na tabela da
  // DPL os atributos se editam pela permissão da DPJ; criar, excluir, tramitar, notas e aprovar, só na DPJ.
  // A regra é automática: obra nova nessa situação entra na DPL sozinha; a que muda de etapa sai.
  var OBRAS_DE_OUTRA_ORIGEM = {
    DPL: { origens: ['DPJ'], fontes: ['Fundeinfra', 'Associativo-Fundeinfra'], etapas: ['Licitação'] }
  };
  function temObrasDeOutra(area) { return Object.prototype.hasOwnProperty.call(OBRAS_DE_OUTRA_ORIGEM, area); }
  // Áreas (além da própria origem) em que a obra aparece: [] | ['DPL'].
  function areasExtrasDaObra(o) {
    if (!o) return [];
    return Object.keys(OBRAS_DE_OUTRA_ORIGEM).filter(function(k) {
      var f = OBRAS_DE_OUTRA_ORIGEM[k];
      return f.origens.indexOf(o.origem) !== -1 && f.fontes.indexOf(o.fonte) !== -1 && f.etapas.indexOf(o.etapa) !== -1;
    });
  }
  function ehObraExtra(area, o) { return areasExtrasDaObra(o).indexOf(area) !== -1; }

  // Grupos de origens (18/11/2026, script 028): uma área que dá acesso a várias origens e tem tabela única EDITÁVEL
  // (diferente dos filtros FUNDEINFRA/TARE, que são só consulta). PGE = Programa de Gestão de Estruturas, os 6 eixos da
  // Base Geral do PGE; eixo = número do eixo na planilha (obra nova escolhe o eixo, que define a origem).
  var GRUPOS_ORIGENS = {
    PGE: {
      nome: 'Programa de Gestão de Estruturas',
      origens: ['PGE1', 'GPP', 'PGE3', 'PGE4', 'GME', 'GMK'],
      eixos: { PGE1: 1, GPP: 2, PGE3: 3, PGE4: 4, GME: 5, GMK: 6 },
      // Nomes dos eixos como o PGE escreveu no PDF "Campos PGE - SIPLAWEB" (15/12/2026): cadastro, seletor da tabela.
      nomesEixos: {
        PGE1: 'Manutenção de OAE em rodovias estaduais pavimentadas', GPP: 'GPP – Goiás de Ponta a Ponte',
        PGE3: 'Obras firmadas em parcerias com entes externos', PGE4: 'Novas obras estaduais',
        GME: 'GME – Goiás em Movimento Estruturas', GMK: 'GMK – Goiás em Movimento Kalungas'
      }
    }
  };
  function ehGrupoOrigens(area) { return Object.prototype.hasOwnProperty.call(GRUPOS_ORIGENS, area); }
  function origensDoGrupo(area) { return ehGrupoOrigens(area) ? GRUPOS_ORIGENS[area].origens.slice() : [area]; }
  function grupoDaOrigem(origem) { return Object.keys(GRUPOS_ORIGENS).find(function(g) { return GRUPOS_ORIGENS[g].origens.indexOf(origem) !== -1; }) || null; }

  return {
    gruposOrigens: GRUPOS_ORIGENS,            // { PGE: { nome, origens, eixos } }
    ehGrupoOrigens: ehGrupoOrigens,           // a área é um grupo de origens com tabela única (PGE)?
    origensDoGrupo: origensDoGrupo,           // origensDoGrupo('PGE') -> ['PGE1', ...]; origem comum -> [ela]
    grupoDaOrigem: grupoDaOrigem,             // grupoDaOrigem('GME') -> 'PGE'
    pronto: pronto,
    cliente: sb,
    filtrosFonte: FILTROS_FONTE,              // { FUNDEINFRA: { origens, fontes }, TARE: {...} }
    ehFiltroFonte: ehFiltroFonte,             // a área é um filtro (FUNDEINFRA, TARE) e não uma origem?
    filtrosDaObra: filtrosDaObra,             // filtros em que a obra entra
    ehObraDoFiltro: ehObraDoFiltro,           // ehObraDoFiltro('TARE', obra)
    ehObraFundeinfra: ehObraFundeinfra,
    soNoFiltro: soNoFiltro,                   // Fundeinfra concluída/inaugurada: só no FUNDEINFRA
    obrasDeOutraOrigem: OBRAS_DE_OUTRA_ORIGEM, // { DPL: { origens: ['DPJ'], fontes, etapas } }
    temObrasDeOutra: temObrasDeOutra,         // a origem mostra também obras de outra (DPL)?
    areasExtrasDaObra: areasExtrasDaObra,     // áreas em que a obra aparece além da origem dela
    ehObraExtra: ehObraExtra,                 // ehObraExtra('DPL', obra)
    url: SUPABASE.url,                        // funções do servidor (Edge Functions) usam o mesmo projeto
    ambiente: AMBIENTE,                       // 'producao' | 'homologacao'
    versao: VERSAO_SITE,
    versaoTexto: textoVersao,                 // "VER. 3.0 · 27/10/2026"
    mostrarNovidades: mostrarNovidades,
    novidades: function() { return NOVIDADES; },  // [[versão, data, itens, resumo de boas-vindas], ...], a mais nova primeiro
    atualizarSite: atualizarSite,             // botão "Atualizar site" do mapa e aviso de versão nova
    perfil: function() { return perfil; },
    podeVer: podeVer,
    podeExportar: podeExportar,
    podePropor: podePropor,
    podeEditar: podeEditar,
    podeCamadas: podeCamadas,
    aprovaNaArea: aprovaNaArea,
    podeExportarHistorico: podeExportarHistorico,
    podeAprovar: podeAprovar,
    nomePerfil: nomePerfil,
    podeExportarPagina: podeExportarPagina,
    aplicarExportacao: aplicarExportacao,     // modulos que montam botoes depois do login chamam de novo
    nomeNivel: function(area) { return perfil && perfil.admin ? 'administrador' : perfil ? nomePerfil(perfil.areas[area]) : ''; },
    registrarEvento: registrarEvento,
    sair: sair
  };
})();
