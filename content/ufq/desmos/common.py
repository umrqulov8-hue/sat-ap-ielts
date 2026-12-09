import json,glob,re,os
ROOT=os.path.dirname(os.path.abspath(__file__))
PAY=os.path.join(ROOT,'..','payload')
def norm(s):
    s=re.sub(r'<[^>]+>',' ',str(s or '')); s=s.replace('&nbsp;',' ').replace('&amp;','&').replace('&lt;','<').replace('&gt;','>')
    return re.sub(r'\s+',' ',s).strip().lower()
def load():
    Q=[]
    for f in sorted(glob.glob(os.path.join(PAY,'*.json'))):
        for r in json.load(open(f)):
            Q.append(dict(slug=r[0],diff=r[1],text=r[2],opts=r[3],ci=r[4],ans=(r[3][r[4]] if r[3] else r[5]),img=r[6]))
    for i,q in enumerate(Q): q['i']=i
    return Q
def one(a):
    a=str(a).strip()
    a=re.sub(r'(?<=\d),(?=\d{3}(?!\d))','',a); a=re.sub(r'\\\$|\$|\\%|%|\\,|\s','',a)
    a=re.sub(r'\\[dt]frac','\\\\frac',a)
    m=re.fullmatch(r'(-?)\\frac\{(-?\d+(?:\.\d+)?)\}\{(\d+(?:\.\d+)?)\}',a)
    if m: return (-1 if m.group(1) else 1)*float(m.group(2))/float(m.group(3))
    m=re.fullmatch(r'-?\d+(\.\d+)?',a)
    if m: return float(a)
    m=re.fullmatch(r'(-?\d+(?:\.\d+)?)/(\d+(?:\.\d+)?)',a)
    if m: return float(m.group(1))/float(m.group(2))
    return None
def values(ans):
    parts=re.split(r'\s+or\s+',str(ans).strip())
    out=[one(p) for p in parts]
    return out if out and all(v is not None for v in out) else None
def clean(t):
    t=re.sub(r'</?(p|br)[^>]*>',' ',t); t=re.sub(r'<table.*?</table>',lambda m:'[TABLE '+re.sub(r'\s+',' ',re.sub(r'</t[hd]>',' | ',re.sub(r'</tr>',' ; ',m.group(0))))+']',t,flags=re.S)
    t=re.sub(r'<[^>]+>','',t); return re.sub(r'\s+',' ',t).strip()
