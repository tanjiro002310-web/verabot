"""Run the official replay, then a separate historical scoring pass."""
import json
import subprocess
import time
import urllib.error
import os
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path.cwd()))
import judge_simulator as judge
from report import message_row, save, FIELDS

class DiagnosticJudge(judge.JudgeSimulator):
    def __init__(self,provider):
        super().__init__(provider)
        self.rows=[]

    def _score_and_display(self,action,verbose=True):
        super()._score_and_display(action,verbose)
        self.rows.append(message_row(action,self.dataset,self.all_scores[-1]))
        save(self.rows,'../bot')


judge.BOT_URL = "http://127.0.0.1:18743"
judge.LLM_PROVIDER = "groq"
judge.LLM_API_KEY = os.environ["GROQ_API_KEY"]
judge.LLM_MODEL = os.getenv("GROQ_JUDGE_MODEL") or os.getenv("GROQ_MODEL") or "openai/gpt-oss-120b"

def reset():
    request = urllib.request.Request(judge.BOT_URL + "/v1/teardown", data=b"{}", headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(request, timeout=5) as res:
        assert res.status == 200

class FixtureClient(judge.BotClient):
    def tick(self, triggers):
        return self._request("POST", "/v1/tick", 15, {
            "now": "2026-04-26T10:00:00Z", "available_triggers": triggers
        })

status_path = Path('../bot/judge-status.json')
events = []
def status(stage):
    status_path.write_text(json.dumps(dict(stage=stage, model=judge.LLM_MODEL, events=events),indent=2))

class CheckedProvider:
    def __init__(self):
        self.model = judge.LLM_MODEL
        self.next_request = 0.0

    def name(self):
        return 'Groq (' + self.model + ')'

    def complete(self, prompt, system=None):
        for attempt in range(4):
            time.sleep(max(0, self.next_request-time.monotonic()))
            self.next_request = time.monotonic()+12
            raw = subprocess.check_output(['node','../bot/tests/judge-transport.mjs'],
                input=json.dumps(dict(model=judge.LLM_MODEL,prompt=prompt,system=system)),text=True,timeout=35)
            result = json.loads(raw)
            if result.get('content'):
                return result['content']
            error = result.get('error','empty_response')
            events.append('Node: '+error)
            status('Groq request failed')
            if attempt==3 or not error.startswith(('HTTP_429','HTTP_5')):
                raise RuntimeError(error)
            delay = max(15 * (attempt+1), result.get('retry',0)+1)
            if delay>180:
                status('Quota reset exceeds 3 minutes. Retry after '+str(delay)+' seconds')
                raise SystemExit('Groq quota unavailable')
            status('Waiting '+str(delay)+' seconds before retry')
            time.sleep(delay)

provider = CheckedProvider()
status('Checking Groq')
try:
    probe = json.loads(provider.complete('Return a JSON object with ready set to true.', 'Respond in JSON only.'))
    if not isinstance(probe,dict) or not probe:
        raise ValueError('Invalid JSON response')
except Exception as exc:
    status('Groq check failed: '+type(exc).__name__)
    raise SystemExit('Groq unavailable. See bot/judge-status.json')
status('Running replay and scoring')
try:
    if not judge.JudgeSimulator(provider).run("all"):
        raise SystemExit("Replay failed")
    reset()
    print("Historical scoring with customer seeds and fixed date 2026-04-26")
    sim = DiagnosticJudge(provider)
    save([], "../bot")
    sim.client = FixtureClient(judge.BOT_URL)
    if not sim.dataset.load():
        raise SystemExit("Seed loading failed")
    for cid, customer in sim.dataset.customers.items():
        result, error, _ = sim.client.push_context("customer", cid, 1, customer)
        if error or not result.get("accepted"):
            raise SystemExit("Customer load failed")
    if not sim.run("full_evaluation") or not sim.all_scores:
        raise SystemExit("No evaluation results")
    report = save(sim.rows,'../bot',complete=True)
    dimensions = list(FIELDS)
    print('Weakest trigger groups:', [(g['name'],g['mean'],g['n']) for g in report['by_trigger'][:3]])
    print('Message diagnostics saved to bot/judge-details.md')
    valid = [row for row in sim.all_scores if not row.specificity_reason.startswith('Fallback:')]
    scores = {key: round(sum(getattr(row,key) for row in valid)/len(valid),2)
              for key in dimensions if valid}
    summary = {'composers':report['composers'],'judge_model':judge.LLM_MODEL,'bot_model':os.getenv('GROQ_MODEL'),'historical_fixture_date':'2026-04-26','actions':len(sim.all_scores),'groq_scores':len(valid),'fallback_count':len(sim.all_scores)-len(valid),'averages':scores}
    Path('../bot/judge-summary.json').write_text(json.dumps(summary,indent=2))
    status('Finished: '+str(len(valid))+' live scores, '+str(len(sim.all_scores)-len(valid))+' fallback')
    if not valid:
        raise SystemExit('No live ratings. See bot/judge-status.json')
    print('Saved aggregate results to bot/judge-summary.json')
finally:
    reset()
