# 16 bit ses ağırlıklarını tarayıcıda 32 bite açmak için gereken küçük dosyaları üretir (açan kod: engine/f16-buyut.js).
# Neden: "shader-f16" bilmeyen ekran kartları (GTX 900/1000…) 16 bitlik modeli çalıştıramaz, 32 bitlik ağırlıklar da pakete sığmaz (401 MB).
# Çözüm: pakete yalnız 32 bitlik küçük graf (~1,3 MB) ve harita girer; ağırlıklar paketteki 16 bitlik .data dosyasından açılır.
# Her model için iki dosya yazar:
#   <ad>.onnx         onnxd grafının aynısı; yalnız ağırlık adresleri "açılmış 16 bit" dosyasına göre yeniden yazılır. 16 bitlik sürümde
#                     .data yerine grafın içinde duran küçük diziler (<1 KB) burada da grafa gömülür, hem de gerçek 32 bitlik değerleriyle.
#   <ad>.harita.json  { giris, cikis, parca: [[16 bit konumu, 32 bit konumu, 16 bit bayt, 1=aç 0=aynen kopyala], …], sha256 (çıkışın) }
# Kullanım (içinde models/ olan klasörde, split-voice-weights.py çalıştıktan sonra): python <depo>/tools/make-voice-maps.py [çıktı klasörü] [--veri]   --veri: açılmış .data dosyalarını da yazar (400 MB, yalnız deneme için)
import hashlib, json, os, sys
import numpy as np, onnx
from onnx import TensorProto as T, numpy_helper
from onnx.external_data_helper import set_external_data

K = 'models/Supertone/supertonic-3'
ADLAR = ('duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder')
arg = [a for a in sys.argv[1:] if not a.startswith('--')]
CIKTI, VERI = (arg or [f'{K}/onnx_buyut'])[0], '--veri' in sys.argv
if hasattr(sys.stdout, 'reconfigure'): sys.stdout.reconfigure(encoding='utf-8')
ADIM = 1 << 22  # sağlama ve yazma 4 MB'lık adımlarla: bellek küçük kalır


def adres(t):
    d = {e.key: e.value for e in t.external_data}
    return (int(d['offset']), int(d['length'])) if d else None


def ac(ham, bas, son):  # 16 bit bayt aralığı → 32 bit baytlar
    return np.asarray(ham[bas:son]).view('<f2').astype('<f4').tobytes()


def dilim(ham, parca, bas, boy):  # açılmış dosyanın [bas, bas+boy) aralığı, yalnız haritaya bakılarak
    cik = b''
    for g, c, n, w in parca:
        k = 2 if w else 1
        x, y = max(bas, c), min(bas + boy, c + n * k)
        if x < y:
            a, b = g + (x - c) // k, g + (y - c) // k
            cik += ac(ham, a, b) if w else ham[a:b].tobytes()
    return cik


os.makedirs(CIKTI, exist_ok=True)
for ad in ADLAR:
    a = onnx.load(f'{K}/onnx_fp16d/{ad}.onnx', load_external_data=False)
    b = onnx.load(f'{K}/onnxd/{ad}.onnx', load_external_data=False)
    ham16, ham32 = (np.memmap(f'{K}/{d}/{ad}.data', np.uint8, 'r') for d in ('onnx_fp16d', 'onnxd'))
    A, B = ({t.name: t for t in m.graph.initializer} for m in (a, b))
    assert A.keys() == B.keys() and all(A[k].dims == B[k].dims for k in A), ad + ': ağırlık listeleri ayrı'

    # 1) Harita: 16 bitlik dosyadaki sıra korunur, bitişik ve aynı türden parçalar birleşir.
    parca, yeni, konum = [], {}, 0
    for k, (g, n) in sorted(((k, adres(t)) for k, t in A.items() if adres(t)), key=lambda x: x[1]):
        tur = (A[k].data_type, B[k].data_type)
        assert tur == (T.FLOAT16, T.FLOAT) or tur[0] == tur[1], (ad, k, tur)
        w = int(tur[0] != tur[1])
        boy = n * (2 if w else 1)
        yeni[k] = (konum, boy)
        s = parca[-1] if parca else None
        if s and s[3] == w and s[0] + s[2] == g: s[2] += n
        else: parca.append([g, konum, n, w])
        konum += boy
    # tarayıcıda Uint16Array/Uint32Array ile okunup yazılabilmesi için hizalama
    assert all(g % 2 == 0 and c % 4 == 0 for g, c, _, _ in parca), ad + ': hizasız parça'

    # 2) Graf: adresler yenilenir, 16 bitlik .data'da olmayan küçük diziler 32 bitlik asıllarıyla gömülür.
    gomulen, asil = 0, {}
    for t in b.graph.initializer:
        if t.name not in yeni:
            e = adres(t)
            asil[t.name] = ham32[e[0]:e[0] + e[1]].tobytes() if e else numpy_helper.to_array(t).tobytes()
        e = adres(t)
        if t.name in yeni:
            assert e, (ad, t.name)
            assert e[1] == yeni[t.name][1], (ad, t.name, 'boy')
            t.raw_data = b'\0'  # set_external_data dolu alan ister; hemen ardından temizlenir
            set_external_data(t, f'{ad}.data', offset=yeni[t.name][0], length=yeni[t.name][1])
            t.ClearField('raw_data')
        elif e:
            del t.external_data[:]
            t.data_location = T.DEFAULT
            t.raw_data = asil[t.name]
            gomulen += 1
    onnx.save(b, f'{CIKTI}/{ad}.onnx')

    # 3) Denetim: yazılan graf + yalnız haritayla açılan veri = 16 bitlik modelin ağırlıkları (gömülenler: 32 bitlik modelin ağırlıkları)
    y = onnx.load(f'{CIKTI}/{ad}.onnx', load_external_data=False)
    for t in y.graph.initializer:
        e = adres(t)
        if not e:
            assert numpy_helper.to_array(t).tobytes() == asil[t.name], (ad, t.name, 'gömülen değer tutmuyor')
            continue
        g, n = adres(A[t.name])
        bek = ac(ham16, g, g + n) if A[t.name].data_type == T.FLOAT16 else ham16[g:g + n].tobytes()
        assert dilim(ham16, parca, *e) == bek, (ad, t.name, 'açılan veri tutmuyor')
    ozet, f = hashlib.sha256(), open(f'{CIKTI}/{ad}.data', 'wb') if VERI else None
    for g, c, n, w in parca:
        for i in range(g, g + n, ADIM):
            s = ac(ham16, i, min(g + n, i + ADIM)) if w else ham16[i:min(g + n, i + ADIM)].tobytes()
            ozet.update(s)
            if f: f.write(s)
    if f: f.close()
    json.dump({'giris': int(ham16.size), 'cikis': konum, 'parca': parca, 'sha256': ozet.hexdigest()}, open(f'{CIKTI}/{ad}.harita.json', 'w'), separators=(',', ':'))
    print(f'{ad}: graf {os.path.getsize(f"{CIKTI}/{ad}.onnx")} bayt, gömülen {gomulen}, harita {len(parca)} parça, {ham16.size} → {konum} bayt')
