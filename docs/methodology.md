# Metodologia

## O pipeline

```
smoke  →  load  →  stress  →  spike  →  soak
```

Sempre rode nessa ordem contra uma build nova. Se smoke quebra, nada mais importa. Se load passa mas stress desaba bem abaixo do teto esperado, o gargalo é capacidade — não o caminho de código sob teste.

| Etapa | Pergunta que responde | Interpretação da falha |
|---|---|---|
| Smoke | "Responde minimamente?" | Regressão crítica ou deploy quebrado |
| Load | "Aguenta o tráfego esperado de produção?" | Regressão no caminho quente que viola SLO |
| Stress | "Qual o ponto de quebra?" | Capacidade mudou, não necessariamente o código |
| Spike | "Sobrevive a um pico súbito?" | Cold-start lento, autoscaler tardio, pool de conexões pequeno |
| Soak | "Degrada ao longo de horas?" | Memory leak, connection leak, exaustão de file descriptors, poluição de cache |

## Think time

Usuário real fica parado entre cliques. Sem think time modelado, um run de 50 VUs gera carga equivalente a 500 conexões totalmente aquecidas — superestimando capacidade. Usamos amostragem **log-normal** por fase de UX:

| Fase | média (s) | desvio | Justificativa |
|---|---|---|---|
| browse | 2.5 | 1.5 | Bater o olho numa lista |
| read | 6 | 3 | Ler uma página de produto |
| form | 4 | 2 | Preencher campos de carrinho/checkout |
| click | 0.4 | 0.2 | Sequência de cliques sub-segundo |

`lib/think-time.js` faz clamp de cada amostra num intervalo são pra que a cauda longa não trave o VU.

## Dimensionamento de VUs

Tendo um `iteration_duration` observado, o número de VUs pra bater um RPS-alvo é:

```
VUs ≈ rps_alvo × duração_da_iteração_em_segundos
```

`scripts/capacity-planning.js --target <rps>` faz a conta.

## Disciplina de tagging

Todo request passa pelo `lib/http.js`, que adiciona:

- `name` — nome lógico do request (ex. `Checkout`)
- `endpoint` — categoria grossa (`products`, `cart`, `checkout`, `auth`)
- `env` — `dev`/`staging`/`prod`
- `release` — SHA do git ou versão
- `test_type` — `smoke`/`load`/`stress`/`spike`/`soak`/`chaos`

Inegociável: todo script de análise e todo painel Grafana agrupa por essas tags. Request sem tag é invisível.

## Baselines

Baseline **não** é o último run. É um snapshot reservoir-sampled, curado de propósito:

1. O run candidato precisa passar nos próprios thresholds.
2. Pelo menos 1 000 amostras de `http_req_duration`.
3. O p95 novo não pode ser mais de +10% pior que o baseline anterior (recusa promover em silêncio).

Isso impede que um run lento vire "normal" por acidente. Veja `scripts/update-baseline.js`.

## Segurança em produção

- Nunca rode load/stress/spike contra produção sem autorização explícita e um kill switch.
- Pra prod use a estratégia **shadow**: replay de tráfego amostrado em baixo RPS, comparando com a resposta viva. Fora do escopo desta suite, mas os scripts de análise funcionam em qualquer stream JSON do k6 — incluindo um shadow replay.
- Pra staging: a mesma suite roda nightly. O mock target é o fallback dev-only.

## Modelagem de falha

O mock target injeta falhas de propósito, pra que a suite exercite caminhos reais de erro mesmo sem SUT:

- `MOCK_FAIL_RATE` (default 0,5%) — respostas 503.
- `MOCK_STALL_RATE` (default 0,1%) — stalls de 5 s (simulam pausas de GC / pools saturados).
- Cada endpoint tem penalidade de queueing acima da capacidade declarada — a curva de degradação de latência é realista.

Em runs de chaos, o Toxiproxy adiciona toxics de rede (`latency`, `slow_close`, `bandwidth`) por cima.
