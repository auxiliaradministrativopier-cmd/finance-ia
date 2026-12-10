// Gestão Financeira — site. Conversa com a planilha pelo Apps Script (endereço em config.js).
'use strict';
// Endereço da planilha: a que a pessoa conectou neste aparelho ou, se nenhuma, a padrão do config.js.
const CHAVE_PLANILHA = 'financas-planilha';
const PADRAO_API = (window.FINANCAS_API_URL || '').trim();
const URL_PLANILHA_OK = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
let API = (() => { try { const u = localStorage.getItem(CHAVE_PLANILHA) || ''; return URL_PLANILHA_OK.test(u) ? u : PADRAO_API; } catch (e) { return PADRAO_API; } })();
const CHAVE_SESSAO = 'financas-sessao';
const CHAVE_TEMA = 'financas-tema';
const CHAVE_PERIODO = 'financas-periodo';

// Categorias: vêm da aba Categorias da planilha. A lista abaixo é só a reserva para planilhas antigas.
const CATS_PADRAO = [
  ['Receita', 'Salário', ''], ['Receita', 'Clientes e serviços', ''], ['Receita', 'Arca da Vila', ''], ['Receita', 'Família (Katia)', ''], ['Receita', 'Outras entradas', ''],
  ['Despesa', 'Mercado', 'Essenciais'], ['Despesa', 'Saúde', 'Essenciais'], ['Despesa', 'Transporte', 'Essenciais'], ['Despesa', 'Pets', 'Essenciais'],
  ['Despesa', 'Compras e casa', 'Essenciais'], ['Despesa', 'Patricia (mensal)', 'Essenciais'],
  ['Despesa', 'Bares, lanches e lazer', 'Estilo de vida'], ['Despesa', 'Cuidados pessoais e academia', 'Estilo de vida'], ['Despesa', 'Assinaturas e ferramentas', 'Estilo de vida'],
  ['Despesa', 'Prestadores de serviço', 'Repasses a prestadores'], ['Despesa', 'Família (Katia)', 'Família e empréstimos'], ['Despesa', 'Empréstimos', 'Família e empréstimos'],
  ['Despesa', 'Juros e tarifas', 'Juros e tarifas'], ['Despesa', 'Ajuste de saldo', 'Não identificadas'], ['Despesa', 'Outros', 'Não identificadas'],
  ['Reserva', 'Reserva / investimento', ''], ['Fora', 'Transferência entre contas', ''], ['Fora', 'Adiantamento devolvido', '']
].map(([tipo, nome, grupo], i) => ({ id: 'P' + i, tipo, nome, grupo, ativa: 'Sim', ordem: i + 1 }));
const GRUPOS_DESPESA = ['Essenciais', 'Estilo de vida', 'Repasses a prestadores', 'Família e empréstimos', 'Juros e tarifas', 'Não identificadas'];
const TIPOS_CAT = { Receita: 'Receita', Despesa: 'Despesa', Reserva: 'Guardar (reserva)', Fora: 'Fora do resultado' };
const listaCats = () => ((S.dados && S.dados.categorias && S.dados.categorias.length) ? S.dados.categorias : CATS_PADRAO).slice().sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
const nomesCats = (tipo, todas) => listaCats().filter((c) => c.tipo === tipo && (todas || c.ativa !== 'Não')).map((c) => c.nome);
// ---------------------------------------------------------------- emojis das categorias
// O emoji vem da planilha (coluna Emoji da aba Categorias). Sem emoji salvo, usa o padrão pelo nome ou pelo tipo.
const EMOJI_NOME = {
  'Salário': '💼', 'Clientes e serviços': '🤝', 'Arca da Vila': '⭐', 'Família (Katia)': '👨‍👩‍👧', 'Outras entradas': '💰',
  'Mercado': '🛒', 'Saúde': '🩺', 'Transporte': '🚌', 'Pets': '🐾', 'Compras e casa': '🏠', 'Patricia (mensal)': '🗓️',
  'Bares, lanches e lazer': '🍔', 'Cuidados pessoais e academia': '💪', 'Assinaturas e ferramentas': '📱', 'Prestadores de serviço': '🛠️',
  'Empréstimos': '🏦', 'Juros e tarifas': '💸', 'Ajuste de saldo': '⚖️', 'Outros': '📦', 'Reserva / investimento': '🐷',
  'Transferência entre contas': '🔁', 'Adiantamento devolvido': '↩️',
};
const EMOJI_REGRAS = [
  [/aluguel|moradia|condom/i, '🏢'], [/luz|energia|el[eé]tric/i, '⚡'], [/[aá]gua|saneamento/i, '💧'], [/\bg[aá]s\b/i, '🔥'],
  [/internet|telefone|celular/i, '📶'], [/educa|escola|faculdade|curso|livro/i, '📚'], [/viage|f[eé]rias|hotel|passage/i, '✈️'],
  [/roupa|vestu|cal[cç]ado/i, '👕'], [/presente|anivers/i, '🎁'], [/carro|ve[ií]culo|combust|gasolina|ipva/i, '🚗'],
  [/imposto|irpf|iptu|tributo/i, '🧾'], [/cart[aã]o/i, '💳'], [/invest|aplica|poupan|reserva/i, '📈'], [/doa[cç]|igreja|d[ií]zimo/i, '🙏'],
  [/filh|crian|beb[eê]/i, '🧸'], [/m[eé]dic|farm[aá]c|rem[eé]dio|psic|terap|dentist/i, '💊'], [/restaurante|lanche|ifood|delivery|comida/i, '🍽️'],
  [/lazer|cinema|show|festa/i, '🎉'], [/academia|esporte|gin[aá]stica/i, '🏋️'], [/beleza|cabelo|sal[aã]o|est[eé]tica/i, '💇'],
  [/assinatura|streaming|software/i, '📺'], [/sal[aá]rio|pr[oó]-labore/i, '💼'], [/cliente|servi[cç]o|freela/i, '🤝'], [/empr[eé]stimo|financiamento|d[ií]vida/i, '🏦'],
];
const EMOJI_TIPO = { Receita: '💵', Despesa: '🏷️', Reserva: '🐷', Fora: '🔁' };
const EMOJIS_SUGERIDOS = ['💼', '🤝', '💵', '💰', '⭐', '🛒', '🍔', '🍽️', '☕', '🏠', '🏢', '⚡', '💧', '📶', '🚌', '🚗', '⛽', '✈️', '🩺', '💊', '🐾', '👨‍👩‍👧', '🧸', '💪', '💇', '👕', '🎁', '🎉', '📚', '📱', '📺', '🛠️', '🏦', '💳', '💸', '🧾', '🐷', '📈', '🔁', '📦', '🙏', '⚖️'];
function emojiPadrao(nome, tipo) {
  if (EMOJI_NOME[nome]) return EMOJI_NOME[nome];
  for (const [re, e] of EMOJI_REGRAS) if (re.test(nome)) return e;
  return EMOJI_TIPO[tipo] || '🏷️';
}
function emojiCat(nome, tipo) {
  const L = listaCats();
  const c = (tipo && L.find((x) => x.tipo === tipo && x.nome === nome)) || L.find((x) => x.nome === nome);
  if (c && c.emoji === 'nenhum') return '';
  if (c && c.emoji) return c.emoji;
  return emojiPadrao(nome, tipo || (c && c.tipo));
}
const rotCat = (nome, tipo) => { if (!nome) return ''; const e = emojiCat(nome, tipo); return (e ? e + ' ' : '') + nome; };
const opcCat = (nome, tipo, sel) => '<option value="' + esc(nome) + '"' + (sel ? ' selected' : '') + '>' + esc(rotCat(nome, tipo)) + '</option>';
const TIPO_DO_GRUPO = { Receita: 'Receita', Despesa: 'Despesa', Reserva: 'Reserva', 'Fora do resultado': 'Fora' };

const CATEGORIAS = {
  get despesa() { return nomesCats('Despesa'); },
  get receita() { return nomesCats('Receita'); },
  get outras() { return nomesCats('Reserva').concat(nomesCats('Fora')); },
};
const grupoDaCat = (nome) => { const c = listaCats().find((x) => x.tipo === 'Despesa' && x.nome === nome); return c && c.grupo ? c.grupo : 'Não identificadas'; };
const STATUS_DIVIDA = ['AGUARDANDO', 'NEGOCIANDO', 'ACORDO FEITO', 'PAGA'];

const S = { token: '', nome: '', perfil: '', dados: null, periodo: 'tudo', mesContas: '', filtroCat: '', busca: '', editLanc: '', contaSel: '' };
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = (x) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- formatos
const F = {
  brl: (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
  sinal: (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Number(v || 0)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
  curto: (v) => {
    const a = Math.abs(v);
    const s = a >= 1000 ? (a / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : a.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    return (v < 0 ? '−' : '') + 'R$ ' + s;
  },
  num2: (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  pct: (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }),
  mes: (m) => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m.slice(5, 7)) - 1] + (m.slice(0, 4) !== String(new Date().getFullYear()) ? '/' + m.slice(2, 4) : ''),
  mesLongo: (m) => ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(m.slice(5, 7)) - 1] + ' de ' + m.slice(0, 4),
  data: (d) => d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4) : '',
  dm: (d) => d.slice(8, 10) + '/' + d.slice(5, 7),
};
const numBr = (s) => { const t = String(s || '').trim().replace(/\s|R\$/g, ''); const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); return isFinite(n) ? n : NaN; };
const isoMes = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const hoje = () => (S.dados && S.dados.hoje) || new Date().toISOString().slice(0, 10);
const somaMes = (m, k) => { const [y, mm] = m.split('-').map(Number); return isoMes(new Date(y, mm - 1 + k, 1)); };

// ---------------------------------------------------------------- comunicação
async function api(acao, extra, prazo) {
  if (!API) throw new Error('Nenhuma planilha conectada. Clique em "Usar minha própria planilha".');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), prazo || 45000);
  try {
    const resp = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ acao, token: S.token }, extra || {})), redirect: 'follow', signal: ctl.signal });
    const r = await resp.json();
    if (!r.ok) {
      if (r.codigo === 'sessao') { sairLocal(); }
      throw new Error(r.erro || 'Não foi possível concluir.');
    }
    return r;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('A planilha demorou para responder. Tente de novo.');
    if (e instanceof TypeError) throw new Error('Sem conexão com a planilha. Confira a internet.');
    throw e;
  } finally { clearTimeout(t); }
}
let ocupado = 0;
const LIVRES_VER = ['dados', 'sair', 'trocarSenha'];
async function acao(nome, extra, msgPadrao) {
  if (S.perfil === 'Visualizar' && !LIVRES_VER.includes(nome)) { toast('Seu acesso é só para visualizar.', true); throw new Error('so-ver'); }
  ocupado++; $('carregando').hidden = false;
  try {
    const r = await api(nome, extra);
    if (r.perfil && r.perfil !== S.perfil) { S.perfil = r.perfil; guardar(); aplicarPerfil(); }
    if (r.dados) { S.dados = normalizar(r.dados); renderTudo(); }
    toast(r.msg || msgPadrao || 'Feito.');
    return r;
  } catch (e) { toast(e.message, true); throw e; }
  finally { if (--ocupado <= 0) { ocupado = 0; $('carregando').hidden = true; } }
}
let toastT;
function toast(msg, erro) {
  const t = $('toast'); t.textContent = msg; t.classList.toggle('erro-toast', !!erro); t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, erro ? 6000 : 3000);
}

function normalizar(d) { if (d) { d.provisionamentos = d.provisionamentos || []; d.receber = d.receber || []; d.receitas = d.receitas || []; d.categorias = d.categorias || []; } return d; }

// ---------------------------------------------------------------- sessão
const guardar = () => { try { localStorage.setItem(CHAVE_SESSAO, JSON.stringify({ token: S.token, nome: S.nome, perfil: S.perfil })); } catch (e) {} };
const lerGuardada = () => { try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO) || 'null'); } catch (e) { return null; } };
function sairLocal() {
  S.token = ''; S.dados = null; S.perfil = '';
  try { localStorage.removeItem(CHAVE_SESSAO); } catch (e) {}
  $('tela-app').hidden = true; $('tela-login').hidden = false;
}
const NOME_PERFIL = { Administrador: 'Administrador', Editar: 'Pode editar', Visualizar: 'Só visualizar' };
function aplicarPerfil() {
  const p = S.perfil || 'Administrador';
  document.body.classList.toggle('so-ver', p === 'Visualizar');
  document.body.classList.toggle('nao-admin', p !== 'Administrador');
  $('u-nome').textContent = S.nome || '';
  $('u-ini').textContent = (S.nome || '?').trim().charAt(0).toUpperCase();
  $('u-perfil').textContent = NOME_PERFIL[p] || p;
  const av = $('aviso-perfil');
  av.hidden = p === 'Administrador';
  av.textContent = p === 'Visualizar' ? 'Olá, ' + (S.nome || '') + '. Seu acesso é só para visualizar: dá para ver tudo, mas não alterar.'
    : 'Olá, ' + (S.nome || '') + '. Você pode lançar e editar os dados. Equipe e lembretes ficam com o administrador.';
}
// no modo "só visualizar", trava as caixas e campos que ficam dentro das tabelas
function travarCampos() {
  if (S.perfil !== 'Visualizar') return;
  document.querySelectorAll('[data-pagar], [data-receber-status], #t-dividas select, #t-prov input').forEach((e) => { e.disabled = true; });
}
function abrirApp(r) {
  S.nome = r.nome || ''; S.perfil = r.perfil || 'Administrador'; S.dados = normalizar(r.dados);
  guardar(); aplicarPerfil();
  $('tela-login').hidden = true; $('tela-app').hidden = false;
  $('aviso-senha').hidden = !r.senhaProvisoria;
  renderTudo();
  irPara((location.hash || '').slice(1) || 'painel');
}

$('form-login').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const b = $('login-botao'), erro = $('login-erro');
  b.disabled = true; b.textContent = 'Entrando…'; erro.hidden = true;
  try {
    const r = await api('entrar', { usuario: $('login-usuario').value.trim(), senha: $('login-senha').value });
    S.token = r.token; guardar(); $('login-senha').value = '';
    abrirApp(r);
  } catch (e) { erro.textContent = e.message; erro.hidden = false; }
  finally { b.disabled = false; b.textContent = 'Entrar'; }
});
// ---------------------------------------------------------------- conectar a própria planilha
function mostrarPlanilha() {
  const propria = API && API !== PADRAO_API;
  $('planilha-info').textContent = propria ? 'Conectado à sua planilha (…' + API.slice(-14, -5) + ').' : '';
  $('planilha-info').hidden = !propria;
  $('planilha-padrao').hidden = !propria || !PADRAO_API;
}
$('planilha-abrir').addEventListener('click', () => { $('form-login').hidden = true; $('form-planilha').hidden = false; $('planilha-url').focus(); });
$('planilha-cancelar').addEventListener('click', () => { $('form-planilha').hidden = true; $('form-login').hidden = false; $('planilha-erro').hidden = true; });
$('planilha-padrao').addEventListener('click', () => {
  try { localStorage.removeItem(CHAVE_PLANILHA); localStorage.removeItem(CHAVE_SESSAO); } catch (e) {}
  API = PADRAO_API; mostrarPlanilha(); toast('Voltou para a planilha padrão.');
});
$('form-planilha').addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = $('planilha-url').value.trim().replace(/\?.*$/, '').replace(/\/dev$/, '/exec');
  const erro = $('planilha-erro'), b = $('planilha-conectar');
  erro.hidden = true;
  if (!URL_PLANILHA_OK.test(url)) { erro.textContent = 'Esse não parece o endereço do App da Web. Ele começa com https://script.google.com/macros/s/ e termina com /exec.'; erro.hidden = false; return; }
  b.disabled = true; b.textContent = 'Conferindo…';
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
    const r = await (await fetch(url, { redirect: 'follow', signal: ctl.signal })).json();
    clearTimeout(t);
    if (!r || !['Gestão Financeira', 'Finanças Pessoais'].includes(r.app)) throw new Error('x');
    try { localStorage.setItem(CHAVE_PLANILHA, url); localStorage.removeItem(CHAVE_SESSAO); } catch (er) {}
    API = url; S.token = '';
    $('form-planilha').hidden = true; $('form-login').hidden = false; $('planilha-url').value = '';
    mostrarPlanilha(); toast('Planilha conectada. Agora entre com o usuário e a senha dela.');
    $('login-usuario').focus();
  } catch (er) {
    erro.textContent = 'Não consegui falar com essa planilha. Confira se publicou como App da Web com "Quem pode acessar: Qualquer pessoa" e se copiou o endereço inteiro.';
    erro.hidden = false;
  } finally { b.disabled = false; b.textContent = 'Conectar'; }
});
mostrarPlanilha();
$('btn-sair').addEventListener('click', () => { if (S.token) api('sair').catch(() => {}); sairLocal(); });
$('btn-atualizar').addEventListener('click', async () => {
  $('carregando').hidden = false;
  try { const r = await api('dados'); S.dados = normalizar(r.dados); renderTudo(); toast('Dados atualizados.'); }
  catch (e) { toast(e.message, true); } finally { $('carregando').hidden = true; }
});

// ---------------------------------------------------------------- tema
function aplicarTema(t) {
  document.documentElement.dataset.theme = t;
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === 'dark' ? '#081215' : '#f3f6f5';
}
(() => {
  let t = 'light';
  try { t = localStorage.getItem(CHAVE_TEMA) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) {}
  aplicarTema(t);
})();
$('btn-tema').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  aplicarTema(t); try { localStorage.setItem(CHAVE_TEMA, t); } catch (e) {}
  if (S.dados) renderTudo();
});

// ---------------------------------------------------------------- menu lateral
function menu(abrir) {
  $('tela-app').classList.toggle('menu-aberto', abrir);
  $('fundo-menu').hidden = !abrir;
  $('btn-menu').setAttribute('aria-expanded', abrir);
}
function irPara(id) {
  const paginas = Array.from(document.querySelectorAll('.pagina'));
  if (!paginas.some((p) => p.id === id)) id = 'painel';
  paginas.forEach((p) => { p.hidden = p.id !== id; });
  document.querySelectorAll('#abas [data-tab], .barra-inferior [data-tab]').forEach((b) => { const on = b.dataset.tab === id; b.classList.toggle('ativa', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const b = document.querySelector('#abas [data-tab="' + id + '"]');
  if (b) {
    $('titulo-pagina').textContent = b.textContent.trim();
    let g = b.previousElementSibling; while (g && !g.classList.contains('grupo-nav')) g = g.previousElementSibling;
    $('titulo-grupo').textContent = g ? g.textContent : '';
    document.title = b.textContent.trim() + ' · Gestão Financeira';
  }
  if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
  menu(false);
  window.scrollTo({ top: 0 });
  if (S.dados) desenharGraficos();
}
document.querySelectorAll('#abas [data-tab], .barra-inferior [data-tab]').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.tab)));
$('btn-menu').addEventListener('click', () => menu(true));
$('btn-mais').addEventListener('click', () => menu(true));
$('fundo-menu').addEventListener('click', () => menu(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('tela-app').classList.contains('menu-aberto')) menu(false); });
document.addEventListener('click', (e) => { const a = e.target.closest('[data-ir]'); if (a) { e.preventDefault(); irPara(a.dataset.ir); } });

// ---------------------------------------------------------------- período
function mesesComDados() {
  return Array.from(new Set(S.dados.lancamentos.map((l) => (l.data || '').slice(0, 7)).filter(Boolean))).sort();
}
function opcoesPeriodo() {
  const meses = mesesComDados();
  const anos = Array.from(new Set(meses.map((m) => m.slice(0, 4))));
  const op = [['tudo', 'Tudo'], ['u3', 'Últimos 3 meses'], ['u6', 'Últimos 6 meses'], ['u12', 'Últimos 12 meses']];
  anos.forEach((a) => op.push(['a' + a, 'Ano de ' + a]));
  meses.slice().reverse().forEach((m) => op.push(['m' + m, F.mesLongo(m)]));
  return op;
}
function mesesDoPeriodo() {
  const meses = mesesComDados();
  const p = S.periodo;
  if (p.startsWith('u')) {
    const n = Number(p.slice(1)), fim = meses[meses.length - 1] || isoMes(new Date());
    const ini = somaMes(fim, -(n - 1));
    return meses.filter((m) => m >= ini && m <= fim);
  }
  if (p.startsWith('a')) return meses.filter((m) => m.startsWith(p.slice(1)));
  if (p.startsWith('m')) return meses.filter((m) => m === p.slice(1));
  return meses;
}
$('periodo').addEventListener('change', (e) => { S.periodo = e.target.value; try { localStorage.setItem(CHAVE_PERIODO, S.periodo); } catch (er) {} renderTudo(); });
try { S.periodo = localStorage.getItem(CHAVE_PERIODO) || 'tudo'; } catch (e) {}

// ---------------------------------------------------------------- cálculos
function calcular() {
  const L = S.dados.lancamentos.map((l) => Object.assign({}, l, { mes: (l.data || '').slice(0, 7), valor: Number(l.valor) || 0 }));
  const meses = mesesDoPeriodo(), noPer = new Set(meses);
  const P = L.filter((l) => noPer.has(l.mes));
  const mensal = meses.map((m) => ({ mes: m, receitas: 0, despesas: 0, reserva: 0 }));
  const idx = {}; mensal.forEach((m, i) => { idx[m.mes] = i; });
  P.forEach((l) => {
    const m = mensal[idx[l.mes]];
    if (l.grupo === 'Receita') m.receitas += l.valor;
    else if (l.grupo === 'Despesa') m.despesas -= l.valor;
    else if (l.grupo === 'Reserva') m.reserva -= l.valor;
  });
  let acc = 0;
  mensal.forEach((m) => { m.receitas = r2(m.receitas); m.despesas = r2(m.despesas); m.reserva = r2(m.reserva); m.resultado = r2(m.receitas - m.despesas); acc += m.resultado; m.acumulado = r2(acc); });
  const soma = (k) => r2(mensal.reduce((s, m) => s + m[k], 0));
  const n = mensal.length;
  const resumo = { receitas: soma('receitas'), despesas: soma('despesas'), reserva: soma('reserva'), meses: n };
  resumo.resultado = r2(resumo.receitas - resumo.despesas);
  resumo.receitaMedia = n ? r2(resumo.receitas / n) : 0;
  resumo.despesaMedia = n ? r2(resumo.despesas / n) : 0;
  resumo.taxa = resumo.receitas ? Math.round((resumo.resultado / resumo.receitas) * 1000) / 10 : 0;
  resumo.negativos = mensal.filter((m) => m.resultado < 0).length;

  const agrupar = (grupo, sinal) => {
    const t = {};
    P.forEach((l) => { if (l.grupo === grupo) t[l.categoria] = (t[l.categoria] || 0) + sinal * l.valor; });
    const tot = Object.values(t).reduce((s, v) => s + v, 0);
    return Object.entries(t).map(([categoria, v]) => ({ categoria, total: r2(v), part: tot ? Math.round((v / tot) * 1000) / 10 : 0 })).sort((a, b) => b.total - a.total);
  };
  const categorias = agrupar('Despesa', -1);
  const origens = agrupar('Receita', 1);
  const g = {}; let gt = 0;
  categorias.forEach((c) => { const k = grupoDaCat(c.categoria); g[k] = (g[k] || 0) + c.total; gt += c.total; });
  const grupos = Object.entries(g).map(([categoria, v]) => ({ categoria, total: r2(v), part: gt ? Math.round((v / gt) * 1000) / 10 : 0 })).sort((a, b) => b.total - a.total);

  const catMes = categorias.map((c) => {
    const o = { categoria: c.categoria, total: c.total };
    meses.forEach((m) => { o[m] = 0; });
    P.forEach((l) => { if (l.grupo === 'Despesa' && l.categoria === c.categoria) o[l.mes] -= l.valor; });
    meses.forEach((m) => { o[m] = r2(o[m]); });
    return o;
  });
  const maiores = P.filter((l) => l.grupo === 'Despesa' && l.categoria !== 'Ajuste de saldo' && l.valor < 0)
    .sort((a, b) => a.valor - b.valor).slice(0, 10);
  const apps = P.filter((l) => l.grupo === 'Despesa' && l.categoria === 'Transporte' && /uber|99/i.test(l.descricao) && l.valor < 0);
  const bares = P.filter((l) => l.grupo === 'Despesa' && l.categoria === 'Bares, lanches e lazer' && l.valor < 0);
  const caro = mensal.slice().sort((a, b) => b.despesas - a.despesas)[0];
  const destaques = {
    mesCaro: caro ? caro.mes : '', mesCaroValor: caro ? caro.despesas : 0,
    apps: apps.length, appsTotal: r2(-apps.reduce((s, l) => s + l.valor, 0)),
    bares: bares.length, baresTotal: r2(-bares.reduce((s, l) => s + l.valor, 0)),
  };
  destaques.appsMedia = apps.length ? r2(destaques.appsTotal / apps.length) : 0;

  // DRE
  const sm = (grupo, cats, mes) => P.reduce((s, l) => (l.grupo === grupo && (!mes || l.mes === mes) && (!cats || cats.includes(l.categoria)) ? s + (grupo === 'Receita' ? l.valor : -l.valor) : s), 0);
  const catsPer = (grupo) => Array.from(new Set(P.filter((l) => l.grupo === grupo).map((l) => l.categoria)));
  const recCats = Array.from(new Set(CATEGORIAS.receita.concat(catsPer('Receita'))));
  const despPorGrupo = {};
  Array.from(new Set(CATEGORIAS.despesa.concat(catsPer('Despesa')))).forEach((c) => { const g = grupoDaCat(c); (despPorGrupo[g] = despPorGrupo[g] || []).push(c); });
  const TITULO_G = { 'Essenciais': '(−) Despesas essenciais', 'Estilo de vida': '(−) Estilo de vida', 'Família e empréstimos': '(−) Família e empréstimos', 'Juros e tarifas': '(−) Juros e tarifas', 'Não identificadas': '(−) Não identificadas' };
  const gruposDre = GRUPOS_DESPESA.filter((g) => g !== 'Repasses a prestadores');
  let L_ = [['rec', 'Receitas', 'grupo', 'Receita', recCats]].concat(recCats.map((c) => ['', c, 'item', 'Receita', [c]]),
    [['rep', '(−) Repasses a prestadores', 'grupo', 'Despesa', despPorGrupo['Repasses a prestadores'] || []], ['liq', '= Receita líquida', 'total']]);
  gruposDre.forEach((g) => {
    const cs = despPorGrupo[g] || [];
    L_.push(['g:' + g, TITULO_G[g] || '(−) ' + g, 'grupo', 'Despesa', cs]);
    if (cs.length > 1) cs.forEach((c) => L_.push(['', c, 'item', 'Despesa', [c]]));
  });
  L_ = L_.concat([['res', '= Resultado do mês', 'total'], ['mar', 'Margem (resultado ÷ receitas)', 'pct'], ['', 'Guardado no fundo de reserva', 'info', 'Reserva', null]]);
  const cols = meses.concat(['total']);
  const V = {};
  const dre = L_.map(([k, linha, nivel, grupo, cats]) => {
    const o = { linha, nivel };
    if (nivel !== 'total' && nivel !== 'pct') cols.forEach((m) => { o[m] = r2(sm(grupo, cats, m === 'total' ? null : m)); });
    if (k) V[k] = o;
    return o;
  });
  cols.forEach((m) => {
    V.liq[m] = r2(V.rec[m] - V.rep[m]);
    V.res[m] = r2(V.liq[m] - gruposDre.reduce((s, g) => s + V['g:' + g][m], 0));
    V.mar[m] = V.rec[m] ? Math.round((V.res[m] / V.rec[m]) * 1000) / 10 : 0;
  });

  // dívidas
  const D = S.dados.dividas;
  const abertas = D.filter((d) => d.status !== 'PAGA');
  const dividas = {
    original: r2(abertas.reduce((s, d) => s + d.valorOriginal, 0)), desconto: r2(abertas.reduce((s, d) => s + d.valorDesconto, 0)),
    qtd: abertas.length, pagas: D.length - abertas.length,
  };
  dividas.economia = r2(dividas.original - dividas.desconto);

  const origensAut = origens.filter((o) => o.categoria === 'Clientes e serviços' || o.categoria === 'Arca da Vila').reduce((s, o) => s + o.part, 0);
  return { meses, mensal, resumo, categorias, origens, grupos, catMes, maiores, destaques, dre, dividas, autonoma: Math.round(origensAut * 10) / 10 };
}

function agendaDoMes(mes) {
  const pagos = new Set(S.dados.pagamentos.map((p) => p.id));
  const [y, m] = mes.split('-').map(Number), ultimo = new Date(y, m, 0).getDate();
  return S.dados.contas.filter((c) => c.ativa !== 'Não' && c.inicio && mes >= c.inicio).map((c) => {
    const [ay, am] = c.inicio.split('-').map(Number);
    const n = (y - ay) * 12 + (m - am) + 1;
    if (c.parcelas && n > c.parcelas) return null;
    const dia = Math.min(Math.max(Number(c.dia) || 1, 1), ultimo);
    return { id: mes + '_' + c.id, conta: c, mes, venc: mes + '-' + String(dia).padStart(2, '0'), parcela: c.parcelas ? n + '/' + c.parcelas : 'Fixa', pago: pagos.has(mes + '_' + c.id) };
  }).filter(Boolean).sort((a, b) => (a.venc < b.venc ? -1 : a.venc > b.venc ? 1 : a.conta.nome.localeCompare(b.conta.nome)));
}
const totalMes = (mes) => { const a = agendaDoMes(mes); return { total: r2(a.reduce((s, x) => s + x.conta.valor, 0)), pago: r2(a.filter((x) => x.pago).reduce((s, x) => s + x.conta.valor, 0)), pend: a.filter((x) => !x.pago).length, itens: a }; };
const diasAte = (d) => Math.round((new Date(d + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 864e5);
function situacao(x) {
  if (x.pago) return ['Pago', 'ok'];
  const d = diasAte(x.venc);
  if (d < 0) return ['Vencida há ' + -d + (d === -1 ? ' dia' : ' dias'), 'ruim'];
  if (d === 0) return ['Vence hoje', 'atencao'];
  if (d <= 5) return ['Vence em ' + d + (d === 1 ? ' dia' : ' dias'), 'atencao'];
  return ['A vencer', ''];
}

// ---------------------------------------------------------------- desenho
let C = null;
function renderTudo() {
  if (!S.dados) return;
  const sel = $('periodo'), op = opcoesPeriodo();
  if (!op.some(([v]) => v === S.periodo)) S.periodo = 'tudo';
  sel.innerHTML = op.map(([v, t]) => '<option value="' + esc(v) + '">' + esc(t) + '</option>').join('');
  sel.value = S.periodo;
  C = calcular();
  renderPainel(); renderContas(); renderGastos(); renderDre(); renderFluxo(); renderDividas(); renderLancamentos(); renderConfig(); renderProvisao(); renderReceber();
  desenharGraficos();
  renderEquipe(); travarCampos();
  contarZerar();
}
function desenharGraficos() {
  if (!C) return;
  const vis = (id) => !$(id).closest('.pagina').hidden;
  if (vis('g-mensal')) grafMensal($('g-mensal'), C.mensal);
  if (vis('g-fluxo')) grafFluxo($('g-fluxo'), C.mensal);
  if (vis('g-grupos')) barrasH($('g-grupos'), C.grupos, 'var(--c2)');
  if (vis('g-categorias')) barrasH($('g-categorias'), C.categorias.map((r) => Object.assign({}, r, { rotulo: rotCat(r.categoria, 'Despesa') })), 'var(--c2)');
}
let tRes; window.addEventListener('resize', () => { clearTimeout(tRes); tRes = setTimeout(desenharGraficos, 150); });

const perTxt = () => { const m = C.meses; return m.length ? (m.length === 1 ? F.mesLongo(m[0]) : F.mes(m[0]) + ' a ' + F.mes(m[m.length - 1])) : 'sem dados'; };
function kpi(rotulo, valor, nota, cls, destaque) {
  return '<div class="kpi' + (destaque ? ' destaque' : '') + '"><div class="rotulo">' + esc(rotulo) + '</div><div class="valor ' + (cls || '') + '">' + esc(valor) + '</div><div class="nota">' + esc(nota) + '</div></div>';
}
function renderPainel() {
  const R = C.resumo;
  $('painel-lead').innerHTML = C.meses.length
    ? 'De ' + esc(perTxt()) + ' entraram <b>' + esc(F.brl(R.receitas)) + '</b> e saíram <b>' + esc(F.brl(R.despesas)) + '</b>. ' + (R.resultado >= 0 ? 'Sobrou' : 'Faltou') + ' <b>' + esc(F.brl(Math.abs(R.resultado))) + '</b>' +
      (R.receitas ? ', ' + (R.resultado >= 0 ? 'ou ' : 'o equivalente a ') + '<b>' + esc(F.pct(Math.abs(R.taxa))) + '%</b> do que entrou' : '') + (R.meses > 1 ? ', e <b>' + R.negativos + '</b> de ' + R.meses + ' meses fecharam no vermelho.' : '.')
    : 'Ainda não há lançamentos neste período.';
  const prox = somaMes(hoje().slice(0, 7), 1), contasProx = totalMes(prox).total;
  const pctContas = R.receitaMedia ? Math.round((contasProx / R.receitaMedia) * 1000) / 10 : 0;
  const mesesDiv = R.receitaMedia ? Math.round((C.dividas.desconto / R.receitaMedia) * 10) / 10 : 0;
  $('kpis').innerHTML = [
    kpi('Resultado do período', F.sinal(R.resultado), 'Receitas menos despesas · ' + perTxt(), '', true),
    kpi('Taxa de poupança', F.pct(R.taxa) + '%', 'Quanto da renda sobrou', R.taxa >= 0 ? '' : 'neg'),
    kpi('Renda média por mês', F.brl(R.receitaMedia), 'Média de ' + R.meses + (R.meses === 1 ? ' mês' : ' meses'), 'pos'),
    kpi('Gasto médio por mês', F.brl(R.despesaMedia), 'Sem transferências entre suas contas'),
    kpi('Contas de ' + F.mesLongo(prox).split(' de ')[0], F.brl(contasProx), F.pct(pctContas) + '% da renda média, contas fixas e parcelas'),
    kpi('Renda de clientes e extras', F.pct(C.autonoma) + '%', 'Parte da renda que não vem do salário'),
    kpi('Dívidas com desconto', F.brl(C.dividas.desconto), 'Equivale a ' + F.pct(mesesDiv) + ' meses de renda média', 'atencao'),
    kpi('Guardado na reserva', F.brl(R.reserva), 'Fundo de reserva no período'),
    (() => { const ab = S.dados.receber.filter((x) => x.status === 'A receber'), atr = ab.filter((x) => x.vencimento < hoje());
      return kpi('A receber em aberto', F.brl(r2(ab.reduce((s, x) => s + Number(x.valor), 0))), atr.length ? atr.length + ' atrasado' + (atr.length > 1 ? 's' : '') + ': ' + F.brl(r2(atr.reduce((s, x) => s + Number(x.valor), 0))) : 'Nada atrasado', atr.length ? 'atencao' : 'pos'); })(),
  ].join('');
}

// ---------------------------------------------------------------- contas a pagar
function mesesAgenda() { const h = hoje().slice(0, 7); return [-1, 0, 1, 2, 3].map((k) => somaMes(h, k)); }
function botoesConta(conta) {
  const x = { conta };
  return '<div class="acoes-ic"><button type="button" class="ic-btn" data-conta-ed="' + esc(x.conta.id) + '" title="Editar" aria-label="Editar ' + esc(x.conta.nome) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>' +
      '<button type="button" class="ic-btn del" data-conta-del="' + esc(x.conta.id) + '" title="Excluir" aria-label="Excluir ' + esc(x.conta.nome) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg></button></div>';
}
function renderContas() {
  const lista = mesesAgenda(), h = hoje().slice(0, 7);
  if (!lista.includes(S.mesContas)) {
    const comPend = lista.find((m) => m >= h && totalMes(m).pend > 0);
    S.mesContas = comPend || h;
  }
  $('mes-contas').innerHTML = lista.map((m) => '<option value="' + m + '">' + esc(F.mesLongo(m)) + '</option>').join('');
  $('mes-contas').value = S.mesContas;
  const T = totalMes(S.mesContas);
  const prox = T.itens.find((x) => !x.pago);
  $('contas-resumo').innerHTML =
    '<div><div class="rotulo">Total do mês</div><div class="valor">' + esc(F.brl(T.total)) + '</div></div>' +
    '<div><div class="rotulo">Já pago</div><div class="valor pos">' + esc(F.brl(T.pago)) + '</div></div>' +
    '<div><div class="rotulo">Falta pagar</div><div class="valor atencao">' + esc(F.brl(r2(T.total - T.pago))) + '</div></div>' +
    '<div><div class="rotulo">Próximo vencimento</div><div class="valor">' + (prox ? esc(prox.conta.nome + ' · ' + F.dm(prox.venc)) : 'Tudo pago') + '</div></div>';
  $('t-contas').tBodies[0].innerHTML = T.itens.length ? T.itens.map((x) => {
    const [s, cls] = situacao(x);
    return '<tr class="' + (x.pago ? 'pago' : '') + '"><td><input type="checkbox" class="check" data-pagar="' + esc(x.conta.id) + '"' + (x.pago ? ' checked' : '') + ' aria-label="Marcar ' + esc(x.conta.nome) + ' como paga"></td>' +
      '<td>' + esc(F.dm(x.venc)) + '</td><td class="nome">' + esc(x.conta.nome) + '<span class="so-edicao acoes-movel">' + botoesConta(x.conta) + '</span></td><td>' + esc(x.parcela) + '</td>' +
      '<td class="r">' + (x.conta.valor ? esc(F.brl(x.conta.valor)) : 'a definir') + '</td><td><span class="chip ' + cls + '">' + esc(s) + '</span></td>' +
      '<td class="so-edicao acoes-col">' + botoesConta(x.conta) + '</td></tr>';
  }).join('') : '<tr><td colspan="7" class="vazio">Nenhuma conta neste mês.</td></tr>';

  // cadastro
  const cs = S.dados.contas.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  $('conta-sel').innerHTML = '<option value="">Nova conta</option>' + cs.map((c) => '<option value="' + esc(c.id) + '">' + esc(c.nome + ' · dia ' + c.dia + (c.ativa === 'Não' ? ' (inativa)' : '')) + '</option>').join('');
  if (!cs.some((c) => c.id === S.contaSel)) S.contaSel = '';
  $('conta-sel').value = S.contaSel;
  $('conta-categoria').innerHTML = '<option value=""></option>' + CATEGORIAS.despesa.map((c) => opcCat(c, 'Despesa')).join('') + nomesCats('Reserva').map((c) => opcCat(c, 'Reserva')).join('');
  preencherConta();
}
function preencherConta() {
  const c = S.dados.contas.find((x) => x.id === S.contaSel);
  $('conta-nome').value = c ? c.nome : '';
  $('conta-valor').value = c ? F.num2(c.valor) : '';
  $('conta-dia').value = c ? c.dia : '';
  $('conta-parcelas').value = c ? c.parcelas : 0;
  $('conta-inicio').value = c ? c.inicio : hoje().slice(0, 7);
  $('conta-categoria').value = c ? c.categoria : '';
  $('conta-excluir').hidden = !c;
  $('conta-cancelar').hidden = !c;
  $('conta-titulo').textContent = c ? 'Editar conta: ' + c.nome : 'Cadastrar ou editar uma conta';
  $('conta-salvar').textContent = c ? 'Salvar alterações' : 'Salvar conta';
}
function editarConta(id) {
  S.contaSel = id; $('conta-sel').value = id; preencherConta();
  $('form-conta').scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => $('conta-nome').focus({ preventScroll: true }), 350);
}
function excluirConta(id) {
  const c = S.dados.contas.find((x) => x.id === id); if (!c) return;
  const parc = Number(c.parcelas) > 0 ? ' (todas as ' + c.parcelas + ' parcelas)' : '';
  if (!confirm('Excluir a conta "' + c.nome + '"' + parc + '?\n\nEla sai de todos os meses de Contas a pagar. Os pagamentos que já foram marcados continuam guardados na planilha.')) return;
  acao('contaExcluir', { id: c.id }, 'Conta excluída.').then(() => { if (S.contaSel === c.id) { S.contaSel = ''; preencherConta(); } }).catch(() => {});
}
$('t-contas').addEventListener('click', (e) => {
  const ed = e.target.closest('[data-conta-ed]'), del = e.target.closest('[data-conta-del]');
  if (ed) editarConta(ed.dataset.contaEd); else if (del) excluirConta(del.dataset.contaDel);
});
$('conta-cancelar').addEventListener('click', () => { S.contaSel = ''; $('conta-sel').value = ''; preencherConta(); });
$('mes-contas').addEventListener('change', (e) => { S.mesContas = e.target.value; renderContas(); });
$('conta-sel').addEventListener('change', (e) => { S.contaSel = e.target.value; preencherConta(); });
$('t-contas').addEventListener('change', (e) => {
  const cb = e.target.closest('[data-pagar]'); if (!cb) return;
  const c = S.dados.contas.find((x) => x.id === cb.dataset.pagar);
  acao('pagar', { mes: S.mesContas, conta: cb.dataset.pagar, pago: cb.checked, valor: c ? c.valor : 0 }).catch(() => { cb.checked = !cb.checked; });
});
$('form-conta').addEventListener('submit', (e) => {
  e.preventDefault();
  const valor = numBr($('conta-valor').value || '0');
  if (isNaN(valor)) return toast('Valor inválido.', true);
  acao('contaSalvar', { item: { id: S.contaSel, nome: $('conta-nome').value, valor, dia: $('conta-dia').value, parcelas: $('conta-parcelas').value, inicio: $('conta-inicio').value, categoria: $('conta-categoria').value } })
    .then(() => { if (!S.contaSel) preencherConta(); }).catch(() => {});
});
$('conta-excluir').addEventListener('click', () => excluirConta(S.contaSel));
// ---------------------------------------------------------------- contas a receber
const REC = { filtro: 'abertos', edit: '' };
function renderReceber() {
  const L = S.dados.receber, h = hoje();
  const meses = Array.from(new Set(L.map((x) => x.mes).filter(Boolean))).sort();
  const op = [['abertos', 'Em aberto (todos)'], ['atrasados', 'Atrasados'], ['todos', 'Tudo']].concat(meses.slice().reverse().map((m) => ['m' + m, F.mesLongo(m)]));
  if (!op.some(([v]) => v === REC.filtro)) REC.filtro = 'abertos';
  $('receber-filtro').innerHTML = op.map(([v, t]) => '<option value="' + esc(v) + '">' + esc(t) + '</option>').join('');
  $('receber-filtro').value = REC.filtro;
  const abertos = L.filter((x) => x.status === 'A receber'), atr = abertos.filter((x) => x.vencimento < h);
  const mesAtual = h.slice(0, 7), doMes = L.filter((x) => x.mes === mesAtual && x.status !== 'Cancelado');
  const soma = (a) => r2(a.reduce((s, x) => s + Number(x.valor), 0));
  $('receber-resumo').innerHTML =
    '<div><div class="rotulo">Em aberto</div><div class="valor">' + esc(F.brl(soma(abertos))) + '</div></div>' +
    '<div><div class="rotulo">Atrasados</div><div class="valor ' + (atr.length ? 'neg' : 'pos') + '">' + esc(F.brl(soma(atr))) + (atr.length ? ' · ' + atr.length : '') + '</div></div>' +
    '<div><div class="rotulo">Previsto em ' + esc(F.mesLongo(mesAtual).split(' de ')[0]) + '</div><div class="valor">' + esc(F.brl(soma(doMes))) + '</div></div>' +
    '<div><div class="rotulo">Recebido em ' + esc(F.mesLongo(mesAtual).split(' de ')[0]) + '</div><div class="valor pos">' + esc(F.brl(soma(doMes.filter((x) => x.status === 'Recebido')))) + '</div></div>';
  const f = REC.filtro;
  const lista = L.filter((x) => f === 'todos' || (f === 'abertos' ? x.status === 'A receber' : f === 'atrasados' ? x.status === 'A receber' && x.vencimento < h : x.mes === f.slice(1)))
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
  $('t-receber').tBodies[0].innerHTML = lista.length ? lista.map((x) => {
    const d = diasAte(x.vencimento);
    const [sit, cls] = x.status === 'Recebido' ? ['Recebido' + (x.recebidoEm ? ' em ' + F.dm(x.recebidoEm) : ''), 'ok'] : x.status === 'Cancelado' ? ['Cancelado', ''] :
      d < 0 ? ['Atrasado há ' + -d + (d === -1 ? ' dia' : ' dias'), 'ruim'] : d === 0 ? ['Vence hoje', 'atencao'] : d <= 5 ? ['Vence em ' + d + (d === 1 ? ' dia' : ' dias'), 'atencao'] : ['A vencer', ''];
    return '<tr data-receber="' + esc(x.id) + '" class="' + (x.status !== 'A receber' ? 'pago' : '') + '"><td>' + esc(F.data(x.vencimento)) + '</td><td class="nome">' + esc(x.cliente) + '</td><td>' + esc(x.descricao) + '</td><td class="r">' + esc(F.brl(x.valor)) +
      '</td><td><select data-receber-status="' + esc(x.id) + '" aria-label="Status">' + ['A receber', 'Recebido', 'Cancelado'].map((st) => '<option' + (st === x.status ? ' selected' : '') + '>' + st + '</option>').join('') + '</select></td><td><span class="chip ' + cls + '">' + esc(sit) + '</span></td></tr>';
  }).join('') : '<tr><td colspan="6" class="vazio">Nada aqui.</td></tr>';
  $('lista-clientes').innerHTML = Array.from(new Set(L.map((x) => x.cliente))).sort().map((c) => '<option value="' + esc(c) + '">').join('');
  { const atual = $('rec-cat').value; $('rec-cat').innerHTML = CATEGORIAS.receita.map((c) => opcCat(c, 'Receita')).join(''); $('rec-cat').value = atual && CATEGORIAS.receita.includes(atual) ? atual : (CATEGORIAS.receita.includes('Clientes e serviços') ? 'Clientes e serviços' : CATEGORIAS.receita[0] || ''); }
  if (!REC.edit && !$('rec-venc').value) $('rec-venc').value = h;
}
function editarReceber(id) {
  const x = S.dados.receber.find((r) => r.id === id);
  REC.edit = x ? id : '';
  $('rec-titulo').textContent = x ? 'Editar valor a receber' : 'Novo valor a receber';
  $('rec-salvar').textContent = x ? 'Salvar alterações' : 'Incluir';
  $('rec-cancelar').hidden = !x; $('rec-excluir').hidden = !x; $('rec-repetir-campo').hidden = !!x;
  $('rec-cliente').value = x ? x.cliente : ''; $('rec-desc').value = x ? x.descricao : '';
  $('rec-cat').value = x ? (x.categoria || 'Clientes e serviços') : 'Clientes e serviços';
  $('rec-valor').value = x ? F.num2(x.valor) : ''; $('rec-venc').value = x ? x.vencimento : hoje();
  $('rec-status').value = x ? x.status : 'A receber'; $('rec-repetir').value = 1;
  if (x) $('form-receber').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('receber-filtro').addEventListener('change', (e) => { REC.filtro = e.target.value; renderReceber(); });
$('t-receber').addEventListener('change', (e) => {
  const s = e.target.closest('[data-receber-status]'); if (!s) return;
  acao('receberStatus', { id: s.dataset.receberStatus, status: s.value }).catch(() => renderReceber());
});
$('t-receber').addEventListener('click', (e) => { if (e.target.closest('select')) return; const tr = e.target.closest('[data-receber]'); if (tr) editarReceber(tr.dataset.receber); });
$('rec-cancelar').addEventListener('click', () => editarReceber(''));
$('rec-excluir').addEventListener('click', () => { if (REC.edit && confirm('Excluir este valor a receber?')) acao('receberExcluir', { id: REC.edit }).then(() => editarReceber('')).catch(() => {}); });
$('form-receber').addEventListener('submit', (e) => {
  e.preventDefault();
  const valor = numBr($('rec-valor').value);
  if (isNaN(valor) || !valor) return toast('Valor inválido.', true);
  acao('receberSalvar', { item: { id: REC.edit, cliente: $('rec-cliente').value, descricao: $('rec-desc').value, categoria: $('rec-cat').value, valor, vencimento: $('rec-venc').value, status: $('rec-status').value }, repetir: $('rec-repetir').value })
    .then(() => editarReceber('')).catch(() => {});
});

// ---------------------------------------------------------------- gastos
function renderGastos() {
  const D = C.destaques;
  $('gastos-lead').innerHTML = C.meses.length
    ? 'No período (' + esc(perTxt()) + '), o mês mais caro foi <b>' + esc(D.mesCaro ? F.mesLongo(D.mesCaro) : '—') + '</b>, com <b>' + esc(F.brl(D.mesCaroValor)) + '</b> em despesas. Foram <b>' + D.apps + '</b> corridas de Uber e 99 (<b>' +
      esc(F.brl(D.appsTotal)) + '</b>, média de <b>' + esc(F.brl(D.appsMedia)) + '</b>) e <b>' + D.bares + '</b> compras em bares, cafés e lanches (<b>' + esc(F.brl(D.baresTotal)) + '</b>).'
    : 'Ainda não há lançamentos neste período.';
  const t = $('t-calor');
  t.tHead.innerHTML = '<tr><th class="fixa">Categoria</th>' + C.meses.map((m) => '<th class="r">' + esc(F.mes(m)) + '</th>').join('') + '<th class="r">Total</th></tr>';
  let max = 1; C.catMes.forEach((r) => C.meses.forEach((m) => { if (r[m] > max) max = r[m]; }));
  t.tBodies[0].innerHTML = C.catMes.length ? C.catMes.map((r) => '<tr><td class="fixa">' + esc(rotCat(r.categoria, 'Despesa')) + '</td>' + C.meses.map((m) => {
    const v = r[m]; const bg = v > 0 ? ' style="background:color-mix(in srgb, var(--c2) ' + Math.round(8 + (v / max) * 60) + '%, transparent)"' : '';
    return '<td class="h"' + bg + '>' + (v ? esc(F.num2(v)) : '–') + '</td>';
  }).join('') + '<td class="r">' + esc(F.brl(r.total)) + '</td></tr>').join('') : '<tr><td class="vazio" colspan="99">Sem despesas no período.</td></tr>';
  $('t-maiores').tBodies[0].innerHTML = C.maiores.length ? C.maiores.map((l) => '<tr><td>' + esc(F.data(l.data)) + '</td><td>' + esc(l.descricao) + '</td><td><span class="chip">' + esc(rotCat(l.categoria, 'Despesa')) + '</span></td><td class="r">' + esc(F.brl(-l.valor)) + '</td></tr>').join('')
    : '<tr><td class="vazio" colspan="4">Sem despesas no período.</td></tr>';
}

// ---------------------------------------------------------------- DRE
function renderDre() {
  const t = $('t-dre'), cols = C.meses.concat(['total']);
  t.tHead.innerHTML = '<tr><th class="fixa">Linha</th>' + C.meses.map((m) => '<th class="r">' + esc(F.mes(m)) + '</th>').join('') + '<th class="r">Total</th></tr>';
  t.tBodies[0].innerHTML = C.dre.filter((r) => r.nivel !== 'item' || cols.some((m) => r[m])).map((r) => '<tr class="' + r.nivel + '"><td class="fixa">' + esc(r.nivel === 'item' ? rotCat(r.linha) : r.linha) + '</td>' + cols.map((m) => {
    const v = r[m];
    if (r.nivel === 'pct') return '<td class="r">' + esc(F.pct(v)) + '%</td>';
    return '<td class="r' + (r.nivel === 'total' ? (v >= 0 ? ' pos' : ' neg') : '') + '">' + esc(F.brl(v)) + '</td>';
  }).join('') + '</tr>').join('');
}

// ---------------------------------------------------------------- fluxo
function renderFluxo() {
  $('t-fluxo').tBodies[0].innerHTML = C.mensal.length ? C.mensal.map((m) => '<tr><td>' + esc(F.mesLongo(m.mes)) + '</td><td class="r">' + esc(F.brl(m.receitas)) + '</td><td class="r">' + esc(F.brl(m.despesas)) +
    '</td><td class="r ' + (m.resultado >= 0 ? 'pos' : 'neg') + '">' + esc(F.brl(m.resultado)) + '</td><td class="r ' + (m.acumulado >= 0 ? 'pos' : 'neg') + '">' + esc(F.brl(m.acumulado)) + '</td><td class="r">' + esc(F.brl(m.reserva)) + '</td></tr>').join('')
    : '<tr><td class="vazio" colspan="6">Sem lançamentos no período.</td></tr>';
  const h = hoje().slice(0, 7);
  $('t-previsao').tBodies[0].innerHTML = [0, 1, 2, 3].map((k) => {
    const m = somaMes(h, k);
    const rec = r2(S.dados.receber.filter((r) => r.mes === m && r.status !== 'Cancelado').reduce((s, r) => s + Number(r.valor), 0));
    const ct = totalMes(m).total, sobra = r2(rec - ct);
    return '<tr><td>' + esc(F.mesLongo(m)) + '</td><td class="r">' + (rec ? esc(F.brl(rec)) : '<span class="muted">não informada</span>') + '</td><td class="r">' + esc(F.brl(ct)) +
      '</td><td class="r ' + (rec ? (sobra >= 0 ? 'pos' : 'neg') : '') + '">' + (rec ? esc(F.sinal(sobra)) : '—') + '</td></tr>';
  }).join('');
}

// ---------------------------------------------------------------- dívidas
function renderDividas() {
  const D = C.dividas;
  $('dividas-resumo').innerHTML =
    '<div><div class="rotulo">Valor original em aberto</div><div class="valor">' + esc(F.brl(D.original)) + '</div></div>' +
    '<div><div class="rotulo">Com os descontos</div><div class="valor atencao">' + esc(F.brl(D.desconto)) + '</div></div>' +
    '<div><div class="rotulo">Você economiza</div><div class="valor pos">' + esc(F.brl(D.economia)) + '</div></div>' +
    '<div><div class="rotulo">Em aberto · pagas</div><div class="valor">' + D.qtd + ' · ' + D.pagas + '</div></div>';
  const lista = S.dados.dividas.slice().sort((a, b) => b.valorDesconto - a.valorDesconto);
  $('t-dividas').tBodies[0].innerHTML = lista.length ? lista.map((d) => '<tr class="' + (d.status === 'PAGA' ? 'pago' : '') + '"><td class="nome">' + esc(d.credor) + '</td><td class="r">' + esc(F.brl(d.valorOriginal)) + '</td><td class="r">' + esc(F.brl(d.valorDesconto)) +
    '</td><td class="r pos">' + esc(F.pct(d.descontoPct)) + '%</td><td>' + esc(d.pagamento) + '</td><td><select data-divida="' + esc(d.id) + '" aria-label="Status de ' + esc(d.credor) + '">' +
    STATUS_DIVIDA.map((s) => '<option' + (s === d.status ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></td></tr>').join('') : '<tr><td class="vazio" colspan="6">Nenhuma dívida cadastrada.</td></tr>';
}
$('t-dividas').addEventListener('change', (e) => { const s = e.target.closest('[data-divida]'); if (s) acao('dividaStatus', { id: s.dataset.divida, status: s.value }).catch(() => {}); });

// ---------------------------------------------------------------- lançamentos
function categoriasDoTipo(tipo) {
  return tipo === 'Entrada' ? CATEGORIAS.receita.concat(nomesCats('Fora'), nomesCats('Reserva'), CATEGORIAS.despesa) : CATEGORIAS.despesa.concat(CATEGORIAS.outras);
}
function preencherCatsLanc(sel) {
  const tipo = $('lanc-tipo').value, cats = Array.from(new Set(categoriasDoTipo(tipo)));
  $('lanc-cat').innerHTML = '<option value=""></option>' + cats.map((c) => opcCat(c, tipo === 'Entrada' ? 'Receita' : 'Despesa')).join('');
  if (sel) $('lanc-cat').value = sel;
}
function renderLancamentos() {
  const cats = Array.from(new Set(S.dados.lancamentos.map((l) => l.categoria))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  $('filtro-cat').innerHTML = '<option value="">Todas as categorias</option><option value="__e">Só entradas</option><option value="__s">Só saídas</option>' + cats.map((c) => opcCat(c)).join('');
  $('filtro-cat').value = S.filtroCat;
  const per = new Set(C.meses), b = S.busca.toLowerCase();
  const lista = S.dados.lancamentos.filter((l) => per.has((l.data || '').slice(0, 7)))
    .filter((l) => !S.filtroCat || (S.filtroCat === '__e' ? l.valor > 0 : S.filtroCat === '__s' ? l.valor < 0 : l.categoria === S.filtroCat))
    .filter((l) => !b || (l.descricao || '').toLowerCase().includes(b))
    .sort((x, y) => (x.data === y.data ? 0 : x.data < y.data ? 1 : -1));
  $('lanc-contagem').textContent = lista.length + ' lançamentos';
  const mostrar = lista.slice(0, 500);
  $('t-lanc').tBodies[0].innerHTML = mostrar.length ? mostrar.map((l) => '<tr data-lanc="' + esc(l.id) + '"><td>' + esc(F.data(l.data)) + '</td><td>' + esc(l.descricao) + '</td><td><span class="chip">' + esc(rotCat(l.categoria, TIPO_DO_GRUPO[l.grupo])) +
    '</span></td><td class="r ' + (l.valor > 0 ? 'pos' : '') + '">' + esc(F.sinal(l.valor)) + '</td></tr>').join('') + (lista.length > 500 ? '<tr><td colspan="4" class="vazio">Mostrando 500 de ' + lista.length + '. Use a busca ou o período.</td></tr>' : '')
    : '<tr><td colspan="4" class="vazio">Nenhum lançamento.</td></tr>';
  if (!S.editLanc) { if (!$('lanc-data').value) $('lanc-data').value = hoje(); preencherCatsLanc($('lanc-cat').value); }
}
function editarLanc(id) {
  const l = S.dados.lancamentos.find((x) => x.id === id);
  S.editLanc = l ? id : '';
  $('lanc-titulo').textContent = l ? 'Editar lançamento' : 'Novo lançamento';
  $('lanc-salvar').textContent = l ? 'Salvar alterações' : 'Incluir';
  $('lanc-cancelar').hidden = !l; $('lanc-excluir').hidden = !l;
  $('lanc-data').value = l ? l.data : hoje();
  $('lanc-tipo').value = l ? (l.valor > 0 ? 'Entrada' : 'Saída') : 'Saída';
  preencherCatsLanc(l ? l.categoria : '');
  $('lanc-desc').value = l ? l.descricao : '';
  $('lanc-valor').value = l ? F.num2(Math.abs(l.valor)) : '';
  if (l) $('form-lanc').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('lanc-tipo').addEventListener('change', () => preencherCatsLanc($('lanc-cat').value));
$('t-lanc').addEventListener('click', (e) => { const tr = e.target.closest('[data-lanc]'); if (tr) editarLanc(tr.dataset.lanc); });
$('lanc-cancelar').addEventListener('click', () => editarLanc(''));
$('lanc-excluir').addEventListener('click', () => {
  if (!S.editLanc || !confirm('Excluir este lançamento?')) return;
  acao('lancExcluir', { id: S.editLanc }).then(() => editarLanc('')).catch(() => {});
});
$('form-lanc').addEventListener('submit', (e) => {
  e.preventDefault();
  const valor = numBr($('lanc-valor').value);
  if (isNaN(valor) || !valor) return toast('Valor inválido.', true);
  acao('lancSalvar', { item: { id: S.editLanc, data: $('lanc-data').value, tipo: $('lanc-tipo').value, descricao: $('lanc-desc').value, categoria: $('lanc-cat').value, valor } })
    .then(() => { const tipo = $('lanc-tipo').value, data = $('lanc-data').value; editarLanc(''); $('lanc-tipo').value = tipo; preencherCatsLanc(); $('lanc-data').value = data; }).catch(() => {});
});
$('filtro-cat').addEventListener('change', (e) => { S.filtroCat = e.target.value; renderLancamentos(); });
let tBusca; $('filtro-busca').addEventListener('input', (e) => { clearTimeout(tBusca); tBusca = setTimeout(() => { S.busca = e.target.value.trim(); renderLancamentos(); }, 200); });

// ---------------------------------------------------------------- configurações
function renderConfig() {
  const c = S.dados.config || {};
  if (document.activeElement && document.activeElement.closest('#form-config')) return;
  $('cfg-email').value = c.email_lembrete || '';
  $('cfg-dias').value = c.antecedencia_dias || 3;
  $('cfg-hora').value = c.hora_lembrete || 7;
  $('cfg-ativo').value = c.lembrete_ativo === 'Não' ? 'Não' : 'Sim';
  $('versao').textContent = 'Versão da planilha: ' + (S.dados.versao || '—');
}
$('form-config').addEventListener('submit', (e) => {
  e.preventDefault();
  acao('configSalvar', { item: { email_lembrete: $('cfg-email').value.trim(), antecedencia_dias: $('cfg-dias').value, hora_lembrete: $('cfg-hora').value, lembrete_ativo: $('cfg-ativo').value, endereco_site: location.origin + location.pathname } }).catch(() => {});
});
$('cfg-testar').addEventListener('click', () => acao('testarLembrete').catch(() => {}));
$('form-senha').addEventListener('submit', (e) => {
  e.preventDefault();
  acao('trocarSenha', { atual: $('senha-atual').value, nova: $('senha-nova').value }).then(() => { $('senha-atual').value = ''; $('senha-nova').value = ''; $('aviso-senha').hidden = true; }).catch(() => {});
});

// ---------------------------------------------------------------- equipe
const EQ = { editando: '' };
function renderEquipe() {
  const L = S.dados.equipe, tb = $('t-equipe').tBodies[0];
  $('form-equipe').hidden = !L; $('eq-titulo').hidden = !L;
  if (!L) { tb.innerHTML = '<tr><td colspan="5" class="vazio">Para usar a Equipe, atualize o código do Apps Script para a versão 1.4 (veja as instruções que o Claude mandou).</td></tr>'; return; }
  tb.innerHTML = L.map((u) => '<tr data-eq="' + esc(u.usuario) + '" class="' + (u.ativo === 'Não' ? 'pago' : '') + '"><td class="nome">' + esc(u.nome || u.usuario) + '</td><td>' + esc(u.usuario) + '</td><td><span class="chip' + (u.perfil === 'Administrador' ? ' ok' : '') + '">' + esc(NOME_PERFIL[u.perfil] || u.perfil) + '</span></td>' +
    '<td>' + (u.ativo === 'Não' ? '<span class="chip">Bloqueado</span>' : u.provisoria === 'Sim' ? '<span class="chip atencao">Senha provisória</span>' : '<span class="chip ok">Liberado</span>') + '</td><td>' + esc(u.ultimoAcesso ? F.data(u.ultimoAcesso.slice(0, 10)) + ' ' + u.ultimoAcesso.slice(11, 16) : 'nunca entrou') + '</td></tr>').join('');
}
function limparEquipe() {
  EQ.editando = '';
  $('form-equipe').reset(); $('eq-usuario').disabled = false;
  $('eq-titulo').textContent = 'Incluir pessoa'; $('eq-salvar').textContent = 'Incluir pessoa';
  ['eq-senha', 'eq-cancelar', 'eq-excluir'].forEach((id) => { $(id).hidden = true; });
}
function editarEquipe(usuario) {
  const u = (S.dados.equipe || []).find((x) => x.usuario === usuario); if (!u) return;
  EQ.editando = u.usuario;
  $('eq-nome').value = u.nome || ''; $('eq-usuario').value = u.usuario; $('eq-usuario').disabled = true;
  $('eq-perfil').value = u.perfil; $('eq-ativo').value = u.ativo === 'Não' ? 'Não' : 'Sim';
  $('eq-titulo').textContent = 'Editar ' + (u.nome || u.usuario); $('eq-salvar').textContent = 'Salvar';
  ['eq-senha', 'eq-cancelar', 'eq-excluir'].forEach((id) => { $(id).hidden = false; });
  $('form-equipe').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function mostrarSenhaGerada(r) {
  if (!r || !r.senhaGerada) return;
  $('eq-gerada-texto').textContent = 'Endereço: ' + location.origin + location.pathname + '\nUsuário: ' + r.usuarioGerado + '\nSenha provisória: ' + r.senhaGerada;
  $('eq-gerada').hidden = false;
  $('eq-gerada').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
$('t-equipe').addEventListener('click', (e) => { const tr = e.target.closest('[data-eq]'); if (tr) editarEquipe(tr.dataset.eq); });
$('eq-usuario').addEventListener('input', (e) => { const v = e.target.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]/g, ''); if (v !== e.target.value) e.target.value = v; });
$('form-equipe').addEventListener('submit', async (e) => {
  e.preventDefault();
  const item = { nome: $('eq-nome').value.trim(), usuario: $('eq-usuario').value.trim(), perfil: $('eq-perfil').value, ativo: $('eq-ativo').value, original: EQ.editando };
  if (!item.nome) return toast('Informe o nome da pessoa.', true);
  if (!EQ.editando && !/^[a-z0-9._-]{3,30}$/.test(item.usuario)) return toast('O usuário precisa ter de 3 a 30 letras minúsculas ou números, sem espaço.', true);
  try { const r = await acao('equipeSalvar', { item }); limparEquipe(); mostrarSenhaGerada(r); } catch (er) {}
});
$('eq-cancelar').addEventListener('click', limparEquipe);
$('eq-senha').addEventListener('click', async () => {
  const u = EQ.editando; if (!u) return;
  if (!confirm('Gerar uma nova senha provisória para "' + u + '"? A senha atual dessa pessoa deixa de funcionar e ela sai do app.')) return;
  try { const r = await acao('equipeSenha', { usuario: u }); limparEquipe(); mostrarSenhaGerada(r); } catch (er) {}
});
$('eq-excluir').addEventListener('click', async () => {
  const u = EQ.editando; if (!u) return;
  if (!confirm('Excluir o acesso de "' + u + '"? A pessoa não vai mais conseguir entrar. (Se for só por um tempo, prefira "Bloqueado".)')) return;
  try { await acao('equipeExcluir', { usuario: u }); limparEquipe(); } catch (er) {}
});
$('eq-copiar').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('eq-gerada-texto').textContent); toast('Copiado.'); } catch (er) { toast('Não deu para copiar. Selecione o texto e copie.', true); }
});
$('eq-fechar').addEventListener('click', () => { $('eq-gerada').hidden = true; $('eq-gerada-texto').textContent = ''; });

// ---------------------------------------------------------------- zerar dados
function contarZerar() {
  const d = S.dados; if (!d) return;
  const n = (x) => (x ? '(' + x + ')' : '(vazio)');
  $('zq-lancamentos').textContent = n(d.lancamentos.length);
  $('zq-contas').textContent = n(d.contas.length);
  $('zq-receber').textContent = n((d.receber || []).length);
  $('zq-provisionamentos').textContent = n((d.provisionamentos || []).length);
  $('zq-dividas').textContent = n((d.dividas || []).length);
}
function liberarZerar() {
  const marcados = document.querySelectorAll('#form-zerar input[name="zerar"]:checked').length;
  $('zerar-botao').disabled = !marcados || $('zerar-confirma').value.trim().toUpperCase() !== 'ZERAR';
}
$('form-zerar').addEventListener('input', liberarZerar);
$('form-zerar').addEventListener('change', liberarZerar);
$('form-zerar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const grupos = Array.from(document.querySelectorAll('#form-zerar input[name="zerar"]:checked')).map((x) => x.value);
  const nomes = Array.from(document.querySelectorAll('#form-zerar input[name="zerar"]:checked')).map((x) => x.closest('label').querySelector('b').textContent);
  if (!grupos.length) return;
  if (!confirm('Última confirmação: apagar ' + nomes.join(', ') + '?\n\nA planilha faz uma cópia de segurança antes.')) return;
  $('zerar-ok').hidden = true;
  try {
    const r = await acao('zerarDados', { grupos, confirmacao: $('zerar-confirma').value }, 'Dados zerados.');
    $('zerar-confirma').value = ''; liberarZerar();
    if (r && r.backup) {
      $('zerar-ok').innerHTML = 'Pronto. Cópia de segurança: <a href="' + esc(r.backup.url) + '" target="_blank" rel="noopener">' + esc(r.backup.nome) + '</a>' + (r.resumo ? '<br><small>' + r.resumo.map(esc).join(' · ') + '</small>' : '');
      $('zerar-ok').hidden = false;
    }
  } catch (er) {
    if (/desconhecida/i.test(String(er && er.message))) toast('Para zerar pelo site, atualize o Apps Script da planilha para a versão 1.8.', true);
  }
});

// ---------------------------------------------------------------- importar extrato
const IMP = { itens: [], formato: '' };
const todasCategorias = () => Array.from(new Set(CATEGORIAS.receita.concat(CATEGORIAS.despesa, CATEGORIAS.outras)));
$('btn-importar').addEventListener('click', () => $('arquivo-extrato').click());
$('arquivo-extrato').addEventListener('change', async (e) => {
  const arq = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!arq) return;
  if (arq.size > 5 * 1024 * 1024) return toast('Arquivo grande demais (máximo 5 MB).', true);
  try {
    const r = await window.Extrato.ler(arq);
    const aprendido = window.Extrato.aprender(S.dados.lancamentos);
    const chave = (d, v, t) => d + '|' + Number(v).toFixed(2) + '|' + String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const chaveFraca = (d, v) => d + '|' + Number(v).toFixed(2);
    const existentes = new Set(S.dados.lancamentos.map((l) => chave(l.data, l.valor, l.descricao)));
    const fracas = new Set(S.dados.lancamentos.map((l) => chaveFraca(l.data, l.valor)));
    IMP.formato = r.formato;
    IMP.itens = r.itens.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)).map((x, i) => {
      const dup = existentes.has(chave(x.data, x.valor, x.descricao)) || fracas.has(chaveFraca(x.data, x.valor));
      let cat = window.Extrato.sugerir(x.descricao, x.valor, aprendido);
      if (!todasCategorias().includes(cat)) cat = x.valor > 0 ? (CATEGORIAS.receita.includes('Outras entradas') ? 'Outras entradas' : CATEGORIAS.receita[0]) : (CATEGORIAS.despesa.includes('Outros') ? 'Outros' : CATEGORIAS.despesa[0]);
      return Object.assign(x, { n: i, categoria: cat, incluir: !dup, duplicado: dup });
    });
    $('importar-origem').value = (arq.name.match(/ita[uú]|nubank|nu ?pagamentos|inter|bradesco|santander|caixa|c6|banco do brasil|bb|picpay|mercado ?pago/i) || [''])[0].replace(/^./, (c) => c.toUpperCase());
    renderImportar();
    $('importar-revisao').hidden = false;
    $('importar-revisao').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (er) { toast(er.message, true); }
});
function renderImportar() {
  const sel = IMP.itens.filter((x) => x.incluir), dups = IMP.itens.filter((x) => x.duplicado).length;
  const ent = r2(sel.filter((x) => x.valor > 0).reduce((s, x) => s + x.valor, 0)), sai = r2(-sel.filter((x) => x.valor < 0).reduce((s, x) => s + x.valor, 0));
  const datas = IMP.itens.map((x) => x.data).sort();
  $('importar-resumo').innerHTML =
    '<div><div class="rotulo">Arquivo ' + esc(IMP.formato) + '</div><div class="valor">' + IMP.itens.length + ' lançamentos</div></div>' +
    '<div><div class="rotulo">Período</div><div class="valor">' + esc(F.data(datas[0]) + ' a ' + F.data(datas[datas.length - 1])) + '</div></div>' +
    '<div><div class="rotulo">Já cadastrados</div><div class="valor atencao">' + dups + '</div></div>' +
    '<div><div class="rotulo">Vão entrar · saindo</div><div class="valor"><span class="pos">' + esc(F.brl(ent)) + '</span> · ' + esc(F.brl(sai)) + '</div></div>';
  const todas = todasCategorias();
  $('t-importar').tBodies[0].innerHTML = IMP.itens.map((x) => '<tr class="' + (x.duplicado ? 'duplicado' : '') + '"><td><input type="checkbox" class="check" data-imp="' + x.n + '"' + (x.incluir ? ' checked' : '') + ' aria-label="Importar"></td>' +
    '<td>' + esc(F.data(x.data)) + '</td><td>' + esc(x.descricao) + '</td><td class="r ' + (x.valor > 0 ? 'pos' : '') + '">' + esc(F.sinal(x.valor)) + '</td>' +
    '<td><select data-imp-cat="' + x.n + '" aria-label="Categoria">' + todas.map((c) => opcCat(c, x.valor > 0 ? 'Receita' : 'Despesa', c === x.categoria)).join('') + '</select></td>' +
    '<td>' + (x.duplicado ? '<span class="chip atencao">Já cadastrado</span>' : '') + '</td></tr>').join('');
  $('importar-confirmar').textContent = 'Importar ' + sel.length + ' lançamento' + (sel.length === 1 ? '' : 's');
  $('importar-confirmar').disabled = !sel.length;
}
$('t-importar').addEventListener('change', (e) => {
  const cb = e.target.closest('[data-imp]'); if (cb) { IMP.itens[cb.dataset.imp].incluir = cb.checked; renderImportar(); return; }
  const sc = e.target.closest('[data-imp-cat]');
  if (sc) {
    const it = IMP.itens[sc.dataset.impCat], k = window.Extrato.chave(it.descricao, it.valor);
    it.categoria = sc.value; it.manual = true;
    // aplica a mesma categoria aos lançamentos parecidos do extrato que você ainda não mudou
    IMP.itens.forEach((x) => { if (!x.manual && window.Extrato.chave(x.descricao, x.valor) === k) x.categoria = sc.value; });
    renderImportar();
  }
});
$('importar-todos').addEventListener('click', () => { IMP.itens.forEach((x) => { x.incluir = true; }); renderImportar(); });
$('importar-nenhum').addEventListener('click', () => { IMP.itens.forEach((x) => { x.incluir = false; }); renderImportar(); });
$('importar-cancelar').addEventListener('click', () => { IMP.itens = []; $('importar-revisao').hidden = true; });
$('importar-confirmar').addEventListener('click', () => {
  const origem = $('importar-origem').value.trim() || 'Extrato';
  const itens = IMP.itens.filter((x) => x.incluir).map((x) => ({ data: x.data, tipo: x.valor > 0 ? 'Entrada' : 'Saída', descricao: x.descricao, categoria: x.categoria, valor: Math.abs(x.valor), origem }));
  if (!itens.length) return;
  acao('lancImportar', { itens }).then(() => { IMP.itens = []; $('importar-revisao').hidden = true; }).catch(() => {});
});

// ---------------------------------------------------------------- provisionamentos
const PROV = { ano: '', valores: {}, sujo: false };
// linhas do provisionamento: categorias ativas e, mesmo inativas, as que já têm valor no ano
const catsComValor = (tipo) => Array.from(new Set(Object.keys(PROV.valores).filter((k) => k.startsWith(tipo + '|')).map((k) => k.split('|')[1])));
const linhasProv = (tipo) => Array.from(new Set(nomesCats(tipo).filter((c) => !(tipo === 'Despesa' && c === 'Ajuste de saldo')).concat(catsComValor(tipo))));
const SECOES_PROV = [['Receita', 'Receitas', () => linhasProv('Receita')], ['Despesa', 'Despesas', () => linhasProv('Despesa')], ['Reserva', 'Guardar', () => linhasProv('Reserva')]];
const pk = (tipo, cat, mes) => tipo + '|' + cat + '|' + mes;
const mesesDoAno = (ano) => Array.from({ length: 12 }, (_, i) => ano + '-' + String(i + 1).padStart(2, '0'));
function carregarProv(ano) {
  PROV.ano = ano; PROV.valores = {}; PROV.sujo = false;
  (S.dados.provisionamentos || []).forEach((p) => { if (String(p.mes).startsWith(ano)) PROV.valores[pk(p.tipo, p.categoria, p.mes)] = Number(p.valor) || 0; });
}
function anosProv() { const y = new Date().getFullYear(); return [y, y + 1, y + 2].map(String); }
function renderProvisao() {
  const anos = anosProv();
  if (!PROV.ano) carregarProv(anos.includes('2027') ? '2027' : anos[1]);
  else if (!PROV.sujo) carregarProv(PROV.ano);
  $('prov-ano').innerHTML = anos.map((a) => '<option>' + a + '</option>').join('');
  $('prov-ano').value = PROV.ano;
  preencherEditor();
  desenharProv();
  renderCategorias();
}
function preencherEditor() {
  const meses = mesesDoAno(PROV.ano), nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  ['ed-de', 'ed-ate'].forEach((id, i) => {
    const v = $(id).value, sel = $(id);
    sel.innerHTML = meses.map((m, k) => '<option value="' + m + '">' + nomes[k] + '/' + PROV.ano.slice(2) + '</option>').join('');
    sel.value = v && v.slice(0, 4) === PROV.ano ? v : meses[i ? 11 : 0];
  });
  const tipo = $('ed-tipo').value, atual = $('ed-cat').value, cats = linhasProv(tipo);
  $('ed-cat').innerHTML = cats.map((c) => opcCat(c, tipo)).join('');
  if (cats.includes(atual)) $('ed-cat').value = atual;
}
function aplicarEditor(modo) {
  const tipo = $('ed-tipo').value, cat = $('ed-cat').value, de = $('ed-de').value, ate = $('ed-ate').value;
  if (!cat) return toast('Escolha a categoria.', true);
  if (de > ate) return toast('O mês inicial é depois do final.', true);
  const v = modo === 'zerar' ? 0 : numBr($('ed-valor').value);
  if (modo !== 'zerar' && (isNaN(v) || v <= 0)) return toast('Informe o valor por mês.', true);
  const meses = mesesDoAno(PROV.ano).filter((m) => m >= de && m <= ate);
  meses.forEach((m) => {
    const k = pk(tipo, cat, m);
    const novo = modo === 'somar' ? r2((PROV.valores[k] || 0) + v) : v;
    if (novo) PROV.valores[k] = novo; else delete PROV.valores[k];
  });
  PROV.sujo = true; desenharProv();
  toast((modo === 'zerar' ? 'Zerado' : modo === 'somar' ? 'Somado' : 'Aplicado') + ' em ' + meses.length + (meses.length === 1 ? ' mês' : ' meses') + ' de ' + cat + '. Clique em Salvar provisionamento para gravar.');
}
$('ed-tipo').addEventListener('change', () => { $('ed-cat').value = ''; preencherEditor(); });
$('ed-aplicar').addEventListener('click', () => aplicarEditor('aplicar'));
$('ed-somar').addEventListener('click', () => aplicarEditor('somar'));
$('ed-zerar').addEventListener('click', () => aplicarEditor('zerar'));
$('t-prov').addEventListener('click', (e) => {
  const b = e.target.closest('[data-linha]'); if (!b) return;
  const [tipo, cat] = b.dataset.linha.split('|');
  $('ed-tipo').value = tipo; preencherEditor(); $('ed-cat').value = cat;
  const vals = mesesDoAno(PROV.ano).map((m) => PROV.valores[pk(tipo, cat, m)] || 0).filter(Boolean);
  $('ed-valor').value = vals.length ? F.num2(vals[0]) : '';
  $('prov-editor').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('ed-valor').focus();
});

// ---------------------------------------------------------------- categorias
const CAT = { edit: '', filtro: '' };
const MC = { cat: null };
const temCatsNaPlanilha = () => !!(S.dados.categorias && S.dados.categorias.length);
const acharCat = (tipo, nome) => (S.dados.categorias || []).find((x) => x.tipo === tipo && x.nome === nome);
function precisaAtualizar() {
  if (temCatsNaPlanilha()) return false;
  toast('Para incluir, renomear ou excluir categorias, atualize o Apps Script da planilha para a versão 1.3 (rode "autorizar" e publique uma nova versão).', true);
  return true;
}
function abrirModalCat(tipo, nome) {
  if (precisaAtualizar()) return;
  const c = nome ? acharCat(tipo, nome) : null;
  if (nome && !c) return toast('Categoria não encontrada na planilha. Clique em Atualizar e tente de novo.', true);
  MC.cat = c;
  $('modal-cat-titulo').textContent = c ? 'Renomear categoria' : 'Nova categoria';
  $('mc-nome').value = c ? c.nome : '';
  $('mc-tipo').value = c ? c.tipo : (tipo || 'Despesa');
  $('mc-tipo-campo').hidden = !!c;
  $('mc-grupo').value = c && c.grupo ? c.grupo : 'Essenciais';
  $('mc-grupo-campo').hidden = $('mc-tipo').value !== 'Despesa';
  $('mc-excluir').hidden = !c;
  MC.semEmoji = !!(c && c.emoji === 'nenhum');
  $('mc-emoji').value = c ? (c.emoji === 'nenhum' ? '' : (c.emoji || emojiPadrao(c.nome, c.tipo))) : '';
  marcarEmoji();
  const n = c ? (usoCats()[c.tipo + '|' + c.nome] || 0) : 0;
  $('mc-aviso').textContent = c && n ? 'Usada em ' + n + ' lançamento(s). Ao renomear, eles mudam junto.' : '';
  $('mc-aviso').hidden = !(c && n);
  $('modal-cat').hidden = false;
  setTimeout(() => $('mc-nome').focus(), 30);
}
function marcarEmoji() {
  const v = $('mc-emoji').value.trim();
  $('mc-emoji-grade').querySelectorAll('button').forEach((b) => b.classList.toggle('ativa', b.textContent === v));
  $('mc-emoji-nenhum').classList.toggle('ativa', MC.semEmoji);
}
$('mc-emoji-grade').innerHTML = EMOJIS_SUGERIDOS.map((e) => '<button type="button" aria-label="Usar ' + e + '">' + e + '</button>').join('');
$('mc-emoji-grade').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $('mc-emoji').value = b.textContent; MC.semEmoji = false; marcarEmoji(); });
$('mc-emoji').addEventListener('input', () => { MC.semEmoji = false; marcarEmoji(); });
$('mc-emoji-nenhum').addEventListener('click', () => { $('mc-emoji').value = ''; MC.semEmoji = true; marcarEmoji(); });
// confere se a planilha guardou o emoji (versões do Apps Script antes da 1.6 não têm a coluna Emoji)
function conferirEmoji(tipo, nome, emoji) {
  const c = acharCat(tipo, nome);
  if (emoji && c && (c.emoji || '') !== emoji) toast('Categoria salva, mas o emoji não ficou guardado: atualize o Apps Script da planilha para a versão 1.6.', true);
}
const fecharModalCat = () => { $('modal-cat').hidden = true; MC.cat = null; };
async function excluirCatPorNome(tipo, nome) {
  if (precisaAtualizar()) return;
  const c = acharCat(tipo, nome);
  if (!c) return toast('Categoria não encontrada na planilha.', true);
  if (PROV.sujo) return toast('Salve o provisionamento antes de excluir uma categoria.', true);
  const usos = (usoCats()[c.tipo + '|' + c.nome] || 0) + S.dados.contas.filter((x) => x.categoria === c.nome).length +
    (S.dados.provisionamentos || []).filter((p) => p.tipo === c.tipo && p.categoria === c.nome).length;
  if (usos) {
    if (!confirm('"' + c.nome + '" está em ' + usos + ' registro(s) (lançamentos, contas ou provisionamento), por isso não dá para apagar sem perder o histórico.\n\nQuer DESATIVAR? Ela some das listas e da tabela (se não tiver valor no ano), mas o histórico continua.')) return;
    await acao('categoriaSalvar', { item: { id: c.id, nome: c.nome, tipo: c.tipo, grupo: c.grupo, ativa: 'Não' } }).catch(() => {});
    fecharModalCat(); return;
  }
  if (!confirm('Excluir a categoria "' + c.nome + '"?')) return;
  await acao('categoriaExcluir', { id: c.id }).catch(() => {});
  fecharModalCat();
}
$('mc-tipo').addEventListener('change', () => { $('mc-grupo-campo').hidden = $('mc-tipo').value !== 'Despesa'; });
$('mc-cancelar').addEventListener('click', fecharModalCat);
$('modal-cat').addEventListener('click', (e) => { if (e.target === $('modal-cat')) fecharModalCat(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('modal-cat').hidden) fecharModalCat(); });
$('mc-excluir').addEventListener('click', () => { if (MC.cat) excluirCatPorNome(MC.cat.tipo, MC.cat.nome); });
$('form-modal-cat').addEventListener('submit', (e) => {
  e.preventDefault();
  const nome = $('mc-nome').value.trim(), c = MC.cat;
  if (!nome) return toast('Informe o nome.', true);
  if (c && c.nome !== nome && PROV.sujo) return toast('Salve o provisionamento antes de renomear uma categoria.', true);
  const tipo = c ? c.tipo : $('mc-tipo').value;
  const emoji = MC.semEmoji ? 'nenhum' : $('mc-emoji').value.trim().replace(/\s/g, '');
  acao('categoriaSalvar', { item: { id: c ? c.id : '', nome, tipo, grupo: $('mc-grupo').value, ativa: 'Sim', emoji } })
    .then(() => { conferirEmoji(tipo, nome, emoji); fecharModalCat(); if ($('ed-tipo').value === tipo) { preencherEditor(); $('ed-cat').value = nome; } }).catch(() => {});
});
$('t-prov').addEventListener('click', (e) => {
  const ed = e.target.closest('[data-cat-edit]'), del = e.target.closest('[data-cat-del]'), nova = e.target.closest('[data-cat-nova]');
  if (ed) { const [t, n] = ed.dataset.catEdit.split('|'); abrirModalCat(t, n); }
  else if (del) { const [t, n] = del.dataset.catDel.split('|'); excluirCatPorNome(t, n); }
  else if (nova) abrirModalCat(nova.dataset.catNova, '');
});
$('ed-cat-nova').addEventListener('click', () => abrirModalCat($('ed-tipo').value, ''));
$('ed-cat-renomear').addEventListener('click', () => { if ($('ed-cat').value) abrirModalCat($('ed-tipo').value, $('ed-cat').value); });
$('ed-cat-excluir').addEventListener('click', () => { if ($('ed-cat').value) excluirCatPorNome($('ed-tipo').value, $('ed-cat').value); });
function usoCats() {
  const u = {}, gt = { Receita: 'Receita', Despesa: 'Despesa', Reserva: 'Reserva', 'Fora do resultado': 'Fora' };
  S.dados.lancamentos.forEach((l) => { const k = (gt[l.grupo] || '') + '|' + l.categoria; u[k] = (u[k] || 0) + 1; });
  return u;
}
function renderCategorias() {
  const u = usoCats(), lista = listaCats().filter((c) => !CAT.filtro || c.tipo === CAT.filtro);
  const semPlanilha = !(S.dados.categorias && S.dados.categorias.length);
  $('t-cats').tBodies[0].innerHTML = lista.map((c) => '<tr data-cat="' + esc(c.id) + '" class="' + (c.ativa === 'Não' ? 'pago' : '') + '"><td class="nome">' + esc(rotCat(c.nome, c.tipo)) + '</td><td>' + esc(TIPOS_CAT[c.tipo] || c.tipo) + '</td><td>' + esc(c.grupo || '—') +
    '</td><td>' + (c.ativa === 'Não' ? '<span class="chip">Não</span>' : '<span class="chip ok">Sim</span>') + '</td><td class="r">' + (u[c.tipo + '|' + c.nome] || 0) + '</td></tr>').join('') +
    (semPlanilha ? '<tr><td colspan="5" class="vazio">Atualize o código do Apps Script para a versão 1.3 para poder editar as categorias.</td></tr>' : '');
  $('cat-grupo-campo').hidden = $('cat-tipo').value !== 'Despesa';
}
function editarCat(id) {
  const c = (S.dados.categorias || []).find((x) => x.id === id);
  CAT.edit = c ? id : '';
  $('cat-titulo').textContent = c ? 'Editar categoria' : 'Nova categoria';
  $('cat-salvar').textContent = c ? 'Salvar alterações' : 'Incluir categoria';
  $('cat-cancelar').hidden = !c; $('cat-excluir').hidden = !c;
  $('cat-nome').value = c ? c.nome : '';
  $('cat-emoji').value = c ? (c.emoji === 'nenhum' ? '' : (c.emoji || emojiPadrao(c.nome, c.tipo))) : ''; $('cat-tipo').value = c ? c.tipo : 'Despesa'; $('cat-tipo').disabled = !!c;
  $('cat-grupo').value = c && c.grupo ? c.grupo : 'Essenciais'; $('cat-ativa').value = c ? (c.ativa === 'Não' ? 'Não' : 'Sim') : 'Sim';
  $('cat-grupo-campo').hidden = $('cat-tipo').value !== 'Despesa';
  if (c) $('form-cat').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
$('cat-filtro').addEventListener('change', (e) => { CAT.filtro = e.target.value; renderCategorias(); });
$('cat-tipo').addEventListener('change', () => { $('cat-grupo-campo').hidden = $('cat-tipo').value !== 'Despesa'; });
$('t-cats').addEventListener('click', (e) => { const tr = e.target.closest('[data-cat]'); if (tr) editarCat(tr.dataset.cat); });
$('cat-cancelar').addEventListener('click', () => editarCat(''));
$('cat-excluir').addEventListener('click', () => {
  const c = (S.dados.categorias || []).find((x) => x.id === CAT.edit); if (!c) return;
  if (confirm('Excluir a categoria "' + c.nome + '"? Só é possível se nenhum lançamento, conta ou provisionamento usar ela.')) acao('categoriaExcluir', { id: c.id }).then(() => editarCat('')).catch(() => {});
});
$('form-cat').addEventListener('submit', (e) => {
  e.preventDefault();
  const c = (S.dados.categorias || []).find((x) => x.id === CAT.edit), nome = $('cat-nome').value.trim();
  if (!nome) return toast('Informe o nome.', true);
  if (PROV.sujo && c && c.nome !== nome) return toast('Salve o provisionamento antes de renomear uma categoria.', true);
  if (c && c.nome !== nome && !confirm('Renomear "' + c.nome + '" para "' + nome + '"? Os lançamentos, contas e provisionamentos com esse nome mudam junto.')) return;
  const emoji = $('cat-emoji').value.trim().replace(/\s/g, '') || (c ? 'nenhum' : '');
  const tipo = $('cat-tipo').value;
  acao('categoriaSalvar', { item: { id: CAT.edit, nome, tipo, grupo: $('cat-grupo').value, ativa: $('cat-ativa').value, emoji } }).then(() => { conferirEmoji(tipo, nome, emoji); editarCat(''); }).catch(() => {});
});
function totaisProv() {
  const meses = mesesDoAno(PROV.ano), t = {};
  meses.forEach((m) => { t[m] = { Receita: 0, Despesa: 0, Reserva: 0 }; });
  Object.entries(PROV.valores).forEach(([k, v]) => { const [tipo, , mes] = k.split('|'); if (t[mes]) t[mes][tipo] += v; });
  return t;
}
function desenharProv() {
  const meses = mesesDoAno(PROV.ano), tb = $('t-prov');
  tb.tHead.innerHTML = '<tr><th class="fixa">Categoria</th>' + meses.map((m) => '<th class="r">' + ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m.slice(5)) - 1] + '</th>').join('') + '<th class="r">Total</th></tr>';
  let html = '';
  SECOES_PROV.forEach(([tipo, titulo, cats]) => {
    html += '<tr class="secao"><td class="fixa">' + titulo + '</td><td colspan="13"></td></tr>';
    cats().forEach((c) => {
      let tot = 0;
      const inativa = !nomesCats(tipo).includes(c);
      const ref = esc(tipo + '|' + c);
      html += '<tr class="' + (inativa ? 'inativa' : '') + '"><td class="fixa"><div class="nome-linha"><button type="button" class="linha-ed" data-linha="' + ref + '" title="Lançar valores nesta linha">' + esc(rotCat(c, tipo)) + (inativa ? ' (inativa)' : '') + '</button>' +
        '<button type="button" class="ic" data-cat-edit="' + ref + '" title="Renomear" aria-label="Renomear ' + esc(c) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>' +
        '<button type="button" class="ic del" data-cat-del="' + ref + '" title="Excluir" aria-label="Excluir ' + esc(c) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg></button></div></td>' + meses.map((m) => {
        const v = PROV.valores[pk(tipo, c, m)] || 0; tot += v;
        return '<td><input inputmode="decimal" data-prov="' + esc(pk(tipo, c, m)) + '" value="' + (v ? esc(F.num2(v)) : '') + '" aria-label="' + esc(c + ' em ' + m) + '"></td>';
      }).join('') + '<td class="r" data-prov-tot="' + esc(tipo + '|' + c) + '">' + esc(F.brl(tot)) + '</td></tr>';
    });
    html += '<tr class="incluir"><td class="fixa"><button type="button" data-cat-nova="' + tipo + '">+ Incluir ' + (tipo === 'Receita' ? 'receita' : tipo === 'Despesa' ? 'despesa' : 'em Guardar') + '</button></td><td colspan="13"></td></tr>';
  });
  tb.tBodies[0].innerHTML = html;
  desenharTotaisProv();
  travarCampos();
}
function desenharTotaisProv() {
  const meses = mesesDoAno(PROV.ano), t = totaisProv();
  let acc = 0;
  const linha = (rot, f, cls) => '<tr><td class="fixa">' + rot + '</td>' + meses.map((m) => { const v = f(m); return '<td class="r ' + (cls ? cls(v) : '') + '">' + esc(F.brl(v)) + '</td>'; }).join('');
  const soma = (k) => r2(meses.reduce((s, m) => s + t[m][k], 0));
  const saldoMes = (m) => r2(t[m].Receita - t[m].Despesa - t[m].Reserva);
  const acumulado = {}; meses.forEach((m) => { acc += saldoMes(m); acumulado[m] = r2(acc); });
  const sinal = (v) => (v >= 0 ? 'pos' : 'neg');
  $('t-prov').tFoot.innerHTML =
    linha('Total de receitas', (m) => t[m].Receita) + '<td class="r">' + esc(F.brl(soma('Receita'))) + '</td></tr>' +
    linha('Total de despesas', (m) => t[m].Despesa) + '<td class="r">' + esc(F.brl(soma('Despesa'))) + '</td></tr>' +
    linha('Guardar', (m) => t[m].Reserva) + '<td class="r">' + esc(F.brl(soma('Reserva'))) + '</td></tr>' +
    linha('Saldo do mês', saldoMes, sinal) + '<td class="r ' + sinal(r2(soma('Receita') - soma('Despesa') - soma('Reserva'))) + '">' + esc(F.brl(r2(soma('Receita') - soma('Despesa') - soma('Reserva')))) + '</td></tr>' +
    linha('Saldo acumulado', (m) => acumulado[m], sinal) + '<td></td></tr>';
  const rec = soma('Receita'), desp = soma('Despesa'), res = soma('Reserva'), saldo = r2(rec - desp - res);
  const negativos = meses.filter((m) => saldoMes(m) < 0 && (t[m].Receita || t[m].Despesa)).length;
  $('prov-kpis').innerHTML = [
    kpi('Receita prevista em ' + PROV.ano, F.brl(rec), 'Média de ' + F.brl(r2(rec / 12)) + ' por mês', 'pos'),
    kpi('Despesa prevista', F.brl(desp), 'Média de ' + F.brl(r2(desp / 12)) + ' por mês'),
    kpi('Guardar no ano', F.brl(res), rec ? F.pct(Math.round((res / rec) * 1000) / 10) + '% da receita' : '—'),
    kpi('Deve sobrar no ano', F.sinal(saldo), negativos ? negativos + (negativos === 1 ? ' mês fica' : ' meses ficam') + ' no vermelho' : 'Nenhum mês no vermelho', saldo >= 0 ? 'pos' : 'neg', true),
  ].join('');
  $('prov-pendente').hidden = !PROV.sujo;
  // previsto x realizado
  const L = S.dados.lancamentos;
  $('t-prov-real').tBodies[0].innerHTML = meses.map((m) => {
    const doMes = L.filter((l) => (l.data || '').startsWith(m));
    const rr = r2(doMes.filter((l) => l.grupo === 'Receita').reduce((s, l) => s + Number(l.valor), 0));
    const dr = r2(-doMes.filter((l) => l.grupo === 'Despesa').reduce((s, l) => s + Number(l.valor), 0));
    const tem = doMes.length > 0;
    const sp = saldoMes(m), sr = r2(rr - dr);
    return '<tr><td>' + esc(F.mesLongo(m)) + '</td><td class="r">' + esc(F.brl(t[m].Receita)) + '</td><td class="r">' + (tem ? esc(F.brl(rr)) : '—') + '</td><td class="r">' + esc(F.brl(t[m].Despesa)) +
      '</td><td class="r">' + (tem ? esc(F.brl(dr)) : '—') + '</td><td class="r ' + sinal(sp) + '">' + esc(F.sinal(sp)) + '</td><td class="r ' + (tem ? sinal(sr) : '') + '">' + (tem ? esc(F.sinal(sr)) : '—') + '</td></tr>';
  }).join('');
}
$('t-prov').addEventListener('input', (e) => {
  const inp = e.target.closest('[data-prov]'); if (!inp) return;
  const v = inp.value.trim() ? numBr(inp.value) : 0;
  inp.classList.add('alterado');
  if (isNaN(v)) return;
  if (v) PROV.valores[inp.dataset.prov] = Math.abs(v); else delete PROV.valores[inp.dataset.prov];
  PROV.sujo = true;
  const [tipo, cat] = inp.dataset.prov.split('|');
  const tot = mesesDoAno(PROV.ano).reduce((s, m) => s + (PROV.valores[pk(tipo, cat, m)] || 0), 0);
  const cel = document.querySelector('[data-prov-tot="' + CSS.escape(tipo + '|' + cat) + '"]'); if (cel) cel.textContent = F.brl(tot);
  desenharTotaisProv();
});
$('t-prov').addEventListener('change', (e) => { const inp = e.target.closest('[data-prov]'); if (inp) { const v = PROV.valores[inp.dataset.prov]; inp.value = v ? F.num2(v) : ''; } });
$('prov-ano').addEventListener('change', (e) => {
  if (PROV.sujo && !confirm('Há alterações não salvas em ' + PROV.ano + '. Trocar de ano e descartar?')) { e.target.value = PROV.ano; return; }
  carregarProv(e.target.value); desenharProv();
});
$('prov-media').addEventListener('click', () => {
  // média mensal por categoria nos últimos 6 meses que têm lançamentos
  const meses = mesesComDados().slice(-6);
  if (!meses.length) return toast('Ainda não há lançamentos para calcular a média.', true);
  const set = new Set(meses), soma = {};
  S.dados.lancamentos.forEach((l) => {
    if (!set.has((l.data || '').slice(0, 7))) return;
    const tipo = l.grupo === 'Receita' ? 'Receita' : l.grupo === 'Despesa' ? 'Despesa' : l.grupo === 'Reserva' ? 'Reserva' : '';
    if (!tipo || l.categoria === 'Ajuste de saldo') return;
    const k = tipo + '|' + l.categoria;
    soma[k] = (soma[k] || 0) + (tipo === 'Receita' ? Number(l.valor) : -Number(l.valor));
  });
  let n = 0;
  Object.entries(soma).forEach(([k, v]) => {
    const media = r2(v / meses.length); if (media <= 0) return;
    const [tipo, cat] = k.split('|');
    mesesDoAno(PROV.ano).forEach((m) => { const kk = pk(tipo, cat, m); if (!PROV.valores[kk]) { PROV.valores[kk] = media; n++; } });
  });
  PROV.sujo = true; desenharProv();
  toast(n + ' células preenchidas com a média de ' + meses.length + ' meses (' + F.mes(meses[0]) + ' a ' + F.mes(meses[meses.length - 1]) + '). Ajuste e salve.');
});
$('prov-contas').addEventListener('click', () => {
  let n = 0;
  const somaMes = {};
  mesesDoAno(PROV.ano).forEach((m) => agendaDoMes(m).forEach((x) => {
    const cat = x.conta.categoria || 'Outros', tipo = nomesCats('Reserva', true).includes(cat) ? 'Reserva' : 'Despesa';
    const k = pk(tipo, cat, m); somaMes[k] = (somaMes[k] || 0) + (Number(x.conta.valor) || 0);
  }));
  Object.entries(somaMes).forEach(([k, v]) => { if (v) { PROV.valores[k] = r2(v); n++; } });
  const recMes = {};
  mesesDoAno(PROV.ano).forEach((m) => S.dados.receber.filter((r) => r.mes === m && r.status !== 'Cancelado').forEach((r) => {
    const cat = nomesCats('Receita', true).includes(r.categoria) ? r.categoria : (CATEGORIAS.receita.includes('Outras entradas') ? 'Outras entradas' : CATEGORIAS.receita[0]), k = pk('Receita', cat, m);
    recMes[k] = r2((recMes[k] || 0) + Number(r.valor));
  }));
  Object.entries(recMes).forEach(([k, v]) => { PROV.valores[k] = v; n++; });
  PROV.sujo = true; desenharProv();
  toast(n ? n + ' células preenchidas com as contas a pagar e a receber cadastradas. Ajuste e salve.' : 'Nenhuma conta a pagar ou a receber cadastrada para ' + PROV.ano + '.', !n);
});
$('prov-limpar').addEventListener('click', () => {
  if (!confirm('Apagar todos os valores de ' + PROV.ano + ' da tela? Só vale depois de clicar em Salvar.')) return;
  PROV.valores = {}; PROV.sujo = true; desenharProv();
});
$('prov-salvar').addEventListener('click', () => {
  const itens = Object.entries(PROV.valores).filter(([, v]) => v).map(([k, v]) => { const [tipo, categoria, mes] = k.split('|'); return { tipo, categoria, mes, valor: v }; });
  acao('provSalvarAno', { ano: PROV.ano, itens }).then(() => { PROV.sujo = false; carregarProv(PROV.ano); desenharProv(); }).catch(() => {});
});
window.addEventListener('beforeunload', (e) => { if (PROV.sujo) { e.preventDefault(); e.returnValue = ''; } });

// ---------------------------------------------------------------- gráficos (SVG)
const svgNS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, parent) { const e = document.createElementNS(svgNS, tag); Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v)); if (parent) parent.appendChild(e); return e; }
function txt(parent, x, y, s, attrs) { const t = el('text', Object.assign({ x, y }, attrs || {}), parent); t.textContent = s; return t; }
function dica(box, ev, titulo, linhas) {
  let tip = box.querySelector('.tip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; box.appendChild(tip); }
  tip.replaceChildren();
  const b = document.createElement('b'); b.textContent = titulo; tip.appendChild(b);
  linhas.forEach((l) => { const d = document.createElement('div'); d.textContent = l; tip.appendChild(d); });
  tip.hidden = false;
  const r = box.getBoundingClientRect();
  const x = ev.clientX - r.left, y = ev.clientY - r.top;
  tip.style.left = Math.max(0, Math.min(x + 12, box.clientWidth - tip.offsetWidth)) + 'px';
  tip.style.top = Math.max(0, y - tip.offsetHeight - 10) + 'px';
}
const semDica = (box) => { const t = box.querySelector('.tip'); if (t) t.hidden = true; };
function escala(lo, hi, top, bot) {
  const passo = (() => { const span = hi - lo || 1, bruto = span / 4, p = Math.pow(10, Math.floor(Math.log10(bruto))); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= bruto); })();
  const a = Math.floor(lo / passo) * passo, b = Math.ceil(hi / passo) * passo;
  const f = (v) => bot - ((v - a) / (b - a || 1)) * (bot - top);
  const ticks = []; for (let v = a; v <= b + 1e-9; v += passo) ticks.push(Math.round(v * 100) / 100);
  return { f, ticks };
}
function eixoY(svg, sc, W) {
  const g = el('g', {}, svg);
  let ml = 0;
  const labels = sc.ticks.map((v) => { const t = txt(g, 0, sc.f(v) + 4, F.curto(v), { fill: 'var(--ink-muted)', 'text-anchor': 'end' }); return t; });
  labels.forEach((t) => { ml = Math.max(ml, t.getComputedTextLength()); });
  ml = Math.ceil(ml) + 10;
  labels.forEach((t) => t.setAttribute('x', ml - 8));
  sc.ticks.forEach((v) => el('line', { x1: ml, x2: W, y1: sc.f(v), y2: sc.f(v), stroke: 'var(--grid)' }, g));
  svg.insertBefore(g, svg.firstChild);
  return ml;
}
function grafMensal(box, rows) {
  box.querySelectorAll('svg,.vazio').forEach((n) => n.remove());
  if (!rows.length) { box.insertAdjacentHTML('afterbegin', '<p class="vazio muted">Sem lançamentos no período.</p>'); return; }
  const W = Math.max(box.clientWidth, 260), H = 280;
  const svg = el('svg', { width: W, height: H, role: 'img', 'aria-label': 'Barras de receitas e despesas por mês' });
  box.prepend(svg);
  const sc = escala(0, Math.max(1, ...rows.map((r) => Math.max(r.receitas, r.despesas))), 12, H - 52);
  const ml = eixoY(svg, sc, W);
  const bw = (W - ml) / rows.length, pad = Math.min(14, bw * 0.15), inner = bw - 2 * pad, b1 = inner / 2 - 2;
  const estreito = bw < 52;
  rows.forEach((r, i) => {
    const x0 = ml + i * bw + pad, g = el('g', {}, svg);
    [['receitas', 'var(--c1)', 0], ['despesas', 'var(--c2)', 1]].forEach(([k, cor, j]) => {
      const y = sc.f(Math.max(0, r[k]));
      el('rect', { x: x0 + j * (b1 + 4), y, width: Math.max(1, b1), height: Math.max(0, sc.f(0) - y), rx: 3, fill: cor }, g);
    });
    txt(g, x0 + inner / 2, H - 32, F.mes(r.mes), { 'text-anchor': 'middle', fill: 'var(--ink)', 'font-weight': 600, 'font-size': bw < 40 ? 10 : 12 });
    if (bw >= 40) txt(g, x0 + inner / 2, H - 14, (r.resultado >= 0 ? '+' : '') + F.curto(r.resultado).replace('R$ ', estreito ? '' : 'R$ '), { 'text-anchor': 'middle', fill: r.resultado >= 0 ? 'var(--brand)' : 'var(--danger)', 'font-size': estreito ? 10 : 12 });
    const hit = el('rect', { x: ml + i * bw, y: 0, width: bw, height: H, fill: 'transparent' }, g);
    hit.addEventListener('pointermove', (ev) => dica(box, ev, F.mesLongo(r.mes), ['Receitas: ' + F.brl(r.receitas), 'Despesas: ' + F.brl(r.despesas), 'Resultado: ' + F.sinal(r.resultado), 'Reserva: ' + F.brl(r.reserva)]));
    hit.addEventListener('pointerleave', () => semDica(box));
  });
}
function grafFluxo(box, rows) {
  box.querySelectorAll('svg,.vazio').forEach((n) => n.remove());
  if (!rows.length) { box.insertAdjacentHTML('afterbegin', '<p class="vazio muted">Sem lançamentos no período.</p>'); return; }
  const W = Math.max(box.clientWidth, 260), H = 280;
  const svg = el('svg', { width: W, height: H, role: 'img', 'aria-label': 'Resultado de cada mês e saldo acumulado' });
  box.prepend(svg);
  const vals = rows.flatMap((r) => [r.resultado, r.acumulado, 0]);
  const sc = escala(Math.min(...vals), Math.max(...vals), 16, H - 34);
  const ml = eixoY(svg, sc, W);
  el('line', { x1: ml, x2: W, y1: sc.f(0), y2: sc.f(0), stroke: 'var(--ink-muted)', 'stroke-opacity': 0.5 }, svg);
  const bw = (W - ml) / rows.length, larg = Math.min(48, bw * 0.55);
  const cx = (i) => ml + i * bw + bw / 2;
  rows.forEach((r, i) => {
    const y1 = sc.f(Math.max(0, r.resultado)), y2 = sc.f(Math.min(0, r.resultado));
    el('rect', { x: cx(i) - larg / 2, y: y1, width: larg, height: Math.max(1, y2 - y1), rx: 3, fill: r.resultado >= 0 ? 'var(--brand)' : 'var(--danger)', 'fill-opacity': 0.75 }, svg);
    txt(svg, cx(i), H - 12, F.mes(r.mes), { 'text-anchor': 'middle', fill: 'var(--ink-muted)' });
  });
  el('polyline', { points: rows.map((r, i) => cx(i) + ',' + sc.f(r.acumulado)).join(' '), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, svg);
  rows.forEach((r, i) => el('circle', { cx: cx(i), cy: sc.f(r.acumulado), r: 4, fill: 'var(--surface)', stroke: 'var(--ink)', 'stroke-width': 2 }, svg));
  const u = rows[rows.length - 1];
  txt(svg, cx(rows.length - 1), sc.f(u.acumulado) - 10, F.sinal(u.acumulado), { 'text-anchor': 'end', fill: 'var(--ink)', 'font-weight': 600 });
  rows.forEach((r, i) => {
    const hit = el('rect', { x: ml + i * bw, y: 0, width: bw, height: H, fill: 'transparent' }, svg);
    hit.addEventListener('pointermove', (ev) => dica(box, ev, F.mesLongo(r.mes), ['Entradas: ' + F.brl(r.receitas), 'Saídas: ' + F.brl(r.despesas), 'Resultado: ' + F.sinal(r.resultado), 'Acumulado: ' + F.sinal(r.acumulado)]));
    hit.addEventListener('pointerleave', () => semDica(box));
  });
}
function barrasH(box, rows, cor) {
  box.querySelectorAll('svg,.vazio').forEach((n) => n.remove());
  if (!rows.length) { box.insertAdjacentHTML('afterbegin', '<p class="vazio muted">Sem despesas no período.</p>'); return; }
  const W = Math.max(box.clientWidth, 220), rh = 42, max = Math.max(...rows.map((r) => r.total), 1);
  const svg = el('svg', { width: W, height: rows.length * rh, role: 'img', 'aria-label': 'Barras horizontais com o total de cada item' });
  box.prepend(svg);
  rows.forEach((r, i) => {
    const g = el('g', { transform: 'translate(0,' + i * rh + ')' }, svg);
    txt(g, 0, 14, r.rotulo || r.categoria, { fill: 'var(--ink)' });
    txt(g, W, 14, F.brl(r.total) + ' · ' + F.pct(r.part) + '%', { 'text-anchor': 'end', fill: 'var(--ink-muted)' });
    el('rect', { x: 0, y: 21, width: W, height: 10, rx: 5, fill: 'var(--grid)' }, g);
    const muted = /Ajuste|Outros|Outras|Não identificadas/.test(r.categoria);
    el('rect', { x: 0, y: 21, width: Math.max(3, (Math.max(0, r.total) / max) * W), height: 10, rx: 5, fill: muted ? 'var(--c6)' : cor }, g);
    const hit = el('rect', { x: 0, y: 0, width: W, height: rh, fill: 'transparent' }, g);
    hit.addEventListener('pointermove', (ev) => dica(box, ev, r.categoria, [F.brl(r.total), F.pct(r.part) + '% do total']));
    hit.addEventListener('pointerleave', () => semDica(box));
  });
}

// ---------------------------------------------------------------- início
(async () => {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  const g = lerGuardada();
  if (g && g.token) {
    S.token = g.token; S.nome = g.nome || ''; S.perfil = g.perfil || ''; aplicarPerfil();
    $('tela-login').hidden = true; $('tela-app').hidden = false; $('carregando').hidden = false;
    try { const r = await api('dados'); abrirApp(r); }
    catch (e) {
      if (!S.dados) { $('tela-app').hidden = true; $('tela-login').hidden = false; $('login-erro').textContent = e.message; $('login-erro').hidden = false; }
    }
    finally { $('carregando').hidden = true; }
  }
})();
