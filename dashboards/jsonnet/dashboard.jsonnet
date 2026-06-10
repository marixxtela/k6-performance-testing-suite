// Fonte do dashboard-as-code — renderize com: jsonnet -J vendor dashboards/jsonnet/dashboard.jsonnet
// Mantém o dashboard técnico reproduzível e revisável no controle de versão.
//
// Requer grafonnet-lib (https://github.com/grafana/grafonnet-lib) no vendor.

local grafana = import 'grafonnet/grafana.libsonnet';
local dashboard = grafana.dashboard;
local graphPanel = grafana.graphPanel;
local statPanel = grafana.statPanel;
local template = grafana.template;

local datasource = 'InfluxDB-k6';

local p(percentile, name) =
  graphPanel.new(
    title=name + ' p' + percentile,
    datasource=datasource,
    span=6,
  ).addTarget({
    refId: 'A',
    query: 'SELECT percentile("value", ' + percentile + ') FROM "http_req_duration" WHERE $timeFilter GROUP BY time(10s) fill(none)',
  });

dashboard.new(
  'k6 — Técnico (jsonnet)',
  tags=['k6', 'performance', 'jsonnet'],
  refresh='5s',
  uid='k6-technical-jsonnet',
)
.addTemplate(
  template.new(
    name='test_type',
    datasource=datasource,
    query='SHOW TAG VALUES FROM "http_req_duration" WITH KEY = "test_type"',
    label='Tipo de teste',
    includeAll=true,
  )
)
.addPanels([
  p(50, 'Latência'),
  p(95, 'Latência'),
  p(99, 'Latência'),
  statPanel.new('Total de requests', datasource=datasource, span=6)
    .addTarget({ refId: 'A', query: 'SELECT count("value") FROM "http_reqs" WHERE $timeFilter' }),
])
