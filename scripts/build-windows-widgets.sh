#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p dist/downloads

for arch in amd64 arm64; do
  CGO_ENABLED=0 GOOS=windows GOARCH="$arch" go build -trimpath -ldflags="-H=windowsgui -s -w" \
    -o "dist/downloads/NexoraWidgets-$arch.exe" ./desktop/windows/main_windows.go
done
