#!/usr/bin/env bash
# Start a built image on its own and wait for its health check, then check that the sign-up page is served.
# Usage: scripts/try-image.sh <image>
set -euo pipefail
id=$(docker run -d "$1")
trap 'docker rm -f -v "$id" >/dev/null' EXIT
for _ in $(seq 60); do
	state=$(docker inspect -f '{{.State.Health.Status}}' "$id")
	if [ "$state" = healthy ]; then
		docker exec "$id" wget -q -O - http://127.0.0.1:3000/setup | grep -qi '<form'
		echo "$1 is up"
		exit 0
	fi
	[ "$(docker inspect -f '{{.State.Running}}' "$id")" = true ] || break
	sleep 1
done
docker logs "$id"
echo "$1 didn't become healthy (${state:-not started})" >&2
exit 1
