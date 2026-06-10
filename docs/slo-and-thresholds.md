# SLOs e thresholds

Duas coisas, normalmente confundidas:

- **Thresholds** são gates em runtime dentro do k6. Quebram o run quando violados.
- **SLOs** são compromissos de longa duração com usuários. O error budget rastreia quanto espaço temos pra quebrá-los numa janela (geralmente 30 dias).

Esta suite trata os dois como cidadãos de primeira classe.

## SLOs como código

`slo/slos.yaml` é a fonte da verdade. Exemplo:

```yaml
- name: products-availability
  objective: 0.9995
  metric: availability
  endpoint: products
  alerts:
    - burn_rate: 14.4
      window: 1h
      severity: page
```

`scripts/error-budget-check.js` lê esse arquivo e diz se o run atual está queimando o budget rápido o suficiente pra disparar uma página.

## Thresholds por endpoint (k6)

`lib/thresholds.js` exporta `sloThresholds`, derivado do SLO de cada endpoint:

| Endpoint | p95 | p99 | Taxa de erro |
|---|---|---|---|
| products | 300 ms | 600 ms | < 0,1% |
| cart | 800 ms | 1500 ms | < 0,5% |
| checkout | 1200 ms | 2500 ms | < 0,5% |
| auth | 500 ms | 1000 ms | < 0,01% |

São valores *iniciais*. Auto-ajustam: `scripts/threshold-from-baseline.js` regenera a partir do baseline com folga configurável. À medida que o serviço genuinamente fica mais rápido, os gates apertam sozinhos.

## Por que três camadas

| Camada | Onde | Quando dispara |
|---|---|---|
| Threshold k6 | dentro do run | p95/p99/erro do run *inteiro* |
| Scan de anomalia | pós-run | Change-point intra-run que o resumo escondeu |
| Comparação estatística | pós-run | Drift vs baseline estatisticamente *e* praticamente significativo |
| Burn de error budget | pós-run | Este run está queimando o budget mensal rápido |

Cada camada pega o que as outras deixam passar.

## Como definir bons SLOs

Algumas regras:

1. SLOs são moldados pelo **produto**, não pela infra. "GET /api/products p95 < 300 ms" porque sabemos que o time de produto não aceita mais lento. Não "porque é isso que nossa máquina dá".
2. Escolha um número de disponibilidade onde o **error budget paga inovação**. 99,99% são 4 min 23 s/mês de downtime — dá pra deployar talvez 4 vezes por mês. 99,9% dá 43 min e bem mais espaço.
3. Defina o **filtro exato do SLI**: quais códigos contam como ruim, quais paths estão fora de escopo (health-check, admin interno), qual janela.
4. Revise SLOs trimestralmente. SLO verde estável por 12 meses está frouxo demais. SLO consistentemente violado precisa de investimento ou renegociação.
