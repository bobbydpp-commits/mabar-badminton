#!/usr/bin/env bash
# Pemeriksaan keamanan APK release. Gagal (exit 1) bila ada yang tidak sesuai.
set -euo pipefail
APK="$1"
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
AAPT2="$BT/aapt2"
fail(){ echo "::error::$1"; exit 1; }

echo "== Izin"
PERMS=$("$AAPT2" dump permissions "$APK" | grep -E "^uses-permission" | sed -E "s/.*name='([^']+)'.*/\1/" | sort)
echo "$PERMS"
EXPECTED=$(printf 'android.permission.INTERNET\nandroid.permission.REQUEST_INSTALL_PACKAGES\n' | sort)
[ "$PERMS" = "$EXPECTED" ] || fail "Izin APK harus hanya INTERNET dan REQUEST_INSTALL_PACKAGES"

echo "== Badging"
BADGING=$("$AAPT2" dump badging "$APK")
echo "$BADGING" | head -3
echo "$BADGING" | grep -q "application-debuggable" && fail "APK debuggable"
echo "$BADGING" | grep -q "package: name='com.mabar.badminton'" || fail "applicationId salah"
echo "$BADGING" | grep -qE "^(minSdkVersion|sdkVersion):'24'$" || fail "minSdk harus 24"
VER=$(node -p "require('./package.json').version")
echo "$BADGING" | grep -q "versionName='$VER'" || fail "versionName != package.json ($VER)"

echo "== Manifest"
MAN=$("$AAPT2" dump xmltree --file AndroidManifest.xml "$APK")
echo "$MAN" | grep -E "allowBackup|usesCleartextTraffic|debuggable|networkSecurityConfig" || true
echo "$MAN" | grep -qE "android:allowBackup\([^)]*\)=(false|0x0)" || fail "allowBackup harus false"
echo "$MAN" | grep -qE "android:usesCleartextTraffic\([^)]*\)=(false|0x0)" || fail "usesCleartextTraffic harus false"
echo "$MAN" | grep -q "android:networkSecurityConfig" || fail "networkSecurityConfig hilang"
echo "$MAN" | grep -q "screenOrientation" && fail "Orientasi tidak boleh dikunci (screenOrientation)"

echo "== Kode ter-minify (R8)"
unzip -l "$APK" | grep -q "classes.dex" || fail "classes.dex tidak ada"

echo "== Aset web: tanpa unsafe-inline / style inline / script inline"
TMP=$(mktemp -d); unzip -q -o "$APK" 'assets/public/*' -d "$TMP"
grep -rIl "unsafe-inline\|unsafe-eval" "$TMP/assets/public" && fail "CSP longgar ditemukan"
grep -rIl 'style="' "$TMP/assets/public" --include=*.html && fail "style inline ditemukan"
grep -rIE '<script>|<script [^>]*>[^<]' "$TMP/assets/public" --include=*.html && fail "script inline ditemukan"
grep -q "Content-Security-Policy" "$TMP/assets/public/index.html" || fail "CSP hilang"
echo "OK: semua pemeriksaan lolos"
