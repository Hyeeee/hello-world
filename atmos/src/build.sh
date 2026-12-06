python3 - <<'P'
s=open('src.html').read()
s=s.replace('/*CITIES*/',open('cities.json').read()).replace('/*LAND*/',open('land.js').read()).replace('/*GARDEN*/',open('garden.js').read())
open('index.html','w').write(s)
P
