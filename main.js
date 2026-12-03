/* =====================================================================
   O CABAZ PORTUGUÊS — código dos gráficos (D3.js v7)
   Este ficheiro é carregado pelo o_cabaz_portugues.html.
   ===================================================================== */


/* =====================================================================
   1) CARREGAR OS DADOS
   d3.csv() lê um ficheiro CSV e devolve uma Promise.
   d3.autoType converte os textos em números automaticamente.
   Promise.all espera pelos 3 ficheiros antes de desenhar.
   ===================================================================== */
Promise.all([
  d3.csv("data/consumo_familias.csv", d3.autoType),  // 13 categorias, 1995-2024
  d3.csv("data/duradouros.csv",  d3.autoType),  // total / não duradouros / duradouros, 1995-2025
  d3.csv("data/salario_minimo.csv",d3.autoType)   // salário mínimo mensal, 1995-2026
])
  .then(([dadosCategorias, dadosDuradouros, dadosSalario]) => {
    iniciar(dadosCategorias, dadosDuradouros, dadosSalario);
  })
  .catch(erro => {
    document.body.insertAdjacentHTML("afterbegin",
      `<p style="color:#c00;padding:1rem">
         <b>Erro a carregar os CSV.</b>
         Abra a página com o Live Server, com os 3 CSV na pasta data/. (${erro.message})
       </p>`);
  });


function iniciar(dadosCategorias, dadosDuradouros, dadosSalario) {

  /* =====================================================================
     2) CONFIGURAÇÃO GERAL
     ===================================================================== */

  // --- Cores: lidas das variáveis CSS definidas em :root ---
  const estiloCSS = getComputedStyle(document.documentElement);
  const lerCor = nome => estiloCSS.getPropertyValue(nome).trim();

  const CORES = {
    total:         lerCor("--tot"),
    naoDuradouros: lerCor("--nd"),
    duradouros:    lerCor("--du"),
    neutro:        lerCor("--neu"),
    texto:         lerCor("--txt"),
    titulo:        lerCor("--ttl")
  };

  // --- Tamanho interno de todos os SVG ---
  // O viewBox faz o gráfico escalar para caber no ecrã, mantendo estas proporções.
  const LARGURA = 900;
  const ALTURA  = 460;

  // --- Opacidade dos elementos "apagados" quando outro está selecionado ---
  const OPACIDADE_APAGADO       = 0.15;
  const OPACIDADE_BOLHA_APAGADA = 0.12;
  const OPACIDADE_LINHA_APAGADA = 0.2;

  // --- Animações: duração (ms) e curva de aceleração de todas as transições ---
  const DURACAO = 400;
  const suave = selecao => selecao.transition().duration(DURACAO).ease(d3.easeCubicOut);

  // Faz um número "contar" do valor anterior até ao novo, em vez de saltar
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

  // --- Formatação de números à portuguesa (vírgula decimal, espaço nos milhares) ---
  const formatoPT = d3.formatLocale({
    decimal:   ",",
    thousands: " ",          // espaço que não quebra a linha
    grouping:  [3],
    currency:  ["", " €"]
  });

  const formatarNumero    = formatoPT.format(",.0f");   // 12 345
  const formatarEuros     = valor => formatarNumero(valor) + " M€";  // 12 345 M€
  const formatarPercent   = formatoPT.format(".1%");    // 12,3%
  const formatarVariacao  = formatoPT.format("+.1%");   // +5,2%
  const formatarDecimal   = formatoPT.format(".2f");    // 3,47

  /* =====================================================================
     3) FUNÇÕES AUXILIARES
     ===================================================================== */

  // --- Tooltip ---
  const tooltip = d3.select("#tip");
  const LARGURA_TOOLTIP = 270;   // usada para o tooltip não sair pela direita do ecrã
  const DESVIO_DO_RATO  = 14;    // distância entre o rato e o tooltip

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

  // --- Prepara um <svg> com o viewBox comum ---
  function prepararSVG(id) {
    return d3.select("#" + id).attr("viewBox", `0 0 ${LARGURA} ${ALTURA}`);
  }

  // --- Dá aos eixos as cores do projeto ---
  function estilizarEixo(grupo) {
    grupo.selectAll("text").attr("fill", CORES.texto);
    grupo.selectAll("path, line").attr("stroke", CORES.neutro);
  }

  // --- Remove a linha vertical do eixo Y (fica só com os números) ---
  function removerLinhaDoEixo(grupo) {
    grupo.select(".domain").remove();
  }

  // --- Escreve "milhões de euros" por cima do eixo Y ---
  function escreverUnidade(svg, margem) {
    svg.append("text")
      .attr("x", margem.esquerda)
      .attr("y", margem.topo - 8)
      .attr("fill", CORES.texto)
      .attr("font-size", 11)
      .text("milhões de euros");
  }

  // --- Limita um valor entre um mínimo e um máximo ---
  function limitar(valor, minimo, maximo) {
    return Math.max(minimo, Math.min(maximo, valor));
  }

  /* =====================================================================
     4) CATEGORIAS DE CONSUMO
     ===================================================================== */

  // Os nomes das categorias são as colunas do CSV, tirando a primeira ("ano")
  const categorias = dadosCategorias.columns.slice(1);

  // Nome completo (como vem no CSV) -> nome curto (para mostrar no gráfico)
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

  // 13 tons de verde, do escuro ao claro (variações da cor do "total")
  const tonsDeVerde = d3.quantize(
    d3.interpolateRgb("#1f5c05", "#cdf0b0"),
    categorias.length
  );

  // Cada categoria recebe um tom. Saltamos de 5 em 5 na lista para que
  // categorias vizinhas não fiquem com tons quase iguais.
  function corDaCategoria(categoria) {
    const indice = categorias.indexOf(categoria);
    return tonsDeVerde[(indice * 5) % categorias.length];
  }

  // Texto escuro sobre fundos claros, texto branco sobre fundos escuros.
  // (luminosidade > 62 na escala HCL = fundo claro)
  function corDoTextoSobre(corDeFundo) {
    return d3.hcl(corDeFundo).l > 62 ? CORES.titulo : "#fff";
  }

  // Soma de todas as categorias numa linha do CSV (= total desse ano)
  function totalDoAno(linha) {
    return d3.sum(categorias, categoria => linha[categoria]);
  }

  /* =====================================================================
     5) ESTADO PARTILHADO
     ===================================================================== */

  // Categoria clicada nas bolhas ou na área (as duas partilham a seleção)
  let categoriaSelecionada = null;

  // Série clicada no gráfico de barras: "naoDuradouros", "duradouros" ou null
  let serieSelecionada = null;

  // Aqui guardamos os 4 gráficos (cada um tem um método desenhar(ano))
  const graficos = {};

  // Clicar numa categoria seleciona-a; clicar outra vez limpa a seleção
  function alternarCategoria(categoria) {
    categoriaSelecionada = (categoriaSelecionada === categoria) ? null : categoria;
    graficos.bolhas.desenhar(graficos.bolhas.anoAtual);
    graficos.area.desenhar(graficos.area.anoAtual);
  }

  // Texto por baixo do título nos capítulos 2 e 3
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


  /* =====================================================================
     6) GRÁFICO 1 — BARRAS EMPILHADAS + LINHA DO TOTAL
     Cada ano tem uma barra com 2 partes: não duradouros (em baixo)
     e duradouros (por cima). Uma linha verde mostra o total.
     ===================================================================== */
  function criarGraficoBarras() {
    const svg    = prepararSVG("svg-barras");
    const margem = { topo: 44, direita: 16, fundo: 30, esquerda: 56 };
    const anos   = dadosDuradouros.map(d => d.ano);

    // --- Escalas ---
    // X: uma "banda" (faixa) por ano
    const x = d3.scaleBand()
      .domain(anos)
      .range([margem.esquerda, LARGURA - margem.direita])
      .padding(0.18);

    // Y: de 0 até ao maior total (+5% de folga em cima)
    const y = d3.scaleLinear()
      .domain([0, d3.max(dadosDuradouros, d => d.total) * 1.05])
      .range([ALTURA - margem.fundo, margem.topo]);

    // centro horizontal da barra de um ano
    const centroDoAno = ano => x(ano) + x.bandwidth() / 2;

    // --- Eixos ---
    svg.append("g")
      .attr("transform", `translate(0, ${ALTURA - margem.fundo})`)
      .call(d3.axisBottom(x)
        .tickValues(anos.filter(ano => ano % 5 === 0))   // só 1995, 2000, 2005...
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

    // --- Dados dos retângulos ---
    // Cada ano dá origem a 2 retângulos:
    //   base = onde o retângulo começa, valor = altura do retângulo
    const retangulosDados = dadosDuradouros.flatMap(d => [
      { linha: d, serie: "naoDuradouros", base: 0,                valor: d.nao_duradouros },
      { linha: d, serie: "duradouros",    base: d.nao_duradouros, valor: d.duradouros }
    ]);

    // --- Texto do tooltip ---
    function textoTooltip(d) {
      let html = `<b>${d.ano}</b>`
               + `<br>Total: ${formatarEuros(d.total)}`
               + `<br>Não duradouros: ${formatarEuros(d.nao_duradouros)} (${formatarPercent(d.nao_duradouros / d.total)})`;

      // A divisão dos não duradouros só existe em alguns anos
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

    // --- Desenhar os retângulos ---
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
          evento.stopPropagation();   // não deixa o clique chegar ao fundo do SVG
          serieSelecionada = (serieSelecionada === r.serie) ? null : r.serie;
          grafico.desenhar(grafico.anoAtual);
        });

    // --- Linha do total, ponto na ponta e rótulo com o valor ---
    const geradorLinha = d3.line()
      .x(d => centroDoAno(d.ano))
      .y(d => y(d.total));

    // A linha é desenhada inteira uma vez; uma máscara (clipPath) vai-a revelando.
    // Assim pode crescer de forma suave, em vez de ser redesenhada a cada ano.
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

    // --- Legenda clicável ---
    const legendaX = LARGURA - margem.direita - 300;
    const legendaY = margem.topo - 22;
    const itensLegenda = [
      { serie: "total",         rotulo: "Total",          desvio: 0   },
      { serie: "naoDuradouros", rotulo: "Não duradouros", desvio: 90  },
      { serie: "duradouros",    rotulo: "Duradouros",     desvio: 250 }
    ];

    itensLegenda.forEach(item => {
      const grupo = svg.append("g")
        .attr("transform", `translate(${legendaX + item.desvio}, ${legendaY})`)
        .style("cursor", "pointer")
        .on("click", evento => {
          evento.stopPropagation();
          if (item.serie === "total") {
            serieSelecionada = null;                       // "Total" mostra tudo
          } else {
            serieSelecionada = (serieSelecionada === item.serie) ? null : item.serie;
          }
          grafico.desenhar(grafico.anoAtual);
        });

      grupo.append("rect")
        .attr("width", 12)
        .attr("height", 12)
        .attr("rx", 2)
        .attr("fill", CORES[item.serie]);

      grupo.append("text")
        .attr("x", 18)
        .attr("y", 11)
        .attr("fill", CORES.texto)
        .attr("font-size", 12)
        .text(item.rotulo);
    });

    // Clicar no fundo limpa a seleção
    svg.on("click", () => {
      serieSelecionada = null;
      grafico.desenhar(grafico.anoAtual);
    });

    // --- Desenhar o gráfico até um certo ano (chamado pelo scroll) ---
    function desenhar(ano) {
      grafico.anoAtual = ano;
      d3.select("#ano-barras").text(ano);

      // Só mostra os anos até ao ano atual; os outros ficam invisíveis
      retangulos.style("pointer-events", r => r.linha.ano <= ano ? null : "none");

      suave(retangulos)
        .attr("opacity", r => {
          if (r.linha.ano > ano) return 0;
          if (serieSelecionada && serieSelecionada !== r.serie) return OPACIDADE_APAGADO;
          return 1;
        });

      const ultimo = dadosDuradouros.filter(d => d.ano <= ano).at(-1);
      const opacidadeTotal = serieSelecionada ? OPACIDADE_LINHA_APAGADA : 1;

      // A máscara cresce até ao ano atual, revelando a linha suavemente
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
     7) GRÁFICO 2 — BOLHAS (uma bolha por categoria, no ano atual)
     A área de cada bolha é proporcional ao valor gasto nessa categoria.
     ===================================================================== */
  function criarGraficoBolhas() {
    const svg = prepararSVG("svg-bolhas");

    // As bolhas ocupam um quadrado de (ALTURA - 20) px, centrado na horizontal
    const LADO = ALTURA - 20;
    const grupo = svg.append("g")
      .attr("transform", `translate(${(LARGURA - LADO) / 2}, 10)`);

    // d3.pack arruma círculos dentro de um quadrado sem se sobreporem
    const empacotar = d3.pack()
      .size([LADO, LADO])
      .padding(4);

    const RAIO_MINIMO_PARA_TEXTO = 26;   // bolhas mais pequenas não mostram texto

    const estaApagada = categoria => categoriaSelecionada && categoriaSelecionada !== categoria;

    function desenhar(ano) {
      grafico.anoAtual = ano;
      d3.select("#ano-bolhas").text(ano);
      atualizarDetalhe("#detalhe-bolhas", ano);

      const linha = dadosCategorias.find(d => d.ano === ano);
      const total = totalDoAno(linha);

      // Calcular posição (x, y) e raio (r) de cada bolha
      const hierarquia = d3.hierarchy({
        children: categorias.map(categoria => ({ categoria, valor: linha[categoria] }))
      }).sum(d => d.valor);

      const bolhasDados = empacotar(hierarquia).leaves();

      // DATA JOIN: liga um <g> a cada categoria.
      // A chave (categoria) garante que cada bolha "é a mesma" de ano para ano,
      // o que permite animar o movimento em vez de recriar tudo.
      const bolhas = grupo.selectAll("g.bolha")
        .data(bolhasDados, b => b.data.categoria);

      // ENTER: bolhas novas (só acontece na primeira vez)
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

      // UPDATE: novas + existentes
      const todas = novas.merge(bolhas);

      todas
        .on("mousemove", (evento, b) => mostrarTooltip(evento,
          `<b>${NOMES_CURTOS[b.data.categoria]}</b>`
          + `<br>${formatarEuros(b.data.valor)}`
          + `<br>${formatarPercent(b.data.valor / total)} do total de ${ano}`))
        .on("mouseleave", esconderTooltip);

      suave(todas)
        .attr("transform", b => `translate(${b.x}, ${b.y})`);

      suave(todas.select("circle"))
        .attr("r", b => b.r)
        .attr("opacity", b => estaApagada(b.data.categoria) ? OPACIDADE_BOLHA_APAGADA : 1);

      // Texto: nome curto + valor, em 2 linhas (<tspan>)
      todas.select("text").each(function (b) {
        const texto = d3.select(this);
        const categoria = b.data.categoria;

        texto.selectAll("tspan").remove();

        texto
          .attr("fill", corDoTextoSobre(corDaCategoria(categoria)))
          .attr("font-size", limitar(b.r / 3.2, 8, 15))     // letra cresce com a bolha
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

    // Clicar no fundo limpa a seleção
    svg.on("click", () => {
      if (categoriaSelecionada) alternarCategoria(categoriaSelecionada);
    });

    const grafico = { anoInicial: 1995, anoFinal: 2024, anoAtual: null, desenhar };
    return grafico;
  }


  /* =====================================================================
     8) GRÁFICO 3 — ÁREA EMPILHADA (categorias ao longo do tempo)
     Com marcos para a crise de 2008 e a pandemia de 2020.
     O gráfico vai sendo "revelado" da esquerda para a direita com o scroll.
     ===================================================================== */
  function criarGraficoArea() {
    const svg    = prepararSVG("svg-area");
    const margem = { topo: 48, direita: 20, fundo: 30, esquerda: 56 };
    const anos   = dadosCategorias.map(d => d.ano);

    // --- Escalas ---
    const x = d3.scaleLinear()
      .domain([anos[0], anos.at(-1)])
      .range([margem.esquerda, LARGURA - margem.direita]);

    const y = d3.scaleLinear()
      .domain([0, d3.max(dadosCategorias, totalDoAno) * 1.04])
      .range([ALTURA - margem.fundo, margem.topo]);

    // --- Eixos ---
    svg.append("g")
      .attr("transform", `translate(0, ${ALTURA - margem.fundo})`)
      .call(d3.axisBottom(x)
        .ticks(6)
        .tickFormat(d3.format("d"))   // "2000" e não "2,000"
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

    // --- Máscara (clipPath) que esconde os anos ainda não alcançados ---
    // A largura do retângulo cresce com o scroll e vai revelando a área.
    const mascara = svg.append("clipPath")
      .attr("id", "mascara-area")
      .append("rect")
        .attr("x", 0)
        .attr("y", 0)
        .attr("height", ALTURA);

    // --- Empilhar as categorias ---
    // d3.stack calcula, para cada categoria e ano, onde a camada começa (d[0]) e acaba (d[1])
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
        .attr("stroke", "#fff")
        .attr("stroke-width", 0.6)
        .style("cursor", "pointer")
        .on("click", (evento, camada) => {
          evento.stopPropagation();
          alternarCategoria(camada.key);
        })
        .on("mouseleave", esconderTooltip)
        .on("mousemove", (evento, camada) => {
          // Descobrir o ano por baixo do rato (sem passar do ano já revelado)
          const ratoX = d3.pointer(evento, svg.node())[0];
          const ano   = limitar(Math.round(x.invert(ratoX)), anos[0], grafico.anoAtual);

          const linha = dadosCategorias.find(d => d.ano === ano);
          const total = totalDoAno(linha);
          const valor = linha[camada.key];

          mostrarTooltip(evento,
            `<b>${NOMES_CURTOS[camada.key]} · ${ano}</b>`
            + `<br>${formatarEuros(valor)}`
            + `<br>${formatarPercent(valor / total)} do total (${formatarEuros(total)})`);
        });

    // --- Marcos: linha tracejada + texto ---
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

    // Clicar no fundo limpa a seleção
    svg.on("click", () => {
      if (categoriaSelecionada) alternarCategoria(categoriaSelecionada);
    });

    function desenhar(ano) {
      grafico.anoAtual = ano;
      d3.select("#ano-area").text(ano);
      atualizarDetalhe("#detalhe-area", ano);

      // Revela a área até ao ano atual
      suave(mascara).attr("width", x(ano));

      // Apaga as categorias não selecionadas
      suave(camadas).attr("opacity", camada =>
        categoriaSelecionada && categoriaSelecionada !== camada.key ? OPACIDADE_APAGADO : 1);

      // Cada marco só aparece quando o scroll chega ao seu ano
      MARCOS.forEach(marco => suave(marco.grupo).attr("opacity", ano >= marco.ano ? 1 : 0));
    }

    const grafico = { anoInicial: 1995, anoFinal: 2024, anoAtual: null, desenhar };
    return grafico;
  }


  /* =====================================================================
     9) GRÁFICO 4 — LINHA DO SALÁRIO MÍNIMO
     ===================================================================== */
  function criarGraficoLinha() {
    const svg    = prepararSVG("svg-linha");
    const margem = { topo: 30, direita: 70, fundo: 30, esquerda: 56 };

    // Usamos só até 2025, para comparar com o consumo (que acaba em 2025)
    const salarios     = dadosSalario.filter(d => d.ano <= 2025);
    const salario1995  = salarios[0].salario_minimo;
    const consumo1995  = dadosDuradouros[0].total;

    // --- Escalas ---
    const x = d3.scaleLinear()
      .domain([1995, 2025])
      .range([margem.esquerda, LARGURA - margem.direita]);

    const y = d3.scaleLinear()
      .domain([0, d3.max(salarios, d => d.salario_minimo) * 1.1])
      .range([ALTURA - margem.fundo, margem.topo]);

    // --- Eixos ---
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

    // --- Linha ---
    const geradorLinha = d3.line()
      .x(d => x(d.ano))
      .y(d => y(d.salario_minimo));

    // Tal como no gráfico 1: linha inteira + máscara que a vai revelando
    const mascaraLinha = svg.append("clipPath")
      .attr("id", "mascara-linha")
      .append("rect")
        .attr("x", 0)
        .attr("y", 0)
        .attr("width", 0)
        .attr("height", ALTURA);

    const linha = svg.append("path")
      .attr("d", geradorLinha(salarios))
      .attr("clip-path", "url(#mascara-linha)")
      .attr("fill", "none")
      .attr("stroke", CORES.titulo)
      .attr("stroke-width", 3.5);

    // --- Texto do tooltip de cada ponto ---
    function textoTooltip(d) {
      const anoAnterior = salarios.find(r => r.ano === d.ano - 1);
      let html = `<b>${d.ano}</b>`
               + `<br>Salário mínimo: ${formatarNumero(d.salario_minimo)} €/mês`;

      if (anoAnterior) {
        const variacao = d.salario_minimo / anoAnterior.salario_minimo - 1;
        html += `<br>${formatarVariacao(variacao)} face a ${anoAnterior.ano}`;
      }

      html += `<br>${formatarDecimal(d.salario_minimo / salario1995)}× o valor de 1995`;
      return html;
    }

    // --- Pontos (um por ano) ---
    const pontos = svg.selectAll("circle")
      .data(salarios)
      .join("circle")
        .attr("cx", d => x(d.ano))
        .attr("cy", d => y(d.salario_minimo))
        .attr("r", 5)
        .attr("fill", CORES.total)
        .attr("stroke", "#fff")
        .attr("stroke-width", 1.5)
        .on("mousemove", (evento, d) => mostrarTooltip(evento, textoTooltip(d)))
        .on("mouseleave", esconderTooltip);

    // --- Rótulo com o valor do ano atual ---
    const rotulo = svg.append("text")
      .attr("fill", CORES.titulo)
      .attr("font-weight", 700)
      .attr("font-size", 14);

    function desenhar(ano) {
      grafico.anoAtual = ano;
      d3.select("#ano-linha").text(ano);

      const ultimo = salarios.filter(d => d.ano <= ano).at(-1);

      // A máscara cresce até ao ano atual, revelando a linha suavemente
      suave(mascaraLinha).attr("width", x(ultimo.ano));

      // Pontos: escondidos depois do ano atual; o do ano atual fica maior
      pontos.style("pointer-events", d => d.ano <= ano ? null : "none");

      suave(pontos)
        .attr("opacity", d => d.ano <= ano ? 1 : 0)
        .attr("r", d => d.ano === ano ? 7 : 4);

      suave(rotulo)
        .attr("x", x(ultimo.ano) + 12)
        .attr("y", y(ultimo.salario_minimo) + 5)
        .call(animarNumero, ultimo.salario_minimo, v => formatarNumero(v) + " €");

      // Frase de comparação: quantas vezes cresceu cada um desde 1995
      const crescimentoSalario = ultimo.salario_minimo / salario1995;
      const crescimentoConsumo = dadosDuradouros.find(d => d.ano === ano).total / consumo1995;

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
     10) CRIAR OS 4 GRÁFICOS
     As chaves têm de ser iguais ao atributo data-grafico de cada <section>.
     ===================================================================== */
  graficos.barras = criarGraficoBarras();
  graficos.bolhas = criarGraficoBolhas();
  graficos.area   = criarGraficoArea();
  graficos.linha  = criarGraficoLinha();


  /* =====================================================================
     11) SCROLL = TEMPO
     Para cada capítulo, calculamos quanto já foi percorrido (de 0 a 1)
     e convertemos isso num ano entre anoInicial e anoFinal.
     ===================================================================== */
  const capitulos = [...document.querySelectorAll(".chap")];

  function aoFazerScroll() {
    capitulos.forEach(capitulo => {
      const grafico   = graficos[capitulo.dataset.grafico];
      const posicao   = capitulo.getBoundingClientRect();

      // 0 = o capítulo acabou de chegar ao topo; 1 = o capítulo está a sair
      const progresso = limitar(-posicao.top / (posicao.height - innerHeight), 0, 1);

      const ano = Math.round(grafico.anoInicial + progresso * (grafico.anoFinal - grafico.anoInicial));

      // Só redesenha quando o ano muda (poupa trabalho ao browser)
      if (ano !== grafico.anoAtual) {
        grafico.desenhar(ano);
      }
    });
  }

  addEventListener("scroll", aoFazerScroll, { passive: true });
  addEventListener("resize", aoFazerScroll);
  aoFazerScroll();   // desenha o estado inicial
}
