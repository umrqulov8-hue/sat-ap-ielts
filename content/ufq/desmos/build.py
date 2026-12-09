# src/*.json + results.json -> public/dc/desmos/<domain>.json  (only ways that Desmos confirmed)
import json,glob,os,collections
from common import *
Q=load(); R=json.load(open(os.path.join(ROOT,'results.json')))
ents={}
for f in sorted(glob.glob(os.path.join(ROOT,'src','*.json'))):
    for e in json.load(open(f)): ents[e['i']]=e
cnt=collections.Counter((q['slug'],norm(q['text'])) for q in Q)
out=collections.defaultdict(dict); n=0
for i,e in sorted(ents.items()):
    r=R.get(str(i))
    if not r or not r['ok']: continue
    q=Q[i]; k=norm(q['text'])
    if cnt[(q['slug'],k)]>1: k=k+'#'+norm(q['ans'])
    d={'l':e['l']}
    if e.get('b'): d['b']=e['b']
    out[q['slug']][k]=d; n+=1
dest=os.path.join(ROOT,'..','..','..','public','dc','desmos')
for s,m in out.items(): json.dump(m,open(os.path.join(dest,s+'.json'),'w'),ensure_ascii=False,separators=(',',':'))
print('built',n,{s:len(m) for s,m in out.items()})
