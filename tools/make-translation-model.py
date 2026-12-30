# QuickMT en→tr (CTranslate2, int8) → tarayıcıdaki çeviri motorunun (engine/ceviri-motor.js) dosyaları: models/ceviri-entr/.
# Ağırlıklar yeniden nicelenmez: 8 bitlik sayılar ve satır ölçekleri olduğu gibi taşınır (yalnız ölçeğin tersi yazılır, 16 bitlik küçük tablolar 32 bite açılır,
# konum tablosunun ilk KONUM satırı alınır). ONNX üretilmez; nedeni engine/ceviri-cekirdek.js'in başında.
# Kullanım: python tools/make-translation-model.py <kaynak modelin klasörü> <çıktı klasörü>   (yalnız numpy ister, ağa çıkmaz)
import hashlib, json, os, shutil, struct, sys
import numpy as np

GIR, CIK = sys.argv[1:3]
KAYNAK = {'depo': 'value-productions/quickmt-en-tr-int8', 'surum': '220134531ec6e5c0f9c44379659ad94518bd21bc', 'asil': 'quickmt/quickmt-en-tr', 'lisans': 'CC-BY-4.0'}
BEKLENEN = {
    'model.bin': '69b1115ece0387b34e92bf5be9324c84148beb6404f02a2292b50115e8d0d3aa',
    'config.json': '66edc5d58ceb812a41b4b784497001f815c35400884f40984b19de29e1bc3d69',
    'source_vocabulary.json': 'd4c23c0b330328199b2bc2dfed7eff3ae8b163314b0ee6d24f8a03f60687b55e',
    'target_vocabulary.json': 'e8ae340558f907c249f17fd82c002e742b3a0cebb96f2cd72561749cdbaee521',
    'src.spm.model': '5c4b6f8bf657c61b0219015022eba70ae06f19c7ae4ac9bd7dbacdb9bafa2ea4',
    'tgt.spm.model': '453f064230753d99aecab739b8de017e91836692acd2566812de6f96ffa83f26',
}
BILDIRIM = '''Turkish translation model (English to Turkish)
QuickMT quickmt-en-tr, by the quickmt project. Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
Original model: https://huggingface.co/quickmt/quickmt-en-tr
Obtained from:  https://huggingface.co/value-productions/quickmt-en-tr-int8 (int8 version, revision 220134531ec6e5c0f9c44379659ad94518bd21bc)
Changes made by Dubmotion: the int8 weights were repackaged, unchanged in value, into a single file for our own in-browser engine (row scales
stored as reciprocals, small float16 tables widened to float32, only the first 288 rows of the position table kept). The two SentencePiece
files are unmodified. No endorsement by the original authors is implied.
'''
KONUM = 288  # motorun en uzun girdisi/çıktısı bunun altında
TIP = {0: np.float32, 1: np.int8, 2: np.int16, 3: np.int32, 4: np.float16}

def sha(yol):
    h = hashlib.sha256()
    with open(yol, 'rb') as f:
        while b := f.read(1 << 20): h.update(b)
    return h.hexdigest()

def ct2_oku(yol):
    """CTranslate2 ikili biçimi (sürüm 6): başlık, değişkenler (ad, boyutlar, tip, bayt), takma adlar."""
    m = np.memmap(yol, np.uint8, 'r'); o = 0; V = {}
    def u(c):
        nonlocal o; n = struct.calcsize(c); r = struct.unpack('<' + c, m[o:o + n].tobytes())[0]; o += n; return r
    def s():
        nonlocal o; n = u('H'); r = m[o:o + n - 1].tobytes().decode(); o += n; return r
    if (b := (u('I'), s(), u('I'))) != (6, 'TransformerSpec', 7): sys.exit(f'beklenmeyen model biçimi: {b}')
    for _ in range(u('I')):
        ad = s(); boy = [u('I') for _ in range(u('B'))]; t = TIP[u('B')]; n = u('I'); V[ad] = m[o:o + n].view(t).reshape(boy); o += n
    for _ in range(u('I')): a = s(); V[a] = V[s()]
    assert o == len(m), 'dosyanın sonu tutmuyor'
    return V

def parcalar(yol):
    """SentencePiece modelindeki parça adları (protobuf alan 1 → alan 1); sözlükle karşılaştırmak için."""
    b = open(yol, 'rb').read(); i = 0; P = []
    def vi():
        nonlocal i; r = k = 0
        while True:
            c = b[i]; i += 1; r |= (c & 127) << k; k += 7
            if c < 128: return r
    while i < len(b):
        t = vi(); n = vi() if t & 7 == 2 else None
        if n is None: sys.exit('beklenmeyen SentencePiece alanı')
        if t >> 3 == 1:
            assert b[i] == 0x0a; j = i + 2; assert b[i + 1] < 128; P.append(b[j:j + b[i + 1]].decode())
        i += n
    return P

def main():
    for ad, h in BEKLENEN.items():
        if (g := sha(os.path.join(GIR, ad))) != h: sys.exit(f'{ad}: sağlama tutmuyor ({g})')
    V = ct2_oku(os.path.join(GIR, 'model.bin')); al = lambda k: V[k].item()
    # Motorun varsaydığı mimari: önden normalleştirmeli Transformer, ReLU, 8 baş, √d ile ölçekli gömme, sinüs konum tablosu. Farklı bir model sessizce bozuk çalışmasın.
    for t in ('encoder', 'decoder'):
        assert (al(t + '/activation'), al(t + '/num_heads'), al(t + '/pre_norm'), al(t + '/scale_embeddings')) == (0, 8, 1, 1), t
    assert not al('decoder/alibi') and not al('decoder/start_from_zero_embedding') and json.load(open(os.path.join(GIR, 'config.json')))['layer_norm_epsilon'] == 1e-6
    for ad, soz in (('src.spm.model', 'source_vocabulary.json'), ('tgt.spm.model', 'target_vocabulary.json')):
        P, S = parcalar(os.path.join(GIR, ad)), json.load(open(os.path.join(GIR, soz), encoding='utf-8'))
        assert S == [P[0], '<blank>', *P[1:len(S) - 1]], f'{soz}: parça numarası + 1 kuralı tutmuyor'  # motor: kimlik = SentencePiece numarası + 1 (0: bilinmeyen)
    os.makedirs(CIK, exist_ok=True)
    kat = lambda t: sum(f'{t}/layer_{i}/ffn/layer_norm/beta' in V for i in range(99))
    yapi = {'boyut': 1024, 'bas': 8, 'kodlayici': kat('encoder'), 'cozucu': kat('decoder'), 'sozluk': len(V['decoder/projection/bias']), 'konum': KONUM}
    harita, konum = {}, 0
    with open(os.path.join(CIK, 'agirlik.bin'), 'wb') as f:
        def yaz(ad, x):
            nonlocal konum
            pad = -konum % 64; f.write(b'\0' * pad); konum += pad; d = np.ascontiguousarray(x).tobytes(); harita[ad] = konum; f.write(d); konum += len(d)
        def matris(ad, hedef): yaz(hedef, V[ad + '/weight']); yaz(hedef + '.o', (np.float32(1) / V[ad + '/weight_scale']).astype(np.float32))
        def norm(ad, hedef): yaz(hedef + '.g', V[ad + '/gamma'].astype(np.float32)); yaz(hedef + '.b', V[ad + '/beta'].astype(np.float32))
        yaz('konum', V['decoder/position_encodings/encodings'][:KONUM].astype(np.float32))
        for t, k in (('encoder', 'e'), ('decoder', 'd')):
            matris(t + ('/embeddings_0' if k == 'e' else '/embeddings'), k + '.gomme'); norm(t + '/layer_norm', k + '.norm')
            for i in range(yapi['kodlayici' if k == 'e' else 'cozucu']):
                for blok, b in (('self_attention', 'oz'), ('attention', 'capraz'), ('ffn', 'ileri')):
                    kok = f'{t}/layer_{i}/{blok}'
                    if kok + '/layer_norm/beta' not in V: continue
                    norm(kok + '/layer_norm', f'{k}{i}.{b}.norm')
                    for j in range(3):
                        if f'{kok}/linear_{j}/weight' in V: matris(f'{kok}/linear_{j}', f'{k}{i}.{b}.{j}'); assert f'{kok}/linear_{j}/bias' not in V
        matris('decoder/projection', 'd.cikis'); yaz('d.cikis.sapma', V['decoder/projection/bias'].astype(np.float32))
    for ad in ('src.spm.model', 'tgt.spm.model'): shutil.copyfile(os.path.join(GIR, ad), os.path.join(CIK, ad))
    open(os.path.join(CIK, 'NOTICE.txt'), 'w', encoding='utf-8', newline='\n').write(BILDIRIM)
    dosya = {ad: {'bayt': os.path.getsize(y := os.path.join(CIK, ad)), 'sha256': sha(y)} for ad in ('agirlik.bin', 'src.spm.model', 'tgt.spm.model')}
    json.dump({'kaynak': KAYNAK, 'yapi': yapi, 'dosya': dosya, 'harita': harita}, open(os.path.join(CIK, 'model.json'), 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
    for ad in (*dosya, 'model.json', 'NOTICE.txt'): print(f'{ad:15} {os.path.getsize(os.path.join(CIK, ad)):>11,} bayt  {sha(os.path.join(CIK, ad))}')
    print(yapi)

if __name__ == '__main__': main()
