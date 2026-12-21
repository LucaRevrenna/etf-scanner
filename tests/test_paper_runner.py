"""Cross-runtime scheduled paper simulation; pure synthetic fixtures, no provider."""
import math, shutil, unittest
import exchange_calendars as xc
from paper_runner import advance_paper
from scan_runner import public_diagnostics

@unittest.skipUnless(shutil.which('node'),'Node not installed')
class TestPaperRunner(unittest.TestCase):
    def test_scheduled_ledger_and_public_separation(self):
        cal=xc.get_calendar('XMIL')
        days=[str(x.date()) for x in cal.sessions_in_range('2025-01-02','2026-03-01')]
        def snapshot(i):
            stamp=days[i]+'T20:00:00Z';funds=[]
            for k,symbol in enumerate(('WORLD.MI','A.MI','B.MI','C.MI')):
                bars=[]
                for j,day in enumerate(days[:i+1]):
                    price=50*math.exp((.0045 if k else .0001)*j)
                    bars.append([day,price*.999,price,price,10000])
                funds.append({'symbol':symbol,'isin':symbol,'category':'Tematico' if k else 'Azionario globale','source':'Yahoo Finance','currency':'EUR','exchange':'MIL','quote_type':'ETF','data_origin':'original','status':'ok','verified_at':stamp,'quality':{'latest_expected_session':days[i],'latest_available_session':days[i]},'bars':bars})
            return {'schema':1,'project':'etf-scanner','updated_at':stamp,'benchmark':'WORLD.MI',
                    'funds':funds,'requested_symbols':{f['symbol']:f['category'] for f in funds},'attempts':[{'symbol':f['symbol'],'status':'ok'} for f in funds]}
        first=snapshot(230);paper=advance_paper(first)
        self.assertEqual(len(paper['orders']),3)
        self.assertEqual(paper['orders'][0]['dueDate'],days[231])
        self.assertEqual(paper['positions'],[])
        second=snapshot(231);second['virtual_boost']=advance_paper(second,paper)
        self.assertEqual(len(second['virtual_boost']['positions']),3)
        self.assertEqual(len([e for e in second['virtual_boost']['events'] if e['type']=='buy']),3)
        self.assertNotIn('virtual_boost',public_diagnostics(second))
