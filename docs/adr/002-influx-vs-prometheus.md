# ADR 002 — InfluxDB pro k6, Prometheus pro alvo

Status: aceito
Data: 2026-01-15

## Contexto

Existem dois pipelines de métricas: o stream client-side do k6 e o scrape do lado do alvo. Têm formatos muito diferentes (push vs pull, alta vs baixa cardinalidade, retenção curta vs longa) e tentar unificar os dois num só TSDB compromete ambos.

## Decisão

Dois TSDBs:

- **InfluxDB 1.8** pro output line-delimited do k6. Suporte de primeira do k6, modelo push, aceita as tags de alta cardinalidade que colamos em todo request (`endpoint`, `name`, `env`, `release`, `test_type`).
- **Prometheus** fazendo scrape do `/metrics` do alvo. Cardinalidade menor, modelo pull, retenção longa.

Grafana consulta os dois — juntar "k6 viu p95=512ms" com "p95 do handler interno do alvo = 320ms" mostra que 192 ms vivem no salto rede/lb/proxy.

## Alternativas rejeitadas

- **Prometheus pros dois** — exige o k6 expondo `/metrics` num alvo de remote-write, explodindo a cardinalidade (k6 marca toda amostra) até o TSDB do Prom rangir. Consolidação não compensa.
- **InfluxDB 2.x / Flux** — Influx novo é ótimo mas o `--out influxdb` do k6 ainda mira o v1. Migrar exige um proxy de stream.
- **Cloud (Grafana Cloud k6)** — tiraria Influx + Grafana do dev local, mas tranca o pipeline de análise dentro da UI deles. Nossos `scripts/*` precisam do stream cru.

## Consequências

- Duas entradas de `Datasource` no Grafana (provisionadas).
- Operacionalmente, dois serviços pra manter de pé. Ambos no `docker-compose.yml`.
- Política de retenção: 30 d pras métricas do k6 (o arquivo de baseline guarda o sinal de longo prazo), ilimitado pra scrapes lado-Prom (baixa cardinalidade).
