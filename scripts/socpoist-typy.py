import json,sys
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src=[os.path.join(ROOT,'e2e/schemy/socpoist/openapi/odvadzatel-poistneho.json'),os.path.join(ROOT,'e2e/schemy/socpoist/openapi/register-szco.json')]
schemas={}
for f in src:
    d=json.load(open(f))
    for k,v in d['components']['schemas'].items():
        schemas.setdefault(k,v)
def ts(v):
    if '$ref' in v: return v['$ref'].split('/')[-1]
    if 'oneOf' in v: return ' | '.join(ts(x) for x in v['oneOf'])
    if 'allOf' in v: return ' & '.join(ts(x) for x in v['allOf'])
    t=v.get('type')
    if t=='array': 
        inner=ts(v.get('items',{}))
        return f'({inner})[]' if '|' in inner or '&' in inner else inner+'[]'
    if v.get('enum'): return ' | '.join(json.dumps(e,ensure_ascii=False) for e in v['enum'])
    if t in ('integer','number'): return 'number'
    if t=='boolean': return 'boolean'
    if t=='string': return 'string'
    if t=='object':
        if 'properties' in v: return obj(v)
        return 'Record<string, unknown>'
    return 'unknown'
def obj(v):
    req=set(v.get('required',[]))
    lines=[]
    for k,p in v.get('properties',{}).items():
        c=p.get('description')
        if c: lines.append(f'  /** {c} */')
        lines.append(f'  {k}{"" if k in req else "?"}: {ts(p)}{"" if k in req else " | null"};')
    return '{\n'+'\n'.join(lines)+'\n}'
out=['/*','  Typy B2B API Sociálnej poisťovne — vygenerované z OpenAPI (components.schemas)','  skupín „Odvádzateľ poistného“ a „Register SZČO“ (esluzby.socpoist.sk/portal/v3/api-docs, stiahnuté 2026-12-08).','  Neupravovať ručne; generátor: python3 -I scripts/socpoist-typy.py src/lib/faktero/socpoist/typy.ts. Polia sú','  voliteľné a môžu byť null — API ich v praxi vynecháva.','*/','/* eslint-disable */','']
for k,v in schemas.items():
    if 'allOf' in v:
        parts=[ts(x) if '$ref' in x else obj(x) for x in v['allOf']]
        out.append(f'export type {k} = '+' & '.join(parts)+';\n')
    elif 'properties' in v or v.get('type')=='object':
        out.append(f'export type {k} = '+obj(v)+';\n')
    else:
        out.append(f'export type {k} = {ts(v)};\n')
open(sys.argv[1],'w').write('\n'.join(out))
