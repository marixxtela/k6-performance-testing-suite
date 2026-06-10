#!/usr/bin/env bash
set -euo pipefail

# Publica os relatórios HTML e a comparação renderizada num diretório-alvo.
# Usado pelo workflow do GitHub Pages.

OUT_DIR="${1:-public}"
mkdir -p "$OUT_DIR"

cp -r reports/html/* "$OUT_DIR/" 2>/dev/null || true
cp reports/comparison.json "$OUT_DIR/" 2>/dev/null || true
cp reports/apdex.json "$OUT_DIR/" 2>/dev/null || true
cp reports/capacity-plan.json "$OUT_DIR/" 2>/dev/null || true
cp reports/anomalies.json "$OUT_DIR/" 2>/dev/null || true
cp reports/error-budget.json "$OUT_DIR/" 2>/dev/null || true

cat > "$OUT_DIR/index.html" <<EOF
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Relatórios de performance</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; max-width: 880px; margin: 2rem auto; padding: 0 1rem; }
    h1 { border-bottom: 1px solid #ddd; padding-bottom: .5rem; }
    ul { list-style: none; padding: 0; }
    li { margin: .5rem 0; }
    a { color: #1455c1; text-decoration: none; }
    a:hover { text-decoration: underline; }
    code { background: #f4f4f4; padding: 1px 4px; border-radius: 3px; }
  </style>
</head>
<body>
  <h1>Relatórios de performance — mais recente</h1>
  <p>Gerado em $(date -u +'%Y-%m-%dT%H:%M:%SZ').</p>
  <h2>Relatórios HTML</h2>
  <ul>
$(for f in "$OUT_DIR"/*.html; do
  bn=$(basename "$f")
  [[ "$bn" == "index.html" ]] && continue
  echo "    <li><a href=\"$bn\">$bn</a></li>"
done)
  </ul>
  <h2>JSON de análise</h2>
  <ul>
    <li><a href="comparison.json">comparison.json</a> — diff do baseline</li>
    <li><a href="apdex.json">apdex.json</a></li>
    <li><a href="capacity-plan.json">capacity-plan.json</a></li>
    <li><a href="anomalies.json">anomalies.json</a></li>
    <li><a href="error-budget.json">error-budget.json</a></li>
  </ul>
</body>
</html>
EOF

echo "Publicado em $OUT_DIR"
