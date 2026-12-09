import json
from common import *
Q=load()
json.dump({q['i']:values(q['ans']) for q in Q if values(q['ans'])},open(os.path.join(ROOT,'answers.json'),'w'))
