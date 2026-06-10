# ADR 006 — Teste distribuído via k6 Operator em Kubernetes

Status: aceito
Data: 2026-02-20

## Contexto

Um runner k6 isolado satura por volta de 30 000–50 000 RPS dependendo da forma da iteração e da CPU do host. Acima disso, precisamos espalhar em múltiplos runners, com agregação consistente de métrica.

Três opções:

1. **Grafana Cloud k6** — gerenciado, simples, mas acopla nosso pipeline de dados a um fornecedor.
2. **k6 Operator** — CRDs do Kubernetes sobem N pods, cada um roda uma fatia, métricas convergem pro mesmo InfluxDB.
3. **k6 multi-host ad-hoc** — orquestrar `k6 run` via SSH. Frágil, sem agregação de métrica.

## Decisão

**k6 Operator**, manifestos commitados em `k8s/`.

## Por quê

- Fica dentro da nossa infra — sem lock-in com SaaS.
- O Operator faz o particionamento de VU (`parallelism: N`) — cada pod recebe `(total VUs) / N` e emite com uma tag `runner_id`.
- Output de métrica continua no InfluxDB; o pipeline de análise não muda.
- Os mesmos scripts rodam sem mudança localmente e no cluster.

## Custo

- O Operator precisa estar instalado no cluster.
- Cada pod runner precisa de egress pro alvo e pro InfluxDB.
- Pra testes acima de ~5 pods runner, o startup do pod vira viés mensurável de warm-up — colocamos um padding `--no-summary` no manifesto pra absorver.

## Quando usar

- Smoke / load / spike contra um único SUT: 1 runner basta. Não pague o imposto de orquestração.
- Stress em escala (50k+ RPS), ou fontes geograficamente distribuídas: distribuído é obrigatório.
