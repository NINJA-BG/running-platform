#!/usr/bin/env bash
# Usage: PGHOST=/tmp/pg PGPORT=5433 bash supabase/tests/run.sh   (needs Postgres 16 + PostGIS)
set -euo pipefail
cd "$(dirname "$0")/.."
P="psql -U ${PGUSER:-postgres} -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists rp_test" -c "create database rp_test"
for f in tests/supabase_shim.sql migrations/*.sql; do $P -d rp_test -f "$f" 2>&1 | grep -v NOTICE || true; done
$P -d rp_test -f tests/scenario.sql
