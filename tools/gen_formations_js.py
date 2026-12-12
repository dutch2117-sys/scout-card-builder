import json, re
raw=json.load(open('formations_raw.json'))
seen={}
for f in raw: seen[f['name']]=seen.get(f['name'],0)+1
cnt={}
out=[]
for f in raw:
    nm=f['name']; n=seen[nm]
    cnt[nm]=cnt.get(nm,0)+1
    letter='ABCDEFGH'[cnt[nm]-1]
    slug=re.sub(r'[^a-z0-9]+','-',nm.lower()).strip('-')
    fid=slug if n==1 else f"{slug}-{letter.lower()}"
    label=nm if n==1 else f"{nm} {letter}"
    ol=[0.0]; olx=[]; el=[]
    for it in f['items']:
        if it['k']=='OL': ol.append(float(round(it['u'])))
        elif it['k']=='OLX': olx.append(float(round(it['u'])))
        elif it['k']=='E':
            v=1 if it['v']>=0.45 else 0
            el.append([round(it['u'],1),v])
    ol.sort(); olx.sort(); el.sort(key=lambda e:(e[0],e[1]))
    out.append(dict(id=fid,name=nm,label=label,variant=(letter if n>1 else ''),group=f['group'],str=f['str'],page=f['page'],ol=[int(x) for x in ol],olx=[int(x) for x in olx],el=el))
js="/* AUTO-GENERATED from 'Scouting Formation Names.pdf' (vector coordinates). u = diagram units (1 = one OL spacing), page-space: negative = page-left.\n   el = [u, v] with v=0 on the line, v=1 off the ball.  Edit freely - or use Settings > Formations in the app. */\n(function(SB){\nSB.FORMATION_GROUPS = "+json.dumps(sorted(set(f['group'] for f in out),key=lambda g:[f['group'] for f in out].index(g)))+";\nSB.FORMATIONS = "+json.dumps(out,separators=(',',':'))+";\n})(window.SB=window.SB||{});\n"
open('js/data/formations.js','w').write(js)
print(len(out),'formations;', [f['id'] for f in out])
