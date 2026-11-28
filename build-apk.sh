#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="$(cygpath -m "$LOCALAPPDATA")/Android/Sdk"
BT="$SDK/build-tools/36.0.0"
JAR="$SDK/platforms/android-36/android.jar"
B="$(cygpath -m "$(mktemp -d)")"
mkdir "$B/c"
KEY="$(cygpath -m "$HOME")/.android/bhojvolve.jks"
[ -f "$HOME/.android/vyanza.env" ] && source "$HOME/.android/vyanza.env"
: "${VYANZA_KEY_PASS:?Set VYANZA_KEY_PASS}"
export VYANZA_KEY_PASS
KT="keytool"; [ -f "/c/Program Files/Android/Android Studio/jbr/bin/keytool.exe" ] && KT="/c/Program Files/Android/Android Studio/jbr/bin/keytool.exe"
[ -f "$KEY" ] || { mkdir -p "$HOME/.android"; "$KT" -genkeypair -keystore "$KEY" -storepass:env VYANZA_KEY_PASS -keypass:env VYANZA_KEY_PASS -alias k -keyalg RSA -validity 10000 -dname CN=Bhojvolve; }
mkdir -p "$B/www/engine"
cp www/{index.html,vyanza.js,vyanza.css,silk.js,opening.js,chart.js,store.js,worker.js,mark.svg} "$B/www/"
cp www/engine/*.js "$B/www/engine/"
"$BT/aapt2" compile --dir android/res -o "$B/r.zip"
"$BT/aapt2" link -o "$B/a.apk" -I "$JAR" --manifest android/AndroidManifest.xml -A "$B/www" "$B/r.zip"
JC="javac"; command -v javac >/dev/null || JC="/c/Program Files/Android/Android Studio/jbr/bin/javac.exe"
"$JC" --release 17 -Xlint:-options -cp "$JAR" -d "$B/c" android/Main.java
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib "$JAR" --output "$B" "$B"/c/app/bhojvolve/*.class
python -c "import zipfile,sys; zipfile.ZipFile(sys.argv[1],'a').write(sys.argv[2],'classes.dex')" "$B/a.apk" "$B/classes.dex"
"$BT/zipalign" -f 4 "$B/a.apk" "$B/z.apk"
java -jar "$BT/lib/apksigner.jar" sign --ks "$KEY" --ks-pass env:VYANZA_KEY_PASS --out Vyanza.apk "$B/z.apk"
java -jar "$BT/lib/apksigner.jar" verify Vyanza.apk && echo "Built Vyanza.apk"
echo "permissions:"; "$BT/aapt2" dump permissions Vyanza.apk
