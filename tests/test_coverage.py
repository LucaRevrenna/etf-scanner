import unittest
import pandas as pd
from scanner import check_coverage,clean_price_bars,usable_history

class FakeCalendar:
    def __init__(self,dates): self.dates=dates
    def sessions_in_range(self,start,end):
        return self.dates[(self.dates.date>=pd.Timestamp(start).date()) & (self.dates.date<=pd.Timestamp(end).date())]

class TestCoverage(unittest.TestCase):
    def setUp(self):
        self.days=pd.bdate_range("2023-01-02",periods=700)
        self.cal=FakeCalendar(self.days)
        self.df=pd.DataFrame({"Close":range(700)},index=self.days.tz_localize("Europe/Rome"))
        self.latest=self.days[-1]
    def test_normalizes_timezone(self):
        data,quality=check_coverage(self.df,self.cal,self.latest)
        self.assertEqual(len(data),700)
        self.assertEqual(quality["coverage_pct"],100.0)
    def test_isolated_historical_gaps_no_discard(self):
        data,quality=check_coverage(self.df.drop(self.df.index[[40,170,660]]),self.cal,self.latest)
        self.assertEqual(len(data),697)
        self.assertEqual(quality["missing_sessions"],3)
        self.assertEqual(quality["missing_recent_252"],1)
    def test_missing_latest_rejected(self):
        with self.assertRaisesRegex(ValueError,"Ultima seduta attesa"):
            check_coverage(self.df.iloc[:-1],self.cal,self.latest)
    def test_recent_missing_rejected(self):
        with self.assertRaisesRegex(ValueError,"Copertura insufficiente"):
            check_coverage(self.df.drop(self.df.index[-3]),self.cal,self.latest)
    def test_old_long_gap_shortens_actual_history(self):
        data,q=check_coverage(self.df.drop(self.df.index[100:105]),self.cal,self.latest)
        self.assertEqual(len(data),595)
        self.assertTrue(q["truncated_for_gap"])
        self.assertEqual(q["usable_start"],str(self.days[105].date()))
    def test_recent_long_gap_leaves_insufficient_history(self):
        with self.assertRaisesRegex(ValueError,"tratto dopo interruzione lunga"):
            check_coverage(self.df.drop(self.df.index[600:605]),self.cal,self.latest)
    def test_valid_price_rows_rounding_and_invalid_values(self):
        frame=pd.DataFrame({"Open":[100,100,100,100],"Close":[100,100,100,100],
          "Adj Close":[100,100,float("nan"),100],"High":[100,99.99999,100,90],
          "Low":[100,100.00001,100,90],"Volume":[1,1,1,1]},index=self.days[:4])
        data,rejected=clean_price_bars(frame)
        self.assertEqual(len(data),2)
        self.assertEqual(len(rejected),2)
        self.assertEqual(data.iloc[-1].High,99.99999)
    def test_many_missing_rejected(self):
        with self.assertRaisesRegex(ValueError,"Copertura insufficiente"):
            check_coverage(self.df.drop(self.df.index[500:600:10]),self.cal,self.latest)
    def test_old_quality_only_truncates_historical_backtest(self):
        damaged=self.df.drop(self.df.index[list(range(10,400,4))])
        data,q=usable_history(damaged,self.cal,self.latest)
        self.assertTrue(q['truncated_for_old_quality']);self.assertGreaterEqual(len(data),220)
        self.assertEqual(data.index[-1],self.df.index[-1])
        self.assertGreater(data.index[0],self.df.index[0])
    def test_recent_missing_still_rejected_even_when_truncating(self):
        with self.assertRaises(ValueError):usable_history(self.df.drop(self.df.index[-3]),self.cal,self.latest)
    def test_partial_session_not_used(self):
        data,quality=check_coverage(self.df,self.cal,self.days[-2])
        self.assertEqual(data.index[-1].date(),self.days[-2].date())
if __name__=="__main__": unittest.main()
