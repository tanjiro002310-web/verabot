import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from types import SimpleNamespace
from report import message_row, save, FIELDS

class ReportTests(unittest.TestCase):
    def row(self,kind,points,composer='groq',live=True):
        action=dict(merchant_id='m',trigger_id='t',send_as='vera',body='Sample message',
                    _evaluation=dict(composer=composer, failures=[] if composer=='groq' else ['timeout']))
        data=SimpleNamespace(triggers={'t':{'kind':kind}},merchants={'m':{'category_slug':'gyms'}})
        score=SimpleNamespace(**{k:points for k in FIELDS},**{key:'Review this' for key in FIELDS.values()},
                              total=points*5,penalties=0,penalty_reasons=[],hint='Use evidence')
        if not live:
            score.specificity_reason='Fallback: test'
        return message_row(action,data,score)

    def test_rankings(self):
        with TemporaryDirectory() as d:
            rows=[self.row('a',9),self.row('b',4,'deterministic'),self.row('a',7),self.row('b',0,live=False)]
            report=save(rows,d,True)
            self.assertEqual([(g['name'],g['mean'],g['n']) for g in report['by_trigger']],[('b',20,1),('a',40,2)])
            self.assertEqual(report['composers'],{'groq':3,'deterministic':1})
            self.assertEqual(report['judges'],{'groq':3,'fallback':1})
            self.assertEqual(report['failed_attempts'],{'timeout':1})
            self.assertIn('Use evidence',Path(d,'judge-details.md').read_text())
    def test_no_ratings(self):
        with TemporaryDirectory() as d:
            report=save([self.row('a',5,live=False)],d)
            self.assertEqual(report['by_trigger'],[])
            self.assertIsNone(report['messages'][0]['total'])
            self.assertFalse(report['complete'])

if __name__=='__main__':
    unittest.main()
