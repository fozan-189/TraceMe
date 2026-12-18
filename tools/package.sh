#!/bin/sh
# Build dist/traceme-<version>.zip containing only files the extension needs.
set -e
cd "$(dirname "$0")/.."
V=$(node -p "require('./manifest.json').version")
mkdir -p dist
rm -f "dist/traceme-$V.zip"
zip -r "dist/traceme-$V.zip" manifest.json background.js common.js storage.js analysis.js tracker-list.js demo-data.js \
  popup.html popup.js popup.css dashboard.html dashboard.js dashboard.css theme.css \
  demo-site.html demo-site.js demo-site.css icons -x "*.DS_Store"
echo "dist/traceme-$V.zip"
unzip -l "dist/traceme-$V.zip" | tail -1
