// Finanças Pessoais — leitura de extrato bancário (OFX e CSV) e sugestão de categoria.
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

  async function ler(arquivo) {
    const t = await lerTexto(arquivo);
    const ehOfx = /<OFX>|OFXHEADER|<STMTTRN>/i.test(t.slice(0, 5000)) || /\.(ofx|qfx)$/i.test(arquivo.name);
    const itens = ehOfx ? lerOfx(t) : lerCsv(t);
    if (!itens.length) throw new Error('Não encontrei lançamentos neste arquivo. Confira se é o extrato em OFX ou CSV.');
    return { formato: ehOfx ? 'OFX' : 'CSV', itens: itens.map((x) => Object.assign(x, { descricao: limpar(x.descricao) })) };
  }

  window.Extrato = { ler, limpar, sugerir, aprender, numero, data, chave: (d, v) => (v > 0 ? '+' : '-') + chaveDesc(d) };
})();
