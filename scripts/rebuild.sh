#!/bin/bash
# Rebuilds every result from the clean tables, runs the tests, prints the report and builds the site.   bash scripts/rebuild.sh
# For a new certificate price, add one row to data/clean/certificate_price.csv and run it again
set -eo pipefail   # stop at the first check that fails
cd "$(dirname "$0")/.."; PY="${PYTHON:-python3} -B"
$PY scripts/build_rules.py
$PY scripts/run_plants.py > /dev/null; $PY scripts/run_tonnage.py > /dev/null; $PY scripts/report_data.py | tail -1; $PY scripts/js_cases.py
$PY -m unittest discover tests 2>&1 | tail -1
quarto run scripts/check_js.js | sed -n 1p
$PY scripts/check_example.py | tail -1
$PY report/build.py && quarto run report/print.js
$PY report/pdf_fonts.py report/pay-prove-or-cut.pdf
$PY site/build.py
echo "Built."
