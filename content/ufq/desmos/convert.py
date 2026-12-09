# txt/*.txt: "#<index>" starts a way; each line is one Desmos expression, the LAST line must evaluate to the answer;
# "@ xmin xmax ymin ymax" sets the view. Writes src/*.json for the verifier.
import glob,json,os,re
from common import ROOT
for f in sorted(glob.glob(os.path.join(ROOT,'txt','*.txt'))):
    out=[];cur=None
    for ln in open(f,encoding='utf8').read().split('\n'):
        ln=ln.strip()
        if not ln: continue
        m=re.match(r'#(\d+)$',ln)
        if m:
            cur={'i':int(m.group(1)),'l':[]}; out.append(cur); continue
        if ln.startswith('@'):
            cur['b']=[float(x) for x in ln[1:].split()]; continue
        cur['l'].append(ln)
    for e in out: e['v']=e['l'][-1]
    json.dump(out,open(os.path.join(ROOT,'src',os.path.basename(f)[:-4]+'.json'),'w'))
print('ok')
