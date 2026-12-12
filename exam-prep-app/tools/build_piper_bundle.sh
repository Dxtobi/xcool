#!/usr/bin/env bash
# Rebuild www/js/piper.bundle.js (vendored @realtimex/piper-tts-web + ONNX Runtime Web).
# The bundle is patched to: load voice models from the local "voices/" folder
# (offline, no downloads) and run WASM inference single-threaded (WebView-safe).
# WASM runtime files must match the bundled ort version:
#   www/wasm/ort-wasm-simd-threaded.wasm   (onnxruntime-web@1.22.0)
#   www/wasm/piper_phonemize.wasm/.data    (@diffusionstudio/piper-wasm@1.0.0)
set -euo pipefail
cd "$(dirname "$0")/piper-build"
npm init -y >/dev/null 2>&1 || true
npm i @realtimex/piper-tts-web@1.1.1 onnxruntime-web@1.22.0 esbuild
npx esbuild entry.js --bundle --minify --format=iife \
  --alias:onnxruntime-web=./node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs \
  --alias:fs=./shim-fs.js --alias:path=./shim-path.js \
  --outfile=piper.bundle.js
python3 - <<'PY'
p = "piper.bundle.js"; s = open(p).read()
s = s.replace("https://huggingface.co/diffusionstudio/piper-voices/resolve/main", "voices")
s = s.replace(".env.wasm.numThreads=navigator.hardwareConcurrency", ".env.wasm.numThreads=1")
import re
s = re.sub(r"InferenceSession\.create\(await (\w+)\.arrayBuffer\(\)\)", r"InferenceSession.create(await \1.arrayBuffer(),{executionProviders:['wasm'],graphOptimizationLevel:'basic'})", s)
open(p, "w").write(s)
PY
cp piper.bundle.js ../../www/js/piper.bundle.js
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs ../../www/wasm/
curl -sSL -o ../../www/wasm/piper_phonemize.wasm https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.wasm
curl -sSL -o ../../www/wasm/piper_phonemize.data https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.data
echo "Done. Voice model expected at www/voices/en/en_US/amy/low/en_US-amy-low.onnx (+ .onnx.json)"
