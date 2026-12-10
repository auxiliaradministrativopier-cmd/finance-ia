/**
 * Gestão Financeira — banco de dados na planilha do Google.
 *
 * Como instalar (uma vez só):
 *  1. Faça uma cópia da planilha modelo (ela já vem com este código) ou, numa planilha nova,
 *     abra Extensões → Apps Script, apague o que estiver lá, cole este arquivo inteiro e salve.
 *  2. Na planilha, use o menu "Gestão Financeira → 1. Configurar e criar meu login" (ou, no editor, rode a função
 *     "autorizar"). Autorize quando o Google pedir. Aparece o seu usuário e a senha provisória.
 *  3. Implantar → Nova implantação → tipo "App da Web".
 *       Executar como: Eu   |   Quem pode acessar: Qualquer pessoa
 *     Copie o link do App da Web (termina em /exec).
 *  4. Abra o site, clique em "Usar minha própria planilha", cole o link e entre.
 *
 * Para atualizar o código depois: cole a versão nova, salve, rode "autorizar" de novo e use
 *   Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar.
 *   Assim o link do App da Web continua o mesmo.
 */

const VERSAO = '2026-12-10 Gestão Financeira 1.8 — zerar dados pelo site';
const SITE = 'https://auxiliaradministrativopier-cmd.github.io/finance-ia/';
const TZ = 'America/Sao_Paulo';

const SEG = {
  iteracoes: 3000,              // rodadas do hash da senha
  senhaMin: 8,                  // tamanho mínimo das senhas novas
  sessaoInativa: 24 * 36e5,     // a sessão termina depois de 24 h sem uso…
  sessaoMax: 30 * 24 * 36e5,    // …e, de qualquer forma, 30 dias depois da entrada
  tentativas: 5,                // senhas erradas seguidas até bloquear o login…
  bloqueioMin: 15               // …por 15 minutos
};

// Abas da planilha: chave interna → [nome da aba, colunas [chave, título], colunas numéricas]
const ABAS = {
  lanc: { nome: 'Lancamentos', cols: [['id', 'ID'], ['data', 'Data'], ['tipo', 'Tipo'], ['descricao', 'Descrição'], ['categoria', 'Categoria'], ['grupo', 'Grupo'], ['valor', 'Valor'], ['origem', 'Origem'], ['criadoEm', 'Criado em']], num: ['valor'] },
  contas: { nome: 'Contas', cols: [['id', 'ID'], ['nome', 'Nome'], ['valor', 'Valor'], ['dia', 'Dia do vencimento'], ['categoria', 'Categoria'], ['inicio', 'Primeiro mês'], ['parcelas', 'Parcelas'], ['ativa', 'Ativa']], num: ['valor', 'dia', 'parcelas'] },
  pag: { nome: 'Pagamentos', cols: [['id', 'ID'], ['mes', 'Mês'], ['conta', 'Conta'], ['valor', 'Valor pago'], ['pagoEm', 'Pago em']], num: ['valor'] },
  div: { nome: 'Dividas', cols: [['id', 'ID'], ['credor', 'Credor'], ['cobranca', 'Empresa de cobrança'], ['situacao', 'Situação'], ['valorOriginal', 'Valor original'], ['valorDesconto', 'Valor com desconto'], ['descontoPct', 'Desconto (%)'], ['pagamento', 'Forma de pagamento'], ['status', 'Status']], num: ['valorOriginal', 'valorDesconto', 'descontoPct'] },
  rec: { nome: 'Receitas previstas', cols: [['id', 'ID'], ['mes', 'Mês'], ['descricao', 'Descrição'], ['valor', 'Valor']], num: ['valor'] },
  cat: { nome: 'Categorias', cols: [['id', 'ID'], ['nome', 'Nome'], ['tipo', 'Tipo'], ['grupo', 'Grupo'], ['ativa', 'Ativa'], ['ordem', 'Ordem'], ['emoji', 'Emoji']], num: ['ordem'] },
  receber: { nome: 'A receber', cols: [['id', 'ID'], ['vencimento', 'Vencimento'], ['mes', 'Mês'], ['cliente', 'Cliente / origem'], ['descricao', 'Descrição'], ['categoria', 'Categoria'], ['valor', 'Valor'], ['status', 'Status'], ['recebidoEm', 'Recebido em']], num: ['valor'] },
  prov: { nome: 'Provisionamentos', cols: [['id', 'ID'], ['mes', 'Mês'], ['tipo', 'Tipo'], ['categoria', 'Categoria'], ['valor', 'Valor']], num: ['valor'] },
  cfg: { nome: 'Config', cols: [['chave', 'Chave'], ['valor', 'Valor']], num: [] },
  usu: { nome: 'Usuarios', cols: [['usuario', 'Usuário'], ['nome', 'Nome'], ['senha', 'Senha'], ['ativo', 'Ativo'], ['provisoria', 'Senha provisória'], ['perfil', 'Perfil'], ['ultimoAcesso', 'Último acesso']], num: [] }
};

// Perfis da equipe: o administrador faz tudo; "Editar" lança e altera os dados, mas não mexe em equipe nem
// configurações; "Visualizar" só vê.
const PERFIS = ['Administrador', 'Editar', 'Visualizar'];
const SO_ADMIN = ['configSalvar', 'testarLembrete', 'equipeSalvar', 'equipeSenha', 'equipeExcluir', 'zerarDados'];
let EXTRA = {};   // campos a mais na resposta (ex.: senha provisória gerada para alguém da equipe)

const CONFIG_PADRAO = { email_lembrete: '', antecedencia_dias: '3', lembrete_ativo: 'Sim', hora_lembrete: '7', endereco_site: SITE };

// ---------------------------------------------------------------- entrada da API
function doGet() {
  return json({ ok: true, app: 'Gestão Financeira', versao: VERSAO });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
    if (!req || typeof req !== 'object' || typeof req.acao !== 'string' || !/^[A-Za-z]{1,40}$/.test(req.acao)) return json({ ok: false, erro: 'Pedido inválido.' });
  } catch (err) { return json({ ok: false, erro: 'Pedido inválido.' }); }

  const lock = LockService.getScriptLock();
  try {
    let conta = null, token = '';
    if (req.acao === 'entrar') {
      const usuario = texto(req.usuario, 60).toLowerCase();
      const bloq = bloqueado(usuario);
      if (bloq) return json({ ok: false, erro: 'Muitas senhas erradas. Tente de novo em ' + bloq + ' min.' });
      conta = autenticar(usuario, String(req.senha || ''));
      if (!conta) { Utilities.sleep(800); registrarFalha(usuario); return json({ ok: false, codigo: 'senha', erro: 'Usuário ou senha incorretos.' }); }
      limparFalhas(usuario);
      token = abrirSessao(conta);
      return json({ ok: true, token, nome: conta.nome, usuario: conta.usuario, perfil: conta.perfil, senhaProvisoria: conta.provisoria, dados: dados(conta) });
    }
    conta = contaDaSessao(req.token);
    if (!conta) return json({ ok: false, codigo: 'sessao', erro: 'Sua sessão terminou. Entre de novo.' });
    const base = { ok: true, nome: conta.nome, usuario: conta.usuario, perfil: conta.perfil };
    EXTRA = {};

    if (SO_ADMIN.indexOf(req.acao) >= 0 && conta.perfil !== 'Administrador') throw falha('Só o administrador pode fazer isso.');
    if (conta.perfil === 'Visualizar' && ['dados', 'sair', 'trocarSenha'].indexOf(req.acao) < 0) throw falha('Seu acesso é só para visualizar. Peça ao administrador para mudar.');

    switch (req.acao) {
      case 'dados': return json(Object.assign(base, { dados: dados(conta) }));
      case 'sair': encerrarSessao(req.token); return json({ ok: true });
      case 'trocarSenha': return json(Object.assign(base, { msg: trocarSenha(conta, req) }));
      case 'testarLembrete': return json(Object.assign(base, { msg: enviarLembretes(true) }));
    }

    lock.waitLock(20000);
    let msg = '';
    switch (req.acao) {
      case 'lancSalvar': msg = lancSalvar(req.item || {}); break;
      case 'receberSalvar': msg = receberSalvar(req.item || {}, req.repetir); break;
      case 'receberExcluir': msg = excluir('receber', req.id, 'Recebimento excluído.'); break;
      case 'receberStatus': msg = receberStatus(req); break;
      case 'categoriaSalvar': msg = categoriaSalvar(req.item || {}); break;
      case 'categoriaExcluir': msg = categoriaExcluir(req.id); break;
      case 'lancImportar': msg = lancImportar(req.itens); break;
      case 'provSalvarAno': msg = provSalvarAno(req); break;
      case 'lancExcluir': msg = excluir('lanc', req.id, 'Lançamento excluído.'); break;
      case 'contaSalvar': msg = contaSalvar(req.item || {}); break;
      case 'contaExcluir': msg = excluir('contas', req.id, 'Conta removida.'); break;
      case 'pagar': msg = pagar(req); break;
      case 'dividaStatus': msg = dividaStatus(req); break;
      case 'receitaSalvar': msg = receitaSalvar(req.item || {}); break;
      case 'receitaExcluir': msg = excluir('rec', req.id, 'Receita prevista excluída.'); break;
      case 'configSalvar': msg = configSalvar(req.item || {}); break;
      case 'equipeSalvar': msg = equipeSalvar(conta, req.item || {}); break;
      case 'equipeSenha': msg = equipeSenha(conta, req.usuario); break;
      case 'equipeExcluir': msg = equipeExcluir(conta, req.usuario); break;
      case 'zerarDados': msg = zerarPeloSite(req); break;
      default: return json({ ok: false, erro: 'Ação desconhecida.' });
    }
    SpreadsheetApp.flush();
    return json(Object.assign(base, EXTRA, { msg, dados: dados(conta) }));
  } catch (err) {
    return json({ ok: false, erro: err && err.publico ? err.message : 'Não foi possível concluir: ' + (err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function falha(m) { const e = new Error(m); e.publico = true; return e; }
function texto(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 200); }
function numero(v) { const n = typeof v === 'number' ? v : Number(String(v || '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? Math.round(n * 100) / 100 : 0; }
function novoId(p) { return p + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function agora() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function hojeIso() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function dataIso(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}
function mesIso(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM');
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})/); if (m) return m[1] + '-' + m[2];
  m = s.match(/^(\d{1,2})\/(\d{4})$/); if (m) return m[2] + '-' + ('0' + m[1]).slice(-2);
  return '';
}

// ---------------------------------------------------------------- planilha
function planilha() { return SpreadsheetApp.getActiveSpreadsheet(); }
function aba(chave) {
  const t = ABAS[chave], ss = planilha();
  let sh = ss.getSheetByName(t.nome);
  if (!sh) {
    sh = ss.insertSheet(t.nome);
    sh.getRange(1, 1, 1, t.cols.length).setValues([t.cols.map(c => c[1])]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  const head = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(h => String(h).trim());
  const faltam = t.cols.filter(c => head.indexOf(c[1]) < 0);
  if (faltam.length) {
    sh.getRange(1, head.length + 1, 1, faltam.length).setValues([faltam.map(c => c[1])]).setFontWeight('bold');
    faltam.forEach(c => head.push(c[1]));
  }
  const idx = {};
  t.cols.forEach(c => { idx[c[0]] = head.indexOf(c[1]); });
  return { sh, t, idx, largura: head.length };
}
function linhas(chave) {
  const A = aba(chave), n = A.sh.getLastRow();
  if (n < 2) return [];
  const vals = A.sh.getRange(2, 1, n - 1, A.largura).getValues();
  const out = [];
  vals.forEach((r, i) => {
    if (r.every(x => x === '' || x === null)) return;
    const o = { _row: i + 2 };
    A.t.cols.forEach(c => {
      let v = r[A.idx[c[0]]];
      if (A.t.num.indexOf(c[0]) >= 0) v = numero(v);
      else if (v instanceof Date) v = (c[0] === 'mes' || c[0] === 'inicio') ? mesIso(v) : dataIso(v);
      else if (c[0] === 'vencimento' || c[0] === 'recebidoEm' || c[0] === 'data') v = dataIso(v) || String(v == null ? '' : v).trim();
      else v = String(v == null ? '' : v).trim();
      o[c[0]] = v;
    });
    out.push(o);
  });
  return out;
}
function gravar(chave, obj, row) {
  const A = aba(chave);
  const linha = new Array(A.largura).fill('');
  if (row) {
    const atual = A.sh.getRange(row, 1, 1, A.largura).getValues()[0];
    atual.forEach((v, i) => { linha[i] = v; });
  }
  A.t.cols.forEach(c => { if (obj[c[0]] !== undefined) linha[A.idx[c[0]]] = obj[c[0]]; });
  const r = row || A.sh.getLastRow() + 1;
  const rng = A.sh.getRange(r, 1, 1, A.largura);
  // datas e meses ficam como texto, para não mudarem com o fuso
  ['data', 'mes', 'inicio', 'id', 'conta', 'vencimento', 'recebidoEm', 'ultimoAcesso', 'usuario'].forEach(k => { if (A.idx[k] >= 0) A.sh.getRange(r, A.idx[k] + 1).setNumberFormat('@'); });
  rng.setValues([linha]);
  return r;
}
function excluir(chave, id, msg) {
  const l = linhas(chave).find(x => x.id === String(id || ''));
  if (!l) throw falha('Registro não encontrado.');
  aba(chave).sh.deleteRow(l._row);
  return msg;
}

// ---------------------------------------------------------------- dados para o site
function dados(conta) {
  const cfg = lerConfig();
  const d = {
    lancamentos: linhas('lanc').map(semRow),
    contas: linhas('contas').map(semRow),
    pagamentos: linhas('pag').map(semRow),
    dividas: linhas('div').map(semRow),
    receitas: linhas('rec').map(semRow),
    provisionamentos: linhas('prov').map(semRow),
    receber: linhas('receber').map(semRow),
    categorias: categorias().map(semRow),
    config: { email_lembrete: cfg.email_lembrete, antecedencia_dias: cfg.antecedencia_dias, lembrete_ativo: cfg.lembrete_ativo, hora_lembrete: cfg.hora_lembrete },
    hoje: hojeIso(),
    versao: VERSAO
  };
  // só o administrador recebe a lista da equipe (nunca as senhas)
  if (conta && conta.perfil === 'Administrador') d.equipe = linhas('usu').map(u => ({ usuario: u.usuario.toLowerCase(), nome: u.nome, perfil: perfilDe(u), ativo: u.ativo === 'Não' ? 'Não' : 'Sim', provisoria: u.provisoria === 'Sim' ? 'Sim' : 'Não', ultimoAcesso: u.ultimoAcesso }));
  return d;
}
function semRow(o) { const c = Object.assign({}, o); delete c._row; return c; }

// ---------------------------------------------------------------- categorias
// Tipo: Receita, Despesa, Reserva (dinheiro guardado) ou Fora (transferências que não contam no resultado).
// Grupo (só despesas): usado nos gastos e na DRE.
const GRUPOS_DESPESA = ['Essenciais', 'Estilo de vida', 'Repasses a prestadores', 'Família e empréstimos', 'Juros e tarifas', 'Não identificadas'];
const CATEGORIAS_PADRAO = [
  ['Receita', 'Salário', '', '💼'], ['Receita', 'Clientes e serviços', '', '🤝'], ['Receita', 'Arca da Vila', '', '⭐'], ['Receita', 'Família (Katia)', '', '👨‍👩‍👧'], ['Receita', 'Outras entradas', '', '💰'],
  ['Despesa', 'Mercado', 'Essenciais', '🛒'], ['Despesa', 'Saúde', 'Essenciais', '🩺'], ['Despesa', 'Transporte', 'Essenciais', '🚌'], ['Despesa', 'Pets', 'Essenciais', '🐾'],
  ['Despesa', 'Compras e casa', 'Essenciais', '🏠'], ['Despesa', 'Patricia (mensal)', 'Essenciais', '🗓️'],
  ['Despesa', 'Bares, lanches e lazer', 'Estilo de vida', '🍔'], ['Despesa', 'Cuidados pessoais e academia', 'Estilo de vida', '💪'], ['Despesa', 'Assinaturas e ferramentas', 'Estilo de vida', '📱'],
  ['Despesa', 'Prestadores de serviço', 'Repasses a prestadores', '🛠️'], ['Despesa', 'Família (Katia)', 'Família e empréstimos', '👨‍👩‍👧'], ['Despesa', 'Empréstimos', 'Família e empréstimos', '🏦'],
  ['Despesa', 'Juros e tarifas', 'Juros e tarifas', '💸'], ['Despesa', 'Ajuste de saldo', 'Não identificadas', '⚖️'], ['Despesa', 'Outros', 'Não identificadas', '📦'],
  ['Reserva', 'Reserva / investimento', '', '🐷'], ['Fora', 'Transferência entre contas', '', '🔁'], ['Fora', 'Adiantamento devolvido', '', '↩️']
];
// emoji: até 16 caracteres sem espaço; "nenhum" quer dizer que a pessoa escolheu não usar emoji
function limparEmoji(v) { return texto(v, 16).replace(/\s/g, ''); }
function categorias() {
  let L = linhas('cat');
  if (!L.length) {
    const A = aba('cat');
    const matriz = CATEGORIAS_PADRAO.map((c, i) => { const l = new Array(A.largura).fill(''); const o = { id: 'K' + ('0' + (i + 1)).slice(-2), nome: c[1], tipo: c[0], grupo: c[2], ativa: 'Sim', ordem: i + 1, emoji: c[3] || '' };
      A.t.cols.forEach(k => { l[A.idx[k[0]]] = o[k[0]]; }); return l; });
    A.sh.getRange(2, 1, matriz.length, A.largura).setValues(matriz);
    L = linhas('cat');
  }
  return L.sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
}
function grupoDe(tipo, categoria, cats) {
  cats = cats || categorias();
  const doNome = cats.filter(c => c.nome === categoria);
  const pref = tipo === 'Entrada' ? ['Receita', 'Fora', 'Reserva', 'Despesa'] : ['Despesa', 'Fora', 'Reserva', 'Receita'];
  const c = pref.map(t => doNome.find(x => x.tipo === t)).find(Boolean);
  if (!c) return tipo === 'Entrada' ? 'Receita' : 'Despesa';
  return { Receita: 'Receita', Despesa: 'Despesa', Reserva: 'Reserva', Fora: 'Fora do resultado' }[c.tipo] || 'Despesa';
}
function categoriaSalvar(v) {
  const nome = texto(v.nome, 60);
  if (!nome) throw falha('Informe o nome da categoria.');
  if (/[|]/.test(nome)) throw falha('O nome não pode ter o caractere |.');
  const cats = categorias();
  const ativa = v.ativa === 'Não' ? 'Não' : 'Sim';
  if (v.id) {
    const c = cats.find(x => x.id === String(v.id));
    if (!c) throw falha('Categoria não encontrada.');
    const grupo = c.tipo === 'Despesa' ? (GRUPOS_DESPESA.indexOf(v.grupo) >= 0 ? v.grupo : c.grupo || 'Não identificadas') : '';
    if (nome !== c.nome && cats.some(x => x.id !== c.id && x.tipo === c.tipo && x.nome === nome)) throw falha('Já existe uma categoria de ' + c.tipo.toLowerCase() + ' com esse nome.');
    const mud = { nome, grupo, ativa };
    if (v.emoji !== undefined) mud.emoji = limparEmoji(v.emoji);
    gravar('cat', mud, c._row);
    let n = 0;
    if (nome !== c.nome) n = renomearCategoria(c, nome);
    return 'Categoria salva.' + (n ? ' O nome novo foi aplicado em ' + n + ' registro(s).' : '');
  }
  const tipo = ['Receita', 'Despesa', 'Reserva', 'Fora'].indexOf(v.tipo) >= 0 ? v.tipo : 'Despesa';
  if (cats.some(x => x.tipo === tipo && x.nome === nome)) throw falha('Essa categoria já existe.');
  const grupo = tipo === 'Despesa' ? (GRUPOS_DESPESA.indexOf(v.grupo) >= 0 ? v.grupo : 'Não identificadas') : '';
  gravar('cat', { id: novoId('K'), nome, tipo, grupo, ativa, ordem: cats.reduce((m, x) => Math.max(m, x.ordem || 0), 0) + 1, emoji: limparEmoji(v.emoji) });
  return 'Categoria incluída.';
}
// troca o nome antigo pelo novo em todas as abas, respeitando o tipo (a mesma palavra pode ser receita e despesa)
function renomearCategoria(c, novo) {
  let n = 0;
  const grupoLanc = { Receita: 'Receita', Despesa: 'Despesa', Reserva: 'Reserva', Fora: 'Fora do resultado' }[c.tipo];
  const trocar = (chave, col, filtro, extra) => {
    const A = aba(chave), rows = A.sh.getLastRow() - 1;
    if (rows < 1) return;
    const rng = A.sh.getRange(2, 1, rows, A.largura), vals = rng.getValues();
    let mudou = false;
    vals.forEach(r => {
      if (String(r[A.idx[col]]).trim() === c.nome && filtro(r, A)) { r[A.idx[col]] = novo; if (extra) extra(r, A); n++; mudou = true; }
    });
    if (mudou) rng.setValues(vals);
  };
  trocar('lanc', 'categoria', (r, A) => String(r[A.idx.grupo]).trim() === grupoLanc);
  if (c.tipo === 'Despesa' || c.tipo === 'Reserva') trocar('contas', 'categoria', () => true);
  if (c.tipo === 'Receita') trocar('receber', 'categoria', () => true);
  trocar('prov', 'categoria', (r, A) => String(r[A.idx.tipo]).trim() === c.tipo, (r, A) => { r[A.idx.id] = String(r[A.idx.mes]) + '_' + c.tipo + '_' + novo; });
  return n;
}
function categoriaExcluir(id) {
  const c = categorias().find(x => x.id === String(id || ''));
  if (!c) throw falha('Categoria não encontrada.');
  const grupoLanc = { Receita: 'Receita', Despesa: 'Despesa', Reserva: 'Reserva', Fora: 'Fora do resultado' }[c.tipo];
  const usos = linhas('lanc').filter(l => l.categoria === c.nome && l.grupo === grupoLanc).length +
    linhas('contas').filter(l => l.categoria === c.nome).length + linhas('prov').filter(l => l.categoria === c.nome && l.tipo === c.tipo).length;
  if (usos) throw falha('Essa categoria está em ' + usos + ' registro(s). Em vez de excluir, desative (Ativa: Não) ou renomeie.');
  aba('cat').sh.deleteRow(c._row);
  return 'Categoria excluída.';
}

function lancSalvar(v) {
  const data = dataIso(v.data);
  if (!data) throw falha('Informe a data.');
  const tipo = v.tipo === 'Entrada' ? 'Entrada' : 'Saída';
  const descricao = texto(v.descricao, 150);
  const categoria = texto(v.categoria, 60);
  const valor = Math.abs(numero(v.valor));
  if (!descricao) throw falha('Informe a descrição.');
  if (!categoria) throw falha('Escolha a categoria.');
  if (!valor) throw falha('Informe o valor.');
  const obj = { data, tipo, descricao, categoria, grupo: grupoDe(tipo, categoria), valor: tipo === 'Entrada' ? valor : -valor, origem: texto(v.origem, 60) || 'App' };
  if (v.id) {
    const l = linhas('lanc').find(x => x.id === String(v.id));
    if (!l) throw falha('Lançamento não encontrado.');
    gravar('lanc', obj, l._row);
    return 'Lançamento atualizado.';
  }
  obj.id = novoId('L'); obj.criadoEm = agora();
  gravar('lanc', obj);
  return 'Lançamento incluído.';
}

// importação de extrato: grava várias linhas de uma vez e pula as que já existem (mesma data, valor e descrição)
function lancImportar(itens) {
  if (!Array.isArray(itens) || !itens.length) throw falha('Nenhum lançamento para importar.');
  if (itens.length > 2000) throw falha('Importe no máximo 2.000 lançamentos por vez.');
  const chave = (d, v, t) => d + '|' + Number(v).toFixed(2) + '|' + String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const existe = new Set(linhas('lanc').map(l => chave(l.data, l.valor, l.descricao)));
  const cats = categorias();
  const novos = [];
  let pulados = 0;
  itens.forEach(v => {
    const data = dataIso(v.data);
    const tipo = v.tipo === 'Entrada' ? 'Entrada' : 'Saída';
    const descricao = texto(v.descricao, 150);
    const categoria = texto(v.categoria, 60) || (tipo === 'Entrada' ? 'Outras entradas' : 'Outros');
    const valorAbs = Math.abs(numero(v.valor));
    if (!data || !descricao || !valorAbs) { pulados++; return; }
    const valor = tipo === 'Entrada' ? valorAbs : -valorAbs;
    const k = chave(data, valor, descricao);
    if (existe.has(k)) { pulados++; return; }
    existe.add(k);
    novos.push({ id: novoId('L'), data, tipo, descricao, categoria, grupo: grupoDe(tipo, categoria, cats), valor, origem: texto(v.origem, 60) || 'Extrato', criadoEm: agora() });
  });
  if (novos.length) {
    const A = aba('lanc');
    const ini = A.sh.getLastRow() + 1;
    const matriz = novos.map(o => { const l = new Array(A.largura).fill(''); A.t.cols.forEach(c => { l[A.idx[c[0]]] = o[c[0]]; }); return l; });
    ['data', 'id'].forEach(k => A.sh.getRange(ini, A.idx[k] + 1, novos.length, 1).setNumberFormat('@'));
    A.sh.getRange(ini, 1, novos.length, A.largura).setValues(matriz);
  }
  return novos.length + ' lançamento(s) importado(s)' + (pulados ? ', ' + pulados + ' já existiam ou estavam incompletos e foram pulados.' : '.');
}

// provisionamentos: grava o ano inteiro de uma vez (troca as linhas daquele ano pelas enviadas)
function provSalvarAno(r) {
  const ano = String(r.ano || '');
  if (!/^20\d{2}$/.test(ano)) throw falha('Ano inválido.');
  const itens = Array.isArray(r.itens) ? r.itens : [];
  if (itens.length > 3000) throw falha('Provisionamento grande demais.');
  const A = aba('prov');
  const outros = linhas('prov').filter(l => String(l.mes).slice(0, 4) !== ano);
  const novos = [];
  itens.forEach(v => {
    const mes = mesIso(v.mes), categoria = texto(v.categoria, 60), valor = Math.abs(numero(v.valor));
    const tipo = ['Receita', 'Despesa', 'Reserva'].indexOf(v.tipo) >= 0 ? v.tipo : '';
    if (!mes || mes.slice(0, 4) !== ano || !categoria || !tipo || !valor) return;
    novos.push({ id: mes + '_' + tipo + '_' + categoria, mes, tipo, categoria, valor });
  });
  const todos = outros.concat(novos).sort((a, b) => (a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : 0));
  const n = A.sh.getLastRow();
  if (n > 1) A.sh.getRange(2, 1, n - 1, A.largura).clearContent();
  if (todos.length) {
    const matriz = todos.map(o => { const l = new Array(A.largura).fill(''); A.t.cols.forEach(c => { l[A.idx[c[0]]] = o[c[0]]; }); return l; });
    ['id', 'mes'].forEach(k => A.sh.getRange(2, A.idx[k] + 1, todos.length, 1).setNumberFormat('@'));
    A.sh.getRange(2, 1, todos.length, A.largura).setValues(matriz);
  }
  return 'Provisionamento de ' + ano + ' salvo (' + novos.length + ' valores).';
}

// ---------------------------------------------------------------- contas a receber
const STATUS_RECEBER = ['A receber', 'Recebido', 'Cancelado'];
function receberSalvar(v, repetir) {
  const venc = dataIso(v.vencimento);
  const cliente = texto(v.cliente, 80), descricao = texto(v.descricao, 120), categoria = texto(v.categoria, 60) || 'Clientes e serviços';
  const valor = Math.abs(numero(v.valor));
  if (!venc) throw falha('Informe a data de vencimento.');
  if (!cliente) throw falha('Informe o cliente ou a origem.');
  if (!valor) throw falha('Informe o valor.');
  const status = STATUS_RECEBER.indexOf(v.status) >= 0 ? v.status : 'A receber';
  const recebidoEm = status === 'Recebido' ? (dataIso(v.recebidoEm) || hojeIso()) : '';
  const base = { cliente, descricao, categoria, valor, status, recebidoEm };
  if (v.id) {
    const l = linhas('receber').find(x => x.id === String(v.id));
    if (!l) throw falha('Recebimento não encontrado.');
    gravar('receber', Object.assign({ vencimento: venc, mes: l.mes || venc.slice(0, 7) }, base), l._row);
    return 'Recebimento atualizado.';
  }
  const n = Math.min(24, Math.max(1, Math.round(numero(repetir) || 1)));
  const [y, m, d] = venc.split('-').map(Number);
  for (let i = 0; i < n; i++) {
    const ult = new Date(y, m + i, 0).getDate();
    const dt = new Date(y, m - 1 + i, Math.min(d, ult), 12);
    const vi = Utilities.formatDate(dt, TZ, 'yyyy-MM-dd');
    gravar('receber', Object.assign({ id: novoId('A'), vencimento: vi, mes: vi.slice(0, 7) }, base, i ? { status: 'A receber', recebidoEm: '' } : {}));
  }
  return n > 1 ? n + ' recebimentos incluídos (um por mês).' : 'Recebimento incluído.';
}
function receberStatus(r) {
  const l = linhas('receber').find(x => x.id === String(r.id || ''));
  if (!l) throw falha('Recebimento não encontrado.');
  const st = STATUS_RECEBER.indexOf(r.status) >= 0 ? r.status : '';
  if (!st) throw falha('Status inválido.');
  gravar('receber', { status: st, recebidoEm: st === 'Recebido' ? (l.recebidoEm || hojeIso()) : '' }, l._row);
  return st === 'Recebido' ? 'Marcado como recebido.' : 'Status atualizado.';
}

function contaSalvar(v) {
  const nome = texto(v.nome, 60);
  const dia = Math.round(numero(v.dia));
  const inicio = mesIso(v.inicio);
  if (!nome) throw falha('Informe o nome da conta.');
  if (!(dia >= 1 && dia <= 31)) throw falha('O dia do vencimento vai de 1 a 31.');
  if (!inicio) throw falha('Informe o primeiro mês.');
  const obj = { nome, valor: Math.max(0, numero(v.valor)), dia, categoria: texto(v.categoria, 60), inicio, parcelas: Math.max(0, Math.round(numero(v.parcelas))), ativa: v.ativa === 'Não' ? 'Não' : 'Sim' };
  if (v.id) {
    const l = linhas('contas').find(x => x.id === String(v.id));
    if (!l) throw falha('Conta não encontrada.');
    gravar('contas', obj, l._row);
    return 'Conta atualizada.';
  }
  obj.id = novoId('C');
  gravar('contas', obj);
  return 'Conta incluída.';
}

function pagar(r) {
  const mes = mesIso(r.mes), conta = texto(r.conta, 40);
  if (!mes || !conta) throw falha('Conta ou mês inválido.');
  if (!linhas('contas').some(c => c.id === conta)) throw falha('Conta não encontrada.');
  const id = mes + '_' + conta;
  const l = linhas('pag').find(x => x.id === id);
  if (r.pago) {
    if (l) return 'Já estava marcada como paga.';
    gravar('pag', { id, mes, conta, valor: numero(r.valor), pagoEm: agora() });
    return 'Conta marcada como paga.';
  }
  if (l) aba('pag').sh.deleteRow(l._row);
  return 'Pagamento desmarcado.';
}

function dividaStatus(r) {
  const l = linhas('div').find(x => x.id === String(r.id || ''));
  if (!l) throw falha('Dívida não encontrada.');
  const ok = ['AGUARDANDO', 'NEGOCIANDO', 'ACORDO FEITO', 'PAGA'];
  const st = String(r.status || '').toUpperCase();
  if (ok.indexOf(st) < 0) throw falha('Status inválido.');
  gravar('div', { status: st }, l._row);
  return 'Status da dívida atualizado.';
}

function receitaSalvar(v) {
  const mes = mesIso(v.mes), descricao = texto(v.descricao, 100), valor = numero(v.valor);
  if (!mes || !descricao || !valor) throw falha('Informe mês, descrição e valor.');
  const obj = { mes, descricao, valor };
  if (v.id) {
    const l = linhas('rec').find(x => x.id === String(v.id));
    if (!l) throw falha('Receita não encontrada.');
    gravar('rec', obj, l._row);
    return 'Receita prevista atualizada.';
  }
  obj.id = novoId('R');
  gravar('rec', obj);
  return 'Receita prevista incluída.';
}

// ---------------------------------------------------------------- configurações
function lerConfig() {
  const out = Object.assign({}, CONFIG_PADRAO);
  linhas('cfg').forEach(l => { if (l.chave) out[l.chave] = String(l.valor); });
  return out;
}
function gravarConfig(chave, valor) {
  const l = linhas('cfg').find(x => x.chave === chave);
  gravar('cfg', { chave, valor: String(valor) }, l ? l._row : undefined);
}
function configSalvar(v) {
  const email = texto(v.email_lembrete, 120);
  if (email && !/^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i.test(email)) throw falha('E-mail inválido.');
  const dias = Math.min(15, Math.max(0, Math.round(numero(v.antecedencia_dias))));
  const hora = Math.min(22, Math.max(5, Math.round(numero(v.hora_lembrete) || 7)));
  gravarConfig('email_lembrete', email);
  gravarConfig('antecedencia_dias', dias);
  gravarConfig('lembrete_ativo', v.lembrete_ativo === 'Não' ? 'Não' : 'Sim');
  const site = texto(v.endereco_site, 200);
  if (/^https:\/\/[^\s"<>]+$/.test(site)) gravarConfig('endereco_site', site);
  const horaAntes = lerConfig().hora_lembrete;
  gravarConfig('hora_lembrete', hora);
  if (String(horaAntes) !== String(hora)) instalarGatilho(hora);
  return 'Configurações salvas.';
}

// ---------------------------------------------------------------- contas do mês e lembretes
function contasDoMes(mes, contas, pagos) {
  const [y, m] = mes.split('-').map(Number);
  const ultimo = new Date(y, m, 0).getDate();
  const out = [];
  contas.forEach(c => {
    if (c.ativa === 'Não' || !c.inicio || mes < c.inicio) return;
    const [ay, am] = c.inicio.split('-').map(Number);
    const n = (y - ay) * 12 + (m - am) + 1;
    if (c.parcelas && n > c.parcelas) return;
    const dia = Math.min(Math.max(c.dia || 1, 1), ultimo);
    out.push({ id: mes + '_' + c.id, conta: c, mes, vencimento: mes + '-' + ('0' + dia).slice(-2), parcela: c.parcelas ? n + '/' + c.parcelas : 'Fixa', pago: pagos.has(mes + '_' + c.id) });
  });
  return out;
}

function lembreteDiario() { enviarLembretes(false); }

function enviarLembretes(forcar) {
  const cfg = lerConfig();
  const para = cfg.email_lembrete;
  if (!para) { if (forcar) throw falha('Cadastre o e-mail dos lembretes em Configurações.'); return 'Sem e-mail cadastrado.'; }
  if (!forcar && cfg.lembrete_ativo === 'Não') return 'Lembretes desligados.';
  const hoje = hojeIso();
  const antecedencia = Number(cfg.antecedencia_dias) || 0;
  const contas = linhas('contas'), pagos = new Set(linhas('pag').map(p => p.id));
  const d = new Date(hoje + 'T12:00:00');
  const mesAtual = Utilities.formatDate(d, TZ, 'yyyy-MM');
  const prox = new Date(d.getFullYear(), d.getMonth() + 1, 1, 12);
  const mesProx = Utilities.formatDate(prox, TZ, 'yyyy-MM');
  const ini = new Date(d.getFullYear(), d.getMonth() - 1, 1, 12);
  const mesAnt = Utilities.formatDate(ini, TZ, 'yyyy-MM');
  const diasAte = v => Math.round((new Date(v + 'T12:00:00') - d) / 864e5);
  const itens = [].concat(contasDoMes(mesAnt, contas, pagos), contasDoMes(mesAtual, contas, pagos), contasDoMes(mesProx, contas, pagos))
    .filter(x => !x.pago)
    .map(x => Object.assign(x, { dias: diasAte(x.vencimento) }))
    .filter(x => x.dias <= antecedencia)
    .sort((a, b) => a.dias - b.dias);
  const receber = linhas('receber').filter(x => x.status === 'A receber' && x.vencimento)
    .map(x => Object.assign({}, x, { dias: diasAte(x.vencimento) })).filter(x => x.dias <= antecedencia).sort((a, b) => a.dias - b.dias);
  if (!itens.length && !receber.length) {
    if (forcar) return 'Nenhuma conta a pagar ou a receber vencida ou vencendo nos próximos ' + antecedencia + ' dias. Nada foi enviado.';
    return 'Nada a avisar.';
  }
  const brl = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const dm = s => s.slice(8, 10) + '/' + s.slice(5, 7);
  const situacao = x => x.dias < 0 ? 'Vencida há ' + (-x.dias) + (x.dias === -1 ? ' dia' : ' dias') : x.dias === 0 ? 'Vence hoje' : 'Vence em ' + x.dias + (x.dias === 1 ? ' dia' : ' dias');
  const cor = x => x.dias < 0 ? '#b8322a' : x.dias === 0 ? '#8f5a00' : '#0c1f26';
  const total = itens.reduce((s, x) => s + (x.conta.valor || 0), 0);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const linhasHtml = itens.map(x => '<tr><td style="padding:8px;border-bottom:1px solid #d7e0dd">' + esc(x.conta.nome) + (x.parcela !== 'Fixa' ? ' <span style="color:#4c5f5d">(' + x.parcela + ')</span>' : '') +
    '</td><td style="padding:8px;border-bottom:1px solid #d7e0dd">' + dm(x.vencimento) + '</td><td style="padding:8px;border-bottom:1px solid #d7e0dd;text-align:right">' +
    (x.conta.valor ? brl(x.conta.valor) : 'a definir') + '</td><td style="padding:8px;border-bottom:1px solid #d7e0dd;color:' + cor(x) + ';font-weight:600">' + situacao(x) + '</td></tr>').join('');
  const site = /^https:\/\//.test(cfg.endereco_site || '') ? cfg.endereco_site : '';
  const sitRec = x => x.dias < 0 ? 'Atrasado há ' + (-x.dias) + (x.dias === -1 ? ' dia' : ' dias') : x.dias === 0 ? 'Vence hoje' : 'Vence em ' + x.dias + (x.dias === 1 ? ' dia' : ' dias');
  const totalRec = receber.reduce((s, x) => s + (x.valor || 0), 0);
  const blocoPagar = itens.length ? '<h2 style="color:#0a7350;margin:0 0 8px">Contas a pagar</h2><p style="margin:0 0 14px">Estas contas ainda não foram marcadas como pagas:</p>' +
    '<table style="border-collapse:collapse;width:100%;font-size:14px"><tr style="background:#f3f6f5"><th style="padding:8px;text-align:left">Conta</th><th style="padding:8px;text-align:left">Vence</th><th style="padding:8px;text-align:right">Valor</th><th style="padding:8px;text-align:left">Situação</th></tr>' +
    linhasHtml + '</table><p style="margin:14px 0 0;font-weight:600">Total a pagar: ' + brl(total) + '</p>' : '';
  const blocoReceber = receber.length ? '<h2 style="color:#1d6fa5;margin:22px 0 8px">A receber</h2><p style="margin:0 0 14px">Ainda não marcados como recebidos:</p>' +
    '<table style="border-collapse:collapse;width:100%;font-size:14px"><tr style="background:#f3f6f5"><th style="padding:8px;text-align:left">Cliente</th><th style="padding:8px;text-align:left">Vence</th><th style="padding:8px;text-align:right">Valor</th><th style="padding:8px;text-align:left">Situação</th></tr>' +
    receber.map(x => '<tr><td style="padding:8px;border-bottom:1px solid #d7e0dd">' + esc(x.cliente) + (x.descricao ? ' <span style="color:#4c5f5d">(' + esc(x.descricao) + ')</span>' : '') + '</td><td style="padding:8px;border-bottom:1px solid #d7e0dd">' + dm(x.vencimento) +
      '</td><td style="padding:8px;border-bottom:1px solid #d7e0dd;text-align:right">' + brl(x.valor) + '</td><td style="padding:8px;border-bottom:1px solid #d7e0dd;color:' + (x.dias < 0 ? '#b8322a' : '#0c1f26') + ';font-weight:600">' + sitRec(x) + '</td></tr>').join('') +
    '</table><p style="margin:14px 0 0;font-weight:600">Total a receber: ' + brl(totalRec) + '</p>' : '';
  const html = '<div style="font-family:Arial,sans-serif;color:#0c1f26;max-width:620px">' + blocoPagar + blocoReceber +
    '<p style="color:#4c5f5d;font-size:13px">Depois de pagar, marque a conta como paga na tela Contas a pagar' + (site ? ': <a href="' + esc(site) + '">' + esc(site) + '</a>' : '.') + '</p></div>';
  const corpo = (itens.length ? 'CONTAS A PAGAR\n' + itens.map(x => '- ' + x.conta.nome + ' · ' + dm(x.vencimento) + ' · ' + (x.conta.valor ? brl(x.conta.valor) : 'a definir') + ' · ' + situacao(x)).join('\n') + '\nTotal: ' + brl(total) + '\n\n' : '') +
    (receber.length ? 'A RECEBER\n' + receber.map(x => '- ' + x.cliente + ' · ' + dm(x.vencimento) + ' · ' + brl(x.valor) + ' · ' + sitRec(x)).join('\n') + '\nTotal: ' + brl(totalRec) : '');
  const vencidas = itens.filter(x => x.dias < 0).length;
  const assunto = (itens.length ? 'Contas a pagar' : 'Valores a receber') + (itens.length && receber.length ? ' e a receber' : '') + ' – ' + dm(hoje) + (vencidas ? ' (' + vencidas + ' vencida' + (vencidas > 1 ? 's' : '') + ')' : '');
  MailApp.sendEmail({ to: para, subject: assunto, body: corpo, htmlBody: html, name: 'Gestão Financeira' });
  return 'Lembrete enviado para ' + para + ' com ' + itens.length + ' conta(s) a pagar e ' + receber.length + ' a receber.';
}

function instalarGatilho(hora) {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'lembreteDiario') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('lembreteDiario').timeBased().everyDays(1).atHour(Number(hora) || 7).inTimezone(TZ).create();
}

// ---------------------------------------------------------------- instalação
function autorizar() {
  Object.keys(ABAS).forEach(k => aba(k));
  categorias();
  // planilhas que já tinham categorias: preenche o emoji das categorias padrão que ainda estão sem
  const padrao = {};
  CATEGORIAS_PADRAO.forEach(p => { padrao[p[0] + '|' + p[1]] = p[3]; });
  categorias().forEach(k => { if (!k.emoji && padrao[k.tipo + '|' + k.nome]) gravar('cat', { emoji: padrao[k.tipo + '|' + k.nome] }, k._row); });
  const cfg = lerConfig();
  Object.keys(CONFIG_PADRAO).forEach(k => { if (!linhas('cfg').some(l => l.chave === k)) gravarConfig(k, CONFIG_PADRAO[k]); });
  segredoSenhas();
  let msg = '';
  const U = linhas('usu');
  if (!U.length) {
    // o primeiro login é do dono da planilha: o usuário vem do e-mail dele (maria.silva@gmail.com → maria.silva)
    let email = '';
    try { email = Session.getEffectiveUser().getEmail() || ''; } catch (e) {}
    let usuario = email.split('@')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]/g, '').slice(0, 30);
    if (usuario.length < 3) usuario = 'admin';
    const nome = usuario === 'admin' ? 'Administrador' : usuario.split(/[._-]/)[0].replace(/^./, x => x.toUpperCase());
    const senha = senhaAleatoria();
    gravar('usu', { usuario: usuario, nome: nome, senha: senha, ativo: 'Sim', provisoria: 'Sim', perfil: 'Administrador' });
    if (email && !lerConfig().email_lembrete) gravarConfig('email_lembrete', email);
    msg = 'Login criado. Usuário: ' + usuario + '  |  Senha provisória: ' + senha + '  (troque em Configurações depois de entrar)';
  } else {
    let n = 0;
    // logins antigos, sem perfil, são do dono: viram Administrador
    U.forEach(u => { if (!u.perfil) gravar('usu', { perfil: 'Administrador' }, u._row); });
    U.forEach(u => { if (u.senha && !ehHash(u.senha)) { /* vira código na primeira entrada */ n++; } });
    msg = 'Logins já existem (' + U.length + '). ' + (n ? n + ' senha(s) em texto: viram código na próxima entrada.' : '');
  }
  instalarGatilho(cfg.hora_lembrete || 7);
  // a aba de usuários fica protegida: só o dono edita
  try { const p = aba('usu').sh.protect().setDescription('Logins do app'); p.removeEditors(p.getEditors()); } catch (e) {}
  Logger.log(msg);
  Logger.log('Lembrete diário instalado às ' + (cfg.hora_lembrete || 7) + 'h (horário de Brasília).');
  return msg;
}
function senhaAleatoria() {
  const c = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += c.charAt(Math.floor(Math.random() * c.length));
  return s;
}

// ---------------------------------------------------------------- senhas e sessões
function segredoSenhas() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('SEG_SEGREDO');
  if (!s) { s = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); props.setProperty('SEG_SEGREDO', s); }
  return s;
}
function ehHash(v) { return /^h1\$\d+\$[0-9a-f]{32}\$[A-Za-z0-9+/=]{40,}$/.test(String(v || '')); }
function calcularHash(senha, sal, n) {
  const chave = Utilities.newBlob(segredoSenhas() + ':' + sal).getBytes();
  let h = Utilities.computeHmacSha256Signature(Utilities.newBlob(sal + ':' + senha).getBytes(), chave);
  for (let i = 1; i < n; i++) h = Utilities.computeHmacSha256Signature(h, chave);
  return Utilities.base64Encode(h);
}
function hashSenha(senha) {
  const sal = Utilities.getUuid().replace(/-/g, '');
  return 'h1$' + SEG.iteracoes + '$' + sal + '$' + calcularHash(String(senha), sal, SEG.iteracoes);
}
function iguais(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
function conferirSenha(senha, guardada) {
  guardada = String(guardada || '').trim();
  if (!guardada) return false;
  if (!ehHash(guardada)) return iguais(senha, guardada);
  const p = guardada.split('$');
  return iguais(calcularHash(senha, p[2], Number(p[1]) || SEG.iteracoes), p[3]);
}
function autenticar(usuario, senha) {
  if (!usuario || !senha) return null;
  const us = linhas('usu').find(u => u.usuario.toLowerCase() === usuario);
  if (!us || us.ativo === 'Não' || !conferirSenha(senha.trim(), us.senha)) return null;
  gravar('usu', ehHash(us.senha) ? { ultimoAcesso: agora() } : { senha: hashSenha(senha.trim()), ultimoAcesso: agora() }, us._row);
  return { usuario: us.usuario.toLowerCase(), nome: us.nome || us.usuario, perfil: perfilDe(us), provisoria: us.provisoria === 'Sim' };
}
function trocarSenha(conta, r) {
  const nova = String(r.nova || '').trim();
  if (nova.length < SEG.senhaMin) throw falha('A senha nova precisa ter pelo menos ' + SEG.senhaMin + ' caracteres.');
  const us = linhas('usu').find(u => u.usuario.toLowerCase() === conta.usuario);
  if (!us || !conferirSenha(String(r.atual || '').trim(), us.senha)) throw falha('A senha atual não confere.');
  gravar('usu', { senha: hashSenha(nova), provisoria: 'Não' }, us._row);
  return 'Senha trocada.';
}
function chaveSessao(token) {
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token));
  return 'SESS_' + d.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('').slice(0, 40);
}
function abrirSessao(conta) {
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const t = Date.now();
  limparSessoesVencidas();
  PropertiesService.getScriptProperties().setProperty(chaveSessao(token), JSON.stringify({ u: conta.usuario, c: t, v: t }));
  return token;
}
function contaDaSessao(token) {
  if (!/^[0-9a-f]{64}$/.test(String(token || ''))) return null;
  const k = chaveSessao(token), props = PropertiesService.getScriptProperties();
  let s; try { s = JSON.parse(props.getProperty(k) || 'null'); } catch (e) { s = null; }
  if (!s) return null;
  const t = Date.now();
  if (t - s.v > SEG.sessaoInativa || t - s.c > SEG.sessaoMax) { props.deleteProperty(k); return null; }
  const us = linhas('usu').find(u => u.usuario.toLowerCase() === s.u);
  if (!us || us.ativo === 'Não') { props.deleteProperty(k); return null; }
  if (t - s.v > 5 * 60e3) { s.v = t; props.setProperty(k, JSON.stringify(s)); }
  return { usuario: s.u, nome: us.nome || us.usuario, perfil: perfilDe(us) };
}
function encerrarSessao(token) {
  if (/^[0-9a-f]{64}$/.test(String(token || ''))) PropertiesService.getScriptProperties().deleteProperty(chaveSessao(token));
}
function limparSessoesVencidas() {
  const props = PropertiesService.getScriptProperties(), all = props.getProperties(), t = Date.now();
  Object.keys(all).filter(k => k.indexOf('SESS_') === 0).forEach(k => {
    let s; try { s = JSON.parse(all[k]); } catch (e) { s = null; }
    if (!s || t - s.v > SEG.sessaoInativa || t - s.c > SEG.sessaoMax) props.deleteProperty(k);
  });
}
// bloqueio por senhas erradas (CacheService: some sozinho)
function bloqueado(u) {
  const v = CacheService.getScriptCache().get('BLOQ_' + u.slice(0, 40));
  if (!v) return 0;
  const falta = Math.ceil((Number(v) - Date.now()) / 60e3);
  return falta > 0 ? falta : 0;
}
function registrarFalha(u) {
  const c = CacheService.getScriptCache(), k = 'FAIL_' + u.slice(0, 40);
  const n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), SEG.bloqueioMin * 60);
  if (n >= SEG.tentativas) { c.put('BLOQ_' + u.slice(0, 40), String(Date.now() + SEG.bloqueioMin * 60e3), SEG.bloqueioMin * 60); c.remove(k); }
}
function limparFalhas(u) { CacheService.getScriptCache().remove('FAIL_' + u.slice(0, 40)); }

// ---------------------------------------------------------------- equipe (logins de outras pessoas)
function perfilDe(u) { return PERFIS.indexOf(u.perfil) >= 0 ? u.perfil : 'Administrador'; }
function adminsAtivos(U, exceto) { return U.filter(u => u.usuario.toLowerCase() !== exceto && u.ativo !== 'Não' && perfilDe(u) === 'Administrador').length; }
function encerrarSessoesDe(usuario) {
  const props = PropertiesService.getScriptProperties(), all = props.getProperties();
  Object.keys(all).filter(k => k.indexOf('SESS_') === 0).forEach(k => {
    let s; try { s = JSON.parse(all[k]); } catch (e) { s = null; }
    if (!s || s.u === usuario) props.deleteProperty(k);
  });
}
function equipeSalvar(conta, v) {
  const U = linhas('usu');
  const nome = texto(v.nome, 60);
  const perfil = PERFIS.indexOf(v.perfil) >= 0 ? v.perfil : '';
  const ativo = v.ativo === 'Não' ? 'Não' : 'Sim';
  if (!nome) throw falha('Informe o nome da pessoa.');
  if (!perfil) throw falha('Escolha o que a pessoa pode fazer.');
  const original = texto(v.original, 30).toLowerCase();
  if (original) {
    const us = U.find(u => u.usuario.toLowerCase() === original);
    if (!us) throw falha('Pessoa não encontrada.');
    if (original === conta.usuario && (perfil !== 'Administrador' || ativo === 'Não')) throw falha('Você não pode tirar o seu próprio acesso de administrador.');
    if (perfilDe(us) === 'Administrador' && (perfil !== 'Administrador' || ativo === 'Não') && !adminsAtivos(U, original)) throw falha('Precisa sobrar pelo menos um administrador ativo.');
    gravar('usu', { nome, perfil, ativo }, us._row);
    if (ativo === 'Não') encerrarSessoesDe(original);
    return 'Dados de ' + nome + ' salvos.';
  }
  const usuario = texto(v.usuario, 30).toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw falha('O usuário precisa ter de 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado (sem espaço e sem acento).');
  if (U.some(u => u.usuario.toLowerCase() === usuario)) throw falha('Já existe alguém com o usuário "' + usuario + '".');
  const senha = senhaAleatoria();
  gravar('usu', { usuario, nome, senha: hashSenha(senha), ativo, provisoria: 'Sim', perfil, ultimoAcesso: '' });
  EXTRA = { senhaGerada: senha, usuarioGerado: usuario };
  return nome + ' foi incluído(a) na equipe.';
}
function equipeSenha(conta, usuario) {
  usuario = texto(usuario, 30).toLowerCase();
  if (usuario === conta.usuario) throw falha('Para a sua própria senha, use "Trocar senha".');
  const us = linhas('usu').find(u => u.usuario.toLowerCase() === usuario);
  if (!us) throw falha('Pessoa não encontrada.');
  const senha = senhaAleatoria();
  gravar('usu', { senha: hashSenha(senha), provisoria: 'Sim' }, us._row);
  encerrarSessoesDe(usuario);
  limparFalhas(usuario);
  EXTRA = { senhaGerada: senha, usuarioGerado: usuario };
  return 'Nova senha provisória gerada para ' + (us.nome || usuario) + '.';
}
function equipeExcluir(conta, usuario) {
  usuario = texto(usuario, 30).toLowerCase();
  if (usuario === conta.usuario) throw falha('Você não pode excluir o seu próprio login.');
  const U = linhas('usu'), us = U.find(u => u.usuario.toLowerCase() === usuario);
  if (!us) throw falha('Pessoa não encontrada.');
  if (perfilDe(us) === 'Administrador' && us.ativo !== 'Não' && !adminsAtivos(U, usuario)) throw falha('Precisa sobrar pelo menos um administrador ativo.');
  aba('usu').sh.deleteRow(us._row);
  encerrarSessoesDe(usuario);
  return (us.nome || usuario) + ' foi removido(a) da equipe.';
}

// ---------------------------------------------------------------- menu na planilha (para quem copiou o modelo)
function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('Gestão Financeira')
      .addItem('1. Configurar e criar meu login', 'configurar')
      .addItem('2. Como publicar e abrir o app', 'comoPublicar')
      .addSeparator()
      .addItem('Zerar dados (começar do zero)', 'zerarDados')
      .addToUi();
  } catch (e) {}
}
function configurar() {
  const msg = autorizar();
  SpreadsheetApp.getUi().alert('Gestão Financeira', msg + '\n\nAnote o usuário e a senha. Agora vá em "Gestão Financeira → 2. Como publicar e abrir o app".', SpreadsheetApp.getUi().ButtonSet.OK);
}
function comoPublicar() {
  SpreadsheetApp.getUi().alert('Como publicar e abrir o app',
    '1. Menu Extensões → Apps Script.\n' +
    '2. No canto de cima, à direita: Implantar → Nova implantação.\n' +
    '3. Na engrenagem, escolha "App da Web".\n' +
    '4. Executar como: Eu. Quem pode acessar: Qualquer pessoa. Clique em Implantar e autorize.\n' +
    '5. Copie o "URL do app da Web" (termina em /exec).\n' +
    '6. Abra ' + SITE + ' , clique em "Usar minha própria planilha", cole o endereço e entre com o usuário e a senha.\n\n' +
    'Seus dados ficam só nesta planilha, no seu Google Drive.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}

// ---------------------------------------------------------------- zerar dados (começar do zero)
// Apaga os dados das abas escolhidas e mantém a estrutura: títulos das colunas, Categorias, Usuarios (login e equipe)
// e Config (lembretes). Antes, faz uma cópia de segurança da planilha inteira no Drive.
// Grupos que a pessoa pode escolher: o que aparece no site como uma opção pode apagar mais de uma aba.
const GRUPOS_ZERAR = {
  lancamentos: ['lanc'],
  contas: ['contas', 'pag'],
  receber: ['receber', 'rec'],
  dividas: ['div'],
  provisionamentos: ['prov']
};
function zerarAbas(grupos) {
  const chaves = [];
  grupos.forEach(g => (GRUPOS_ZERAR[g] || []).forEach(k => { if (chaves.indexOf(k) < 0) chaves.push(k); }));
  if (!chaves.length) throw falha('Escolha pelo menos uma parte para zerar.');
  const ss = planilha();
  const backup = ss.copy('Backup ' + ss.getName() + ' – ' + Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm'));
  const resumo = [];
  chaves.forEach(k => {
    const sh = ss.getSheetByName(ABAS[k].nome);
    if (!sh) return;
    const n = sh.getLastRow();
    if (n < 2) { resumo.push(ABAS[k].nome + ': já estava vazia'); return; }
    if (sh.getMaxRows() <= n) sh.insertRowsAfter(n, 1);   // a planilha não deixa apagar todas as linhas
    sh.deleteRows(2, n - 1);
    resumo.push(ABAS[k].nome + ': ' + (n - 1) + ' linha(s) apagada(s)');
  });
  SpreadsheetApp.flush();
  return { resumo, nome: backup.getName(), url: backup.getUrl() };
}
function zerarPeloSite(req) {
  if (String(req.confirmacao || '').trim().toUpperCase() !== 'ZERAR') throw falha('Para confirmar, digite ZERAR.');
  const grupos = (Array.isArray(req.grupos) ? req.grupos : []).filter(g => GRUPOS_ZERAR[g]);
  const r = zerarAbas(grupos);
  EXTRA = { backup: { nome: r.nome, url: r.url }, resumo: r.resumo };
  return 'Dados zerados. Cópia de segurança salva no seu Drive: ' + r.nome + '.';
}
// Pelo menu da planilha: zera tudo, menos Dívidas (essas, só pelo site, marcando a opção).
function zerarDados() {
  const ui = SpreadsheetApp.getUi();
  const grupos = ['lancamentos', 'contas', 'receber', 'provisionamentos'];
  const r = ui.prompt('Zerar dados',
    'Vou APAGAR: Lançamentos, Contas a pagar e pagamentos, A receber e Provisionamentos.\n' +
    'Continuam: Dívidas, Categorias, seu login e a Equipe e os lembretes.\n' +
    'Antes, faço uma cópia de segurança da planilha inteira no seu Drive.\n' +
    '(Para escolher o que apagar, use o site: Configurações → Zerar dados.)\n\n' +
    'Para confirmar, digite ZERAR e clique em OK.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || r.getResponseText().trim().toUpperCase() !== 'ZERAR') { ui.alert('Nada foi apagado.'); return; }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const z = zerarAbas(grupos);
    ui.alert('Pronto, dados zerados', z.resumo.join('\n') + '\n\nCópia de segurança: "' + z.nome + '" no seu Drive.\n' + z.url + '\n\nNo site, clique em Atualizar.', ui.ButtonSet.OK);
  } finally { lock.releaseLock(); }
}
