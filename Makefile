.DEFAULT_GOAL := help
SHELL := /bin/bash
COMPOSE := docker compose -f docker/docker-compose.yml
COMPOSE_CHAOS := docker compose -f docker/docker-compose.yml -f docker/docker-compose.chaos.yml
ENV ?= dev

help: ## Mostra esta ajuda
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-22s\033[0m %s\n", $$1, $$2}'

up: ## Sobe Grafana + InfluxDB + Prometheus + mock target
	$(COMPOSE) up -d influxdb grafana prometheus mock-target
	@echo "Grafana em http://localhost:3001"

up-chaos: ## Sobe a stack com Toxiproxy pra chaos testing
	$(COMPOSE_CHAOS) up -d
	@echo "Admin do Toxiproxy em http://localhost:8474"

down: ## Para todos os serviços
	$(COMPOSE_CHAOS) down -v

logs: ## Acompanha os logs da stack
	$(COMPOSE) logs -f --tail=100

smoke: ## Roda smoke test (1 VU, 1 min)
	k6 run tests/smoke/smoke.js --out json=reports/raw/smoke.json

load: ## Roda load test contra $(ENV)
	k6 run tests/load/api-load.js --env ENV=$(ENV) --out json=reports/raw/load.json --out influxdb=http://localhost:8086/k6

stress: ## Roda stress test
	k6 run tests/stress/stress.js --out json=reports/raw/stress.json

spike: ## Roda spike test
	k6 run tests/spike/spike.js --out json=reports/raw/spike.json

soak: ## Roda soak test (4h) — só em máquina dedicada
	k6 run tests/soak/soak.js --out json=reports/raw/soak.json

browser: ## Roda browser test real com Web Vitals
	K6_BROWSER_HEADLESS=true k6 run tests/browser/web-vitals.js

chaos: ## Roda load test sob chaos de rede (Toxiproxy)
	k6 run tests/chaos/chaos-with-failures.js --out json=reports/raw/chaos.json

journey: ## Roda cenário composto de jornada completa
	k6 run tests/scenarios/full-user-journey.js --out json=reports/raw/journey.json

compare: ## Compara o último run com o baseline (estatístico)
	node scripts/compare-runs.js --current reports/raw/load.json --baseline baselines/$(ENV)-baseline.json

anomaly: ## Roda detecção de anomalia (CUSUM + EWMA) sobre o run cru
	node scripts/anomaly-detection.js --input reports/raw/load.json

capacity: ## Relatório de planejamento de capacidade (Lei de Little)
	node scripts/capacity-planning.js --input reports/raw/load.json

apdex: ## Calcula APDEX do último run
	node scripts/apdex.js --input reports/raw/load.json

error-budget: ## Checa burn rate do error budget
	node scripts/error-budget-check.js --slo slo/slos.yaml --input reports/raw/load.json

pr-comment: ## Renderiza comentário markdown pro PR a partir da comparação
	node scripts/pr-comment.js --current reports/raw/load.json --baseline baselines/$(ENV)-baseline.json

baseline-update: ## Promove o run atual como novo baseline (com trava de segurança)
	node scripts/update-baseline.js --current reports/raw/load.json --target baselines/$(ENV)-baseline.json

threshold-auto: ## Gera thresholds a partir do baseline armazenado
	node scripts/threshold-from-baseline.js --baseline baselines/$(ENV)-baseline.json --out config/auto-thresholds.json

mock: ## Roda o mock target localmente (sem Docker)
	node mock-target/server.js

full: up smoke load compare apdex capacity error-budget ## Ponta a ponta: stack de pé, suite, análise

ci-smoke: smoke compare ## CI: smoke + gate de comparação
ci-nightly: load stress spike compare anomaly apdex error-budget ## CI: suite nightly + análise completa

.PHONY: help up up-chaos down logs smoke load stress spike soak browser chaos journey compare anomaly capacity apdex error-budget pr-comment baseline-update threshold-auto mock full ci-smoke ci-nightly
