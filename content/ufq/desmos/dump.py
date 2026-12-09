import sys,re,glob,json
from common import *
Q=load()
start,count=int(sys.argv[1]),int(sys.argv[2])
done=set()
for f in glob.glob(os.path.join(ROOT,'src','*.json')):
    for e in json.load(open(f)): done.add(e['i'])
skip=set(json.load(open(os.path.join(ROOT,'skip.json')))) if os.path.exists(os.path.join(ROOT,'skip.json')) else set()
n=0
for q in Q[start:]:
    if q['i'] in done or q['i'] in skip or q['img']: continue
    v=values(q['ans'])
    if v is None: continue
    if re.search(r'\bshown\b|the graph|figure|diagram|scatterplot|dot plot|histogram|bar graph|picture',q['text'],re.I) and not re.search(r'<table',q['text']): continue
    t=clean(q['text'])
    if len(t)>int(os.environ.get('MAXLEN','700')): continue
    o=' '.join('%s) %s'%('ABCD'[k],x) for k,x in enumerate(q['opts'])) if q['opts'] else ''
    print('#%d %s | %s | %s => %s'%(q['i'],q['slug'][:4],t,o,q['ans']))
    n+=1
    if n>=count: print('LAST',q['i']); break
