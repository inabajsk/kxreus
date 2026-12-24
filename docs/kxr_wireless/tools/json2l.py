import json,sys,re
# json2l.py robot json "4x3,8x3,20" out.l
r,jf,spec,out=sys.argv[1:5]
d=json.load(open(jf)); M={int(m['number']):m for m in d['motions']}
names=[j['name'] if isinstance(j,dict) else j for j in d['joints']]
seq=[]
for x in spec.split(','):
    n,_,k=x.partition('x'); seq+= [int(n)]*int(k or 1)
with open(out,'w') as f:
    f.write('(setq *jnames* (list %s))\n' % ' '.join('"%s"'%n for n in names))
    f.write('(setq *segs* (list\n')
    for n in seq:
        lab=re.sub(r'^X\w+?_\d+_','',M[n]['name'])
        f.write(' (list "call motion %d : %s" (list\n' % (n,lab))
        for fr in M[n]['frames']:
            f.write('  #f(%s)\n' % ' '.join('%.2f'%v for v in fr))
        f.write(' ))\n')
    f.write('))\n')
