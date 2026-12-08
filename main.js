/* =====================================================================
   O CABAZ PORTUGUÊS — código dos gráficos (D3.js v7)
   ===================================================================== */

const CAMINHOS_IDF_2022 = [
  "data/dados_IDF-2022.csv",
  "data/dados_IDF-2022",
  "data/IDF2022despesaporagregado.csv"
];

function carregarCsvIDF2022(caminhos) {
  let indice = 0;
  function tentar() {
    return d3.csv(caminhos[indice]).catch(erro => {
      indice += 1;
      if (indice < caminhos.length) return tentar();
      throw erro;
    });
  }
  return tentar();
}

Promise.all([
  d3.csv("data/consumo_familias.csv", d3.autoType),
  d3.csv("data/duradouros.csv",       d3.autoType),
  d3.csv("data/salario_minimo.csv",   d3.autoType),
  carregarCsvIDF2022(CAMINHOS_IDF_2022).catch(erro => {
    console.warn("Aviso ao carregar dados_IDF-2022 em data/:", erro);
    return null;
  })
])
  .then(([dadosCategorias, dadosDuradouros, dadosSalario, dadosIDF2022]) => {
    iniciar(dadosCategorias, dadosDuradouros, dadosSalario, dadosIDF2022);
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


function iniciar(dadosCategorias, dadosDuradouros, dadosSalario, dadosIDF2022) {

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

  function escreverUnidade(svg, margem) {
    svg.append("text")
      .attr("x", margem.esquerda)
      .attr("y", margem.topo - 18)
      .attr("fill", CORES.texto)
      .attr("font-size", 11)
      .text("milhões de euros");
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
    return d3.hcl(corDeFundo).l > 62 ? CORES.titulo : "#fff";
  }

  function totalDoAno(linha) {
    return d3.sum(categorias, categoria => linha[categoria]);
  }

  /* =====================================================================
     5) ESTADO PARTILHADO E QUADRANTES DE DETALHE
     ===================================================================== */
  let categoriaSelecionada = null;
  let serieSelecionada     = null;
  let pontoSalarioSelecionado = null;

  const graficos = {};

  function modoConsumoAtual() {
    const palco = document.querySelector('.chap[data-grafico="barras area"] .stage');
    return palco ? palco.dataset.modo : "geral";
  }

  function atualizarQuadranteConsumo(ano) {
    const modo = modoConsumoAtual();
    const el = d3.select("#quadrante-consumo");

    if (modo === "detalhado") {
      const linha = dadosCategorias.find(d => d.ano === Math.min(ano, 2024));
      const total = totalDoAno(linha);
      if (categoriaSelecionada) {
        const valor = linha[categoriaSelecionada];
        const cor = corDaCategoria(categoriaSelecionada);
        el.style("border-left", `4px solid ${cor}`).html(`
          <div class="qd-topo">
            <span>${NOMES_CURTOS[categoriaSelecionada]}</span>
            <span class="qd-ano">${linha.ano}</span>
          </div>
          <div class="qd-destaque">${formatarEuros(valor)}</div>
          <div class="qd-meta">${nomeDoGrupo(categoriaSelecionada)} · ${formatarPercent(valor / total)} do consumo total (${formatarEuros(total)}). Clique novamente para limpar.</div>
        `);
      } else {
        el.style("border-left", `4px solid ${CORES.total}`).html(`
          <div class="qd-topo">
            <span>Detalhe por categoria</span>
            <span class="qd-ano">${linha.ano}</span>
          </div>
          <div class="qd-destaque">${formatarEuros(total)}</div>
          <div class="qd-meta">Nenhuma categoria selecionada. Clique numa camada do gráfico para ver os detalhes.</div>
        `);
      }
      return;
    }

    const linhaBarras = dadosDuradouros.find(d => d.ano === ano) || dadosDuradouros.at(-1);
    if (serieSelecionada) {
      const label = serieSelecionada === "naoDuradouros" ? "Não duradouros" : "Duradouros";
      const val   = serieSelecionada === "naoDuradouros" ? linhaBarras.nao_duradouros : linhaBarras.duradouros;
      const cor   = CORES[serieSelecionada];
      el.style("border-left", `4px solid ${cor}`).html(`
        <div class="qd-topo">
          <span>${label}</span>
          <span class="qd-ano">${linhaBarras.ano}</span>
        </div>
        <div class="qd-destaque">${formatarEuros(val)}</div>
        <div class="qd-meta">${formatarPercent(val / linhaBarras.total)} do consumo total (${formatarEuros(linhaBarras.total)}). Clique novamente para limpar.</div>
      `);
    } else {
      el.style("border-left", `4px solid ${CORES.total}`).html(`
        <div class="qd-topo">
          <span>Consumo total das famílias</span>
          <span class="qd-ano">${linhaBarras.ano}</span>
        </div>
        <div class="qd-destaque">${formatarEuros(linhaBarras.total)}</div>
        <div class="qd-meta">Não duradouros: ${formatarEuros(linhaBarras.nao_duradouros)} (${formatarPercent(linhaBarras.nao_duradouros / linhaBarras.total)}) · Duradouros: ${formatarEuros(linhaBarras.duradouros)} (${formatarPercent(linhaBarras.duradouros / linhaBarras.total)}).</div>
      `);
    }
  }

  function atualizarQuadranteBolhas(ano) {
    const linha = dadosCategorias.find(d => d.ano === ano);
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
        <div class="qd-meta">${nomeDoGrupo(categoriaSelecionada)} · ${formatarPercent(valor / total)} do total (${formatarEuros(total)}). Clique de novo para limpar.</div>
      `);
    } else {
      const top = [...categorias].sort((a, b) => linha[b] - linha[a])[0];
      el.style("border-left", `4px solid ${CORES.neutro}`).html(`
        <div class="qd-topo">
          <span>Item selecionado</span>
          <span class="qd-ano">${ano}</span>
        </div>
        <div class="qd-destaque">Total: ${formatarEuros(total)}</div>
        <div class="qd-meta">Maior peso em ${ano}: ${NOMES_CURTOS[top]} (${formatarPercent(linha[top] / total)}). Clique numa bolha para isolar.</div>
      `);
    }
  }

  function atualizarQuadranteSalario(ano) {
    const salarios = dadosSalario.filter(d => d.ano <= 2025);
    const salario1995 = salarios[0].salario_minimo;
    const consumo1995 = dadosDuradouros[0].total;
    const alvoAno = pontoSalarioSelecionado ?? ano;
    const reg = salarios.find(d => d.ano === alvoAno) || salarios.filter(d => d.ano <= alvoAno).at(-1);
    const anterior = salarios.find(r => r.ano === reg.ano - 1);
    const consumoAno = dadosDuradouros.find(d => d.ano === reg.ano)?.total ?? consumo1995;

    const varAnual = anterior ? formatarVariacao(reg.salario_minimo / anterior.salario_minimo - 1) + ` vs ${anterior.ano}` : "Ano base";
    const multSalario = formatarDecimal(reg.salario_minimo / salario1995) + "×";
    const multConsumo = formatarDecimal(consumoAno / consumo1995) + "×";

    d3.select("#quadrante-salario")
      .style("border-left", `4px solid ${CORES.total}`)
      .html(`
        <div class="qd-topo">
          <span>${pontoSalarioSelecionado ? "Ponto selecionado" : "Ano em análise"}</span>
          <span class="qd-ano">${reg.ano}</span>
        </div>
        <div class="qd-destaque">${formatarNumero(reg.salario_minimo)}\u00a0€/mês</div>
        <div class="qd-meta">${varAnual} · Salário ${multSalario} desde 1995 vs. Consumo ${multConsumo}${pontoSalarioSelecionado ? " · Clique no ponto ou no fundo para limpar." : "."}</div>
      `);
  }

  function alternarCategoria(categoria) {
    categoriaSelecionada = (categoriaSelecionada === categoria) ? null : categoria;
    graficos.bolhas.desenhar(graficos.bolhas.anoAtual);
    graficos.area.desenhar(graficos.area.anoAtual);
  }

  function atualizarDetalhe(idElemento, ano) {
    const linha = dadosCategorias.find(d => d.ano === Math.min(ano, 2024));
    const total = totalDoAno(linha);
    let html;

    if (categoriaSelecionada) {
      const valor = linha[categoriaSelecionada];
      html = `<b style="color:${CORES.titulo}">${NOMES_CURTOS[categoriaSelecionada]}</b>: `
           + `${formatarEuros(valor)} (${formatarPercent(valor / total)} do consumo de ${linha.ano}). `
           + `Clique de novo para limpar.`;
    } else {
      html = `Total em ${linha.ano}: <b>${formatarEuros(total)}</b>. Clique numa categoria para a isolar.`;
    }

    d3.select(idElemento).html(html);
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
    const margem = { topo: 48, direita: 16, fundo: 30, esquerda: 56 };
    const anos   = dadosDuradouros.map(d => d.ano);

    const x = d3.scaleBand()
      .domain(anos)
      .range([margem.esquerda, LARGURA - margem.direita])
      .padding(0.18);

    const y = d3.scaleLinear()
      .domain([0, d3.max(dadosDuradouros, d => d.total) * 1.05])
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

    escreverUnidade(svg, margem);

    const retangulosDados = dadosDuradouros.flatMap(d => [
      { linha: d, serie: "naoDuradouros", base: 0,                valor: d.nao_duradouros },
      { linha: d, serie: "duradouros",    base: d.nao_duradouros, valor: d.duradouros }
    ]);

    function textoTooltip(d) {
      let html = `<b>${d.ano}</b>`
               + `<br>Total: ${formatarEuros(d.total)}`
               + `<br>Não duradouros: ${formatarEuros(d.nao_duradouros)} (${formatarPercent(d.nao_duradouros / d.total)})`;

      if (d.alimentacao != null) {
        const subcategorias = [
          ["Alimentação, bebidas e tabaco", "alimentacao"],
          ["Vestuário e calçado",           "vestuario"],
          ["Outros",                        "outros"]
        ];
        subcategorias.forEach(([rotulo, coluna]) => {
          html += `<br>&nbsp;· ${rotulo}: ${formatarEuros(d[coluna])} (${formatarPercent(d[coluna] / d.total)})`;
        });
      }

      html += `<br>Duradouros: ${formatarEuros(d.duradouros)} (${formatarPercent(d.duradouros / d.total)})`;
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

    const MARCOS_BARRAS = [
      { ano: 2008, texto: "2008 · Crise financeira" },
      { ano: 2020, texto: "2020 · Pandemia COVID-19" }
    ];

    MARCOS_BARRAS.forEach(marco => {
      const cx = centroDoAno(marco.ano);
      const grupoMarco = svg.append("g").attr("class", "marco-fixo-barras");

      grupoMarco.append("line")
        .attr("x1", cx)
        .attr("x2", cx)
        .attr("y1", margem.topo)
        .attr("y2", ALTURA - margem.fundo)
        .attr("stroke", CORES.titulo)
        .attr("stroke-width", 1.5)
        .attr("stroke-dasharray", "5 4");

      grupoMarco.append("text")
        .attr("x", cx)
        .attr("y", margem.topo - 8)
        .attr("text-anchor", "middle")
        .attr("fill", CORES.titulo)
        .attr("font-weight", 700)
        .attr("font-size", 12)
        .text(marco.texto);
    });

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

      retangulos.style("pointer-events", r => r.linha.ano <= ano ? null : "none");

      suave(retangulos)
        .attr("opacity", r => {
          if (r.linha.ano > ano) return 0;
          if (serieSelecionada && serieSelecionada !== r.serie) return OPACIDADE_APAGADO;
          return 1;
        });

      const ultimo = dadosDuradouros.filter(d => d.ano <= ano).at(-1);
      const opacidadeTotal = serieSelecionada ? OPACIDADE_LINHA_APAGADA : 1;

      suave(mascaraLinhaTotal).attr("width", centroDoAno(ultimo.ano));
      suave(linhaTotal).attr("opacity", opacidadeTotal);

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
    const svg = prepararSVG("svg-bolhas");

    const LADO = ALTURA - 20;
    const grupo = svg.append("g")
      .attr("transform", `translate(${(LARGURA - LADO) / 2}, 10)`);

    const empacotar = d3.pack()
      .size([LADO, LADO])
      .padding(4);

    const RAIO_MINIMO_PARA_TEXTO = 26;

    const estaApagada = categoria => categoriaSelecionada && categoriaSelecionada !== categoria;

    function desenhar(ano) {
      grafico.anoAtual = ano;
      d3.select("#ano-bolhas").text(ano);
      atualizarDetalhe("#detalhe-bolhas", ano);
      atualizarQuadranteBolhas(ano);

      const linha = dadosCategorias.find(d => d.ano === ano);
      const total = totalDoAno(linha);

      const hierarquia = d3.hierarchy({
        children: categorias.map(categoria => ({ categoria, valor: linha[categoria] }))
      }).sum(d => d.valor);

      const bolhasDados = empacotar(hierarquia).leaves();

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
          .attr("font-size", limitar(b.r / 3.2, 8, 15))
          .attr("opacity", estaApagada(categoria) ? OPACIDADE_LINHA_APAGADA : 1)
          .style("display", b.r > RAIO_MINIMO_PARA_TEXTO ? null : "none");

        texto.append("tspan")
          .attr("x", 0)
          .attr("dy", "-0.1em")
          .text(NOMES_CURTOS[categoria]);

        texto.append("tspan")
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
    const margem = { topo: 48, direita: 20, fundo: 30, esquerda: 56 };
    const anos   = dadosCategorias.map(d => d.ano);

    const x = d3.scaleLinear()
      .domain([anos[0], anos.at(-1)])
      .range([margem.esquerda, LARGURA - margem.direita]);

    const y = d3.scaleLinear()
      .domain([0, d3.max(dadosCategorias, totalDoAno) * 1.04])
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

    escreverUnidade(svg, margem);

    const mascara = svg.append("clipPath")
      .attr("id", "mascara-area")
      .append("rect")
        .attr("x", 0)
        .attr("y", 0)
        .attr("height", ALTURA);

    const camadasDados = d3.stack().keys(categorias)(dadosCategorias);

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

          const linha = dadosCategorias.find(d => d.ano === ano);
          const total = totalDoAno(linha);
          const valor = linha[camada.key];

          mostrarTooltip(evento,
            `<b>${NOMES_CURTOS[camada.key]} · ${ano}</b><br>${nomeDoGrupo(camada.key)}`
            + `<br>${formatarEuros(valor)}`
            + `<br>${formatarPercent(valor / total)} do total (${formatarEuros(total)})`);
        });

    const MARCOS = [
      { ano: 2008, texto: "2008 · Crise financeira" },
      { ano: 2020, texto: "2020 · Pandemia COVID-19" }
    ];

    MARCOS.forEach(marco => {
      marco.grupo = svg.append("g");

      marco.grupo.append("line")
        .attr("x1", x(marco.ano))
        .attr("x2", x(marco.ano))
        .attr("y1", margem.topo)
        .attr("y2", ALTURA - margem.fundo)
        .attr("stroke", CORES.titulo)
        .attr("stroke-width", 1.5)
        .attr("stroke-dasharray", "5 4");

      marco.grupo.append("text")
        .attr("x", x(marco.ano))
        .attr("y", margem.topo - 8)
        .attr("text-anchor", "middle")
        .attr("fill", CORES.titulo)
        .attr("font-weight", 700)
        .attr("font-size", 12)
        .text(marco.texto);
    });

    svg.on("click", () => {
      if (categoriaSelecionada) alternarCategoria(categoriaSelecionada);
    });

    function desenhar(ano) {
      grafico.anoAtual = ano;
      d3.select("#ano-area").text(ano);
      atualizarDetalhe("#detalhe-area", ano);
      atualizarQuadranteConsumo(ano);

      suave(mascara).attr("width", x(ano));

      suave(camadas).attr("opacity", camada =>
        categoriaSelecionada && categoriaSelecionada !== camada.key ? OPACIDADE_APAGADO : 1);

      MARCOS.forEach(marco => suave(marco.grupo).attr("opacity", ano >= marco.ano ? 1 : 0));
    }

    const grafico = { anoInicial: 1995, anoFinal: 2024, anoAtual: null, desenhar };
    return grafico;
  }


  /* =====================================================================
     9) HEATMAP IDF 2022 (D3.js v7) — 100% LARGURA · VALOR EM EUROS (€)
     ===================================================================== */
  function criarHeatmapIDF2022() {
    const svgEl = document.getElementById("svg-heatmap-idf2022");
    const resumoEl = document.getElementById("idf-resumo-2022");
    if (!svgEl) return;

    if (!Array.isArray(dadosIDF2022) || dadosIDF2022.length === 0) {
      if (resumoEl) {
        resumoEl.textContent = "Não foi possível carregar o CSV do IDF 2022 via servidor local (verifique data/dados_IDF-2022.csv).";
      }
      return;
    }

    function parseNumPT(val) {
      if (val == null) return null;
      const s = String(val).replace(/€/g, "").trim();
      if (!s || /^(x|§|-|portugal|unidade.*)$/i.test(s)) return null;
      // Suporta formato PT (23.900 ou 12,9) e formato decimal com ponto (23900.5)
      let normalizado = s.replace(/\s+/g, "");
      if (normalizado.includes(",")) {
        normalizado = normalizado.replace(/\./g, "").replace(",", ".");
      } else if (/^\d{1,3}(\.\d{3})+$/.test(normalizado)) {
        normalizado = normalizado.replace(/\./g, "");
      }
      const n = Number(normalizado);
      return Number.isFinite(n) ? n : null;
    }

    function extrairEuroDaLinha(row) {
      if (row && Object.prototype.hasOwnProperty.call(row, "euro")) {
        const vEuro = parseNumPT(row.euro);
        if (vEuro != null) return vEuro;
      }
      const cols = Object.values(row);
      // Procura primeiro na coluna 2 e depois nas demais colunas numéricas
      const ordem = [2, 1, 3, 4, 5, 6];
      for (const idx of ordem) {
        if (idx < cols.length) {
          const n = parseNumPT(cols[idx]);
          if (n != null) return n;
        }
      }
      return null;
    }

    let totalAgregado = 23900;
    const registos = [];

    dadosIDF2022.forEach(row => {
      const cols = Object.values(row);
      const coicop = String(cols[0] ?? "").trim();
      const designacao = String(cols[1] ?? "").trim();
      const eur = extrairEuroDaLinha(row);
      const pct = parseNumPT(cols[4]);
      const varPct = parseNumPT(cols[6]);

      if (/despesa total anual m[eé]dia por agregado/i.test(coicop) && eur != null && eur > 1000) {
        totalAgregado = eur;
      }

      const matchCodigo = coicop.match(/^(\d{2}(?:\.\d+)*)/);
      const codigoLimpo = matchCodigo ? matchCodigo[1] : null;

      if (codigoLimpo && designacao && eur != null && eur > 0) {
        const partes = codigoLimpo.split(".");
        registos.push({
          codigo: codigoLimpo,
          nivel: partes.length === 1 ? "divisoes" : partes.length === 2 ? "grupos" : "subclasses",
          designacao,
          eur,
          pct,
          varPct
        });
      }
    });

    if (registos.length === 0) {
      if (resumoEl) {
        resumoEl.textContent = "O ficheiro dados_IDF-2022 foi lido, mas não contém valores numéricos válidos em euros.";
      }
      return;
    }

    let nivelAtivo = "subclasses";
    let itemFixado = null;

    const escalaCor = d3.scaleSequentialLog()
      .interpolator(d3.interpolateRgbBasis([
        "#eef7e8",
        "#b7e39b",
        CORES.total,
        CORES.duradouros,
        CORES.naoDuradouros,
        CORES.titulo
      ]));

    function conjuntoAtual() {
      if (nivelAtivo === "divisoes") {
        return registos
          .filter(d => d.nivel === "divisoes")
          .sort((a, b) => d3.descending(a.eur, b.eur));
      }
      if (nivelAtivo === "grupos") {
        return registos
          .filter(d => d.nivel === "grupos")
          .sort((a, b) => d3.descending(a.eur, b.eur))
          .slice(0, 28);
      }
      return registos
        .filter(d => d.nivel === "subclasses")
        .sort((a, b) => d3.descending(a.eur, b.eur))
        .slice(0, 32);
    }

    function atualizarResumo(lista) {
      if (!resumoEl) return;
      if (itemFixado) {
        resumoEl.innerHTML =
          `<b>2022 · ${itemFixado.codigo}</b> — ${itemFixado.designacao}: ` +
          `<b>${formatarEuroUnid(itemFixado.eur)}</b>/ano` +
          (itemFixado.pct != null ? ` (${formatarDecimal(itemFixado.pct)} % do total de ${formatarEuroUnid(totalAgregado)})` : "");
        return;
      }
      const maior = lista[0];
      resumoEl.innerHTML =
        `Ano <b>2022</b> em destaque · Total médio/agregado: <b>${formatarEuroUnid(totalAgregado)}</b>` +
        (maior ? ` · Maior rubrica: <b>${maior.designacao}</b> (${formatarEuroUnid(maior.eur)})` : "");
    }

    function renderizar() {
      const svg = d3.select(svgEl);
      const lista = conjuntoAtual();
      atualizarResumo(lista);

      const largura = Math.max(600, svgEl.clientWidth || window.innerWidth * 0.97);
      const cols = largura >= 1120 ? 8 : largura >= 760 ? 4 : 2;
      const rows = Math.max(1, Math.ceil(lista.length / cols));

      const margem = { topo: 56, direita: 20, fundo: 54, esquerda: 20 };
      const gapX = 10;
      const gapY = 10;
      const utilW = largura - margem.esquerda - margem.direita;
      const cellW = (utilW - gapX * (cols - 1)) / cols;
      const cellH = Math.max(76, Math.min(112, Math.round(520 / rows)));
      const altura = margem.topo + rows * cellH + Math.max(0, rows - 1) * gapY + margem.fundo;

      const minPos = Math.max(1, d3.min(lista, d => d.eur) ?? 1);
      const maxVal = d3.max(lista, d => d.eur) ?? totalAgregado;
      escalaCor.domain([minPos, maxVal]);

      svg
        .attr("viewBox", `0 0 ${largura} ${altura}`)
        .attr("width", "100%")
        .style("height", `${altura}px`);

      svg.selectAll("*").remove();

      const cab = svg.append("g").attr("transform", `translate(${margem.esquerda}, 14)`);
      cab.append("rect")
        .attr("width", 196)
        .attr("height", 28)
        .attr("rx", 6)
        .attr("fill", CORES.titulo);

      cab.append("text")
        .attr("x", 12)
        .attr("y", 18)
        .attr("fill", CORES.duradouros)
        .attr("font-family", "var(--titulo-fonte)")
        .attr("font-size", 11)
        .text("ANO 2022 · VALORES (€)");

      cab.append("text")
        .attr("x", 208)
        .attr("y", 18)
        .attr("fill", CORES.texto)
        .attr("font-size", 12)
        .text(`Despesa total anual média por agregado em euros (total: ${formatarEuroUnid(totalAgregado)})`);

      const grelha = svg.append("g")
        .attr("transform", `translate(${margem.esquerda}, ${margem.topo})`);

      const celulas = grelha.selectAll("g.celula-idf")
        .data(lista, d => d.codigo)
        .join("g")
          .attr("class", "celula-idf")
          .attr("transform", (_, i) => {
            const c = i % cols;
            const r = Math.floor(i / cols);
            return `translate(${c * (cellW + gapX)}, ${r * (cellH + gapY)})`;
          })
          .style("cursor", "pointer")
          .on("mousemove", (evento, d) => {
            mostrarTooltip(
              evento,
              `<b>2022 · COICOP ${d.codigo}</b><br>` +
              `${d.designacao}<br>` +
              `<b>${formatarEuroUnid(d.eur)}/ano</b>` +
              (d.pct != null ? `<br>Peso: ${formatarDecimal(d.pct)}\u00a0%` : "") +
              (d.varPct != null ? ` · Var.: ${formatarDecimal(d.varPct)}\u00a0%` : "")
            );
          })
          .on("mouseleave", esconderTooltip)
          .on("click", (evento, d) => {
            evento.stopPropagation();
            itemFixado = itemFixado && itemFixado.codigo === d.codigo ? null : d;
            renderizar();
          });

      celulas.append("rect")
        .attr("width", cellW)
        .attr("height", cellH)
        .attr("rx", 8)
        .attr("fill", d => escalaCor(d.eur))
        .attr("stroke", d => {
          if (itemFixado && itemFixado.codigo === d.codigo) return CORES.titulo;
          return d.codigo === "04" || d.codigo === "01" || d.codigo === "07" ? CORES.titulo : "rgba(33,33,33,0.16)";
        })
        .attr("stroke-width", d => {
          if (itemFixado && itemFixado.codigo === d.codigo) return 3;
          return d.codigo === "04" || d.codigo === "01" || d.codigo === "07" ? 2 : 1;
        })
        .attr("opacity", d => (!itemFixado || itemFixado.codigo === d.codigo) ? 1 : 0.45);

      celulas.each(function (d) {
        const g = d3.select(this);
        const bg = escalaCor(d.eur);
        const fg = d3.hcl(bg).l > 60 ? CORES.titulo : "#ffffff";

        g.append("text")
          .attr("x", 10)
          .attr("y", 18)
          .attr("fill", fg)
          .attr("font-family", "var(--titulo-fonte)")
          .attr("font-size", 10)
          .text(`2022 · ${d.codigo}`);

        g.append("text")
          .attr("x", 10)
          .attr("y", 38)
          .attr("fill", fg)
          .attr("font-weight", 900)
          .attr("font-size", Math.min(17, Math.max(13, cellW / 11)))
          .text(formatarEuroUnid(d.eur));

        const textoCurto = d.designacao.length > 34 ? d.designacao.slice(0, 32) + "…" : d.designacao;
        g.append("text")
          .attr("x", 10)
          .attr("y", Math.min(cellH - 12, 58))
          .attr("fill", fg)
          .attr("font-size", 11)
          .attr("opacity", 0.92)
          .text(textoCurto);
      });

      svg.on("click", () => {
        if (itemFixado) {
          itemFixado = null;
          renderizar();
        }
      });

      const gradId = "grad-idf-2022-eur";
      const grad = svg.append("defs").append("linearGradient").attr("id", gradId);
      d3.range(0, 1.01, 0.1).forEach(t => {
        const val = minPos * Math.pow(maxVal / minPos, t);
        grad.append("stop")
          .attr("offset", `${t * 100}%`)
          .attr("stop-color", escalaCor(val));
      });

      const legW = Math.min(420, utilW * 0.65);
      const leg = svg.append("g").attr("transform", `translate(${margem.esquerda}, ${altura - margem.fundo + 18})`);

      leg.append("text")
        .attr("x", 0)
        .attr("y", 11)
        .attr("fill", CORES.titulo)
        .attr("font-family", "var(--titulo-fonte)")
        .attr("font-size", 10)
        .text("2022 (€):");

      leg.append("rect")
        .attr("x", 76)
        .attr("y", 1)
        .attr("width", legW)
        .attr("height", 12)
        .attr("rx", 4)
        .attr("fill", `url(#${gradId})`)
        .attr("stroke", CORES.neutro);

      leg.append("text")
        .attr("x", 76)
        .attr("y", 25)
        .attr("fill", CORES.texto)
        .attr("font-size", 10)
        .text(formatarEuroUnid(minPos));

      leg.append("text")
        .attr("x", 76 + legW)
        .attr("y", 25)
        .attr("text-anchor", "end")
        .attr("fill", CORES.texto)
        .attr("font-size", 10)
        .text(formatarEuroUnid(maxVal));
    }

    document.querySelectorAll(".idf-filtros button").forEach(btn => {
      btn.addEventListener("click", () => {
        nivelAtivo = btn.dataset.nivel;
        itemFixado = null;
        document.querySelectorAll(".idf-filtros button").forEach(b => {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        renderizar();
      });
    });

    renderizar();
    window.addEventListener("resize", renderizar);
  }


  /* =====================================================================
     10) GRÁFICO 4 — LINHA DO SALÁRIO MÍNIMO
     ===================================================================== */
  function criarGraficoLinha() {
    const svg    = prepararSVG("svg-linha");
    const margem = { topo: 30, direita: 70, fundo: 30, esquerda: 56 };

    const salarios     = dadosSalario.filter(d => d.ano <= 2025);
    const salario1995  = salarios[0].salario_minimo;
    const consumo1995  = dadosDuradouros[0].total;

    const x = d3.scaleLinear()
      .domain([1995, 2025])
      .range([margem.esquerda, LARGURA - margem.direita]);

    const y = d3.scaleLinear()
      .domain([0, d3.max(salarios, d => d.salario_minimo) * 1.1])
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
        .tickFormat(valor => valor + " €"))
      .call(estilizarEixo)
      .call(removerLinhaDoEixo);

    const geradorLinha = d3.line()
      .x(d => x(d.ano))
      .y(d => y(d.salario_minimo));

    const mascaraLinha = svg.append("clipPath")
      .attr("id", "mascara-linha")
      .append("rect")
        .attr("x", 0)
        .attr("y", 0)
        .attr("width", 0)
        .attr("height", ALTURA);

    svg.append("path")
      .attr("d", geradorLinha(salarios))
      .attr("clip-path", "url(#mascara-linha)")
      .attr("fill", "none")
      .attr("stroke", CORES.titulo)
      .attr("stroke-width", 3.5);

    function textoTooltip(d) {
      const anoAnterior = salarios.find(r => r.ano === d.ano - 1);
      let html = `<b>${d.ano}</b>`
               + `<br>Salário mínimo: ${formatarNumero(d.salario_minimo)}\u00a0€/mês`;

      if (anoAnterior) {
        const variacao = d.salario_minimo / anoAnterior.salario_minimo - 1;
        html += `<br>${formatarVariacao(variacao)} face a ${anoAnterior.ano}`;
      }

      html += `<br>${formatarDecimal(d.salario_minimo / salario1995)}× o valor de 1995`;
      return html;
    }

    const pontos = svg.selectAll("circle")
      .data(salarios)
      .join("circle")
        .attr("cx", d => x(d.ano))
        .attr("cy", d => y(d.salario_minimo))
        .attr("r", 5)
        .attr("fill", CORES.total)
        .attr("stroke", CORES.fundo)
        .attr("stroke-width", 1.5)
        .style("cursor", "pointer")
        .on("mousemove", (evento, d) => mostrarTooltip(evento, textoTooltip(d)))
        .on("mouseleave", esconderTooltip)
        .on("click", (evento, d) => {
          evento.stopPropagation();
          pontoSalarioSelecionado = (pontoSalarioSelecionado === d.ano) ? null : d.ano;
          grafico.desenhar(grafico.anoAtual);
        });

    svg.on("click", () => {
      if (pontoSalarioSelecionado != null) {
        pontoSalarioSelecionado = null;
        grafico.desenhar(grafico.anoAtual);
      }
    });

    const rotulo = svg.append("text")
      .attr("fill", CORES.titulo)
      .attr("font-weight", 700)
      .attr("font-size", 14);

    function desenhar(ano) {
      grafico.anoAtual = ano;
      d3.select("#ano-linha").text(ano);
      atualizarQuadranteSalario(ano);

      const ultimo = salarios.filter(d => d.ano <= ano).at(-1);

      suave(mascaraLinha).attr("width", x(ultimo.ano));

      pontos.style("pointer-events", d => d.ano <= ano ? null : "none");

      suave(pontos)
        .attr("opacity", d => d.ano <= ano ? 1 : 0)
        .attr("r", d => {
          if (pontoSalarioSelecionado != null && d.ano === pontoSalarioSelecionado) return 8;
          return d.ano === ano ? 7 : 4;
        });

      suave(rotulo)
        .attr("x", x(ultimo.ano) + 12)
        .attr("y", y(ultimo.salario_minimo) + 5)
        .call(animarNumero, ultimo.salario_minimo, v => formatarNumero(v) + " €");

      const crescimentoSalario = ultimo.salario_minimo / salario1995;
      const crescimentoConsumo = (dadosDuradouros.find(d => d.ano === ano)?.total ?? consumo1995) / consumo1995;

      d3.select("#comparacao").html(
        `Desde 1995, o salário mínimo multiplicou por `
        + `<b style="color:${CORES.total}">${formatarDecimal(crescimentoSalario)}</b> `
        + `e o consumo total das famílias por `
        + `<b style="color:${CORES.titulo}">${formatarDecimal(crescimentoConsumo)}</b> `
        + `(valores correntes, sem descontar a inflação).`
      );
    }

    const grafico = { anoInicial: 1995, anoFinal: 2025, anoAtual: null, desenhar };
    return grafico;
  }


  /* =====================================================================
     11) CRIAR OS GRÁFICOS
     ===================================================================== */
  graficos.barras = criarGraficoBarras();
  graficos.bolhas = criarGraficoBolhas();
  graficos.area   = criarGraficoArea();
  graficos.linha  = criarGraficoLinha();
  criarHeatmapIDF2022();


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