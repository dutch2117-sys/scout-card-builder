import pdfplumber, json, collections
PDF='docs/reference/Scouting_Formation_Names.pdf'
names = [
 [("Doubles","2x2"),("Duo","2x2"),("Ace","2x2"),("Duff","2x2"),("Ace Invert","2x2"),("Tight Doubles","2x2"),("Duo Wing","2x2"),("EO Doubles","2x2*"),("Heavy","1x1"),("Heavy Split","1x1"),("Heavy Flex","1x1"),("TO Heavy Split","1x1")],
 [("Pro","2x1"),("Split","2x1"),("Twins","2x1"),("Puff","2x1"),("Double Tight","2x1"),("EO Split","2x1*"),("EO Pro","2x1*"),("TO Pro","2x1"),("EO Heavy","2x0*"),("EO Heavy Split","2x0*"),("Tank","1x0"),("Buffalo","1x0")],
 [("Trips","3x1"),("Trips Bunch","3x1"),("Trio","3x1"),("Trey","3x1"),("Ace Twins","3x1"),("Tuff","3x1"),("Tight Trips","3x1"),("EO Trips","3x1*"),("EO Trio","3x1*"),("EO Trey","3x1*"),("EO Twins","3x0*"),("Tip","3x0*")],
 [("Empty","3x2"),("Empty","3x2"),("Empty","3x2"),("Empty","3x2"),("Trips Bunch Empty","3x2"),("Quads","4x1"),("Quads","4x1"),("Quads","4x1"),("Quads","4x1"),("EO Quads","4x1*"),("Tilt","4x0*"),("Police","5x0*")],
]
groups=["Balanced (2x2 - 1x1)","Unbalanced (2x1 - 2x0 - 1x0)","Unbalanced (3x1 - 3x0)","Unbalanced (3x2 - 4x1 - 4x0 - 5x0)"]
colx=[0,306,612]; rowy=[90,203,314,425,537,648,759]
U=16.57
out=[]
p=pdfplumber.open(PDF)
for pi,pg in enumerate(p.pages):
    objs=[o for o in pg.curves+pg.rects if (o['x1']-o['x0'])<20 and o['stroke'] and not o['fill']]
    for idx in range(12):
        r,c=divmod(idx,2)
        x0,x1,y0,y1=colx[c],colx[c+1],rowy[r],rowy[r+1]
        cell=[o for o in objs if x0<=(o['x0']+o['x1'])/2<x1 and y0<=(o['top']+o['bottom'])/2<y1]
        # center square: rect with width ~14.2
        sq=[o for o in cell if abs((o['x1']-o['x0'])-14.2)<0.5]
        assert len(sq)==1,(pi,idx,len(sq))
        cx=(sq[0]['x0']+sq[0]['x1'])/2; cy=(sq[0]['top']+sq[0]['bottom'])/2
        items=[]
        for o in cell:
            if o is sq[0]: continue
            ox=(o['x0']+o['x1'])/2; oy=(o['top']+o['bottom'])/2
            sc=o['stroking_color']
            sc=tuple(round(v,2) for v in sc) if isinstance(sc,(tuple,list)) else sc
            if sc==(0.26,0.26,0.26): k='OL'
            elif sc==(0.0,0.0,0.0): k='E'
            elif sc==(0.6,0.6,0.6): k='OLX'
            else: k='?'+str(sc)
            items.append(dict(k=k,u=round((ox-cx)/U,2),v=round((cy-oy)/U,2)))
        items.sort(key=lambda d:(d['k'],d['u']))
        nm,st=names[pi][idx]
        out.append(dict(page=pi+1,cell=idx,name=nm,str=st,group=groups[pi],items=items))
json.dump(out,open('formations_raw.json','w'),indent=1)
for f in out:
    ol=[i for i in f['items'] if i['k'].startswith('OL')]
    el=[i for i in f['items'] if i['k']=='E']
    print(f"{f['page']}.{f['cell']:>2} {f['name']:<18}{f['str']:<5} OL={len(ol)+1} u:{[i['u'] for i in ol]}  E={[(i['u'],i['v']) for i in el]}")
