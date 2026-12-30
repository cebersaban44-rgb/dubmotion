# Ses modelinin ağırlıklarını ayrı dosyaya çıkarır (ONNX "external data"). Sayılar değişmez, yalnız yerleri değişir.
# Neden: çalıştırıcı (onnxruntime-web, WebGPU) ayrı dosyadaki ağırlığı doğrudan ekran kartına yükler; dosyanın içindeki ağırlık önce
# WebAssembly belleğine kopyalanır ve o bellek bir daha küçülmez.
# Kullanım (içinde models/ olan klasörde; onnx ve numpy ister): python <depo>/tools/split-voice-weights.py   onnx_fp16 → onnx_fp16d, onnx → onnxd
import os, sys, numpy as np, onnx
from onnx import numpy_helper
from onnx.external_data_helper import convert_model_to_external_data
K = 'models/Supertone/supertonic-3'
for a, b in (('onnx_fp16', 'onnx_fp16d'), ('onnx', 'onnxd')):
    os.makedirs(f'{K}/{b}', exist_ok=True)
    for n in ('duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'):
        out = f'{K}/{b}/{n}.onnx'
        if os.path.exists(f'{K}/{b}/{n}.data'): os.remove(f'{K}/{b}/{n}.data')
        m = onnx.load(f'{K}/{a}/{n}.onnx')
        eski = {t.name: numpy_helper.to_array(t).tobytes() for t in m.graph.initializer}
        convert_model_to_external_data(m, all_tensors_to_one_file=True, location=f'{n}.data', size_threshold=1024, convert_attribute=False)
        onnx.save(m, out); del m
        y = onnx.load(out)
        assert {t.name: numpy_helper.to_array(t).tobytes() for t in y.graph.initializer} == eski, n
        print(b, n, round(os.path.getsize(out) / 1e6, 2), '+', round(os.path.getsize(f'{K}/{b}/{n}.data') / 1e6, 2), 'MB, ağırlıklar birebir aynı')
