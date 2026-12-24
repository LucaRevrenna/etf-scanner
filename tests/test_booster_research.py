import datetime as dt, json, unittest
from booster_research import eligible, ecb_rate, make_report, research_input
from sparcero_feed import Listing
class Research(unittest.TestCase):
 def test_ecb(self):
  raw=b"KEY,TIME_PERIOD,OBS_VALUE\nFM.D.U2.EUR.4F.KR.DFR.LEV,2025-01-01,2.50\n"
  self.assertEqual(ecb_rate(lambda:raw)["rate"],2.5)
  self.assertIsNone(ecb_rate(lambda:b"bad"))
 def test_eligibility(self):
  self.assertTrue(eligible("Azionario tematico: Robotica"))
  self.assertFalse(eligible("Obbligazionario"))
 def test_report_privacy(self):
  b=Listing("SWDA.MI","IE00B4L5Y983","XMIL")
  config={"benchmark":b.symbol,"universe":[{"symbol":b.symbol,"isin":b.isin,"name":"World","category":"Azionario globale"}]}
  rows=[{"date":str(dt.date(2025,1,1)+dt.timedelta(days=i)),"c":100+i/10,"v":1000} for i in range(80)]
  quality={"calendar_pass":True,"large_raw_moves":0,"zero_volume_sessions":0}
  rec={"listing":{"symbol":b.symbol,"isin":b.isin,"mic":"XMIL"},"quality":quality,"raw_ohlcv":rows}
  report=make_report(config,[b],[rec],False,dt.date(2025,3,21))
  self.assertTrue(report["analysis"]["ready"])
  self.assertFalse(report["operational"])
  self.assertNotIn("raw_ohlcv",json.dumps(report))
  self.assertNotIn('"bars": [[',json.dumps(report))
if __name__=="__main__":unittest.main()
