# Como ler os dashboards do Grafana

Três dashboards são provisionados. Cada um responde a uma pergunta específica.

## 1. `k6 — Technical`

> "O sistema está rápido e estável agora?"

| Painel | Lê assim |
|---|---|
| Requests por segundo | Deve bater com o RPS esperado do cenário no estágio steady |
| Latência p50 / p95 / p99 | p99 muito acima do p95 → problema de cauda (GC, rede, contenção) |
| Taxa de erro | Deve ficar colado em zero em load test, pode subir em stress/spike |
| Latência por endpoint | Compare com as linhas-alvo de SLO |
| VUs ativos | Cruzar com o cenário k6; gaps são ramps |
| Iterações/s | Maior que RPS / requests-por-iteração ⇒ tem retry escondido no run |

Variáveis: `test_type`, `endpoint`. Use pra fatiar.

## 2. `k6 — Business KPIs`

> "O comportamento de negócio simulado é realista?"

| Painel | Lê assim |
|---|---|
| Checkouts completados/abandonados | Se a razão não bate com a conversão real (~30%), o teste não é representativo |
| Taxa de conversão | Deve estabilizar depois do warm-up |
| Componentes do APDEX | Área empilhada; frustrated crescendo = degradação real |
| Valor do carrinho | Tamanho da cauda diz se você está simulando o usuário premium |

Se painéis de negócio mostram zero achatado, `lib/metrics.js` não está sendo chamado do seu cenário — conserte o cenário, não o dashboard.

## 3. `SLO & Error Budget`

> "Estamos queimando o budget mensal?"

| Painel | Lê assim |
|---|---|
| Stats de disponibilidade | Verde quando está acima do objetivo |
| Burn rate (1h) | 14,4× = page, 6× = page na janela de 6h |
| Burn rate no tempo | Picos em deploys; burn sustentado por horas é o sinal de verdade |
| Slow responses | Contagem por endpoint de respostas acima de `SLOW_THRESHOLD_MS` (default 1500) |

Quando burn rate > 1×, o run consome budget mais rápido do que a janela de 30 dias consegue repor.

## Erros comuns de leitura

- **Ler o p95 durante o ramp-up como resultado.** Ignore o primeiro ramp; o estágio steady é a resposta.
- **Olhar uma só VM.** Sem comparar dois runs, não dá pra concluir nada. Use `compare-runs.js`.
- **Confiar num gráfico de erro vazio.** Confirme que `http_reqs` também não está zero; gráfico de erro vazio com tráfego zero não diz nada.
- **Comparar dashboards entre ambientes diferentes.** A tag `env` está em toda métrica — filtre.
