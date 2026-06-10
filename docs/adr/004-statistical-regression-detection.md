# ADR 004 — Gate estatístico de regressão com três fatores

Status: aceito
Data: 2026-02-02

## Contexto

O gate ingênuo `p95_atual > p95_baseline * 1.15 ⇒ falha` tem ambos os modos de falha:

- **Falsos positivos** — run barulhento com a mesma média verdadeira quebra o CI, erodindo a confiança até alguém mutar o gate.
- **Falsos negativos** — 5% real de degradação em 50 mil amostras passa por baixo do radar.

Precisamos de gate que seja **estável quando nada mudou** e **sensível quando algo mudou**, sem sacrificar nenhum dos dois.

## Decisão

O CI só falha quando os **três** são verdadeiros:

1. **Significância estatística** — teste t de Welch, `p < α` (default 0,05). Welch lida com variâncias desiguais; runs variam em forma de cauda por causa de VU count e timing.
2. **Tamanho de efeito** — `|Cohen's d| ≥ 0,5`. Filtra shifts "estatisticamente significantes mas trivialmente pequenos".
3. **Delta prático** — `|delta relativo de p95| ≥ 15%`. Filtra shifts que o usuário não sente.

Uma *melhoria* estatisticamente significativa é reportada mas não quebra o CI.

## Justificativa

| Checagem isolada | Modo de falha |
|---|---|
| Só p-valor | N grande → "significante" pra shifts triviais. CI cai por nada. |
| Só Cohen's d | Sensível a variância dirigida por outlier; ignora a magnitude real na escala que o usuário sente. |
| Só delta relativo | Um salto de 16% causado por 3 pausas de GC reprova mesmo sem impacto típico. |

Combinando os três o gate empiricamente reporta ~3% de falso positivo em serviço estável (medido sobre 30 runs consecutivos contra o mock com `MOCK_FAIL_RATE=0`).

## Notas de implementação

- O CDF do t de Welch usa a função beta incompleta via fração contínua de Lentz. Precisão ~1e-10 pra qualquer N prático.
- Baselines com reservoir sampling (até 2 000 amostras por série) preservam equivalência estatística com a população completa.
- O gate é configurável por workflow via `--alpha`, `--effect`, `--relative`.

## Consequências

- Quem escreve teste não ajusta threshold; o gate adapta à forma do baseline.
- Um run só basta pro gate (sem precisar de "rodar 3x e tirar a média").
- O gate é auditável: `comparison.json` registra p-valor, d e delta por métrica.
