/* =====================================================================
   LAYOUT.JS — tudo o que é "casca" do site (não são gráficos D3):
   1) animação de carregamento   2) animação da capa
   3) barra do tempo fixa no topo   4) comparação de volume (x, 2x, 3,5x)
   ===================================================================== */

const ANIMACOES = {
  carregamento: "assets/Cart.json",
  capa:         "assets/hero.lottie"
};

let DotLottie = null;
const bibliotecaLottie = import("https://cdn.jsdelivr.net/npm/@lottiefiles/dotlottie-web/+esm")
  .then(m => {
    DotLottie = m.DotLottie;
  })
  .catch(e => {
    console.warn("Lottie indisponível (as animações não vão aparecer):", e);
  });

async function lottie(idCanvas, src, loop) {
  await bibliotecaLottie;
  if (!DotLottie) return;

  try {
    return new DotLottie({
      canvas: document.getElementById(idCanvas),
      src,
      autoplay: true,
      loop
    });
  } catch (e) {
    console.warn("Lottie não carregou:", src, e);
  }
}

/* ---------- 1) CARREGAMENTO ---------- */
lottie("lottie-loader", ANIMACOES.carregamento, true);

// O ecrã de carregamento fica pelo menos 1,5 s e sai quando os dados estão prontos
// (ou, no máximo, ao fim de 6 s)
const minimo = new Promise(r => setTimeout(r, 1500));

const dados = new Promise(r => {
  if (window.cabazPronto) {
    r();
  } else {
    document.addEventListener("cabaz-pronto", r, { once: true });
  }
});

const limite = new Promise(r => setTimeout(r, 6000));

Promise.race([Promise.all([minimo, dados]), limite]).then(() => {
  document.getElementById("loader").classList.add("fim");
  document.body.classList.remove("carregando");
});

/* ---------- 2) CAPA ---------- */
lottie("lottie-hero", ANIMACOES.capa, true);

/* ---------- 3) BARRA DO TEMPO ---------- */
const barra = document.getElementById("barra-tempo");
const marca = barra.querySelector(".marca");
const num   = barra.querySelector(".num");
const capitulos = [...document.querySelectorAll(".chap")];

function atualizarBarra() {
  const ativo = capitulos.find(c => {
    const r = c.getBoundingClientRect();
    return r.top <= 0 && r.bottom > innerHeight * 0.6;
  });
  barra.classList.toggle("on", !!ativo);
  if (!ativo) return;

  // O ano é lido do elemento escondido #ano-<gráfico> que o main.js atualiza
  const chave = ativo.dataset.grafico.split(" ")[0];
  const ano = +document.getElementById("ano-" + chave).textContent || 1995;

  num.textContent = ano;
  marca.style.left = ((ano - 1995) / (2025 - 1995) * 100) + "%";
}

addEventListener("scroll", () => requestAnimationFrame(atualizarBarra), { passive: true });
atualizarBarra();

/* ---------- 4) VOLUME: 1995 (x), o ano em que chegou a 2x, e 2025 (3x) ---------- */
const formato = d3.formatLocale({
  decimal: ",",
  thousands: "\u00a0",
  grouping: [3]
});

// Formata em milhões de euros, ex.: 58 177 M€
const M = v => formato.format(",.0f")(v) + "\u00a0M€";

d3.csv("data/duradouros.csv", d3.autoType).then(linhas => {
  const base  = linhas[0];
  const dobro = linhas.find(d => d.total >= 2 * base.total);
  const fim   = linhas.at(-1);
  const razao = fim.total / base.total;

  const partes = [
    {
      topo: base.ano,
      rotulo: "x",
      sub: "",
      valor: base.total
    },
    {
      topo: "",
      rotulo: "2x",
      sub: `em ${dobro.ano}`,
      valor: dobro.total
    },
    {
      topo: fim.ano,
      rotulo: "3x",
      sub: `escala real: ${formato.format(".2f")(razao)}×`,
      valor: fim.total
    }
  ];

  const caixa = d3.select("#caixas")
    .selectAll("div.caixa")
    .data(partes)
    .join("div")
      .attr("class", "caixa");

  caixa.html(p => `
    <div class="topo">${p.topo}</div>
    <div class="molde" style="--r:${p.valor / base.total}">
      <div class="pilha">
        <div class="chuva">${"<i></i>".repeat(7)}</div>
      </div>
    </div>
    <div class="base">
      <strong>${p.rotulo}</strong>
      <small>${p.sub}</small>
      <span class="euros">0 M€</span>
    </div>`);

  const sec = document.getElementById("volume");

  // Parte do scroll da secção em que cada caixa enche (0 = início, 1 = fim)
  const janelas = [[0, .28], [.28, .62], [.62, 1]];

  const lim = (v, a, b) => Math.max(a, Math.min(b, v));

  function encher() {
    // p = progresso do scroll dentro da secção (0 a 1)
    const r = sec.getBoundingClientRect();
    const p = lim(-r.top / (r.height - innerHeight), 0, 1);

    caixa.each(function (d, i) {
      // f = quanto esta caixa está cheia (0 a 1)
      const f = lim((p - janelas[i][0]) / (janelas[i][1] - janelas[i][0]), 0, 1);
      const el = d3.select(this);

      el.select(".pilha").style("height", (f * 100) + "%");
      el.select(".euros").text(M(d.valor * f));
      el.classed("enche", f > 0 && f < 1);
    });
  }

  addEventListener("scroll", encher, { passive: true });
  addEventListener("resize", encher);
  encher();
});

/* ---------- 5) SELETOR GERAL / DETALHADO (escolha única) ---------- */
document.querySelectorAll(".seletor").forEach(seletor => {
  const palco = seletor.closest(".stage");
  const botoes = seletor.querySelectorAll("button");

  botoes.forEach(botao => {
    botao.addEventListener("click", () => {
      palco.dataset.modo = botao.dataset.modo;

      botoes.forEach(b => {
        b.setAttribute("aria-pressed", b === botao);
      });

      document.dispatchEvent(new CustomEvent("modo-consumo-alterado", {
        detail: { modo: botao.dataset.modo }
      }));
    });
  });
});