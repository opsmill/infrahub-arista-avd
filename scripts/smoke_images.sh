#!/usr/bin/env bash
# Validate images without Compose, live Infrahub, or network device access.
set -euo pipefail

infrahub_image=${1:?Pass the candidate Infrahub image}
portal_image=${2:?Pass the candidate portal image}
semaphore_image=${3:?Pass the candidate Semaphore image}
catalog_image=${4:?Pass the candidate Streamlit service-catalog image}
repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
portal_container=
catalog_container=
trap 'for container in "$portal_container" "$catalog_container"; do if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi; done' EXIT

# The optional fifth argument is the base image to compare the Infrahub image with.
bash "$repo_root/scripts/smoke_infrahub_image.sh" "$infrahub_image" "${5:-}"

# The Streamlit service catalog: health and imports.
catalog_container=$(docker run -d --network none "$catalog_image")
catalog_ready=false
for ((attempt=0; attempt<45; attempt++)); do
  if docker exec "$catalog_container" /app/.venv/bin/python -c \
    'import urllib.request; urllib.request.urlopen("http://localhost:8501/_stcore/health", timeout=2)' >/dev/null 2>&1; then
    catalog_ready=true
    break
  fi
  sleep 1
done
if [[ "$catalog_ready" != true ]]; then
  docker logs "$catalog_container"
  exit 1
fi
docker exec "$catalog_container" /app/.venv/bin/python -c \
  'import sys, streamlit, infrahub_sdk; assert sys.version_info[:3] == (3, 14, 7), sys.version; print("Service catalog health and imports OK")'
docker exec "$catalog_container" uv pip check --python /app/.venv/bin/python

# The portal starts without Infrahub: the pages and the template dry runs need
# no connection, so the container runs without a network.
portal_container=$(docker run -d --network none \
  -e INFRAHUB_ADDRESS=http://infrahub-server:8000 \
  -e INFRAHUB_UI_URL=http://localhost:8000 \
  -e PORTAL_INFRAHUB_TOKEN=smoke-token \
  -e DEFAULT_BRANCH=main \
  -e PORTAL_BASE_URL=http://localhost:7007 \
  -e PORTAL_PORT=7007 \
  "$portal_image")
portal_ready=false
for ((attempt=0; attempt<90; attempt++)); do
  if docker exec "$portal_container" node -e \
    "fetch('http://127.0.0.1:7007/.backstage/health/v1/readiness').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
    >/dev/null 2>&1; then
    portal_ready=true
    break
  fi
  sleep 1
done
if [[ "$portal_ready" != true ]]; then
  docker logs "$portal_container"
  exit 1
fi
echo "Portal health OK"
docker exec -i -w /app "$portal_container" node - < "$repo_root/scripts/smoke_portal.cjs"

docker run --rm --network none --entrypoint /bin/sh \
  -e PYTHONDONTWRITEBYTECODE=1 -v "$repo_root:/workspace:ro" -w /workspace "$semaphore_image" -c '
set -eu
python3 -c '\''import importlib.metadata as m; assert m.version("pyavd") == "6.4.0"; assert m.version("ansible-core") == "2.19.13"'\''
pip3 check
ansible-galaxy collection list --format json | python3 -c '\''
import json, sys
collections = json.load(sys.stdin)
assert any(items.get("arista.avd", {}).get("version") == "6.4.0" for items in collections.values())
print("Semaphore AVD package and collection alignment OK")
'\''
ansible-playbook --syntax-check -i localhost, -e fabric_name=smoke ansible/deploy.yml ansible/test.yml
'
