#!/usr/bin/env bash
# Builds and signs the Android APK without Gradle (aapt2 + javac + dx + apksigner).
# Needs: ANDROID_JAR (platform android.jar), AAPT2, DX_LIB (folder with dx-*.jar), APKSIGNER (apksigner.jar),
#        MEGACITY_KEYSTORE_FILE + MEGACITY_KEYSTORE_PASSWORD.  On GitHub Actions use .github/workflows/android.yml (Gradle) instead.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=build/apk; rm -rf "$OUT"; mkdir -p "$OUT/res" "$OUT/gen" "$OUT/classes" "$OUT/assets"
node build.mjs
VER=$(node -p "require('./dist/version.json').version")
CODE=$(node -p "v='$VER'.split('.').map(Number); v[0]*10000+v[1]*100+v[2]")
cp dist/index.html dist/version.json "$OUT/assets/"
A=android/app/src/main
"$AAPT2" compile --dir $A/res -o "$OUT/res/res.zip"
"$AAPT2" link -o "$OUT/base.apk" -I "$ANDROID_JAR" --manifest $A/AndroidManifest.xml "$OUT/res/res.zip" \
  --min-sdk-version 26 --target-sdk-version 35 --version-code "$CODE" --version-name "$VER" \
  -A "$OUT/assets" --java "$OUT/gen" --auto-add-overlay -0 html -0 json
javac --release 8 -nowarn -encoding UTF-8 -cp "$ANDROID_JAR" -d "$OUT/classes" $(find $A/java "$OUT/gen" -name '*.java') 2>&1 | grep -v "^warning\|obsolete\|^Note" || true
(cd "$OUT/classes" && jar cf ../classes.jar .)
java -cp "$DX_LIB/*" com.android.dx.command.Main --dex --min-sdk-version=26 --output="$OUT/classes.dex" "$OUT/classes.jar"
python3 tools/zipalign.py "$OUT/base.apk" "$OUT/classes.dex" "$OUT/aligned.apk"
java -jar "$APKSIGNER" sign --ks "$MEGACITY_KEYSTORE_FILE" --ks-pass env:MEGACITY_KEYSTORE_PASSWORD --ks-key-alias megacity \
  --min-sdk-version 26 --out "build/MEGACITY-Android.apk" "$OUT/aligned.apk"
java -jar "$APKSIGNER" verify --verbose build/MEGACITY-Android.apk | head -5
echo "APK: build/MEGACITY-Android.apk (Version $VER, Code $CODE)"
