#!/bin/sh
# Baut die iPad-App und installiert sie auf dem per Kabel verbundenen iPad.
# Mit kostenlosem Personal Team laeuft die App 7 Tage, danach einfach erneut ausfuehren.
set -e
cd "$(dirname "$0")"
xcodegen generate --quiet
DEVICE=$(xcrun devicectl list devices 2>/dev/null | awk '/iPad/ && /available/ && /physical/ { for (i=1;i<=NF;i++) if ($i ~ /^[0-9A-F]{8}-[0-9A-F]{16}$/) print $i; exit }')
[ -n "$DEVICE" ] || { echo "Kein iPad verbunden." >&2; exit 1; }
xcodebuild -quiet -project Mockster.xcodeproj -scheme Mockster -configuration Release \
  -destination "id=$DEVICE" -derivedDataPath build -allowProvisioningUpdates build
xcrun devicectl device install app --device "$DEVICE" build/Build/Products/Release-iphoneos/Mockster.app
xcrun devicectl device process launch --device "$DEVICE" de.jonaschramm.mockster || \
  echo "Installiert. Beim ersten Mal auf dem iPad: Einstellungen > Allgemein > VPN und Geräteverwaltung > Entwickler vertrauen."
