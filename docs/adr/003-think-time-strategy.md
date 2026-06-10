# ADR 003 — Think time log-normal por fase de UX

Status: aceito
Data: 2026-01-20

## Contexto

O `sleep(1)` default entre iterações está errado (nenhum humano espera exatamente 1 s) e é perigoso (o teste vira DDoS quando removem). Precisamos de um modelo de think time que:

- Bata com a distribuição de cauda pesada das esperas humanas reais.
- Distinga pausas de navegação (skimming) de pausas de leitura (estudar página de produto).
- Não trave um VU pra sempre numa amostragem de cauda longa.

## Decisão

Amostragem log-normal por fase, com clamp num intervalo razoável:

| Fase | média (s) | desvio | clamp |
|---|---|---|---|
| browse | 2.5 | 1.5 | [0.5, 8] |
| read | 6 | 3 | [1, 20] |
| form | 4 | 2 | [1, 15] |
| click | 0.4 | 0.2 | [0.1, 1.5] |

Fonte: `lib/think-time.js`. Implementações `thinkBrowse()`, `thinkRead()`, `thinkForm()`, `thinkClick()`.

## Justificativa

- Latência web, tempo de permanência em página e tempo de espera de usuário são empiricamente log-normais (Microsoft 2013, telemetria do Mozilla 2018).
- Escolha por fase faz com que uma jornada "comprar uma coisa" não média 3 s/passo — tem a forma certa: cliques curtos entre leituras longas.
- Clamps duros impedem que a amostragem rara de 30 s acidentalmente serialize o VU.

## Alternativas rejeitadas

- **`sleep(1)` constante** — tráfego em forma de DDoS; não simula nenhum usuário real.
- **Aleatório uniforme** — cauda curta demais; subrepresenta o comprador devagar, que é quem importa pra métrica de abandono de carrinho.
- **Replay de traço** — ideal, mas exige traços de produção amostrados que não temos pro SUT sintético.
