# ADR 001 — k6 sobre JMeter e Gatling

Status: aceito
Data: 2026-01-12

## Contexto

Precisamos de uma engine de teste de carga que:
1. integre limpo com GitHub Actions
2. produza streams de métrica legíveis por máquina, analisáveis estatisticamente
3. permita escrever testes numa linguagem que o time já usa no dia a dia
4. suporte HTTP, WebSocket, gRPC e browser real

## Opções consideradas

| | k6 | JMeter | Gatling |
|---|---|---|---|
| Linguagem do teste | JavaScript | XML (Java por baixo) | Scala / DSL Java |
| Modelo de concorrência | goroutines | threads do SO | atores Akka |
| Memória por VU | baixa (~50 KB) | alta (~1 MB) | baixa (~5 KB) |
| Imagem CI nativa | sim | traga a sua | sim |
| Output nativo de métricas | InfluxDB / Prometheus / JSON / cloud | CSV / JTL | Datadog / OpenSearch / HTML built-in |
| Browser real | k6 browser (baseado em Playwright) | não | não (Gatling Frontline) |
| gRPC | nativo | plugin externo | externo |
| Oferta cloud | Grafana Cloud k6 | Self-host | Gatling Enterprise |
| Curva de aprendizado | suave pra quem sabe JS | íngreme, dependente da GUI XML | íngreme pra time não-Scala |

## Decisão

**k6**, com um único teste JMeter mantido em `legacy-jmeter/` (fora do escopo deste MVP) pra manter familiaridade pra times migrando de JMeter.

## Consequências

- Todos scripts em JS, compartilháveis com pessoas de frontend.
- Abrimos mão da gravação por GUI do JMeter; compensado pela menor fricção do k6 e pelo nosso `lib/` compartilhado.
- Nos comprometemos com a cadência de release do binário k6; pinado em CI numa versão validada.
