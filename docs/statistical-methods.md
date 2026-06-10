# Métodos estatísticos

Esta suite usa estatística, não "o p95 subiu X%". Esta página documenta o que usa, por quê, e quando cada hipótese cai.

## Teste t de Welch (gate de regressão)

```
t = (μ_atual - μ_baseline) / sqrt(s²_atual/n_atual + s²_baseline/n_baseline)
df ≈ Welch-Satterthwaite
```

- **Por que Welch e não Student**: variâncias diferem entre runs (mais VUs → cauda mais larga). Student assume σ₁ = σ₂; Welch não.
- **O que testamos**: H₀ "atual e baseline têm a mesma média". Rejeita quando `p < α` (default α = 0,05).
- **O que NÃO fazemos**: testar mediana ou percentil direto. Estimador de p95 tem distribuição enviesada; teste t nas observações cruas é o gate mais limpo. *Reportamos* o p95 ao lado pra consumo humano.
- **Limites**: N enorme infla o poder do teste → diferenças minúsculas viram "significantes". Por isso pareamos com o Cohen's d.

## Cohen's d (tamanho de efeito)

```
d = (μ_atual - μ_baseline) / s_pooled
```

| |d| | Interpretação |
|---|---|
| < 0,2 | trivial — ignore mesmo se p<0,001 |
| 0,2 – 0,5 | pequeno |
| 0,5 – 0,8 | médio |
| ≥ 0,8 | grande |

Travamos em `|d| ≥ 0,5` E `|delta_relativo_p95| ≥ 0,15`. Dois filtros porque:
- d ignora a escala em unidade (10 ms de shift num endpoint de 10 ms é grande; num de 1 s é trivial).
- Delta relativo ignora variância (um serviço estável mas genuinamente mais lento também tem que falhar).

## CUSUM (detecção de change-point intra-run)

Page (1954). Pra cada bucket `i`:

```
S⁺_i = max(0, S⁺_{i-1} + (x_i - μ)/σ - k)
S⁻_i = min(0, S⁻_{i-1} + (x_i - μ)/σ + k)
alarme quando |S| > h
```

Parâmetros (default): `k=0,5` (folga de 0,5σ), `h=4,5` (intervalo de decisão). Robusto a drift gradual — pega 5% de degradação progressiva em ~20 buckets que o p95 do run absorve silenciosamente.

## EWMA (suavização)

```
EWMA_t = α × x_t + (1-α) × EWMA_{t-1}     (α default 0,2)
```

Usado pra visualização. Combina bem com CUSUM mas não é o alarme — EWMA tende a atrasar `1/α` buckets, então mantemos raw + suavizado + alarme do CUSUM no mesmo gráfico.

## Alertas de burn rate multi-janela

Do SRE Workbook. Pra um SLO com error budget `E = 1 - SLO`:

```
burn_rate = taxa_de_erro_observada / E
```

Severidades de página vinculadas à velocidade do consumo:

| Janela | Burn rate ≥ | Severidade | Por quê |
|---|---|---|---|
| 1h | 14,4 | page | 2% do budget mensal em 1h |
| 6h | 6 | page | 5% em 6h |
| 24h | 1 | ticket | 100% no mês todo |

`scripts/error-budget-check.js` avalia essas alertas a partir da taxa de erro do run atual contra `slo/slos.yaml`.

## Reservoir sampling pra baselines

Guardar toda observação de todo run não escala pra baselines de longo prazo. Usamos o algoritmo R de Vitter pra manter até N=2000 amostras aleatórias uniformes por série (métrica, combo de tags). A amostra retida é estatisticamente equivalente a uma amostra aleatória uniforme da população completa, então Welch/Cohen nela produz a mesma conclusão que na base completa, dentro de uma penalidade pequena de variância.

## Lei de Little (capacidade)

```
L = λ × W
```

Pra um sistema aberto em regime estacionário:
- L = requisições simultâneas em vôo
- λ = throughput (req/s)
- W = tempo médio de residência (= duração média do request)

Usamos de duas formas:
1. **Sanidade**: VUs ≈ L quando cada VU não tem request concorrente. Se L > VUs o modelo de carga tá errado.
2. **Projeção de capacidade**: bucketiza o run por RPS, ajusta p95 vs RPS, encontra o maior RPS onde p95 ≤ SLO.

## O que deliberadamente NÃO usamos

- **Mediana / Mann-Whitney U** — fácil de interpretar errado em latência de cauda pesada; mantemos como métrica *de reporte*, não como gate.
- **Comparação bayesiana** — exagero pra gate de CI, e exige uma prior pra qual não temos credibilidade.
- **Detectores de anomalia baseados em ML** — custo de treino, opacidade na análise de falha. CUSUM é suficiente e explicável.
