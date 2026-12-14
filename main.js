/* =====================================================================
   O CABAZ PORTUGUÊS — código dos gráficos (D3.js v7)
   ===================================================================== */

/* Lê um CSV exportado do PORDATA (título, cabeçalho em duas linhas, notas no fim).
   Devolve uma linha por ano: { ano, "<coluna>": número | null }.
   Valores como " 111.401,9", "┴  37.501,8" ou "Pro 205.186,7" viram números;
   "x", "-" e "┴ -" (sem valor) viram null. */
function lerPordata(texto) {
  const linhas = d3.csvParseRows(texto);
  const ehAno = c => /^\d{4}$/.test((c ?? "").trim());

  // cabeçalho = a linha de células vazia à esquerda, logo antes do primeiro ano
  const i0 = linhas.findIndex((l, i) => (l[0] ?? "").trim() === "" && linhas[i + 1] && ehAno(linhas[i + 1][0]));
  if (i0 < 0) throw new Error("cabeçalho PORDATA não encontrado");

  // Cabeçalho: sobe da última linha de títulos enquanto as linhas acima começarem vazias
  // (a linha "Anos" e o título do quadro ficam de fora). Em cabeçalhos de 2 níveis, o grupo
  // ("Não duradouros") é repetido para as colunas seguintes e o nome fica "Grupo · Coluna".
  const cabecalho = [linhas[i0]];
  for (let k = i0 - 1; k >= 0 && (linhas[k][0] ?? "").trim() === "" && linhas[k].slice(1).some(c => c.trim()); k--) {
    if (linhas[k].slice(1).some(c => c.trim().length > 60)) break;      // título do quadro
    cabecalho.unshift(linhas[k]);
  }

  const colunas = [];
  const largura = Math.max(...cabecalho.map(l => l.length));
  const ultimoGrupo = cabecalho.map(() => "");

  for (let j = 1; j < largura; j++) {
    const partes = cabecalho.map((linha, n) => {
      const valor = (linha[j] ?? "").trim();
      if (n < cabecalho.length - 1) {          // níveis de grupo: repete para a direita
        if (valor) ultimoGrupo[n] = valor;
        return ultimoGrupo[n];
      }
      return valor;
    });
    const nome = partes.filter(Boolean).join(" · ");
    // há coluna de dados onde alguma linha do cabeçalho tem texto nessa posição
    if (nome && cabecalho.some(linha => (linha[j] ?? "").trim())) colunas.push([j, nome]);
  }

  const numero = texto => {
    const achado = String(texto ?? "").match(/\d[\d.]*(?:,\d+)?/);
    if (!achado) return null;
    const n = +achado[0].replace(/\./g, "").replace(",", ".");
    return Number.isFinite(n) ? n : null;
  };

  const dados = [];
  for (let k = i0 + 1; k < linhas.length && ehAno(linhas[k][0]); k++) {
    const linha = { ano: +linhas[k][0].trim() };
    colunas.forEach(([j, nome]) => { linha[nome] = numero(linhas[k][j]); });
    dados.push(linha);
  }

  dados.columns = ["ano", ...colunas.map(c => c[1])];
  return dados;
}

// ---------------------------------------------------------------------------------------------
// CSV do IPC (preços constantes, base 2025), na pasta data/.
// O site NÃO depende dos nomes dos ficheiros: lê a lista da pasta (Live Server mostra-a) ou, se isso
// não for possível, tenta os nomes conhecidos, e reconhece cada CSV pelo CONTEÚDO.
// Se preferir, escreva aqui os nomes exatos (relativos a data/), por exemplo: ["o meu ficheiro.csv"]
// ---------------------------------------------------------------------------------------------
const EXTRAS_IPC = [];

const BASES_IPC = [
  "IPC_Consumo-das-famílias-por-tipo-de-bens-e-serviços-1995-2026_PORDATA_xlsx_-_Quadro",
  "IPC_Consumo-das-famílias-total-duradouro-e-não-duradouro_xlsx_-_Quadro",
  "IPC_Salário-mínimo-nacional-1995-2026_PORDATA_xlsx_-_Quadro"
];
// o navegador acrescenta " (1)" às cópias; alguns sistemas trocam-no por "_1" ou "_1_"
const SUFIXOS_IPC = ["", " (1)", " (2)", "(1)", "_1", "_1_", "_1__1", "_1_1", "_2"];

const CANDIDATOS_IPC = [
  "ipc_consumo.csv", "ipc_duradouros.csv", "ipc_salario.csv",
  ...EXTRAS_IPC,
  ...BASES_IPC.flatMap(base => SUFIXOS_IPC.flatMap(sufixo => {
    const nome = `${base}${sufixo}.csv`;
    const decomposto = nome.normalize("NFD");        // alguns sistemas guardam os acentos decompostos
    return decomposto === nome ? [nome] : [nome, decomposto];
  }))
];

// Lê um CSV como texto: UTF-8 e, se o ficheiro tiver sido guardado noutra codificação (Excel), Windows-1252
async function lerTextoCSV(url) {
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(`${resposta.status} ${url}`);
  const bytes = await resposta.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (erro) {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// Nomes dos CSV que existem em data/ (só funciona se o servidor mostrar a listagem da pasta)
async function listarPastaData() {
  try {
    const resposta = await fetch("data/");
    if (!resposta.ok) return [];
    const html = await resposta.text();
    const base = new URL("data/", document.baseURI);
    const urls = [...html.matchAll(/href\s*=\s*["']([^"'?#]+\.csv)["']/gi)].map(m => new URL(m[1], base).href);
    return [...new Set(urls)];
  } catch (erro) {
    return [];
  }
}

function tipoIPC(dados) {
  const c = dados.columns;
  if (c.includes("Salário mínimo geral")) return "salario";
  if (c.includes("Bebidas alcoólicas, tabaco e narcóticos")) return "consumo";        // 13 categorias
  if (c.includes("Não duradouros · Total") && c.includes("Duradouros")) return "duradouros"; // total, não duradouros e duradouros
  return null;
}

async function carregarIPC() {
  const achados = {};
  const relatorio = { listagem: [], tentados: [], lidos: {}, ignorados: [], falta: [] };

  const listados = await listarPastaData();
  relatorio.listagem = listados.map(u => decodeURIComponent(u.split("/").pop()));

  // com listagem usam-se os nomes reais; sem ela, os nomes conhecidos
  const urls = listados.length
    ? [...listados, ...EXTRAS_IPC.map(n => encodeURI("data/" + n))]
    : CANDIDATOS_IPC.map(n => encodeURI("data/" + n));

  for (const url of urls) {
    if (achados.consumo && achados.duradouros && achados.salario) break;
    relatorio.tentados.push(decodeURIComponent(url.split("/").pop()));

    try {
      const dados = lerPordata(await lerTextoCSV(url));
      const tipo = tipoIPC(dados);
      const nome = decodeURIComponent(url.split("/").pop());

      if (tipo && !achados[tipo]) {
        achados[tipo] = { dados, nome };
        relatorio.lidos[tipo] = nome;
      } else {
        relatorio.ignorados.push(nome);
      }
    } catch (erro) {
      // não existe com este nome, ou não é um CSV do PORDATA: segue para o seguinte
    }
  }

  relatorio.falta = ["consumo", "duradouros", "salario"].filter(tipo => !achados[tipo]);
  window.cabazIPC = relatorio;      // para diagnóstico: escreva  cabazIPC  na consola do navegador (F12)

  if (relatorio.falta.length) {
    console.warn("IPC: não reconheci o CSV de:", relatorio.falta.join(", "),
                 "\nPasta data/ (listagem):", relatorio.listagem.length ? relatorio.listagem : "indisponível neste servidor",
                 "\nRecomendado: ipc_consumo.csv, ipc_duradouros.csv, ipc_salario.csv");
  }
  console.info("IPC: ficheiros reconhecidos →", relatorio.lidos);

  // O consumo (13 categorias) é indispensável. Os outros dois têm reserva:
  // duradouros/não duradouros e salário são deflacionados com o fator do total (IPC ÷ corrente).
  if (!achados.consumo) return null;

  return {
    consumo:    achados.consumo.dados,
    duradouros: achados.duradouros ? achados.duradouros.dados : [],
    salario:    achados.salario ? achados.salario.dados : []
  };
}

Promise.all([
  d3.csv("data/consumo_familias.csv", d3.autoType),
  d3.csv("data/duradouros.csv",       d3.autoType),
  d3.csv("data/salario_minimo.csv",   d3.autoType),
  // Lido como linhas (arrays): o cabeçalho tem várias colunas sem nome, que o d3.csv sobreporia
  d3.text("data/dados_IDF-2022.csv").then(d3.csvParseRows).catch(erro => {
    console.warn("Aviso ao carregar dados_IDF-2022 em data/:", erro);
    return null;
  }),
  // Dados a preços constantes (IPC). Se faltarem, o site funciona só com preços correntes
  carregarIPC()
])
  .then(([dadosCategorias, dadosDuradouros, dadosSalario, dadosIDF2022, dadosIPC]) => {
    iniciar(dadosCategorias, dadosDuradouros, dadosSalario, dadosIDF2022, dadosIPC);
  })
  .catch(erro => {
    document.body.insertAdjacentHTML("afterbegin",
      `<p style="color:#c00;padding:1rem">
         <b>Erro a carregar os CSV.</b>
         Abra a página com o Live Server, com os CSV na pasta data/. (${erro.message})
       </p>`);
    window.cabazPronto = true;
    document.dispatchEvent(new Event("cabaz-pronto"));
  });


function iniciar(dadosCategorias, dadosDuradouros, dadosSalario, dadosIDF2022, dadosIPC) {

  /* =====================================================================
     2) CONFIGURAÇÃO GERAL
     ===================================================================== */
  const estiloCSS = getComputedStyle(document.documentElement);
  const lerCor = nome => estiloCSS.getPropertyValue(nome).trim();

  const CORES = {
    total:         lerCor("--tot"),
    naoDuradouros: lerCor("--nd"),
    duradouros:    lerCor("--du"),
    neutro:        lerCor("--neu"),
    texto:         lerCor("--txt"),
    titulo:        lerCor("--ttl"),
    fundo:         lerCor("--fundo")
  };

  const LARGURA = 900;
  const LARGURA_BOLHAS = 880;
  const ALTURA_BOLHAS  = 520;
  const ALTURA  = 460;

  const OPACIDADE_APAGADO       = 0.15;
  const OPACIDADE_BOLHA_APAGADA = 0.12;
  const OPACIDADE_LINHA_APAGADA = 0.2;

  const DURACAO = 400;
  const suave = selecao => selecao.transition().duration(DURACAO).ease(d3.easeCubicOut);

  function animarNumero(transicao, valorFinal, formatar) {
    transicao.textTween(function () {
      const inicio = this._valor ?? valorFinal;
      const interpolar = d3.interpolateNumber(inicio, valorFinal);
      return t => {
        this._valor = interpolar(t);
        return formatar(this._valor);
      };
    });
  }

  const formatoPT = d3.formatLocale({
    decimal:   ",",
    thousands: "\u00a0",
    grouping:  [3],
    currency:  ["", "\u00a0€"]
  });

  const formatarNumero    = formatoPT.format(",.0f");
  const formatarEuros     = valor => formatarNumero(valor) + "\u00a0M€";
  const formatarEuroUnid  = valor => formatarNumero(valor) + "\u00a0€";
  const formatarPercent   = formatoPT.format(".1%");
  const formatarVariacao  = formatoPT.format("+.1%");
  const formatarDecimal   = formatoPT.format(".2f");

  /* =====================================================================
     3) FUNÇÕES AUXILIARES
     ===================================================================== */
  const tooltip = d3.select("#tip");
  const LARGURA_TOOLTIP = 270;
  const DESVIO_DO_RATO  = 14;

  function mostrarTooltip(evento, html) {
    const x = Math.min(evento.clientX + DESVIO_DO_RATO, innerWidth - LARGURA_TOOLTIP);
    const y = evento.clientY + DESVIO_DO_RATO;

    tooltip
      .style("opacity", 1)
      .style("left", x + "px")
      .style("top",  y + "px")
      .html(html);
  }

  function esconderTooltip() {
    tooltip.style("opacity", 0);
  }

  function prepararSVG(id) {
    return d3.select("#" + id).attr("viewBox", `0 0 ${LARGURA} ${ALTURA}`);
  }

  function estilizarEixo(grupo) {
    grupo.selectAll("text").attr("fill", CORES.texto);
    grupo.selectAll("path, line").attr("stroke", CORES.neutro);
  }

  function removerLinhaDoEixo(grupo) {
    grupo.select(".domain").remove();
  }

  // texto do eixo: muda com «Com inflação» / «Sem inflação»
  function rotuloUnidade() {
    return usaIPC()
      ? `milhões de euros (preços de ${BASE_IPC})`
      : "milhões de euros (preços correntes)";
  }

  function escreverUnidade(svg, margem) {
    return svg.append("text")
      .attr("x", margem.esquerda)
      .attr("y", margem.topo - 18)
      .attr("fill", CORES.texto)
      .attr("font-size", 11)
      .text(rotuloUnidade());
  }

  // linhas: o texto é partido em várias linhas para os marcos não se sobreporem
  // ancora: de que lado da linha tracejada o texto fica (end = à esquerda, start = à direita)
  const MARCOS = [
    { ano: 2008, linhas: ["2008 · Crise financeira"],                    ancora: "middle", progressivo: true },
    // progressivo: só aparece quando o gráfico chega a esse ano (acompanha o scroll)
    { ano: 2020, linhas: ["2020 · Início", "da pandemia", "COVID-19"],   ancora: "end",   progressivo: true },
    { ano: 2022, linhas: ["2022 · Fim do", "isolamento", "(COVID-19)"],  ancora: "start", progressivo: true, periodoDesde: 2020 }
  ];

  const ALTURA_LINHA_MARCO = 14;

  // Desenha as linhas tracejadas dos marcos; devolve um grupo <g> por marco
  function desenharMarcos(svg, margem, posicaoX, todosProgressivos = false) {
    return MARCOS.map(marco => {
      const cx = posicaoX(marco.ano);
      const progressivo = todosProgressivos || !!marco.progressivo;

      // faixa sombreada do período (2020 → 2022): começa sem largura e cresce com o gráfico
      let faixa = null;
      if (marco.periodoDesde) {
        const x0 = posicaoX(marco.periodoDesde);
        faixa = {
          de: marco.periodoDesde,
          x0,
          rect: svg.append("rect")
            .attr("x", x0)
            .attr("width", 0)
            .attr("y", margem.topo)
            .attr("height", ALTURA - margem.fundo - margem.topo)
            .attr("fill", CORES.titulo)
            .attr("fill-opacity", 0.07)
            .attr("opacity", 0)
            .attr("pointer-events", "none")
        };
      }

      const grupo = svg.append("g")
        .attr("pointer-events", "none")
        .attr("opacity", progressivo ? 0 : 1);

      grupo.append("line")
        .attr("x1", cx)
        .attr("x2", cx)
        .attr("y1", margem.topo)
        .attr("y2", ALTURA - margem.fundo)
        .attr("stroke", CORES.titulo)
        .attr("stroke-width", 1.5)
        .attr("stroke-dasharray", "5 4");

      const desvio = marco.ancora === "start" ? 6 : marco.ancora === "end" ? -6 : 0;
      const n = marco.linhas.length;

      const texto = grupo.append("text")
        .attr("text-anchor", marco.ancora)
        .attr("fill", CORES.titulo)
        .attr("font-size", 12);

      // a última linha fica sempre encostada ao gráfico; as outras sobem
      marco.linhas.forEach((linha, k) => {
        texto.append("tspan")
          .attr("x", cx + desvio)
          .attr("y", margem.topo - 8 - (n - 1 - k) * ALTURA_LINHA_MARCO)
          .attr("font-weight", k === 0 ? 700 : 400)
          .text(linha);
      });

      return { ano: marco.ano, grupo, faixa, progressivo, posicaoX };
    });
  }

  // Mostra os marcos "progressivos" só quando o gráfico já chegou ao ano deles
  function atualizarMarcos(marcos, ano) {
    marcos.forEach(marco => {
      if (marco.progressivo) suave(marco.grupo).attr("opacity", ano >= marco.ano ? 1 : 0);

      if (marco.faixa) {
        const fim = limitar(ano, marco.faixa.de, marco.ano);
        suave(marco.faixa.rect)
          .attr("width", Math.max(0, marco.posicaoX(fim) - marco.faixa.x0))
          .attr("opacity", ano >= marco.faixa.de ? 1 : 0);
      }
    });
  }

  function limitar(valor, minimo, maximo) {
    return Math.max(minimo, Math.min(maximo, valor));
  }

  /* =====================================================================
     4) CATEGORIAS DE CONSUMO
     ===================================================================== */
  const categorias = dadosCategorias.columns.slice(1);

  const NOMES_CURTOS = {
    "Produtos alimentares e bebidas não alcoólicas":                                       "Alimentação",
    "Bebidas alcoólicas, tabaco e narcóticos":                                              "Álcool e tabaco",
    "Vestuário e calçado":                                                                  "Vestuário",
    "Habitação, água, eletricidade, gás e outros combustíveis":                             "Habitação",
    "Acessórios para o lar, equipamento doméstico e manutenção corrente da habitação":      "Equip. doméstico",
    "Saúde":                                                                                "Saúde",
    "Transportes":                                                                          "Transportes",
    "Informação e comunicação":                                                             "Comunicação",
    "Lazer, recreação, desporto e cultura":                                                 "Lazer e cultura",
    "Serviços de educação":                                                                 "Educação",
    "Restaurantes e serviços de alojamento":                                                "Restauração",
    "Serviços financeiros e de seguros":                                                    "Financeiros",
    "Serviços de higiene e cuidados pessoais, proteção social e bens e serviços diversos":  "Cuidados pessoais"
  };

  const GRUPO_NAO_DURADOURO = categorias.slice(0, 5);
  const GRUPO_DURADOURO     = categorias.slice(5);

  const tonsDe = (corBase, escuro, claro, n) =>
    d3.quantize(d3.piecewise(d3.interpolateRgb, [escuro, corBase, claro]), n);

  const tonsRosa    = tonsDe(CORES.naoDuradouros, "#8f0068", "#ffc4ee", GRUPO_NAO_DURADOURO.length);
  const tonsAmarelo = tonsDe(CORES.duradouros,    "#8a5a00", "#fff3c4", GRUPO_DURADOURO.length);

  function nomeDoGrupo(categoria) {
    return GRUPO_NAO_DURADOURO.includes(categoria) ? "Não duradouros" : "Duradouros";
  }

  function corDaCategoria(categoria) {
    const i = GRUPO_NAO_DURADOURO.indexOf(categoria);
    return i >= 0 ? tonsRosa[i] : tonsAmarelo[GRUPO_DURADOURO.indexOf(categoria)];
  }

  [["#lista-nd", GRUPO_NAO_DURADOURO], ["#lista-du", GRUPO_DURADOURO]].forEach(([seletor, lista]) => {
    d3.select(seletor).selectAll("li").data(lista).join("li")
      .html(c => `<i style="background:${corDaCategoria(c)}"></i>${c}`);
  });

  function corDoTextoSobre(corDeFundo) {
    return d3.hcl(corDeFundo).l > 40 ? CORES.titulo : "#fff";
  }

  function totalDoAno(linha) {
    return d3.sum(categorias, categoria => linha[categoria]);
  }

  /* =====================================================================
     4b) DADOS A PREÇOS CONSTANTES (IPC, base 2025)
         Valor real = valor corrente × (IPC da base ÷ IPC do ano): retira o efeito da
         inflação para comparar o poder de compra entre anos diferentes.
     ===================================================================== */
  const BASE_IPC = 2025;
  const salariosNominais = dadosSalario.filter(d => d.ano <= 2025);

  function prepararIPC() {
    if (!dadosIPC) return null;

    try {
      const { consumo, duradouros: tabelaDur, salario } = dadosIPC;

      // 13 categorias a preços constantes (só os anos em que as 13 existem: 1995–2024)
      const anosComCategorias = new Set(dadosCategorias.map(d => d.ano));
      const cats = consumo
        .filter(d => anosComCategorias.has(d.ano) && categorias.every(c => d[c] != null))
        .map(d => ({ ano: d.ano, ...Object.fromEntries(categorias.map(c => [c, d[c]])) }));
      cats.columns = ["ano", ...categorias];
      if (!cats.length) throw new Error("categorias do IPC não correspondem às do consumo");

      // Barras: total, não duradouros e duradouros a preços constantes, direto do PORDATA.
      // Se algum ano faltar nesse ficheiro, usa-se o fator do total (IPC ÷ corrente) como reserva.
      const totalReal = new Map(consumo.filter(d => d.Total != null).map(d => [d.ano, d.Total]));
      const porAno = new Map(tabelaDur.map(d => [d.ano, d]));
      const escalar = (valor, fator) => typeof valor === "number" ? valor * fator : valor;

      const barras = dadosDuradouros
        .filter(d => totalReal.has(d.ano))
        .map(d => {
          const real = porAno.get(d.ano);

          if (real && real["Não duradouros · Total"] != null && real.Duradouros != null) {
            return {
              ...d,
              total:          real.Total ?? totalReal.get(d.ano),
              nao_duradouros: real["Não duradouros · Total"],
              duradouros:     real.Duradouros,
              alimentacao:    real["Não duradouros · Alimentação, bebidas e tabaco"] ?? null,
              vestuario:      real["Não duradouros · Vestuário e calçado"] ?? null,
              outros:         real["Não duradouros · Outros"] ?? null
            };
          }

          const fator = totalReal.get(d.ano) / d.total;
          return {
            ...d,
            total:          totalReal.get(d.ano),
            nao_duradouros: escalar(d.nao_duradouros, fator),
            duradouros:     escalar(d.duradouros, fator),
            alimentacao:    escalar(d.alimentacao, fator),
            vestuario:      escalar(d.vestuario, fator),
            outros:         escalar(d.outros, fator)
          };
        });

      let salarioReal = salario
        .filter(d => d.ano <= 2025 && d["Salário mínimo geral"] != null)
        .map(d => ({ ano: d.ano, salario_minimo: d["Salário mínimo geral"] }));

      // reserva: sem o CSV do salário, deflaciona-se o salário corrente com o fator do consumo (IPC ÷ corrente)
      if (!salarioReal.length) {
        const nominalPorAno = new Map(dadosDuradouros.map(d => [d.ano, d.total]));
        salarioReal = salariosNominais
          .filter(d => totalReal.has(d.ano) && nominalPorAno.get(d.ano))
          .map(d => ({ ano: d.ano, salario_minimo: d.salario_minimo * totalReal.get(d.ano) / nominalPorAno.get(d.ano) }));
        console.info("IPC: salário mínimo real calculado a partir do corrente (CSV do salário não encontrado).");
      }

      return {
        categorias: cats,
        barras,
        salario: salarioReal
      };
    } catch (erro) {
      console.warn("Dados do IPC inutilizáveis (a opção «Sem inflação» fica desativada):", erro);
      return null;
    }
  }

  const IPC = prepararIPC();

  // false = preços correntes («Com inflação») · true = preços constantes de 2025 («Sem inflação»)
  let precosConstantes = false;

  const usaIPC       = () => precosConstantes && !!IPC;
  const catsAtual    = () => usaIPC() ? IPC.categorias : dadosCategorias;
  const barrasAtual  = () => usaIPC() ? IPC.barras     : dadosDuradouros;
  const salarioAtual = () => usaIPC() ? IPC.salario    : salariosNominais;


  /* =====================================================================
     5) ESTADO PARTILHADO E QUADRANTES DE DETALHE
     ===================================================================== */
  let categoriaSelecionada = null;
  let serieSelecionada     = null;

  const graficos = {};

  function modoConsumoAtual() {
    const palco = document.querySelector('.chap[data-grafico="barras area"] .stage');
    return palco ? palco.dataset.modo : "geral";
  }

  function atualizarQuadranteConsumo(ano) {
    const modo = modoConsumoAtual();
    const el = d3.select("#quadrante-consumo");

    const montar = (cor, titulo, anoTxt, destaque, meta) => {
      const rodape = usaIPC() ? `Valores a preços de ${BASE_IPC} (IPC).` : "";

      el.style("border-left", `4px solid ${cor}`).html(`
        <div class="qd-topo">
          <span>${titulo}</span>
          <span class="qd-ano">${anoTxt}</span>
        </div>
        <div class="qd-destaque">${destaque}</div>
        <div class="qd-meta">${meta}</div>
        ${rodape ? `<div class="qd-meta qd-nota">${rodape}</div>` : ""}
      `);
    };

    if (modo === "detalhado") {
      const linha = catsAtual().find(d => d.ano === Math.min(ano, 2024));
      const total = totalDoAno(linha);

      if (categoriaSelecionada) {
        const valor = linha[categoriaSelecionada];
        montar(
          corDaCategoria(categoriaSelecionada),
          NOMES_CURTOS[categoriaSelecionada],
          linha.ano,
          formatarEuros(valor),
          `${nomeDoGrupo(categoriaSelecionada)} ·
           ${formatarPercent(valor / total)} do consumo total (${formatarEuros(total)}).
           Clique no gráfico para limpar a seleção.`,
          ""
        );
      } else {
        montar(
          CORES.total,
          "Detalhe por categoria",
          linha.ano,
          formatarEuros(total),
          `Nenhuma categoria selecionada.
           Clique numa camada do gráfico para ver os detalhes.`,
          ""
        );
      }
      return;
    }

    const linhasBarras = barrasAtual();
    const linhaBarras = linhasBarras.find(d => d.ano === ano) || linhasBarras.at(-1);

    if (serieSelecionada) {
      const label = serieSelecionada === "naoDuradouros" ? "Não duradouros" : "Duradouros";
      const val   = serieSelecionada === "naoDuradouros"
        ? linhaBarras.nao_duradouros
        : linhaBarras.duradouros;

      montar(
        CORES[serieSelecionada],
        label,
        linhaBarras.ano,
        formatarEuros(val),
        `${formatarPercent(val / linhaBarras.total)} do consumo total
         (${formatarEuros(linhaBarras.total)}).
         Clique no gráfico para limpar a seleção.`,
        ""
      );
    } else {
      montar(
        CORES.total,
        "Consumo total das famílias",
        linhaBarras.ano,
        formatarEuros(linhaBarras.total),
        `Não duradouros: ${formatarEuros(linhaBarras.nao_duradouros)}
         (${formatarPercent(linhaBarras.nao_duradouros / linhaBarras.total)}) ·
         Duradouros: ${formatarEuros(linhaBarras.duradouros)}
         (${formatarPercent(linhaBarras.duradouros / linhaBarras.total)}).`,
        ""
      );
    }
  }

  const notaPrecosBolhas = () => usaIPC()
    ? `<div class="qd-meta qd-nota">Valores a preços constantes de ${BASE_IPC} (IPC).</div>`
    : "";

  function atualizarQuadranteBolhas(ano) {
    const linha = catsAtual().find(d => d.ano === ano);
    const total = totalDoAno(linha);
    const el = d3.select("#quadrante-bolhas");

    if (categoriaSelecionada) {
      const valor = linha[categoriaSelecionada];
      const cor = corDaCategoria(categoriaSelecionada);
      el.style("border-left", `4px solid ${cor}`).html(`
        <div class="qd-topo">
          <span>${NOMES_CURTOS[categoriaSelecionada]}</span>
          <span class="qd-ano">${ano}</span>
        </div>
        <div class="qd-destaque">${formatarEuros(valor)}</div>
        <div class="qd-meta">
          ${nomeDoGrupo(categoriaSelecionada)} ·
          ${formatarPercent(valor / total)} do total (${formatarEuros(total)}).
          Clique no gráfico para limpar a seleção.
        </div>
        ${notaPrecosBolhas()}
      `);
    } else {
      const top = [...categorias].sort((a, b) => linha[b] - linha[a])[0];
      el.style("border-left", `4px solid ${CORES.neutro}`).html(`
        <div class="qd-topo">
          <span>Item selecionado</span>
          <span class="qd-ano">${ano}</span>
        </div>
        <div class="qd-destaque">Total: ${formatarEuros(total)}</div>
        <div class="qd-meta">
          Maior peso em ${ano}: ${NOMES_CURTOS[top]} (${formatarPercent(linha[top] / total)}).
          Clique numa bolha para isolar e ver os detalhes.
        </div>
        ${notaPrecosBolhas()}
      `);
    }
  }

  function alternarCategoria(categoria) {
    categoriaSelecionada = (categoriaSelecionada === categoria) ? null : categoria;
    graficos.bolhas.desenhar(graficos.bolhas.anoAtual);
    graficos.area.desenhar(graficos.area.anoAtual);
  }

  document.addEventListener("modo-consumo-alterado", () => {
    if (graficos.barras && graficos.barras.anoAtual != null) {
      atualizarQuadranteConsumo(graficos.barras.anoAtual);
    }
  });


  /* =====================================================================
     6) GRÁFICO 1 — BARRAS EMPILHADAS + LINHA DO TOTAL + MARCOS FIXOS
     ===================================================================== */
  function criarGraficoBarras() {
    const svg    = prepararSVG("svg-barras");
    const margem = { topo: 56, direita: 16, fundo: 30, esquerda: 56 };
    const anos   = dadosDuradouros.map(d => d.ano);

    const x = d3.scaleBand()
      .domain(anos)
      .range([margem.esquerda, LARGURA - margem.direita])
      .padding(0.18);

    const y = d3.scaleLinear()
      // o eixo é o mesmo nas duas vistas (correntes e IPC), para a comparação ser direta
      .domain([0, Math.max(...[dadosDuradouros, IPC ? IPC.barras : []].map(l => d3.max(l, d => d.total) ?? 0)) * 1.12])
      .range([ALTURA - margem.fundo, margem.topo]);

    const centroDoAno = ano => x(ano) + x.bandwidth() / 2;

    svg.append("g")
      .attr("transform", `translate(0, ${ALTURA - margem.fundo})`)
      .call(d3.axisBottom(x)
        .tickValues(anos.filter(ano => ano % 5 === 0))
        .tickSizeOuter(0))
      .call(estilizarEixo);

    svg.append("g")
      .attr("transform", `translate(${margem.esquerda}, 0)`)
      .call(d3.axisLeft(y)
        .ticks(5)
        .tickFormat(valor => valor / 1000 + " mil"))
      .call(estilizarEixo)
      .call(removerLinhaDoEixo);

    const unidade = escreverUnidade(svg, margem);

    const dadosRetangulos = linhas => linhas.flatMap(d => [
      { linha: d, serie: "naoDuradouros", base: 0,                valor: d.nao_duradouros },
      { linha: d, serie: "duradouros",    base: d.nao_duradouros, valor: d.duradouros }
    ]);

    const retangulosDados = dadosRetangulos(dadosDuradouros);

    function textoTooltip(d) {
      let html = `<b>${d.ano}</b>`
               + `<br>Total: ${formatarEuros(d.total)}`
               + `<br>Não duradouros: ${formatarEuros(d.nao_duradouros)}`
               + ` (${formatarPercent(d.nao_duradouros / d.total)})`;

      if (d.alimentacao != null) {
        const subcategorias = [
          ["Alimentação, bebidas e tabaco", "alimentacao"],
          ["Vestuário e calçado",           "vestuario"],
          ["Outros",                        "outros"]
        ];
        subcategorias.forEach(([rotulo, coluna]) => {
          html += `<br>&nbsp;· ${rotulo}: ${formatarEuros(d[coluna])}`
                + ` (${formatarPercent(d[coluna] / d.total)})`;
        });
      }

      html += `<br>Duradouros: ${formatarEuros(d.duradouros)} (${formatarPercent(d.duradouros / d.total)})`;
      if (usaIPC()) html += `<br><i>Preços constantes de ${BASE_IPC} (IPC)</i>`;
      return html;
    }

    const retangulos = svg.append("g")
      .selectAll("rect")
      .data(retangulosDados)
      .join("rect")
        .attr("x",      r => x(r.linha.ano))
        .attr("width",  x.bandwidth())
        .attr("y",      r => y(r.base + r.valor))
        .attr("height", r => y(r.base) - y(r.base + r.valor))
        .attr("fill",   r => CORES[r.serie])
        .attr("rx", 1.5)
        .style("cursor", "pointer")
        .on("mousemove", (evento, r) => mostrarTooltip(evento, textoTooltip(r.linha)))
        .on("mouseleave", esconderTooltip)
        .on("click", (evento, r) => {
          evento.stopPropagation();
          serieSelecionada = (serieSelecionada === r.serie) ? null : r.serie;
          grafico.desenhar(grafico.anoAtual);
        });

    const geradorLinha = d3.line()
      .x(d => centroDoAno(d.ano))
      .y(d => y(d.total));

    const mascaraLinhaTotal = svg.append("clipPath")
      .attr("id", "mascara-barras")
      .append("rect")
        .attr("x", 0)
        .attr("y", 0)
        .attr("width", 0)
        .attr("height", ALTURA);

    const linhaTotal = svg.append("path")
      .attr("d", geradorLinha(dadosDuradouros))
      .attr("clip-path", "url(#mascara-barras)")
      .attr("fill", "none")
      .attr("stroke", CORES.total)
      .attr("stroke-width", 3)
      .attr("pointer-events", "none");

    const pontoTotal = svg.append("circle")
      .attr("r", 5)
      .attr("fill", CORES.total);

    const rotuloTotal = svg.append("text")
      .attr("fill", CORES.total)
      .attr("font-weight", 700)
      .attr("font-size", 13)
      .attr("text-anchor", "end");

    const marcos = desenharMarcos(svg, margem, centroDoAno);

    function atualizarLegenda() {
      d3.selectAll(".legenda .item").classed("apagado", function () {
        return serieSelecionada && this.dataset.serie !== serieSelecionada;
      });
    }

    d3.selectAll(".legenda .item").on("click", function () {
      if (this.closest(".stage").dataset.modo !== "geral") return;
      const serie = this.dataset.serie;
      serieSelecionada = (serie === "total" || serieSelecionada === serie) ? null : serie;
      grafico.desenhar(grafico.anoAtual);
    });

    svg.on("click", () => {
      serieSelecionada = null;
      grafico.desenhar(grafico.anoAtual);
    });

    function desenhar(ano) {
      atualizarLegenda();
      grafico.anoAtual = ano;
      d3.select("#ano-barras").text(ano);
      atualizarQuadranteConsumo(ano);
      if (graficos.salario) graficos.salario.desenhar(ano);
      if (graficos.pesquisa) graficos.pesquisa.sincronizar();

      // dados da vista atual (preços correntes ou constantes)
      const linhasAtuais = barrasAtual();
      retangulos.data(dadosRetangulos(linhasAtuais));
      unidade.text(rotuloUnidade());

      retangulos.style("pointer-events", r => r.linha.ano <= ano ? null : "none");

      atualizarMarcos(marcos, ano);

      suave(retangulos)
        .attr("y",      r => y(r.base + r.valor))
        .attr("height", r => y(r.base) - y(r.base + r.valor))
        .attr("opacity", r => {
          if (r.linha.ano > ano) return 0;
          if (serieSelecionada && serieSelecionada !== r.serie) return OPACIDADE_APAGADO;
          return 1;
        });

      const ultimo = linhasAtuais.filter(d => d.ano <= ano).at(-1);
      const opacidadeTotal = serieSelecionada ? OPACIDADE_LINHA_APAGADA : 1;

      suave(mascaraLinhaTotal).attr("width", centroDoAno(ultimo.ano));
      suave(linhaTotal)
        .attr("d", geradorLinha(linhasAtuais))
        .attr("opacity", opacidadeTotal);

      suave(pontoTotal)
        .attr("cx", centroDoAno(ultimo.ano))
        .attr("cy", y(ultimo.total))
        .attr("opacity", opacidadeTotal);

      suave(rotuloTotal)
        .attr("x", centroDoAno(ultimo.ano) - 10)
        .attr("y", y(ultimo.total) - 12)
        .attr("opacity", opacidadeTotal)
        .call(animarNumero, ultimo.total, formatarEuros);
    }

    const grafico = { anoInicial: 1995, anoFinal: 2025, anoAtual: null, desenhar };
    return grafico;
  }


  /* =====================================================================
     7) GRÁFICO 2 — BOLHAS
     ===================================================================== */
  function criarGraficoBolhas() {
    const svg = prepararSVG("svg-bolhas").attr("viewBox", `0 0 ${LARGURA_BOLHAS} ${ALTURA_BOLHAS}`);

    const LADO = ALTURA_BOLHAS - 20;
    const grupo = svg.append("g");

    const empacotar = d3.pack()
      .size([LADO, LADO])
      .padding(4);

    const RAIO_MINIMO_PARA_TEXTO = 26;

    /* Layout em "elipse": parte do empacotamento circular, espalha-o na horizontal e relaxa-o com
       forças (sem sobreposição) para as bolhas aproveitarem a largura do gráfico; no fim, tudo é
       escalado de forma uniforme para caber na caixa. Resultado: bolhas bem maiores. */
    function posicionarBolhas(hierarquia) {
      const MARGEM = 8;
      const caixaL = LARGURA_BOLHAS - 2 * MARGEM;
      const caixaA = ALTURA_BOLHAS - 2 * MARGEM;
      const esticar = caixaL / caixaA;
      const c = LADO / 2;

      const nos = empacotar(hierarquia).leaves()
        .map(b => ({ data: b.data, r: b.r, x: c + (b.x - c) * esticar, y: b.y }));

      d3.forceSimulation(nos)
        .force("x", d3.forceX(c).strength(0.05))
        .force("y", d3.forceY(c).strength(0.16))
        .force("colisao", d3.forceCollide(n => n.r + 3).iterations(3))
        .stop()
        .tick(300);

      const x0 = d3.min(nos, n => n.x - n.r), x1 = d3.max(nos, n => n.x + n.r);
      const y0 = d3.min(nos, n => n.y - n.r), y1 = d3.max(nos, n => n.y + n.r);
      const k  = Math.min(caixaL / (x1 - x0), caixaA / (y1 - y0));
      const dx = LARGURA_BOLHAS / 2 - k * (x0 + x1) / 2;
      const dy = ALTURA_BOLHAS  / 2 - k * (y0 + y1) / 2;

      return nos.map(n => ({ data: n.data, r: n.r * k, x: n.x * k + dx, y: n.y * k + dy }));
    }

    const estaApagada = categoria => categoriaSelecionada && categoriaSelecionada !== categoria;

    function desenhar(ano) {
      grafico.anoAtual = ano;
      d3.select("#ano-bolhas").text(ano);
      if (graficos.pesquisaBolhas) graficos.pesquisaBolhas.sincronizar();
      if (graficos.sparkBolhas) graficos.sparkBolhas.desenhar(ano);
      atualizarQuadranteBolhas(ano);

      const linha = catsAtual().find(d => d.ano === ano);
      const total = totalDoAno(linha);

      const hierarquia = d3.hierarchy({
        children: categorias.map(categoria => ({ categoria, valor: linha[categoria] }))
      }).sum(d => d.valor);

      const bolhasDados = posicionarBolhas(hierarquia);

      const bolhas = grupo.selectAll("g.bolha")
        .data(bolhasDados, b => b.data.categoria);

      const novas = bolhas.enter()
        .append("g")
          .attr("class", "bolha")
          .attr("transform", b => `translate(${b.x}, ${b.y})`)
          .style("cursor", "pointer")
          .on("click", (evento, b) => {
            evento.stopPropagation();
            alternarCategoria(b.data.categoria);
          });

      novas.append("circle")
        .attr("r", 0)
        .attr("fill", b => corDaCategoria(b.data.categoria));

      novas.append("text")
        .attr("text-anchor", "middle")
        .attr("pointer-events", "none")
        .attr("font-weight", 600);

      const todas = novas.merge(bolhas);

      todas
        .on("mousemove", (evento, b) => mostrarTooltip(evento,
          `<b>${NOMES_CURTOS[b.data.categoria]}</b> · ${nomeDoGrupo(b.data.categoria)}`
          + `<br>${formatarEuros(b.data.valor)}`
          + `<br>${formatarPercent(b.data.valor / total)} do total de ${ano}`))
        .on("mouseleave", esconderTooltip);

      suave(todas)
        .attr("transform", b => `translate(${b.x}, ${b.y})`);

      suave(todas.select("circle"))
        .attr("r", b => b.r)
        .attr("opacity", b => estaApagada(b.data.categoria) ? OPACIDADE_BOLHA_APAGADA : 1);

      todas.select("text").each(function (b) {
        const texto = d3.select(this);
        const categoria = b.data.categoria;

        texto.selectAll("tspan").remove();

        texto
          .attr("fill", corDoTextoSobre(corDaCategoria(categoria)))
          .attr("font-size", limitar(b.r / 3.4, 9, 12))// Tamanho da Fonte
          .attr("opacity", estaApagada(categoria) ? OPACIDADE_LINHA_APAGADA : 1)
          .style("display", b.r > RAIO_MINIMO_PARA_TEXTO ? null : "none");

        texto.append("tspan")// fonte
          .attr("x", 0)
          .attr("dy", "-0.1em") 
          .text(NOMES_CURTOS[categoria]);

        texto.append("tspan") // fonte
          .attr("x", 0)
          .attr("dy", "1.15em")
          .attr("font-weight", 400)
          .text(formatarNumero(b.data.valor));
      });
    }

    svg.on("click", () => {
      if (categoriaSelecionada) alternarCategoria(categoriaSelecionada);
    });

    const grafico = { anoInicial: 1995, anoFinal: 2024, anoAtual: null, desenhar };
    return grafico;
  }


  /* =====================================================================
     8) GRÁFICO 3 — ÁREA EMPILHADA
     ===================================================================== */
  function criarGraficoArea() {
    const svg    = prepararSVG("svg-area");
    const margem = { topo: 56, direita: 20, fundo: 30, esquerda: 56 };
    const anos   = dadosCategorias.map(d => d.ano);

    const x = d3.scaleLinear()
      .domain([anos[0], anos.at(-1)])
      .range([margem.esquerda, LARGURA - margem.direita]);

    const y = d3.scaleLinear()
      .domain([0, Math.max(...[dadosCategorias, IPC ? IPC.categorias : []].map(l => d3.max(l, totalDoAno) ?? 0)) * 1.04])
      .range([ALTURA - margem.fundo, margem.topo]);

    svg.append("g")
      .attr("transform", `translate(0, ${ALTURA - margem.fundo})`)
      .call(d3.axisBottom(x)
        .ticks(6)
        .tickFormat(d3.format("d"))
        .tickSizeOuter(0))
      .call(estilizarEixo);

    svg.append("g")
      .attr("transform", `translate(${margem.esquerda}, 0)`)
      .call(d3.axisLeft(y)
        .ticks(5)
        .tickFormat(valor => valor / 1000 + " mil"))
      .call(estilizarEixo)
      .call(removerLinhaDoEixo);

    const unidade = escreverUnidade(svg, margem);

    const mascara = svg.append("clipPath")
      .attr("id", "mascara-area")
      .append("rect")
        .attr("x", 0)
        .attr("y", 0)
        .attr("height", ALTURA);

    const empilhar = linhas => d3.stack().keys(categorias)(linhas);
    const camadasDados = empilhar(dadosCategorias);

    const geradorArea = d3.area()
      .x(d => x(d.data.ano))
      .y0(d => y(d[0]))
      .y1(d => y(d[1]));

    const camadas = svg.append("g")
      .attr("clip-path", "url(#mascara-area)")
      .selectAll("path")
      .data(camadasDados)
      .join("path")
        .attr("d", geradorArea)
        .attr("fill", camada => corDaCategoria(camada.key))
        .attr("stroke", CORES.fundo)
        .attr("stroke-width", 0.6)
        .style("cursor", "pointer")
        .on("click", (evento, camada) => {
          evento.stopPropagation();
          alternarCategoria(camada.key);
        })
        .on("mouseleave", esconderTooltip)
        .on("mousemove", (evento, camada) => {
          const ratoX = d3.pointer(evento, svg.node())[0];
          const ano   = limitar(Math.round(x.invert(ratoX)), anos[0], grafico.anoAtual);

          const linha = catsAtual().find(d => d.ano === ano);
          const total = totalDoAno(linha);
          const valor = linha[camada.key];

          mostrarTooltip(evento,
            `<b>${NOMES_CURTOS[camada.key]} · ${ano}</b><br>${nomeDoGrupo(camada.key)}`
            + `<br>${formatarEuros(valor)}`
            + `<br>${formatarPercent(valor / total)} do total (${formatarEuros(total)})`);
        });

    const marcos = desenharMarcos(svg, margem, x, true);

    svg.on("click", () => {
      if (categoriaSelecionada) alternarCategoria(categoriaSelecionada);
    });

    function desenhar(ano) {
      grafico.anoAtual = ano;
      atualizarQuadranteConsumo(ano);
      if (graficos.pesquisa) graficos.pesquisa.sincronizar();

      // dados da vista atual (preços correntes ou constantes)
      camadas.data(empilhar(catsAtual()));
      unidade.text(rotuloUnidade());

      suave(mascara).attr("width", x(ano));

      suave(camadas)
        .attr("d", geradorArea)
        .attr("opacity", camada =>
          categoriaSelecionada && categoriaSelecionada !== camada.key ? OPACIDADE_APAGADO : 1);

      atualizarMarcos(marcos, ano);
    }

    const grafico = { anoInicial: 1995, anoFinal: 2024, anoAtual: null, desenhar };
    return grafico;
  }


  /* =====================================================================
     9) TREEMAP IDF 2022 (D3.js v7) — ÁREA PROPORCIONAL À DESPESA (€)
        9.1 limpeza dos dados · 9.2 hierarquia · 9.3 desenho · 9.4 lista de categorias
     ===================================================================== */
  function criarTreemapIDF2022() {
    const svgEl = document.getElementById("svg-heatmap-idf2022");
    const resumoEl = document.getElementById("idf-resumo-2022");
    if (!svgEl) return;

    if (!Array.isArray(dadosIDF2022) || dadosIDF2022.length === 0) {
      if (resumoEl) {
        resumoEl.textContent =
          "Não foi possível carregar o CSV do IDF 2022 via servidor local (verifique data/dados_IDF-2022.csv).";
      }
      return;
    }

    /* ---------- 9.1 LIMPEZA DOS DADOS ---------- */

    // € — diferença mínima (pai − filhos) para mostrar "Não discriminado"
    const RESTO_MINIMO = 5;

    function parseNumPT(val) {
      if (val == null) return null;

      const s = String(val).replace(/€/g, "").trim();

      // "null" = valor confidencial/ausente
      if (!s || /^(x|§|-|null|portugal|unidade.*)$/i.test(s)) return null;

      let normalizado = s.replace(/\s+/g, "");

      if (normalizado.includes(",")) {
        // 12,9 → 12.9
        normalizado = normalizado.replace(/\./g, "").replace(",", ".");
      } else if (/^\d{1,3}(\.\d{3})+$/.test(normalizado)) {
        // 23.900 → 23900
        normalizado = normalizado.replace(/\./g, "");
      }

      const n = Number(normalizado);
      return Number.isFinite(n) ? n : null;
    }

    let totalAgregado = null;

    // evita códigos duplicados
    const porCodigo = new Map();

    dadosIDF2022.forEach(row => {
      // colunas: código, designação, €, %
      const cols = Object.values(row);
      const codigo = String(cols[0] ?? "").trim();

      // ignora linhas sem código COICOP
      if (!/^\d{1,2}(\.\d+)*$/.test(codigo)) return;

      // corrige espaços duplos
      const designacao = String(cols[1] ?? "").replace(/\s+/g, " ").trim();
      const eur = parseNumPT(cols[2]);
      const pct = parseNumPT(cols[3]);

      // linha TOTAL
      if (codigo === "0") {
        totalAgregado = eur;
        return;
      }

      // descarta null e zeros
      if (!designacao || eur == null || eur <= 0) return;

      // 1 divisão · 2 grupo · 3 classe · 4 subclasse
      const nivel = codigo.split(".").length;

      porCodigo.set(codigo, {
        codigo,
        nivel,
        divisao: codigo.slice(0, 2),
        grupo: codigo.split(".").slice(0, 2).join("."),   // ex.: 01.1.1.3 → 01.1
        designacao,
        eur,
        pct
      });
    });

    const registos = [...porCodigo.values()];

    const divisoes = registos
      .filter(d => d.nivel === 1)
      .sort((a, b) => d3.ascending(a.codigo, b.codigo));

    if (divisoes.length === 0) {
      if (resumoEl) resumoEl.textContent =
        "O ficheiro dados_IDF-2022 foi lido, mas não contém valores numéricos válidos em euros.";
      return;
    }

    const somaDivisoes = d3.sum(divisoes, d => d.eur);
    if (totalAgregado == null) totalAgregado = somaDivisoes;

    if (Math.abs(somaDivisoes - totalAgregado) > 1) {
      console.warn(`IDF 2022: soma das divisões (${somaDivisoes}) ≠ total (${totalAgregado}).`);
    }

    /* ---------- 9.2 HIERARQUIA E CORES ---------- */
    const nomeDivisao = cod => {
      const i = +cod - 1;
      return NOMES_CURTOS[categorias[i]]
        || divisoes.find(d => d.codigo === cod)?.designacao
        || cod;
    };

    // Mesma lógica de cor do resto do site: divisões 01–05 rosa (não duradouros), 06–13 amarelo (duradouros),
    // um pouco escurecida para os tons mais claros não se confundirem com o fundo
    const ESCURECER = 0.4;
    const corDivisao = cod =>
      d3.color(corDaCategoria(categorias[+cod - 1]) || CORES.neutro).darker(ESCURECER).formatHex();
    const clarear = cor => d3.interpolateRgb(cor, "#ffffff")(0.25);
    const pctDe = d => d.pct != null ? d.pct : d.eur / totalAgregado * 100;

    // Acrescenta um bloco "Não discriminado" quando os filhos não somam o valor do pai
    // (valores confidenciais / arredondamentos)
    function juntarResto(pai, filhos) {
      const resto = pai.eur - d3.sum(filhos, f => f.eur);

      if (resto >= RESTO_MINIMO) {
        filhos.push({
          codigo: pai.codigo + ".*",
          nivel: pai.nivel + 1,
          divisao: pai.divisao,
          grupo: pai.nivel === 2 ? pai.codigo : pai.codigo + ".*",
          designacao: "Não discriminado (valores confidenciais ou arredondamentos)",
          eur: resto,
          pct: null,
          residual: true
        });
      }

      return filhos;
    }

    const TODAS = "todas";

    // "Todas as categorias": as 13 divisões e, dentro de cada uma, as suas subclasses
    function construirArvoreTodas() {
      return {
        children: divisoes.map(divisao => {
          const subclasses = registos
            .filter(r => r.nivel === 4 && r.divisao === divisao.codigo)
            .map(r => ({ ...r }));

          return { ...divisao, children: juntarResto(divisao, subclasses) };
        })
      };
    }

    // Árvore de uma categoria: os seus grupos e, dentro de cada grupo, as subclasses
    function construirArvore(codigoDivisao) {
      if (codigoDivisao === TODAS) return construirArvoreTodas();

      const divisao = divisoes.find(d => d.codigo === codigoDivisao);

      const grupos = registos
        .filter(r => r.nivel === 2 && r.divisao === codigoDivisao)
        .map(grupo => {
          const subclasses = registos
            .filter(r => r.nivel === 4 && r.grupo === grupo.codigo)
            .map(r => ({ ...r }));

          return subclasses.length > 0
            ? { ...grupo, children: juntarResto(grupo, subclasses) }
            : { ...grupo };
        });

      return { ...divisao, children: juntarResto(divisao, grupos) };
    }

    // Categoria escolhida na lista (começa em "Todas as categorias")
    let divisaoAtiva = TODAS;
    let spark = null;               // sparkline da coluna da esquerda (criada em 9.4)
    const ANO_IDF = 2022;
    let itemFixado = null;

    // O treemap só se "constrói" quando o utilizador chega a ele, sempre que lá chega (ver o fim desta função)
    let jaVisto = false;

    // Animação "construir uma parede": os blocos aparecem um a um, do maior para o menor
    const CONSTRUCAO_PASSO_MAX = 15;     // ms entre blocos
    const CONSTRUCAO_TOTAL_MAX = 1200;   // ms até começar o último bloco, por muitos que sejam
    const CONSTRUCAO_DURACAO = 260;      // ms que cada bloco demora a "assentar"
    const CONSTRUCAO_QUEDA = 10;         // px que cada bloco cai até ao seu lugar

    function construirParede(nos) {
      // A área de uma faixa é sempre maior que a dos blocos lá dentro, por isso aparece antes deles
      const ordem = nos.data()
        .slice()
        .sort((a, b) => b.value - a.value);

      const posicao = new Map(ordem.map((d, i) => [d, i]));
      const passo = Math.min(CONSTRUCAO_PASSO_MAX, CONSTRUCAO_TOTAL_MAX / ordem.length);

      nos
        .style("opacity", 0)
        .attr("transform", d => `translate(${d.x0}, ${d.y0 - CONSTRUCAO_QUEDA})`)
        .transition()
          .delay(d => posicao.get(d) * passo)
          .duration(CONSTRUCAO_DURACAO)
          .ease(d3.easeCubicOut)
          .style("opacity", 1)
          .attr("transform", d => `translate(${d.x0}, ${d.y0})`);
    }

    /* ---------- 9.3 DESENHO ---------- */
    function quebrar(texto, max, nMax) {
      const linhas = [];
      let atual = "";

      texto.split(" ").forEach(p => {
        const teste = atual ? atual + " " + p : p;
        if (teste.length <= max || !atual) atual = teste;
        else {
          linhas.push(atual);
          atual = p;
        }
      });

      if (atual) linhas.push(atual);

      let saida = linhas.slice(0, nMax);
      if (linhas.length > nMax) saida[nMax - 1] += "…";

      return saida.map(l => l.length > max ? l.slice(0, Math.max(1, max - 1)) + "…" : l);
    }

    const pertence = d =>
      !itemFixado
      || itemFixado.codigo === d.data.codigo
      || itemFixado.codigo === d.data.grupo && itemFixado.nivel === 2
      || itemFixado.codigo === d.data.divisao && itemFixado.nivel === 1;

    // Card de resumo da coluna da esquerda (mesmo modelo dos outros gráficos)
    function montarResumo({ cor, titulo, destaque, meta }) {
      resumoEl.style.borderLeft = `4px solid ${cor}`;
      resumoEl.innerHTML = `
        <div class="qd-topo">
          <span>${titulo}</span>
          <span class="qd-ano">${ANO_IDF}</span>
        </div>
        <div class="qd-destaque">${destaque}</div>
        <div class="qd-meta">${meta}</div>`;
    }

    function atualizarResumo(raiz) {
      if (!resumoEl) return;

      if (itemFixado) {
        montarResumo({
          cor: corDivisao(itemFixado.divisao),
          titulo: `${itemFixado.codigo} · ${itemFixado.designacao}`,
          destaque: `${formatarEuroUnid(itemFixado.eur)}/ano`,
          meta: `${formatoPT.format(".1f")(pctDe(itemFixado))} % do total de ${formatarEuroUnid(totalAgregado)}. ` +
                `Clique novamente para limpar.`
        });
        return;
      }

      const maior = raiz.leaves()
        .filter(d => !d.data.residual)
        .sort((a, b) => d3.descending(a.data.eur, b.data.eur))[0]?.data;

      const divisao = raiz.data;
      const todas = divisaoAtiva === TODAS;

      const parte = todas
        ? `Despesa média por agregado familiar.`
        : `${formatoPT.format(".1f")(pctDe(divisao))} % do total de ${formatarEuroUnid(totalAgregado)}.`;

      montarResumo({
        cor: todas ? CORES.total : corDivisao(divisao.codigo),
        titulo: todas ? "Todas as categorias" : nomeDivisao(divisao.codigo),
        destaque: `${formatarEuroUnid(todas ? totalAgregado : divisao.eur)}/ano`,
        meta: parte + (maior
          ? ` Maior rubrica: <b>${maior.designacao}</b> (${formatarEuroUnid(maior.eur)} · ${formatoPT.format(".1f")(pctDe(maior))} %).`
          : "")
      });
    }

    function renderizar(animar) {
      const svg = d3.select(svgEl);
      // O tamanho vem da coluna do gráfico no palco (definida no CSS)
      const largura = Math.max(320, svgEl.clientWidth || window.innerWidth * 0.6);
      const altura = Math.max(360, svgEl.clientHeight || window.innerHeight * 0.7);
      const estreito = largura < 760;
      const margem = { topo: 6, fundo: 6 };   // legenda e título estão no HTML
      const alturaArea = altura - margem.topo - margem.fundo;

      const raiz = d3.hierarchy(construirArvore(divisaoAtiva))
        .sum(d => d.children ? 0 : d.eur)
        .sort((a, b) => b.value - a.value);

      const ALTURA_TITULO = 22;

      d3.treemap()
        .size([largura, alturaArea])
        .paddingInner(2)
        .paddingOuter(0)
        // a faixa do título (22px) só existe se o bloco tiver altura para ela e para os filhos;
        // senão os filhos eram empurrados para fora do treemap
        .paddingTop(d => d.depth === 1 && d.children && d.y1 - d.y0 >= ALTURA_TITULO + 12
          ? ALTURA_TITULO : 0)
        // margem de 2px à volta dos filhos, só se a faixa tiver mais de 6px nessa direção
        .paddingLeft(d => d.depth === 1 && d.children && d.x1 - d.x0 > 6 ? 2 : 0)
        .paddingRight(d => d.depth === 1 && d.children && d.x1 - d.x0 > 6 ? 2 : 0)
        .paddingBottom(d => d.depth === 1 && d.children && d.y1 - d.y0 > 6 ? 2 : 0)
        .round(true)(raiz);

      atualizarResumo(raiz);

      svg.attr("viewBox", `0 0 ${largura} ${altura}`);

      svg.selectAll("*").remove();

      const tituloTotal = document.getElementById("idf-total-titulo");
      if (tituloTotal) tituloTotal.textContent = formatarEuroUnid(totalAgregado);

      // Só o quadrado exterior do treemap tem cantos arredondados: cada bloco arredonda
      // apenas os cantos que tocam num canto exterior, com um raio que desconta o recuo
      // (padding), para as curvas ficarem concêntricas
      const RAIO_EXTERIOR = 16;

      function raiosDosCantos(d) {
        const raio = (dx, dy) => {
          const r = RAIO_EXTERIOR - Math.max(dx, dy);
          return r >= 1 ? r : 0;
        };
        const esq = d.x0, dir = largura - d.x1, cima = d.y0, baixo = alturaArea - d.y1;
        const limite = Math.min(d.x1 - d.x0, d.y1 - d.y0) / 2;

        return [raio(esq, cima), raio(dir, cima), raio(dir, baixo), raio(esq, baixo)]
          .map(r => Math.min(r, limite));
      }

      // retângulo w×h com raios próprios em cada canto: [sup. esq., sup. dir., inf. dir., inf. esq.]
      function retanguloCantos(w, h, [a, b, c, e]) {
        return `M${a},0 H${w - b}` + (b ? ` A${b},${b} 0 0 1 ${w},${b}` : "") +
               ` V${h - c}` + (c ? ` A${c},${c} 0 0 1 ${w - c},${h}` : "") +
               ` H${e}` + (e ? ` A${e},${e} 0 0 1 0,${h - e}` : "") +
               ` V${a}` + (a ? ` A${a},${a} 0 0 1 ${a},0` : "") + " Z";
      }

      // Blocos muito finos num canto não têm espaço para o raio: este recorte com a mesma
      // curva exterior apara só esses (os outros já ficam dentro da curva)
      svg.append("defs")
        .append("clipPath")
          .attr("id", "recorte-treemap-idf")
        .append("rect")
          .attr("width", largura)
          .attr("height", alturaArea)
          .attr("rx", RAIO_EXTERIOR);

      const grelha = svg.append("g")
        .attr("transform", `translate(0, ${margem.topo})`)
        .attr("clip-path", "url(#recorte-treemap-idf)");

      // Corta o texto com "…" até caber na largura disponível (medida real, não estimada)
      function ajustarTexto(sel, larguraMax) {
        const el = sel.node();
        const original = el.textContent;
        if (!el.getComputedTextLength || el.getComputedTextLength() <= larguraMax) return true;

        let n = original.replace(/…$/, "").length;
        while (n > 1) {
          n--;
          el.textContent = original.slice(0, n).trimEnd() + "…";
          if (el.getComputedTextLength() <= larguraMax) return true;
        }
        sel.remove();
        return false;
      }

      const nos = grelha.selectAll("g.no-idf")
        .data(raiz.descendants().filter(d => d.depth > 0), d => d.data.codigo)
        .join("g")
          .attr("class", "no-idf")
          .attr("transform", d => `translate(${d.x0}, ${d.y0})`)
          .attr("tabindex", 0)
          .attr("role", "button")
          .attr("aria-label", d => `${d.data.designacao}: ${formatarEuroUnid(d.data.eur)} por ano`)
          .on("mousemove", (evento, d) => {
            const div = d.data.nivel === 1
              ? ""
              : `<br><span>Divisão: ${nomeDivisao(d.data.divisao)}</span>`;

            mostrarTooltip(evento,
              `<b>2022 · COICOP ${d.data.residual ? d.data.divisao : d.data.codigo}</b><br>` +
              `${d.data.designacao}${div}<br>` +
              `<b>${formatarEuroUnid(d.data.eur)}/ano</b>` +
              `<br>Peso: ${formatoPT.format(".1f")(pctDe(d.data))}\u00a0%`);
          })
          .on("mouseleave", esconderTooltip)
          .on("click", (evento, d) => {
            evento.stopPropagation();
            alternarFixado(d.data);
          })
          .on("keydown", (evento, d) => {
            if (evento.key === "Enter" || evento.key === " ") {
              evento.preventDefault();
              alternarFixado(d.data);
            }
          });

      nos.each(function (d) {
        const g = d3.select(this);
        const w = d.x1 - d.x0;
        const h = d.y1 - d.y0;

        // divisão com filhos (cabeçalho)
        const ehBanda = !!d.children;

        const base = corDivisao(d.data.divisao);
        const fundo = d.data.residual ? "#dcdcd6"
                    : ehBanda || d.depth === 1 ? base
                    : clarear(base);
        const fg = corDoTextoSobre(fundo);

        g.append("path")
          .attr("class", "forma-idf")
          .attr("d", retanguloCantos(w, h, raiosDosCantos(d)))
          .attr("fill", fundo)
          .attr("stroke", itemFixado && itemFixado.codigo === d.data.codigo
            ? CORES.titulo
            : CORES.fundo)
          .attr("stroke-width", itemFixado && itemFixado.codigo === d.data.codigo
            ? 3
            : 1)
          .attr("opacity", pertence(d) ? 1 : 0.3);

        // cabeçalho da categoria ("Todas") ou do grupo (uma categoria)
        if (ehBanda) {
          const titulo = d.data.nivel === 1 ? nomeDivisao(d.data.codigo) : d.data.designacao;
          const max = Math.floor((w - 10) / 6.4);

          if (max >= 4 && h >= ALTURA_TITULO + 12) {
            const cab = g.append("text")
              .attr("x", 6)
              .attr("y", 15)
              .attr("fill", fg)
              .attr("font-size", 11)
              .attr("font-weight", 900)
              .attr("opacity", pertence(d) ? 1 : 0.3)
              .text(quebrar(
                `${titulo} · ${formatarEuroUnid(d.data.eur)}`,
                max,
                1
              )[0]);
            ajustarTexto(cab, w - 12);
          }
          return;
        }

        // em "Todas" as células são mais pequenas, por isso o texto também
        const tam = divisaoAtiva === TODAS ? 11 : 12;
        const lh = tam * 1.25;
        const maxChars = Math.floor((w - 12) / (tam * 0.56));
        const cabem = Math.floor((h - 8) / lh);

        // célula pequena: só tooltip
        if (cabem < 1 || maxChars < 4) return;

        const comValor = cabem >= 2;

        const linhas = quebrar(
          d.data.designacao,
          maxChars,
          Math.min(cabem - (comValor ? 1 : 0), 3)
        );

        const txt = g.append("g").attr("opacity", pertence(d) ? 1 : 0.3);

        linhas.forEach((t, i) =>
          ajustarTexto(txt.append("text")
            .attr("x", 6)
            .attr("y", 4 + tam + i * lh)
            .attr("fill", fg)
            .attr("font-size", tam)
            .text(t), w - 12));

        if (comValor) {
          txt.append("text")
            .attr("x", 6)
            .attr("y", 4 + tam + linhas.length * lh)
            .attr("fill", fg)
            .attr("font-size", tam)
            .attr("font-weight", 900)
            .text(formatarEuroUnid(d.data.eur));
          // um valor cortado ("1 2…") enganaria: se não couber, fica só no tooltip
          const valor = txt.select("text:last-child").node();
          if (valor.getComputedTextLength && valor.getComputedTextLength() > w - 12) valor.remove();
        }
      });

      if (!jaVisto) {
        // ainda escondido: espera que o utilizador faça scroll até ao treemap
        nos.style("opacity", 0);
      } else if (animar) {
        construirParede(nos);
      }

      svg.on("click", () => {
        if (itemFixado) {
          itemFixado = null;
          renderizar(false);
        }
      });

      /* legenda: cores das categorias (a mesma lógica das bolhas e das barras), na coluna da esquerda */
      const itens = divisaoAtiva === TODAS
        ? [
            { cor: corDivisao("01"), texto: "Não duradouros (divisões 01–05)" },
            { cor: corDivisao("06"), texto: "Duradouros (divisões 06–13)" }
          ]
        : [
            {
              cor: corDivisao(divisaoAtiva),
              texto: `${nomeDivisao(divisaoAtiva)} · ${nomeDoGrupo(categorias[+divisaoAtiva - 1])}`
            }
          ];

      if (raiz.leaves().some(d => d.data.residual)) {
        itens.push({ cor: "#dcdcd6", texto: "Não discriminado" });
      }

      const legendaEl = document.getElementById("idf-legenda");
      if (legendaEl) {
        legendaEl.innerHTML = itens
          .map(it => `<span class="item"><i style="background:${it.cor}"></i>${it.texto}</span>`)
          .join("");
      }

      if (spark) spark.desenhar(ANO_IDF);
    }

    function alternarFixado(dado) {
      itemFixado = itemFixado && itemFixado.codigo === dado.codigo ? null : dado;
      esconderTooltip();
      renderizar(false);
    }

    /* ---------- 9.4 FILTRO DE CATEGORIAS (caixa de pesquisa) + SPARKLINE ---------- */
    const entradaIDF = document.getElementById("busca-idf");
    const listaIDF   = document.getElementById("lista-busca-idf");

    if (entradaIDF && listaIDF) {
      criarCombobox({
        entrada: entradaIDF,
        lista: listaIDF,
        opcoes: () => divisoes.map(d => ({
          valor: d.codigo,
          texto: nomeDivisao(d.codigo),
          sub: `${formatarEuroUnid(d.eur)}/ano`,
          cor: corDivisao(d.codigo),
          busca: `${nomeDivisao(d.codigo)} ${d.designacao}`
        })),
        selecionado: () => divisaoAtiva === TODAS ? null : divisaoAtiva,
        aplicar: opcao => {
          divisaoAtiva = opcao ? opcao.valor : TODAS;
          itemFixado = null;
          renderizar(true);
        },
        placeholder: () => "Pesquisar categoria (Geral)"
      });
    }

    // Consumo nacional (preços correntes, como o IDF) da categoria escolhida, com 2022 em destaque
    const valorNacional = linha => divisaoAtiva === TODAS ? totalDoAno(linha) : linha[categorias[+divisaoAtiva - 1]];

    spark = criarSparkline({
      prefixo: "st",
      anos: [1995, 2024],
      serie: () => dadosCategorias.map(d => ({ ano: d.ano, valor: valorNacional(d) })),
      formatarValor: formatarEuros,
      rotulo: () => divisaoAtiva === TODAS ? "Consumo nacional" : `Consumo nacional · ${nomeDivisao(divisaoAtiva)}`,
      nota: () => "preços correntes · ano do inquérito em destaque",
      meta: (ultimo, serie) =>
        `${ultimo.ano}: <b>${formatarDecimal(ultimo.valor / serie[0].valor)}×</b> o valor de 1995`,
      tooltip: (reg, anterior) =>
        `<b>${reg.ano}</b><br>${formatarEuros(reg.valor)}` + textoVariacao(reg, anterior)
    });

    renderizar(true);
    window.addEventListener("resize", () => renderizar(false));

    // Constrói a parede sempre que o treemap volta ao ecrã: quando sai por completo,
    // os blocos são escondidos, para a animação repetir na próxima entrada
    const observador = new IntersectionObserver(entradas => {
      const { intersectionRatio, isIntersecting } = entradas[0];

      if (!jaVisto && isIntersecting && intersectionRatio >= 0.3) {
        jaVisto = true;
        renderizar(true);
      } else if (jaVisto && !isIntersecting) {
        jaVisto = false;
        d3.select(svgEl).selectAll("g.no-idf")
          .interrupt()
          .style("opacity", 0);
      }
    }, { threshold: [0, 0.3] });

    observador.observe(svgEl);
  }


  /* =====================================================================
     9.5) CAIXA DE PESQUISA REUTILIZÁVEL (combobox): consumo, bolhas e treemap
     ===================================================================== */
  // sem acentos e em minúsculas: "habitacao" encontra "Habitação"
  function normalizarTexto(texto) {
    return String(texto).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  /* opcoes(): [{ valor, texto, sub, cor, busca }] · selecionado(): valor | null
     aplicar(opcao | null): aplica o filtro · placeholder(): texto da caixa vazia */
  function criarCombobox({ entrada, lista, opcoes, selecionado, aplicar, placeholder }) {
    let visiveis = [];
    let ativo = -1;

    const idItem = k => `op-${lista.id}-${k}`;

    function abrir(aberta) {
      lista.hidden = !aberta;
      entrada.setAttribute("aria-expanded", aberta);
      if (!aberta) entrada.removeAttribute("aria-activedescendant");
    }

    function marcarAtivo(k) {
      ativo = k;
      lista.querySelectorAll("li[role=option]").forEach((li, n) => li.classList.toggle("ativo", n === k));
      if (k >= 0) {
        entrada.setAttribute("aria-activedescendant", idItem(k));
        lista.querySelector("#" + idItem(k))?.scrollIntoView({ block: "nearest" });
      }
    }

    function desenharLista(filtrar) {
      const consulta = filtrar ? normalizarTexto(entrada.value.trim()) : "";
      visiveis = opcoes().filter(o => !consulta || normalizarTexto(o.busca ?? `${o.texto} ${o.sub ?? ""}`).includes(consulta));
      const atual = selecionado();

      lista.innerHTML = visiveis.length
        ? visiveis.map((o, k) => `
            <li role="option" id="${idItem(k)}" data-k="${k}" aria-selected="${o.valor === atual}">
              <i style="background:${o.cor}"></i>
              <span><b>${o.texto}</b>${o.sub ? `<small>${o.sub}</small>` : ""}</span>
            </li>`).join("")
        : `<li class="vazio" role="presentation">Nenhuma categoria encontrada</li>`;

      marcarAtivo(visiveis.findIndex(o => o.valor === atual));
    }

    function escolher(opcao) {
      aplicar(opcao);
      entrada.value = opcao ? opcao.texto : "";
      abrir(false);
    }

    // mostra na caixa o que está isolado (também quando se clica no gráfico)
    function sincronizar() {
      entrada.placeholder = placeholder();
      if (document.activeElement === entrada) return;
      const atual = opcoes().find(o => o.valor === selecionado());
      entrada.value = atual ? atual.texto : "";
    }

    entrada.addEventListener("focus", () => { entrada.select(); desenharLista(false); abrir(true); });
    entrada.addEventListener("click", () => { if (lista.hidden) { desenharLista(false); abrir(true); } });

    entrada.addEventListener("input", () => {
      // caixa vazia (ou "x" do campo de pesquisa) = limpar o filtro
      if (!entrada.value && selecionado() != null) {
        escolher(null);
        entrada.focus();
        return;
      }
      desenharLista(true);
      abrir(true);
      if (visiveis.length) marcarAtivo(0);
    });

    entrada.addEventListener("keydown", evento => {
      if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
        evento.preventDefault();
        if (lista.hidden) { desenharLista(false); abrir(true); }
        if (!visiveis.length) return;
        const passo = evento.key === "ArrowDown" ? 1 : -1;
        marcarAtivo((ativo + passo + visiveis.length) % visiveis.length);
      } else if (evento.key === "Enter") {
        if (!lista.hidden && visiveis[ativo]) { evento.preventDefault(); escolher(visiveis[ativo]); }
      } else if (evento.key === "Escape") {
        abrir(false);
        sincronizar();
      }
    });

    // mousedown (e não click) para correr antes de a caixa perder o foco
    lista.addEventListener("mousedown", evento => {
      const li = evento.target.closest("li[role=option]");
      if (!li) return;
      evento.preventDefault();
      escolher(visiveis[+li.dataset.k]);
    });

    entrada.addEventListener("blur", () => { abrir(false); sincronizar(); });

    sincronizar();
    return { sincronizar, fechar: () => abrir(false) };
  }

  // as 13 categorias, para as pesquisas das bolhas e do detalhado
  const opcoesCategorias = () => categorias.map(c => ({
    valor: c, texto: NOMES_CURTOS[c], sub: nomeDoGrupo(c), cor: corDaCategoria(c),
    busca: `${NOMES_CURTOS[c]} ${c}`
  }));

  function redesenharCategorias() {
    graficos.bolhas.desenhar(graficos.bolhas.anoAtual);
    graficos.area.desenhar(graficos.area.anoAtual);
  }

  // Consumo: no Geral procura entre os grupos; no Detalhado, entre as 13 categorias
  function criarPesquisaConsumo() {
    const entrada = document.getElementById("busca-consumo");
    const lista   = document.getElementById("lista-busca");
    if (!entrada || !lista) return null;

    const GRUPOS = [
      { valor: "naoDuradouros", texto: "Não duradouros", cor: CORES.naoDuradouros,
        sub: "Inclui " + GRUPO_NAO_DURADOURO.map(c => NOMES_CURTOS[c]).join(", ") },
      { valor: "duradouros",    texto: "Duradouros",     cor: CORES.duradouros,
        sub: "Inclui " + GRUPO_DURADOURO.map(c => NOMES_CURTOS[c]).join(", ") }
    ];

    const modo = () => modoConsumoAtual();

    const caixa = criarCombobox({
      entrada, lista,
      opcoes: () => modo() === "detalhado" ? opcoesCategorias() : GRUPOS,
      selecionado: () => modo() === "detalhado" ? categoriaSelecionada : serieSelecionada,
      aplicar: opcao => {
        const valor = opcao ? opcao.valor : null;
        if (modo() === "detalhado") {
          categoriaSelecionada = valor;
          redesenharCategorias();
        } else {
          serieSelecionada = valor;
          graficos.barras.desenhar(graficos.barras.anoAtual);
        }
      },
      placeholder: () => modo() === "detalhado"
        ? "Pesquisar categoria (ex.: saúde, transportes)"
        : "Pesquisar grupo (ex.: duradouros, vestuário)"
    });

    // ao mudar Geral/Detalhado, as opções mudam
    document.addEventListener("modo-consumo-alterado", () => {
      entrada.value = "";
      caixa.fechar();
      caixa.sincronizar();
    });

    return caixa;
  }

  // Bolhas: pesquisa entre as 13 categorias (a mesma seleção do Detalhado)
  function criarPesquisaBolhas() {
    const entrada = document.getElementById("busca-bolhas");
    const lista   = document.getElementById("lista-busca-bolhas");
    if (!entrada || !lista) return null;

    return criarCombobox({
      entrada, lista,
      opcoes: opcoesCategorias,
      selecionado: () => categoriaSelecionada,
      aplicar: opcao => {
        categoriaSelecionada = opcao ? opcao.valor : null;
        redesenharCategorias();
      },
      placeholder: () => "Pesquisar categoria (ex.: saúde, transportes)"
    });
  }


  /* =====================================================================
     10) SPARKLINE REUTILIZÁVEL — salário mínimo, bolhas e treemap
         Cada bloco da coluna esquerda tem: rótulo + nota · valor · linha · resumo.
         Os elementos têm os ids  <prefixo>-svg / -rotulo / -nota / -valor / -meta
     ===================================================================== */
  function criarSparkline(cfg) {
    const p  = cfg.prefixo;
    const el = document.getElementById(`${p}-svg`);
    if (!el) return null;

    const L = 320, A = 70;
    const margem = { topo: 8, direita: 8, fundo: 8, esquerda: 8 };
    const idMascara = `mascara-${p}`;

    const svg = d3.select(el).attr("viewBox", `0 0 ${L} ${A}`);

    const x = d3.scaleLinear().domain(cfg.anos).range([margem.esquerda, L - margem.direita]);
    const y = d3.scaleLinear().range([A - margem.fundo, margem.topo]);
    const gerador = d3.line().defined(d => d.valor != null).x(d => x(d.ano)).y(d => y(d.valor));

    // linha completa em cinza (o que ainda não aconteceu) e linha verde até ao ano atual
    const linhaFundo = svg.append("path")
      .attr("fill", "none")
      .attr("stroke", CORES.neutro)
      .attr("stroke-width", 2)
      .attr("stroke-linejoin", "round");

    const mascara = svg.append("clipPath").attr("id", idMascara)
      .append("rect").attr("x", 0).attr("y", 0).attr("width", 0).attr("height", A);

    const linhaVerde = svg.append("path")
      .attr("clip-path", `url(#${idMascara})`)
      .attr("fill", "none")
      .attr("stroke", CORES.total)
      .attr("stroke-width", 2.5)
      .attr("stroke-linejoin", "round");

    const ponto = svg.append("circle")
      .attr("r", 5)
      .attr("fill", CORES.titulo)
      .attr("stroke", CORES.fundo)
      .attr("stroke-width", 1.5);

    let serieAtual = [];
    let primeira = true;                       // no 1.º desenho não há transição (evita saltos)
    const anima = selecao => primeira ? selecao : suave(selecao);

    // passar o cursor mostra o valor de qualquer ano já "percorrido"
    svg.append("rect")
      .attr("width", L).attr("height", A).attr("fill", "transparent")
      .on("mousemove", evento => {
        const ano = limitar(Math.round(x.invert(d3.pointer(evento, el)[0])), cfg.anos[0], grafico.anoAtual ?? cfg.anos[0]);
        const reg = serieAtual.find(d => d.ano === ano);
        if (!reg || reg.valor == null) return;
        mostrarTooltip(evento, cfg.tooltip(reg, serieAtual.find(d => d.ano === ano - 1)));
      })
      .on("mouseleave", esconderTooltip);

    function desenhar(ano) {
      const serie = cfg.serie();
      const ultimo = serie.filter(d => d.ano <= ano && d.valor != null).at(-1);
      if (!ultimo) return;

      serieAtual = serie;
      grafico.anoAtual = ano;

      // a escala cobre as séries das duas vistas, para a linha "subir" ou "descer" ao mudar de vista
      const valores = (cfg.dominioY ? cfg.dominioY() : serie.map(d => d.valor)).filter(v => v != null);
      y.domain([d3.min(valores) * 0.9, d3.max(valores)]);

      anima(linhaFundo).attr("d", gerador(serie));
      anima(linhaVerde).attr("d", gerador(serie));
      anima(mascara).attr("width", x(ultimo.ano));
      anima(ponto).attr("cx", x(ultimo.ano)).attr("cy", y(ultimo.valor));

      d3.select(`#${p}-valor`).transition().duration(DURACAO).ease(d3.easeCubicOut)
        .call(animarNumero, ultimo.valor, cfg.formatarValor);

      d3.select(`#${p}-rotulo`).text(cfg.rotulo());
      d3.select(`#${p}-nota`).text(cfg.nota());
      d3.select(`#${p}-meta`).html(cfg.meta(ultimo, serie));

      primeira = false;
    }

    const grafico = { anoAtual: null, desenhar };
    return grafico;
  }

  // Variação em relação ao ano anterior (para os tooltips)
  const textoVariacao = (reg, anterior) =>
    anterior && anterior.valor ? `<br>${formatarVariacao(reg.valor / anterior.valor - 1)} face a ${anterior.ano}` : "";

  const notaPrecos = () => usaIPC() ? `a preços de ${BASE_IPC} (IPC)` : "preços correntes";

  // Salário mínimo (acompanha «Com inflação» / «Sem inflação»)
  function criarSparklineSalario() {
    return criarSparkline({
      prefixo: "sm",
      anos: [1995, 2025],
      serie: () => salarioAtual().map(d => ({ ano: d.ano, valor: d.salario_minimo })),
      dominioY: () => [...salariosNominais, ...(IPC ? IPC.salario : [])].map(d => d.salario_minimo),
      formatarValor: v => formatarNumero(v) + "\u00a0€/mês",
      rotulo: () => "Salário mínimo",
      nota: notaPrecos,
      meta: (ultimo, serie) => {
        const barras = barrasAtual();
        const consumo1995 = barras[0].total;
        const consumoAno = barras.find(d => d.ano === ultimo.ano)?.total ?? consumo1995;
        return `${ultimo.ano}: salário <b>${formatarDecimal(ultimo.valor / serie[0].valor)}×</b> o de 1995 · ` +
               `consumo <b>${formatarDecimal(consumoAno / consumo1995)}×</b>`;
      },
      tooltip: (reg, anterior) =>
        `<b>${reg.ano}</b><br>Salário mínimo: ${formatarNumero(reg.valor)}\u00a0€/mês` +
        textoVariacao(reg, anterior) +
        (usaIPC() ? `<br><i>Preços constantes de ${BASE_IPC} (IPC)</i>` : "")
    });
  }

  // Bolhas: evolução do consumo total, ou da categoria escolhida
  function criarSparklineBolhas() {
    const valorDe = linha => categoriaSelecionada ? linha[categoriaSelecionada] : totalDoAno(linha);

    return criarSparkline({
      prefixo: "sb",
      anos: [1995, 2024],
      serie: () => catsAtual().map(d => ({ ano: d.ano, valor: valorDe(d) })),
      dominioY: () => [dadosCategorias, ...(IPC ? [IPC.categorias] : [])].flatMap(l => l.map(valorDe)),
      formatarValor: formatarEuros,
      rotulo: () => categoriaSelecionada ? NOMES_CURTOS[categoriaSelecionada] : "Consumo total",
      nota: notaPrecos,
      meta: (ultimo, serie) => {
        const linha = catsAtual().find(d => d.ano === ultimo.ano);
        const peso = categoriaSelecionada
          ? ` · <b>${formatarPercent(ultimo.valor / totalDoAno(linha))}</b> do consumo total`
          : "";
        return `${ultimo.ano}: <b>${formatarDecimal(ultimo.valor / serie[0].valor)}×</b> o valor de 1995${peso}`;
      },
      tooltip: (reg, anterior) =>
        `<b>${reg.ano}</b><br>${categoriaSelecionada ? NOMES_CURTOS[categoriaSelecionada] : "Consumo total"}: ${formatarEuros(reg.valor)}` +
        textoVariacao(reg, anterior) +
        (usaIPC() ? `<br><i>Preços constantes de ${BASE_IPC} (IPC)</i>` : "")
    });
  }


  /* =====================================================================
     10b) ALTERNADOR «COM INFLAÇÃO» / «SEM INFLAÇÃO» (preços correntes × constantes)
          Há um na coluna do consumo e outro nas bolhas; ficam sincronizados.
     ===================================================================== */
  function criarAlternadorPrecos() {
    const grupos = [...document.querySelectorAll(".alternador-precos")];
    if (!grupos.length) return;

    const NOTAS = {
      correntes:  "Preços correntes: incluem a subida dos preços.",
      constantes: `Preços constantes de ${BASE_IPC} (IPC): sem o efeito da inflação.`
    };

    function aplicar(constantes) {
      precosConstantes = constantes && !!IPC;

      grupos.forEach(grupo => {
        grupo.querySelectorAll("button").forEach(botao => {
          botao.setAttribute("aria-pressed", (botao.dataset.precos === "constantes") === precosConstantes);
        });
        const nota = grupo.querySelector(".ap-nota");
        nota.classList.toggle("erro", !IPC);
        nota.textContent = !IPC
          ? "«Sem inflação» indisponível: não encontrei o CSV do IPC (ipc_consumo.csv) na pasta data/. Veja a consola (F12)."
          : (precosConstantes ? NOTAS.constantes : NOTAS.correntes);
      });

      // redesenha os gráficos ao ano em que estão (barras também atualiza o salário mínimo)
      ["barras", "area", "bolhas"].forEach(chave => {
        const g = graficos[chave];
        if (g && g.anoAtual != null) g.desenhar(g.anoAtual);
      });
    }

    grupos.forEach(grupo => {
      grupo.querySelectorAll("button").forEach(botao => {
        if (botao.dataset.precos === "constantes" && !IPC) {
          botao.disabled = true;
          botao.title = "Os CSV do IPC não foram encontrados na pasta data/";
        }
        botao.addEventListener("click", () => aplicar(botao.dataset.precos === "constantes"));
      });
    });

    aplicar(false);
  }


  /* =====================================================================
     11) CRIAR OS GRÁFICOS
     ===================================================================== */
  graficos.barras = criarGraficoBarras();
  graficos.bolhas = criarGraficoBolhas();
  graficos.area   = criarGraficoArea();
  graficos.salario = criarSparklineSalario();
  graficos.sparkBolhas = criarSparklineBolhas();
  graficos.pesquisa = criarPesquisaConsumo();
  graficos.pesquisaBolhas = criarPesquisaBolhas();
  criarAlternadorPrecos();
  criarTreemapIDF2022();


  /* =====================================================================
     12) SCROLL = TEMPO
     ===================================================================== */
  const capitulos = [...document.querySelectorAll(".chap")];

  function aoFazerScroll() {
    capitulos.forEach(capitulo => {
      const lista     = capitulo.dataset.grafico.split(" ").map(chave => graficos[chave]);
      const posicao   = capitulo.getBoundingClientRect();

      const progresso = limitar(-posicao.top / (posicao.height - innerHeight), 0, 1);

      const inicio = Math.min(...lista.map(g => g.anoInicial));
      const fim    = Math.max(...lista.map(g => g.anoFinal));
      const anoCapitulo = Math.round(inicio + progresso * (fim - inicio));

      lista.forEach(grafico => {
        const ano = Math.min(anoCapitulo, grafico.anoFinal);
        if (ano !== grafico.anoAtual) {
          grafico.desenhar(ano);
        }
      });
    });
  }

  addEventListener("scroll", aoFazerScroll, { passive: true });
  addEventListener("resize", aoFazerScroll);
  aoFazerScroll();

  window.cabazPronto = true;
  document.dispatchEvent(new Event("cabaz-pronto"));
}