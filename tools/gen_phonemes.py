import numpy as np, soundfile as sf, re, json, subprocess, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kokoro_dur import synth, V
OUT=os.environ.get('OUT', 'ph_wav'); os.makedirs(OUT,exist_ok=True)  # then encode to audio/phonemes/*.mp3 (continuants slowed with atempo=0.6)
SR=24000; HOP=600
STOPS=set('p b t d k ɡ'.split())|{'tʃ','dʒ','kw','ks','ɡz','ŋk','h'}
# id, label, carrier ([target]), kind
CL=[
('s','/s/','[sː]ˈʌn'),('t','/t/','[t]ˈɛdi'),('p','/p/','[p]ˈan'),('n','/n/','[nː]ˈɛt'),('m','/m/','[mː]ˈan'),
('d','/d/','[d]ˈɒɡ'),('g','/g/','[ɡ]ˈeɪt'),('k','/k/','[k]ˈat'),('r','/r/','[ɹː]ˈabɪt'),('h','/h/','[h]ˈat'),
('b','/b/','[b]ˈəʊn'),('f','/f/','[fː]ˈɪʃ'),('l','/l/','[lː]ˈaɪən'),('j','/j/','[dʒ]ˈʌɡ'),('v','/v/','[vː]ˈan'),
('w','/w/','[w]ˈɛb'),('y','/y/','[j]ˈəʊjəʊ'),('z','/z/','[zː]ˈɪp'),('ch','/ch/','[tʃ]ˈɪk'),('sh','/sh/','[ʃː]ˈɪp'),
('th','/th/','[θː]ˈʌm'),('dh','/th/','[ðː]ˈɪs'),('ng','/ng/','ɹˈɪ[ŋː]'),('zh','/zh/','tɹˈɛ[ʒː]ə'),
('ks','/ks/','fˈɒ[ks]'),('gz','/gz/','ɛ[ɡz]ˈam'),('kw','/kw/','[kw]ˈiːn'),('ngk','/ngk/','ˈɪ[ŋk]'),
('ul','/ul/','bˈɒt[əl]'),('chu','/chu/','pˈɪk[tʃə]'),
('a','/a/','[ˈa]pəl'),('e','/e/','[ˈɛ]ɡ'),('i','/i/','[ˈɪ]nsɛkt'),('o','/o/','[ˈɒ]ktəpʊs'),('u','/u/','[ˈʌ]mbɹɛlə'),
('ai','/ai/','[ˈeɪ]m'),('ee','/ee/','[ˈiː]l'),('igh','/igh/','n[ˈaɪ]t'),('oa','/oa/','ɡ[ˈəʊ]t'),
('oo_s','/oo/','k[ˈʊ]k'),('oo_l','/oo/','sp[ˈuː]n'),('ar','/ar/','[ˈɑː]m'),('or','/or/','f[ˈɔː]k'),('ur','/ur/','b[ˈɜː]d'),
('ow','/ow/','[ˈaʊ]l'),('oi','/oi/','[ˈɔɪ]l'),('eer','/eer/','d[ˈɪə]'),('air','/air/','h[ˈeə]'),
('yoo','/yoo/','[jˈuː]nɪfɔːm'),('yoor','/yoor/','p[jˈʊə]'),('oor','/oor/','t[ˈʊə]'),
]
def cut(carrier, speed, tail_ms):
    a=carrier.index('['); b=carrier.index(']')
    ph=carrier.replace('[','').replace(']','')
    pre=len([c for c in carrier[:a] if c in V]); n=len([c for c in carrier[a+1:b] if c in V])
    aud,dur,toks=synth(ph,speed=speed)
    st=np.concatenate([[0],np.cumsum(dur)])  # token index 0 = pad
    s=int(st[1+pre])*HOP; e=int(st[1+pre+n])*HOP
    e=min(len(aud), e+int(tail_ms*SR/1000))
    seg=aud[s:e].copy()
    f=int(0.008*SR); seg[:f]*=np.linspace(0,1,f)
    fo=int((0.04 if tail_ms else 0.012)*SR); seg[-fo:]*=np.linspace(1,0,fo)
    return seg, ph
if __name__=='__main__':
    speed=float(os.environ.get('SPEED','0.85'))
    meta={}
    for cid,label,car in CL:
        kind_stop = car[car.index('[')+1:car.index(']')].replace('ˈ','') in STOPS
        seg,ph=cut(car,speed,70 if kind_stop else 0)
        seg=np.concatenate([np.zeros(int(0.03*SR)),seg,np.zeros(int(0.03*SR))])
        sf.write(f'{OUT}/{cid}.wav',seg,SR)
        meta[cid]={'label':label,'carrier':ph,'ms':round(len(seg)/SR*1000)}
    json.dump(meta,open(f'{OUT}/meta.json','w'),ensure_ascii=False,indent=0)
    print('done',len(meta))
