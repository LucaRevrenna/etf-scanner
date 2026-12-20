import unittest,json
from scan_runner import rotating_probe,finish_rotation,research_error_counts,cursor_key

def rows(n):return [{'symbol':f'ETF{i}.DE','isin':f'IE{i:010d}','research_only':True} for i in range(n)]
class TestRotation(unittest.TestCase):
    def test_next_batch_and_complete_cycle(self):
        source=rows(8);first,s=rotating_probe(source,None,3)
        state=finish_rotation(first,s,[{'symbol':r['symbol'],'status':'repaired'} for r in first])
        self.assertEqual(state['attempted_in_cycle'],3);self.assertEqual(state['remaining_after_batch'],5);self.assertNotIn('ETF',json.dumps(state))
        second,s=rotating_probe(list(reversed(source)),state,3)
        self.assertFalse(set(r['symbol'] for r in first)&set(r['symbol'] for r in second))
        state=finish_rotation(second,s,[{'symbol':r['symbol'],'status':'error'} for r in second]);self.assertEqual(state['attempted_in_cycle'],6)
        third,s=rotating_probe(source,state,3);state=finish_rotation(third,s,[{'symbol':r['symbol'],'status':'ok'} for r in third]);self.assertTrue(state['complete']);self.assertEqual(state['attempted_in_cycle'],8)
        again,s=rotating_probe(source,state,3);self.assertEqual(s['cycle'],2);self.assertEqual(again,first)
    def test_pending_never_skipped(self):
        source=rows(9);selected,s=rotating_probe(source,None,4)
        statuses=['error','pending','error','repaired'];state=finish_rotation(selected,s,[{'symbol':r['symbol'],'status':k} for r,k in zip(selected,statuses)])
        self.assertEqual(state['attempted_in_cycle'],1);self.assertEqual(state['last_batch_advanced'],1)
        retry,_=rotating_probe(source,state,4);self.assertEqual(retry[0],selected[1])
    def test_adaptive_limit_on_high_error_count(self):
        source=rows(120);selected,s=rotating_probe(source,None,60);state=finish_rotation(selected,s,[{'symbol':r['symbol'],'status':'error'} for r in selected]);selected,s=rotating_probe(source,state,60);self.assertEqual(len(selected),20)
    def test_new_listing_does_not_reset(self):
        source=rows(8);selected,s=rotating_probe(source,None,3);state=finish_rotation(selected,s,[{'symbol':r['symbol'],'status':'error'} for r in selected]);nxt,_=rotating_probe(rows(9),state,3);self.assertTrue(all(cursor_key(r)>state['cursor'] for r in nxt))
    def test_reasons_aggregated_without_identifiers(self):
        result=research_error_counts([{'symbol':'A.DE','status':'error','reason':'ISIN Xetra non confermato dal provider'},{'symbol':'B.DE','status':'error','reason':'Tipologia non confermata ETF: NONE'}],{'A.DE','B.DE'});self.assertEqual(result,{'isin':1,'instrument_type':1})
