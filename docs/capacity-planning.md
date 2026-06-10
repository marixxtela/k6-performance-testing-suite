# Planejamento de capacidade

## Lei de Little em uma linha

Pra qualquer sistema em fila estável:

```
L = λ × W
```

- **L** — número médio de itens dentro do sistema
- **λ** — taxa de chegada de longo prazo
- **W** — tempo médio que um item passa no sistema

Pra um serviço web:
- L = requisições simultâneas em vôo
- λ = req/s
- W ≈ duração média do request

Isso é **sempre verdade** num sistema estável. Não te dá o *limite* — te dá a relação no ponto de operação atual.

## Do run pro número de capacidade

`scripts/capacity-planning.js` faz o seguinte:

1. Lê o stream JSON do k6.
2. Calcula λ, W, L do run.
3. Bucketiza o run por RPS (buckets de 5–10 s) e calcula p95 por bucket.
4. Ordena buckets por RPS ascendente, anda pra cima, acha o maior RPS onde o p95 do bucket ≤ SLO. Esse é o **RPS sustentável no SLO**.
5. Compara com o throughput observado → **headroom %**.

```
$ make capacity
elapsed:           870.0 s
throughput (λ):    132.1 req/s
latência média (W): 384.2 ms
concorrência (L):   50.8
p95 latência:       512.0 ms
p99 latência:       1380.5 ms
teto p95 do SLO:    500 ms
RPS sustentável no SLO: 118 req/s
headroom vs atual:      -10,7%
```

Headroom negativo quer dizer que o run *já* está acima do SLO; o teste de carga pegou um problema de capacidade antes do usuário.

## Dimensionamento de VUs pra um RPS-alvo

Com `--target 200`, o script calcula `VUs = alvo × duração_média_da_iteração_em_segundos`. Se sua iteração inclui 2 s de think time e 600 ms de rede, cada VU sustenta ~0,4 req/s — vão ser ~500 VUs pra cravar 200 RPS.

Parece óbvio mas é o erro mais comum em teste de carga: configurar VUs e reportar RPS como se VU fosse unidade de throughput. Não é.

## Quando a Lei de Little mente

A Lei pressupõe estado **estável**. Quebra em:

- **Ramp-up** — medições durante estágios com alvo de VUs mudando são ruído. O script de capacidade ignora o primeiro ramp.
- **Saturação do gargalo** — se o sistema entrou em colapso de fila, o W médio explode e a relação entre λ e W deixa de ser linear. A regressão p95-por-bucket pega isso; o L = λW cru não.
- **Sistema aberto vs fechado** — o `ramping-vus` do k6 é fechado (cada VU espera o request anterior). Pra um sistema "aberto" real (chegadas Poisson), use `ramping-arrival-rate`. O mock é calibrado pros dois.

## Duas estratégias de previsão

| Estratégia | Abordagem | Quando usar |
|---|---|---|
| **Scale-up** | Roda stress até o ponto de quebra, deriva custo-por-RPS | Serviço novo, sem tráfego prod |
| **Headroom** | Carga sustentada com perfil de produção, reporta % de folga vs SLO | Serviço maduro, mix de tráfego conhecido |

A abordagem headroom é pra que o `capacity-planning.js` foi feito. Pra previsão tipo scale-up, rode `make stress` e leia o ponto de quebra no painel de p95 do Grafana.
