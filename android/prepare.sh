#!/usr/bin/env bash
set -euo pipefail
mkdir -p src/main/assets
curl -fsSL --retry 4 https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite -o src/main/assets/yamnet.tflite
echo "4d8b4a53282dc83ef04e3e7dbc4fbc98082e34e44ed798e16c3a0cdd4c584faf  src/main/assets/yamnet.tflite" | sha256sum -c -
curl -fsSL --retry 4 https://www.apache.org/licenses/LICENSE-2.0.txt -o src/main/assets/LICENSE.txt
python3 - <<'PY'
import zipfile
with zipfile.ZipFile('src/main/assets/yamnet.tflite') as model:
    labels = model.read('yamnet_label_list.txt').decode().splitlines()
    assert len(labels) == 521 and labels[38] == 'Snoring' and labels[36] == 'Breathing'
PY
