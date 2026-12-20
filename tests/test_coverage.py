import unittest
import pandas as pd
from scanner import check_coverage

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
    def test_long_gap_rejected(self):
        with self.assertRaisesRegex(ValueError,"Copertura insufficiente"):
            check_coverage(self.df.drop(self.df.index[100:105]),self.cal,self.latest)
    def test_many_missing_rejected(self):
        with self.assertRaisesRegex(ValueError,"Copertura insufficiente"):
            check_coverage(self.df.drop(self.df.index[500:600:10]),self.cal,self.latest)
    def test_partial_session_not_used(self):
        data,quality=check_coverage(self.df,self.cal,self.days[-2])
        self.assertEqual(data.index[-1].date(),self.days[-2].date())
if __name__=="__main__": unittest.main()
