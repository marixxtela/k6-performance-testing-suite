# ADR 005 — Política de error budget e alertas de burn rate multi-janela

Status: aceito
Data: 2026-02-10

## Contexto

Temos SLOs. Não queremos que incidentes pontuais paginem na hora nem que 30 dias de degradação lenta consumam o budget em silêncio. O SRE Workbook do Google descreve alertas multi-janela e multi-burn-rate como a solução canônica.

## Decisão

Pra todo SLO com objetivo de disponibilidade ou latência, três alertas:

| Janela | Burn rate | Severidade | Significa |
|---|---|---|---|
| 1h | 14,4× | page | 2% do budget mensal em 1h — provável incidente |
| 6h | 6× | page | 5% em 6 horas — problema sustentado |
| 24h | 1× | ticket | Vai esgotar o budget em 30 dias nesse ritmo |

Um run é "pageável" quando *qualquer* alerta dispara.

## Implementação

`slo/slos.yaml` é a fonte da verdade, listando objetivos e regras de alerta. `scripts/error-budget-check.js`:
1. Calcula a taxa de erro observada do run atual.
2. Divide por budget (`1 - SLO`) pra obter o burn rate.
3. Anda pela lista de alertas, dispara as severidades correspondentes.
4. Sai com não-zero se qualquer alerta de severidade page dispara, pro CI poder travar.

## Por que não um threshold fixo

Um único gate `taxa_de_erro < 1%` ou pagina num blip de 30 s (quando a janela é curta) ou nunca pagina (quando longa). Multi-janela pega as duas formas: janela curta pra incidente, janela longa pra burn lento.

## Fora de escopo

- Tracking de burn rate em janela longa (rolling 28 dias) — é trabalho da stack de observabilidade de produção, não do pipeline de teste de performance.
- Auto-rollback quando o budget esgota — decisão de política do time de plataforma.
