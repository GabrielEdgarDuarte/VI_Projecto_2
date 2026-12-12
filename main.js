/* =====================================================================
   O CABAZ PORTUGUÊS — código dos gráficos (D3.js v7)
   ===================================================================== */

Promise.all([
  d3.csv("data/consumo_familias.csv", d3.autoType),
  d3.csv("data/duradouros.csv",       d3.autoType),
  d3.csv("data/salario_minimo.csv",   d3.autoType),
  // Lido como linhas (arrays): o cabeçalho tem várias colunas sem nome, que o d3.csv sobreporia
  d3.text("data/dados_IDF-2022.csv").then(d3.csvParseRows).catch(erro => {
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
  const LARGURA_BOLHAS = 500;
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

  const MARCOS = [
    { ano: 2008, texto: "2008 · Crise financeira" },
    { ano: 2020, texto: "2020 · Pandemia COVID-19" }
  ];

  // Desenha as linhas tracejadas dos marcos; devolve um grupo <g> por marco
  function desenharMarcos(svg, margem, posicaoX) {
    return MARCOS.map(marco => {
      const cx = posicaoX(marco.ano);
      const grupo = svg.append("g");

      grupo.append("line")
        .attr("x1", cx)
        .attr("x2", cx)
        .attr("y1", margem.topo)
        .attr("y2", ALTURA - margem.fundo)
        .attr("stroke", CORES.titulo)
        .attr("stroke-width", 1.5)
        .attr("stroke-dasharray", "5 4");

      grupo.append("text")
        .attr("x", cx)
        .attr("y", margem.topo - 8)
        .attr("text-anchor", "middle")
        .attr("fill", CORES.titulo)
        .attr("font-weight", 700)
        .attr("font-size", 12)
        .text(marco.texto);

      return { ano: marco.ano, grupo };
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
          <div class="qd-meta">
            ${nomeDoGrupo(categoriaSelecionada)} ·
            ${formatarPercent(valor / total)} do consumo total (${formatarEuros(total)}).
            Clique novamente para limpar.
          </div>
        `);
      } else {
        el.style("border-left", `4px solid ${CORES.total}`).html(`
          <div class="qd-topo">
            <span>Detalhe por categoria</span>
            <span class="qd-ano">${linha.ano}</span>
          </div>
          <div class="qd-destaque">${formatarEuros(total)}</div>
          <div class="qd-meta">
            Nenhuma categoria selecionada.
            Clique numa camada do gráfico para ver os detalhes.
          </div>
        `);
      }
      return;
    }

    const linhaBarras = dadosDuradouros.find(d => d.ano === ano) || dadosDuradouros.at(-1);
    if (serieSelecionada) {
      const label = serieSelecionada === "naoDuradouros" ? "Não duradouros" : "Duradouros";
      const val   = serieSelecionada === "naoDuradouros"
        ? linhaBarras.nao_duradouros
        : linhaBarras.duradouros;
      const cor   = CORES[serieSelecionada];
      el.style("border-left", `4px solid ${cor}`).html(`
        <div class="qd-topo">
          <span>${label}</span>
          <span class="qd-ano">${linhaBarras.ano}</span>
        </div>
        <div class="qd-destaque">${formatarEuros(val)}</div>
        <div class="qd-meta">
          ${formatarPercent(val / linhaBarras.total)} do consumo total
          (${formatarEuros(linhaBarras.total)}).
          Clique novamente para limpar.
        </div>
      `);
    } else {
      el.style("border-left", `4px solid ${CORES.total}`).html(`
        <div class="qd-topo">
          <span>Consumo total das famílias</span>
          <span class="qd-ano">${linhaBarras.ano}</span>
        </div>
        <div class="qd-destaque">${formatarEuros(linhaBarras.total)}</div>
        <div class="qd-meta">
          Não duradouros: ${formatarEuros(linhaBarras.nao_duradouros)}
          (${formatarPercent(linhaBarras.nao_duradouros / linhaBarras.total)}) ·
          Duradouros: ${formatarEuros(linhaBarras.duradouros)}
          (${formatarPercent(linhaBarras.duradouros / linhaBarras.total)}).
        </div>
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
        <div class="qd-meta">
          ${nomeDoGrupo(categoriaSelecionada)} ·
          ${formatarPercent(valor / total)} do total (${formatarEuros(total)}).
          Clique de novo para limpar.
        </div>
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
          Clique numa bolha para isolar.
        </div>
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

    const varAnual = anterior
      ? formatarVariacao(reg.salario_minimo / anterior.salario_minimo - 1) + ` vs ${anterior.ano}`
      : "Ano base";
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
        <div class="qd-meta">
          ${varAnual} · Salário ${multSalario} desde 1995 vs. Consumo ${multConsumo}${
            pontoSalarioSelecionado ? " · Clique no ponto ou no fundo para limpar." : "."
          }
        </div>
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

    desenharMarcos(svg, margem, centroDoAno);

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
    const svg = prepararSVG("svg-bolhas").attr("viewBox", `0 0 ${LARGURA_BOLHAS} ${ALTURA}`);

    const LADO = ALTURA - 20;
    const grupo = svg.append("g")
      .attr("transform", `translate(${(LARGURA_BOLHAS - LADO) / 2}, 10)`);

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
          .attr("font-size", limitar(b.r / 3.2, 8, 10))// Tamanho da Fonte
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

    const marcos = desenharMarcos(svg, margem, x);

    svg.on("click", () => {
      if (categoriaSelecionada) alternarCategoria(categoriaSelecionada);
    });

    function desenhar(ano) {
      grafico.anoAtual = ano;
      atualizarDetalhe("#detalhe-area", ano);
      atualizarQuadranteConsumo(ano);

      suave(mascara).attr("width", x(ano));

      suave(camadas).attr("opacity", camada =>
        categoriaSelecionada && categoriaSelecionada !== camada.key ? OPACIDADE_APAGADO : 1);

      marcos.forEach(marco => suave(marco.grupo).attr("opacity", ano >= marco.ano ? 1 : 0));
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

    function atualizarResumo(raiz) {
      if (!resumoEl) return;

      if (itemFixado) {
        resumoEl.innerHTML =
          `<b>2022 · ${itemFixado.codigo}</b> — ${itemFixado.designacao}: ` +
          `<b>${formatarEuroUnid(itemFixado.eur)}</b>/ano (${
            formatoPT.format(".1f")(pctDe(itemFixado))
          } % do total de ${formatarEuroUnid(totalAgregado)})`;
        return;
      }

      const maior = raiz.leaves()
        .filter(d => !d.data.residual)
        .sort((a, b) => d3.descending(a.data.eur, b.data.eur))[0]?.data;

      const divisao = raiz.data;

      const inicio = divisaoAtiva === TODAS
        ? `<b>Todas as categorias</b>: <b>${formatarEuroUnid(totalAgregado)}</b>/ano por agregado`
        : `<b>${nomeDivisao(divisao.codigo)}</b>: <b>${formatarEuroUnid(divisao.eur)}</b>/ano (${
            formatoPT.format(".1f")(pctDe(divisao))
          } % do total de ${formatarEuroUnid(totalAgregado)})`;

      resumoEl.innerHTML =
        inicio +
        (maior
          ? ` · Maior rubrica: <b>${maior.designacao}</b> (${
              formatarEuroUnid(maior.eur)
            } · ${formatoPT.format(".1f")(pctDe(maior))} %)`
          : "");
    }

    function renderizar(animar) {
      const svg = d3.select(svgEl);
      // O tamanho vem da coluna do gráfico no palco (definida no CSS)
      const largura = Math.max(320, svgEl.clientWidth || window.innerWidth * 0.6);
      const altura = Math.max(360, svgEl.clientHeight || window.innerHeight * 0.7);
      const estreito = largura < 760;
      const margem = { topo: 34, fundo: estreito ? 60 : 44 };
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

      svg.append("text")
        .attr("x", 4)
        .attr("y", 20)
        .attr("fill", CORES.texto)
        .attr("font-size", 12)
        .text(`Área proporcional à despesa total anual média por agregado (total: ${
          formatarEuroUnid(totalAgregado)
        })`);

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

      /* legenda: cores das categorias (a mesma lógica das bolhas e das barras) */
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

      const leg = svg.append("g")
        .attr("transform", `translate(4, ${altura - margem.fundo + 22})`);

      let x = 0;

      itens.forEach((it, i) => {
        const gx = estreito ? 0 : x;
        const gy = estreito ? i * 18 : 0;

        leg.append("rect")
          .attr("x", gx)
          .attr("y", gy)
          .attr("width", 12)
          .attr("height", 12)
          .attr("rx", 3)
          .attr("fill", it.cor);

        leg.append("text")
          .attr("x", gx + 18)
          .attr("y", gy + 10)
          .attr("fill", CORES.texto)
          .attr("font-size", 11)
          .text(it.texto);

        x += 18 + it.texto.length * 6.2 + 28;
      });
    }

    function alternarFixado(dado) {
      itemFixado = itemFixado && itemFixado.codigo === dado.codigo ? null : dado;
      esconderTooltip();
      renderizar(false);
    }

    /* ---------- 9.4 LISTA DE CATEGORIAS ---------- */
    const listaCategorias = d3.select("#idf-categoria");

    // Primeira opção: "Todas as categorias"; depois as 13 divisões
    const opcoes = [
      { codigo: TODAS, texto: `Todas as categorias · ${formatarEuroUnid(totalAgregado)}` },
      ...divisoes.map(d => ({
        codigo: d.codigo,
        texto: `${nomeDivisao(d.codigo)} · ${formatarEuroUnid(d.eur)}`
      }))
    ];

    listaCategorias.selectAll("option")
      .data(opcoes)
      .join("option")
        .attr("value", d => d.codigo)
        .text(d => d.texto);

    listaCategorias.property("value", divisaoAtiva);

    listaCategorias.on("change", evento => {
      divisaoAtiva = evento.target.value;
      itemFixado = null;
      renderizar(true);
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
     10) GRÁFICO 4 — LINHA DO SALÁRIO MÍNIMO
     ===================================================================== */
  function criarGraficoLinha() {
    const svg    = prepararSVG("svg-linha");
    const margem = { topo: 30, direita: 70, fundo: 30, esquerda: 56 };

    const salarios     = dadosSalario.filter(d => d.ano <= 2025);
    const salario1995  = salarios[0].salario_minimo;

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