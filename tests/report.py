"""Local synthetic-seed diagnostics. Never read credentials or store raw contexts."""
from collections import Counter, defaultdict
from statistics import mean
from pathlib import Path
import json

FIELDS = dict(specificity='specificity_reason', category_fit='category_fit_reason',
              merchant_fit='merchant_fit_reason', decision_quality='decision_quality_reason',
              engagement_compulsion='engagement_reason')

def message_row(action, dataset, score):
    trigger = dataset.triggers[action['trigger_id']]
    merchant = dataset.merchants[action['merchant_id']]
    trace = action.get('_evaluation', {})
    live = not score.specificity_reason.startswith('Fallback:')
    scores = {k:getattr(score,k) for k in FIELDS} if live else {}
    return dict(kind=trigger.get('kind'), category=merchant.get('category_slug'),
                audience=action['send_as'], message=action['body'],
                composer=trace.get('composer','unknown'), attempts_failed=trace.get('failures',[]),
                judge='groq' if live else 'fallback', scores=scores,
                total=score.total if live else None, penalties=score.penalties,
                penalty_reasons=score.penalty_reasons, hint=score.hint,
                reasons={k:getattr(score,v) for k,v in FIELDS.items()},
                lowest=[k for k,v in scores.items() if v==min(scores.values())])

def groups(rows, key):
    buckets=defaultdict(list)
    for r in rows:
        if r['judge']=='groq':
            buckets[r[key]].append(r)
    result=[]
    for label,items in buckets.items():
        values={k:round(mean(r['scores'][k] for r in items),2) for k in FIELDS}
        result.append(dict(name=label,n=len(items),mean=round(mean(r['total'] for r in items),2),
                           weakest=min(values,key=values.get),dimensions=values))
    return sorted(result,key=lambda g:(g['mean'],str(g['name'])))

def save(rows,folder,complete=False):
    report=dict(complete=complete, composers=dict(Counter(r['composer'] for r in rows)),
                judges=dict(Counter(r['judge'] for r in rows)),
                failed_attempts=dict(Counter(e for r in rows for e in r['attempts_failed'])),
                by_trigger=groups(rows,'kind'),by_category=groups(rows,'category'),
                by_composer=groups(rows,'composer'),messages=rows)
    lines=['# Vera evaluation · synthetic challenge examples','',
           ('Complete' if complete else 'In progress')+' · '+str(len(rows))+' messages',
           '',f"Composer counts — {report['composers']}",f"\nJudge counts — {report['judges']}",
           '\nOnly live judge ratings contribute to averages. A single example is weak evidence.']
    for title,key in [('Trigger kinds','by_trigger'),('Merchant categories','by_category'),('Composers','by_composer')]:
        lines.extend(['','## '+title,'','| Group | Messages | Mean / 50 | Weakest dimension |','|---|---:|---:|---|'])
        for g in report[key]:
            lines.append(f"| {g['name']} | {g['n']} | {g['mean']} | {g['weakest']} |")
    lines.extend(['','## Messages, lowest score first'])
    for r in sorted(rows,key=lambda x:x['total'] if x['total'] is not None else 51):
        rating=str(r['total'])+'/50' if r['total'] is not None else 'Unscored'
        lines.extend(['',f"### {r['kind']} · {r['category']} · {rating}",'',
                      f"Composer {r['composer']} · Judge {r['judge']}",'',
                      '> '+r['message'].replace('\n','\n> '),''])
        if r['attempts_failed']:
            lines.append('Generation issues — '+', '.join(r['attempts_failed'])+'\n')
        for k in sorted(r['scores'],key=r['scores'].get):
            lines.append(f"- **{k.replace('_',' ')} {r['scores'][k]}/10** — {r['reasons'][k]}")
        for reason in r['penalty_reasons']:
            lines.append('- Penalty — '+str(reason))
        lines.extend(['','Judge suggestion — '+(r['hint'] or 'No suggestion provided.')])
    for ext,content in [('json',json.dumps(report,indent=2,ensure_ascii=False)),('md','\n'.join(lines))]:
        path=Path(folder)/('judge-details.'+ext)
        tmp=path.with_suffix('.'+ext+'.tmp')
        tmp.write_text(content,encoding='utf-8')
        tmp.replace(path)
    return report
