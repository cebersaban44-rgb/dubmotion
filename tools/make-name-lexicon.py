# İngilizce adların Türkçe okunuş sözlüğü: CMU Pronouncing Dictionary (BSD tarzı lisans, 135 bin kelime) →
# ARPAbet sesbirimleri Türkçe harflere. Türk dublajında İngilizce adlar aslına yakın okunur ("Ceyms", "Cennifer").
# Vurgusuz ə (AH0) kelime sonunda yazılışın son ünlüsüyle (Emma → ema), içte "ı" (Shannon → şenın).
# Kullanım: python tools/make-name-lexicon.py cmudict.dict models/lexicon/en-tr-okunus.json
import json, re, sys
SRC, OUT = sys.argv[1:3]
V = {'AA': 'a', 'AE': 'e', 'AH': 'a', 'AO': 'o', 'AW': 'av', 'AY': 'ay', 'EH': 'e', 'ER': 'ır', 'EY': 'ey', 'IH': 'i', 'IY': 'i',
     'OW': 'o', 'OY': 'oy', 'UH': 'u', 'UW': 'u'}
C = {'B': 'b', 'CH': 'ç', 'D': 'd', 'DH': 'd', 'F': 'f', 'G': 'g', 'HH': 'h', 'JH': 'c', 'K': 'k', 'L': 'l', 'M': 'm', 'N': 'n',
     'NG': 'ng', 'P': 'p', 'R': 'r', 'S': 's', 'SH': 'ş', 'T': 't', 'TH': 't', 'V': 'v', 'W': 'v', 'Y': 'y', 'Z': 'z', 'ZH': 'j'}
# Türkiye'de yazılışa yakın söylenen markalar ve yaygın adlar
OVERRIDE = {'samsung': 'samsung', 'google': 'gugıl', 'apple': 'epıl', 'iphone': 'ayfon', 'youtube': 'yutub', 'netflix': 'netfliks',
            'facebook': 'feysbuk', 'instagram': 'instagram', 'twitter': 'tivitır', 'tiktok': 'tiktok', 'microsoft': 'maykrosoft',
            'nvidia': 'envidya', 'intel': 'intel', 'amazon': 'amazon', 'tesla': 'tesla', 'nasa': 'nasa', 'fifa': 'fifa', 'nato': 'nato',
            'paris': 'paris', 'london': 'londra', 'florida': 'florida', 'california': 'kaliforniya', 'america': 'amerika',
            'europe': 'avrupa', 'arsenal': 'arsenal', 'chelsea': 'çelsi', 'liverpool': 'liverpul', 'barcelona': 'barselona',
            'madrid': 'madrid', 'mars': 'mars', 'oppo': 'oppo', 'pixel': 'piksıl', 'whatsapp': 'vatsap', 'chatgpt': 'çet ci pi ti',
            'openai': 'open ey ay', 'ai': 'ey ay', 'viking': 'viking', 'vikings': 'vikingler'}
lex = {}
for line in open(SRC, encoding='utf-8'):
    parts = line.split('#')[0].split()
    if len(parts) < 2:
        continue
    w = parts[0]
    if '(' in w or not re.fullmatch(r"[a-z][a-z'\-]*", w):
        continue  # ikinci okunuşlar ve sayılar/işaretler atlanır
    ph = parts[1:]
    out = []
    vowels_written = re.findall(r'[aeiouy]+', w)
    for k, p in enumerate(ph):
        base = re.sub(r'\d', '', p)
        stress = p[-1] if p[-1].isdigit() else None
        if base in V:
            t = V[base]
            if base == 'AH' and stress == '0':
                last = k == len(ph) - 1 or all(re.sub(r'\d', '', q) not in V for q in ph[k + 1:])
                t = (vowels_written[-1][-1].replace('y', 'i') if last and vowels_written and w[-1] in 'aeiouy' else 'ı')
            if base == 'ER' and stress == '0':
                t = 'ır'
            out.append(t)
        elif base in C:
            out.append(C[base])
    lex[w] = ''.join(out)
lex.update(OVERRIDE)
json.dump(lex, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for w in ['manchester', 'jeremy', 'shannon', 'kennedy', 'emma', 'julie', 'white', 'mike', 'kate', 'jordan', 'hardy', 'phil', 'max', 'mendy', 'city', 'viking', 'nora', 'zoe', 'james', 'jennifer', 'washington', 'george', 'michael']:
    print(w, '→', lex.get(w))
print(len(lex), 'kelime')
