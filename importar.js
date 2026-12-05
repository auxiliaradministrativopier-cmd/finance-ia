// Gestão Financeira — leitura de extrato bancário (OFX, CSV e PDF) e sugestão de categoria.
// Tudo acontece no próprio aparelho: o arquivo do extrato não é enviado para lugar nenhum;
// só os lançamentos que você confirmar vão para a planilha.
'use strict';
(() => {
  // ------------------------------------------------------------ texto do arquivo
  async function lerTexto(arquivo) {
    const buf = await arquivo.arrayBuffer();
    let t = new TextDecoder('utf-8').decode(buf);
    // extratos de bancos brasileiros muitas vezes vêm em Windows-1252 (Latin-1)
    if (t.includes('�') || /CHARSET:\s*1252|ENCODING:\s*USASCII/i.test(t.slice(0, 400))) {
      try { t = new TextDecoder('windows-1252').decode(buf); } catch (e) {}
    }
    return t.replace(/^﻿/, '');
  }

  // ------------------------------------------------------------ números e datas
  function numero(s) {
    let t = String(s == null ? '' : s).trim().replace(/R\$|\s/g, '');
    let neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    if (/D$/i.test(t)) { neg = true; t = t.slice(0, -1); } else if (/C$/i.test(t)) t = t.slice(0, -1);
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (t.includes(',')) t = t.replace(',', '.');
    const n = Number(t);
    return isFinite(n) ? (neg ? -Math.abs(n) : n) : NaN;
  }
  function data(s) {
    const t = String(s || '').trim();
    let m = t.match(/^(\d{4})-?(\d{2})-?(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
    return '';
  }

  // ------------------------------------------------------------ OFX
  function lerOfx(t) {
    const out = [];
    const blocos = t.split(/<STMTTRN>/i).slice(1);
    const campo = (b, nome) => { const m = b.match(new RegExp('<' + nome + '>([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : ''; };
    blocos.forEach((b) => {
      b = b.split(/<\/STMTTRN>/i)[0];
      const d = data(campo(b, 'DTPOSTED'));
      const v = numero(campo(b, 'TRNAMT'));
      const desc = [campo(b, 'NAME'), campo(b, 'MEMO')].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ');
      if (d && isFinite(v) && v !== 0) out.push({ data: d, valor: v, descricao: desc || campo(b, 'TRNTYPE') || 'Lançamento', idBanco: campo(b, 'FITID') });
    });
    return out;
  }

  // ------------------------------------------------------------ CSV
  function dividir(linha, sep) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < linha.length; i++) {
      const c = linha[i];
      if (c === '"') { if (q && linha[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === sep && !q) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  }
  const sem = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  function lerCsv(t) {
    const linhas = t.split(/\r?\n/).filter((l) => l.trim());
    if (linhas.length < 2) return [];
    const sep = [';', ',', '\t'].map((s) => [s, (linhas[0].match(new RegExp(s === '\t' ? '\t' : '\\' + s, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
    // acha a linha do cabeçalho (algumas exportações têm linhas de título antes)
    let h = 0;
    for (let i = 0; i < Math.min(15, linhas.length); i++) {
      const cols = dividir(linhas[i], sep).map(sem);
      if (cols.some((c) => /^data|^date/.test(c)) && cols.some((c) => /valor|amount|quantia|montante/.test(c))) { h = i; break; }
    }
    const cab = dividir(linhas[h], sep).map(sem);
    const achar = (re) => cab.findIndex((c) => re.test(c));
    const iData = achar(/^data|^date|dt\.? ?lanc/);
    const iDesc = (() => { const k = achar(/descri|historic|lancamento|title|titulo|memo|detalhe/); return k >= 0 ? k : achar(/identificador|estabelecimento/); })();
    const iValor = achar(/^valor|amount|quantia|montante|valor \(r\$\)/);
    const iCred = achar(/credito|entrada/), iDeb = achar(/debito|saida/);
    if (iData < 0 || (iValor < 0 && iCred < 0 && iDeb < 0)) throw new Error('Não encontrei as colunas de data e valor neste CSV. Tente baixar o extrato em OFX.');
    // fatura de cartão (ex.: Nubank cartão: date,title,amount) traz gasto como valor positivo
    const cartao = cab.includes('title') && cab.includes('amount');
    const out = [];
    linhas.slice(h + 1).forEach((l) => {
      const c = dividir(l, sep);
      const d = data(c[iData]);
      let v = iValor >= 0 ? numero(c[iValor]) : NaN;
      if (!isFinite(v)) { const cr = numero(c[iCred]), db = numero(c[iDeb]); v = (isFinite(cr) ? Math.abs(cr) : 0) - (isFinite(db) ? Math.abs(db) : 0); }
      if (cartao) v = -v;
      const desc = iDesc >= 0 ? c[iDesc] : '';
      if (!d || !isFinite(v) || v === 0) return;
      if (/^saldo|saldo (do dia|anterior|final)|^s ?a ?l ?d ?o/i.test(sem(desc))) return;
      out.push({ data: d, valor: Math.round(v * 100) / 100, descricao: desc || 'Lançamento' });
    });
    return out;
  }

  // ------------------------------------------------------------ descrição mais legível
  function limpar(d) {
    let s = String(d || '').replace(/\s+/g, ' ').trim();
    // Nubank e outros: "Transferência recebida pelo Pix - NOME - CPF..." / "Compra no débito - LOJA"
    const nu = s.match(/^(Transfer[êe]ncia (recebida|enviada)( pelo Pix)?|Compra no d[ée]bito( via NuPay)?|Pagamento de boleto( efetuado)?|Pix (recebido|enviado))\s*-\s*([^-]+)/i);
    if (nu) {
      const tipo = /recebida|recebido/i.test(nu[1]) ? 'Pix recebido' : /enviada|enviado/i.test(nu[1]) ? 'Pix enviado' : /boleto/i.test(nu[1]) ? 'Boleto' : 'Débito';
      let nome = nu[7].trim();
      if (nome === nome.toUpperCase()) nome = nome.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());
      return tipo + ' · ' + nome;
    }
    const m = s.match(/^(Pix recebido|Pix enviado devolvido|Pix enviado|Pix Automatico enviado|Compra no debito|Transferência recebida|Transferência enviada)\s*[:\-]?\s*"?(?:Cp :\d+-|No estabelecimento )?(.*?)"?$/i);
    if (m) {
      const tipo = /debito/i.test(m[1]) ? 'Débito' : /automatico/i.test(m[1]) ? 'Pix automático' : m[1];
      let nome = m[2].replace(/\s+(RIO DE J.*|R\. DE J.*|SAO PAULO.*|BRA)$/i, '').trim();
      if (nome === nome.toUpperCase()) nome = nome.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());
      return tipo + ' · ' + nome;
    }
    return s.slice(0, 150);
  }

  // ------------------------------------------------------------ categoria sugerida
  const REGRAS_SAIDA = [
    [/AJUSTE DE SALDO/i, 'Ajuste de saldo'],
    [/ALEXSAN|ENTRE CONTAS|MESMA TITULARIDADE/i, 'Transferência entre contas'],
    [/FUNDO DE RESERVA|APLICA[ÇC][AÃ]O|CDB|TESOURO|POUPAN[ÇC]A|RESGATE/i, 'Reserva / investimento'],
    [/JUROS|SALDO NEGATIVO|TARIFA|IOF|ANUIDADE|CESTA/i, 'Juros e tarifas'],
    [/EMPR[ÉE]STIMO/i, 'Empréstimos'],
    [/UBER|99 ?TECNOLOG|99APP|\b99\b|BILHETE|PASSAGEM|METR[ÔO]|SUPERVIA|COMBUST|POSTO|SHELL|IPIRANGA|PETROBRAS|ESTACIONA/i, 'Transporte'],
    [/SNOOPY|SNOPPY|\bPET\b|PETZ|COBASI|PETSUPERMARKET|SONHO DOS BICHOS|P[AÁ]SSAROS|VET/i, 'Pets'],
    [/REM[EÉ]DIO|DROGA|FARM[AÁ]CIA|RD SAUDE|RAIA|PACHECO|PSIC[OÓ]LOGO|TERAPIA|PALMILHA|[OÓ]TICA|ÔMEGA|PE E CORPO|CL[IÍ]NICA|LABORAT|PLANO DE SA[UÚ]DE|UNIMED|AMIL/i, 'Saúde'],
    [/BOTOX|BARBE|ACADEMIA|SMART ?FIT|CLAREAMENTO|SAL[AÃ]O|CABELEI/i, 'Cuidados pessoais e academia'],
    [/DANI|MURILO|CAMILE|ANA LIMA|ANA CAM/i, 'Prestadores de serviço'],
    [/CLAUDE|ANTHROPIC|CANVA|NETFLIX|SPOTIFY|AMAZON PRIME|DISNEY|GOOGLE|APPLE\.COM|MICROSOFT|EBANX|BYTEDANCE|QMS INTERNACIONAL|YOUTUBE|DEEZER|GLOBOPLAY/i, 'Assinaturas e ferramentas'],
    [/MUAMBAS|BAR\b|BAR |IMPERATRIZ|CAMAR[AÃ]O|ADEGA|CINEM|INGRESSO|PIPOC|LANCHE|ARCA|VILLA|BANCA|REFRIGERANTE|IFOOD|RAPPI|RESTAURANTE|PADARIA|CAFE|CAFÉ|PIZZA|BURGER|MC ?DONALD|SUBWAY|HELA|JIM C|LAMEG/i, 'Bares, lanches e lazer'],
    [/SUPERMERC|MERCADO|MERCADINHO|HORTIFRUT|CENCOSUD|SM MUNDIAL|MUNDIAL|VMT|PREMI|QUEIJO|LUCCA PIN|ALIMENTA[ÇC][AÃ]O|ASSA[IÍ]|ATACAD|GUANABARA|PREZUNIC|EXTRA|CARREFOUR|PAO DE ACUCAR|MARKET/i, 'Mercado'],
    [/PROMO CASA|BERTOLIN|BAZAR|FERRAGENS|MODA|IMPRESSORA|MARKETPLACE|M4 PRODUTOS|DAVI|ZOOP|MAGAZINE|AMAZON|SHOPEE|MERCADO ?LIVRE|SHEIN|AMERICANAS|RENNER|C&A|RIACHUELO|LEROY/i, 'Compras e casa'],
    [/KATIA/i, 'Família (Katia)'],
    [/PATRICIA/i, 'Patricia (mensal)'],
  ];
  const REGRAS_ENTRADA = [
    [/AJUSTE DE SALDO/i, 'Ajuste de saldo'],
    [/ALEXSAN|ENTRE CONTAS|MESMA TITULARIDADE/i, 'Transferência entre contas'],
    [/DEVOLU[ÇC][AÃ]O ADIANTAMENTO/i, 'Adiantamento devolvido'],
    [/SAL[AÁ]RIO|PAGTO SALARIO|PROVENTOS|FOLHA/i, 'Salário'],
    [/ARCA DA VILA/i, 'Arca da Vila'],
    [/KATIA/i, 'Família (Katia)'],
    [/AMANDA|MARCEL|MICHEL|AGNALDO|AGUINALDO|MARIANA|BCF ADMIN|ANDRADE LOURENCO|HUGO|RACHEL|ANIMASOM/i, 'Clientes e serviços'],
    [/DEVOLVIDO|ESTORNO|REEMBOLSO|CASHBACK|VOUCHER/i, null], // estorno: usa a categoria da despesa original
    [/REND|RENDIMENTO/i, 'Outras entradas'],
  ];
  const chaveDesc = (d) => sem(d).replace(/^(pix (recebido|enviado( devolvido)?|automatico)|debito|pay|pix transf|pix qrs)\s*[·:\-]?\s*/, '').replace(/\d{2}\/\d{2}$/, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');

  function aprender(lancamentos) {
    const mapa = {};
    (lancamentos || []).forEach((l) => {
      const k = (Number(l.valor) > 0 ? '+' : '-') + chaveDesc(l.descricao);
      if (!k.slice(1)) return;
      const m = mapa[k] || (mapa[k] = {});
      m[l.categoria] = (m[l.categoria] || 0) + 1;
    });
    const out = {};
    Object.keys(mapa).forEach((k) => { out[k] = Object.entries(mapa[k]).sort((a, b) => b[1] - a[1])[0][0]; });
    return out;
  }
  function sugerir(desc, valor, aprendido) {
    const k = (valor > 0 ? '+' : '-') + chaveDesc(desc);
    if (aprendido && aprendido[k]) return aprendido[k];
    const regras = valor > 0 ? REGRAS_ENTRADA : REGRAS_SAIDA;
    for (const [re, cat] of regras) {
      if (re.test(desc)) {
        if (cat) return cat;
        // estorno: procura a categoria de despesa pelo nome
        for (const [re2, cat2] of REGRAS_SAIDA) if (re2.test(desc)) return cat2;
        return 'Outros';
      }
    }
    return valor > 0 ? 'Outras entradas' : 'Outros';
  }


  // ------------------------------------------------------------ PDF (Itaú, Bradesco, Santander e parecidos)
  // O texto do PDF é lido aqui mesmo com o pdf.js (pasta vendor/pdfjs). Cada página vira linhas pela altura do
  // texto; o cabeçalho da tabela (Data, Valor/Crédito/Débito/Movimentos, Saldo) diz em que coluna está cada valor.
  let pdfjsPromessa = null;
  function carregarPdfjs() {
    if (!pdfjsPromessa) {
      const base = new URL('vendor/pdfjs/', document.baseURI).href;
      pdfjsPromessa = import(base + 'pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; return m; })
        .catch((e) => { pdfjsPromessa = null; throw new Error('Não consegui carregar o leitor de PDF. Confira a internet e tente de novo.'); });
    }
    return pdfjsPromessa;
  }
  const RE_VALOR = /^\(?[-+−]?\s?(R\$\s?)?\d{1,3}(\.\d{3})*,\d{2}\)?\s?[-+−DC]?$/;
  const RE_DATA = /^(\d{2})\/(\d{2})(?:\/(\d{2}|\d{4}))?$/;
  const semAc = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function valorPdf(s) {
    let t = String(s).replace(/−/g, '-').replace(/\s/g, '');
    let neg = /^\(.*\)$/.test(t) || /^-/.test(t) || /-$/.test(t) || /D$/i.test(t);
    t = t.replace(/[()R$+\-DC]/gi, '');
    const n = Number(t.replace(/\./g, '').replace(',', '.'));
    return isFinite(n) ? (neg ? -n : n) : NaN;
  }

  async function textoPdf(arquivo) {
    const pdfjs = await carregarPdfjs();
    const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false });
    let cancelou = false;
    tarefa.onPassword = (atualizar, motivo) => {
      const s = window.prompt(motivo === 2 ? 'Senha incorreta. Digite a senha do PDF de novo:' : 'Este PDF tem senha (nos bancos costuma ser parte do CPF). Digite a senha:');
      if (s === null) { cancelou = true; tarefa.destroy(); } else atualizar(s);
    };
    let doc;
    try { doc = await tarefa.promise; } catch (e) {
      if (cancelou) throw new Error('Importação cancelada: o PDF precisa da senha.');
      throw new Error('Não consegui abrir este PDF. Ele pode estar danificado.');
    }
    const paginas = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const pag = await doc.getPage(p);
      const tc = await pag.getTextContent();
      // junta pedaços colados (o PDF às vezes quebra uma palavra em vários pedaços)
      const itens = tc.items.filter((i) => i.str && i.str.trim()).map((i) => ({ s: i.str.replace(/\s+/g, ' ').trim(), x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 8 }));
      itens.sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x));
      const linhas = [];
      itens.forEach((i) => {
        const l = linhas[linhas.length - 1];
        if (l && Math.abs(l.y - i.y) <= Math.max(2, i.h * 0.35)) l.itens.push(i); else linhas.push({ y: i.y, h: i.h, itens: [i] });
      });
      linhas.forEach((l) => {
        l.itens.sort((a, b) => a.x - b.x);
        const junt = [];
        l.itens.forEach((i) => {
          const u = junt[junt.length - 1];
          if (u && i.x - (u.x + u.w) < 0.8 && !(RE_VALOR.test(i.s) && !RE_VALOR.test(u.s))) { u.s += i.s; u.w = i.x + i.w - u.x; } else junt.push(Object.assign({}, i));
        });
        // célula com texto e valor grudados ("PIX MARIA -150,00"): separa o valor do fim
        l.itens = [];
        junt.forEach((i) => {
          const m = i.s.match(/^(.*\S)\s+(\(?[-−]?\s?(?:R\$\s?)?\d{1,3}(?:\.\d{3})*,\d{2}\)?[-−DC]?)$/);
          if (m && !RE_VALOR.test(i.s)) {
            const frac = m[1].length / i.s.length;
            l.itens.push({ s: m[1], x: i.x, y: i.y, w: i.w * frac, h: i.h });
            l.itens.push({ s: m[2], x: i.x + i.w * (1 - m[2].length / i.s.length), y: i.y, w: i.w * m[2].length / i.s.length, h: i.h });
          } else l.itens.push(i);
        });
      });
      paginas.push(linhas);
    }
    return paginas;
  }

  function lerPdfLinhas(paginas) {
    const tudo = paginas.map((ls) => ls.map((l) => l.itens.map((i) => i.s).join(' ')).join('\n')).join('\n');
    const banco = /ita[uú]/i.test(tudo) ? 'Itaú' : /bradesco/i.test(tudo) ? 'Bradesco' : /santander/i.test(tudo) ? 'Santander' : '';
    // período do extrato, para completar o ano quando a data vem só como dd/mm
    let fim = null;
    const per = tudo.match(/(\d{2}\/\d{2}\/\d{4})\s*(?:a|at[eé]|e|-|–)\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (per) fim = data(per[2]);
    else { const ds = (tudo.match(/\d{2}\/\d{2}\/\d{4}/g) || []).map(data).sort(); fim = ds[ds.length - 1] || null; }
    const anoFim = fim ? Number(fim.slice(0, 4)) : new Date().getFullYear();
    const completar = (dd, mm, aa) => {
      if (aa) return (aa.length === 2 ? '20' + aa : aa) + '-' + mm + '-' + dd;
      let d = anoFim + '-' + mm + '-' + dd;
      if (fim && d > fim) d = (anoFim - 1) + '-' + mm + '-' + dd;
      return d;
    };
    const IGNORAR = /^(saldo|s a l d o|total|subtotal|limite|saldo do dia|saldo anterior|saldo final|saldo dispon|saldo em c|saldo bloq)/i;
    const RODAPE = /p[aá]gina\s*\d|^extrato|ag[eê]ncia|conta corrente|per[ií]odo|moviment(a[cç][aã]o)? entre|emitid|ouvidoria|\bsac\b|central de|www\.|deficiente|^data\b/i;
    const out = [];
    let col = null, dataAtual = '', futuros = false, ultimo = null, pendente = '';
    paginas.forEach((linhas) => {
      ultimo = null; pendente = '';
      linhas.forEach((l) => {
        const txt = semAc(l.itens.map((i) => i.s).join(' '));
        // cabeçalho da tabela
        if (/\bdata\b/.test(txt) && /(valor|credito|debito|moviment|saldo)/.test(txt)) {
          col = { cred: null, deb: null, val: null, saldo: null, doc: null, xDesc: null };
          l.itens.forEach((i) => {
            const s = semAc(i.s), c = i.x + i.w / 2, d = i.x + i.w;
            if (/credito|entrada/.test(s)) col.cred = d; else if (/debito|saida/.test(s)) col.deb = d;
            else if (/saldo/.test(s)) col.saldo = d; else if (/valor|moviment/.test(s)) col.val = d;
            else if (/^(n[ºo°.]?\s*)?(docto|dcto|doc|documento)/.test(s)) col.doc = c;
            else if (/lancamento|historico|descricao/.test(s) && col.xDesc === null) col.xDesc = i.x;
          });
          futuros = false; ultimo = null; pendente = '';
          return;
        }
        if (/lancamentos futuros|agendamentos|programados/.test(txt) && !l.itens.some((i) => RE_VALOR.test(i.s))) { futuros = true; return; }
        if (futuros) return;
        const itens = l.itens.slice();
        let dt = '';
        const m0 = itens.length && itens[0].s.match(RE_DATA);
        if (m0 && Number(m0[2]) >= 1 && Number(m0[2]) <= 12) { dt = completar(m0[1], m0[2], m0[3]); itens.shift(); }
        const valores = [], textos = [];
        itens.forEach((i) => {
          if (RE_VALOR.test(i.s)) valores.push(i);
          else if (col && col.doc !== null && Math.abs(i.x + i.w / 2 - col.doc) < 30 && /^[\d.\-/]+$/.test(i.s)) {} // nº do documento
          else textos.push(i.s);
        });
        const desc = textos.join(' ').replace(/\s+/g, ' ').trim();
        if (dt) dataAtual = dt;
        // linha só com texto: continuação do lançamento de cima (Bradesco) ou começo do de baixo
        if (!valores.length) {
          if (!desc || RODAPE.test(desc)) return;
          if (ultimo && !dt && ultimo.y - l.y < ultimo.h * 2.2 && !IGNORAR.test(desc)) { ultimo.item.descricao += ' · ' + desc; ultimo.y = l.y; }
          else pendente = desc;
          return;
        }
        if (IGNORAR.test(desc) || (!desc && !pendente)) { ultimo = null; pendente = ''; return; }
        let v = NaN;
        if (col && (col.cred !== null || col.deb !== null || col.val !== null)) {
          const alvos = [['cred', col.cred], ['deb', col.deb], ['val', col.val], ['saldo', col.saldo]].filter((a) => a[1] !== null);
          for (const i of valores) {
            const d = i.x + i.w;
            const perto = alvos.reduce((a, b) => (Math.abs(b[1] - d) < Math.abs(a[1] - d) ? b : a));
            const n = valorPdf(i.s);
            if (perto[0] === 'cred') { v = Math.abs(n); break; }
            if (perto[0] === 'deb') { v = -Math.abs(n); break; }
            if (perto[0] === 'val') { v = n; break; }
          }
        } else {
          v = valorPdf(valores[0].s); // sem cabeçalho: o primeiro valor é o lançamento e o último, o saldo
          if (valores.length === 1 && /saldo/i.test(txt)) v = NaN;
        }
        if (!dataAtual || !isFinite(v) || v === 0) { ultimo = null; return; }
        const item = { data: dataAtual, valor: Math.round(v * 100) / 100, descricao: [pendente, desc].filter(Boolean).join(' · ') || 'Lançamento' };
        out.push(item);
        ultimo = { item, y: l.y, h: l.h }; pendente = '';
      });
    });
    return { banco, itens: out };
  }

  async function lerPdf(arquivo) {
    const paginas = await textoPdf(arquivo);
    if (!paginas.some((ls) => ls.length)) throw new Error('Este PDF não tem texto (parece ser uma imagem ou foto do extrato). Baixe o extrato em PDF direto do app ou site do banco, ou use OFX/CSV.');
    return lerPdfLinhas(paginas);
  }

  async function ler(arquivo) {
    const cabeca = new Uint8Array(await arquivo.slice(0, 5).arrayBuffer());
    if (/\.pdf$/i.test(arquivo.name) || String.fromCharCode.apply(null, cabeca) === '%PDF-') {
      const r = await lerPdf(arquivo);
      if (!r.itens.length) throw new Error('Li o PDF, mas não encontrei lançamentos nele. Confira se é o extrato da conta (com as colunas Data, Lançamento/Histórico e Valor ou Crédito/Débito). Se não der, me mande o PDF de exemplo ou use OFX/CSV.');
      return { formato: 'PDF' + (r.banco ? ' ' + r.banco : ''), itens: r.itens.map((x) => Object.assign(x, { descricao: limpar(x.descricao) })) };
    }
    const t = await lerTexto(arquivo);
    const ehOfx = /<OFX>|OFXHEADER|<STMTTRN>/i.test(t.slice(0, 5000)) || /\.(ofx|qfx)$/i.test(arquivo.name);
    const itens = ehOfx ? lerOfx(t) : lerCsv(t);
    if (!itens.length) throw new Error('Não encontrei lançamentos neste arquivo. Confira se é o extrato em OFX ou CSV.');
    return { formato: ehOfx ? 'OFX' : 'CSV', itens: itens.map((x) => Object.assign(x, { descricao: limpar(x.descricao) })) };
  }

  window.Extrato = { ler, lerPdfLinhas, limpar, sugerir, aprender, numero, data, chave: (d, v) => (v > 0 ? '+' : '-') + chaveDesc(d) };
})();
