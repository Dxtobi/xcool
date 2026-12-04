#!/usr/bin/env python3
"""
Download Piper TTS voice models for bundling with the app.
This script downloads voice models and ONNX Runtime for offline use.
"""

import os
import sys
import json
import urllib.request
import shutil
from pathlib import Path

# Voice models to download (choose lightweight ones to stay under 100MB)
VOICES = {
    'en_US-amy-low': {
        'name': 'Amy (US English)',
        'url': 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/low/en_US-amy-low.onnx',
        'configUrl': 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/low/en_US-amy-low.onnx.json',
        'size': '22 MB'
    },
    'en_GB-alba-low': {
        'name': 'Alba (British English)',
        'url': 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alba/low/en_GB-alba-low.onnx',
        'configUrl': 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alba/low/en_GB-alba-low.onnx.json',
        'size': '20 MB'
    }
}

# ONNX Runtime WebAssembly files
ONNX_FILES = {
    'ort.min.js': 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort.min.js',
    'ort-wasm.wasm': 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort-wasm.wasm',
    'ort-wasm-simd.wasm': 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort-wasm-simd.wasm',
}

def download_file(url, dest_path, description=""):
    """Download a file with progress indication."""
    print(f"Downloading {description or dest_path.name}...")
    try:
        # Create parent directories if needed
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        
        # Download with progress
        def report_progress(block_num, block_size, total_size):
            downloaded = block_num * block_size
            if total_size > 0:
                percent = min(100, downloaded * 100 // total_size)
                mb_downloaded = downloaded / (1024 * 1024)
                mb_total = total_size / (1024 * 1024)
                sys.stdout.write(f"\r  {percent}% ({mb_downloaded:.1f}/{mb_total:.1f} MB)")
                sys.stdout.flush()
        
        urllib.request.urlretrieve(url, dest_path, reporthook=report_progress)
        print()  # New line after progress
        return True
    except Exception as e:
        print(f"\n  ✗ Failed: {e}")
        return False

def main():
    # Navigate to the app directory
    script_dir = Path(__file__).parent
    app_dir = script_dir.parent
    www_dir = app_dir / 'www'
    
    print("=" * 60)
    print("Piper TTS Voice Model Downloader")
    print("=" * 60)
    print()
    
    # Create directories
    voices_dir = www_dir / 'voices'
    wasm_dir = www_dir / 'wasm'
    voices_dir.mkdir(exist_ok=True)
    wasm_dir.mkdir(exist_ok=True)
    
    total_size = 0
    
    # Download ONNX Runtime files
    print("📦 Downloading ONNX Runtime...")
    print("-" * 60)
    for filename, url in ONNX_FILES.items():
        dest_path = wasm_dir / filename if 'wasm' in filename else www_dir / 'js' / filename.replace('.min.js', '-onnx.min.js')
        if dest_path.exists():
            print(f"✓ {filename} already exists")
            total_size += dest_path.stat().st_size
        else:
            if download_file(url, dest_path, filename):
                total_size += dest_path.stat().st_size
                print(f"  ✓ Saved to {dest_path.relative_to(app_dir)}")
    print()
    
    # Download voice models
    print("🎙️  Downloading Voice Models...")
    print("-" * 60)
    for voice_id, voice_info in VOICES.items():
        print(f"\n{voice_info['name']} ({voice_info['size']}):")
        
        voice_dir = voices_dir / voice_id
        voice_dir.mkdir(exist_ok=True)
        
        # Download model
        model_path = voice_dir / 'model.onnx'
        if model_path.exists():
            print(f"  ✓ Model already exists")
            total_size += model_path.stat().st_size
        else:
            if download_file(voice_info['url'], model_path, f"{voice_id} model"):
                total_size += model_path.stat().st_size
                print(f"  ✓ Saved to {model_path.relative_to(app_dir)}")
        
        # Download config
        config_path = voice_dir / 'config.json'
        if config_path.exists():
            print(f"  ✓ Config already exists")
        else:
            if download_file(voice_info['configUrl'], config_path, f"{voice_id} config"):
                print(f"  ✓ Saved to {config_path.relative_to(app_dir)}")
    
    print()
    print("=" * 60)
    print(f"✅ Download Complete!")
    print(f"   Total downloaded: {total_size / (1024*1024):.1f} MB")
    print(f"   Voice models saved to: {voices_dir.relative_to(app_dir)}")
    print(f"   ONNX Runtime saved to: {wasm_dir.relative_to(app_dir)}")
    print()
    
    # Create manifest
    manifest_path = voices_dir / 'manifest.json'
    manifest = {
        'version': '1.0',
        'voices': {}
    }
    
    for voice_id, voice_info in VOICES.items():
        voice_dir = voices_dir / voice_id
        model_path = voice_dir / 'model.onnx'
        if model_path.exists():
            manifest['voices'][voice_id] = {
                'name': voice_info['name'],
                'model': str(voice_dir.relative_to(www_dir) / 'model.onnx'),
                'config': str(voice_dir.relative_to(www_dir) / 'config.json'),
                'size': voice_info['size']
            }
    
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2)
    
    print(f"   Manifest created: {manifest_path.relative_to(app_dir)}")
    print()
    print("📋 Next Steps:")
    print("   1. Voice models are now bundled with your app")
    print("   2. Update piper-tts.js to use bundled models (see below)")
    print("   3. Test voice playback in the reader")
    print()
    print("💰 Estimated app size impact:")
    print(f"   - ONNX Runtime: ~3 MB")
    print(f"   - Voice models: ~{sum([42 if 'medium' in v else 22 for v in VOICES.keys()])} MB")
    print(f"   - Total addition: ~{3 + sum([42 if 'medium' in v else 22 for v in VOICES.keys()])} MB")
    print()
    print("=" * 60)

if __name__ == '__main__':
    main()
