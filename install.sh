#!/bin/sh
# Builds NetEarth and installs it for the current user. Downloads the location databases from DB-IP.
set -eu
cd "$(dirname "$0")"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
bin="$HOME/.local/bin"
# DB-IP can publish a month's files late, so last month's are the fallback.
y=$(date -u +%Y) m=$(date -u +%m)
m=${m#0}
if [ "$m" = 1 ]; then last="$((y - 1))-12"; else last=$(printf '%s-%02d' "$y" "$((m - 1))"); fi
months="${DBIP_MONTH:-$(date -u +%Y-%m) $last}"

command -v blood >/dev/null || { echo "The BloodLang compiler is not on PATH. See README.md." >&2; exit 1; }
ls /usr/local/lib/libwgpu_native.so /usr/lib/libwgpu_native.so /usr/lib/*/libwgpu_native.so 2>/dev/null | grep -q . ||
    echo "Warning: libwgpu_native.so was not found in the usual places. NetEarth needs it. See README.md." >&2

mkdir -p "$bin" "$data/netearth" "$data/applications" "$data/icons/hicolor/scalable/apps"
blood build app.main -o "$bin/netearth"
cp assets/netearth.svg "$data/icons/hicolor/scalable/apps/netearth.svg"
cat > "$data/applications/netearth.desktop" <<D
[Desktop Entry]
Type=Application
Name=NetEarth
Comment=See where your internet goes.
Exec="$bin/netearth"
Icon=netearth
Categories=Network;Monitor;
D

[ "${1:-}" = "--no-data" ] && exit 0
for kind in city asn; do
    out="$data/netearth/$kind.mmdb"
    [ -e "$out" ] && { echo "Keeping $out"; continue; }
    rm -f "$out.gz.part"
    for month in $months; do
        echo "Downloading the $kind database for $month (DB-IP Lite, CC BY 4.0)"
        curl -fL --progress-bar "https://download.db-ip.com/free/dbip-$kind-lite-$month.mmdb.gz" -o "$out.gz.part" && break
    done
    [ -e "$out.gz.part" ] || { echo "Could not download the $kind database. Set DBIP_MONTH=YYYY-MM to choose a month." >&2; exit 1; }
    gzip -dc "$out.gz.part" > "$out.part"
    mv "$out.part" "$out"
    rm "$out.gz.part"
done
echo "Installed $bin/netearth"
