import datetime as dt
import tempfile
import unittest
from pathlib import Path
from sector_strategy import (metadata, make_plan, technical, run_sector, advance_watch,
                             latest_moves, theme, news_feed, UTC)
from sparcero_collect import key
from sparcero_probe import ProbeError
from data_vault import unseal
import json

A="IE00B4L5Y983"; B="IE00BFMXXD54"; C="IE00BMFKG444"
NOW=dt.datetime(2026,12,26,12,tzinfo=UTC);CUT=NOW.date()-dt.timedelta(days=1)
DAYS=[CUT-dt.timedelta(days=i) for i in reversed(range(70))]
def row(symbol,isin,mic,name,category):
    return {"symbol":symbol,"isin":isin,"listing_mic":mic,"name":name,"category":category,
            "currency":"EUR","product_type":"UCITS ETF" if mic=="ETFP" else "ETF","ucits_name_hint":True}
CONFIG={"benchmark":"SWDA.MI","universe":[row("SWDA.MI",A,"ETFP","World","Azionario globale"),
    row("VUAA.MI",B,"ETFP","AI proxy","Azionario tematico: Intelligenza artificiale"),
    row("XNAS.DE",C,"XETR","Technology Artificial Intelligence UCITS ETF","Da classificare")]}
PASSWORD="synthetic-testing-secret-phrase"
BAR={"o":99,"h":105,"l":98,"c":104,"v":1000}
def cal(*args):return DAYS
def sessions():return {"XMIL":[str(d) for d in DAYS],"XETR":[str(d) for d in DAYS]}
def ts(d):return dt.datetime.combine(d,dt.time(17),UTC).timestamp()
def series(k,last=100):
    return {"raw_ohlcv":[{"date":str(d),"c":(last if i<65 else last*1.03**(i-64)),
                          "v":10000 if i<65 else 25000} for i,d in enumerate(DAYS)],
            "quality":{"large_raw_moves":0}}
class Fake:
    def __init__(self):self.calls=[]
    def request(self,route,params):
        self.calls.append((route,params))
        if route=="last-prices-pc":
            return {C:{"XETR":{"EUR":{"p":103,"pcp":100,"t":ts(DAYS[-1]),"pcpt":ts(DAYS[-2])}}}}
        return {"EUR":{str(d):BAR for d in DAYS}}
class T(unittest.TestCase):
    def test_theme_exact_and_exclusion(self):
        m=metadata(CONFIG)
        self.assertEqual(m["XETR:"+C]["classification"],"name_hypothesis")
        short=row("S.DE",C,"XETR","ISH MSCI GLB SEMIC. U.ETF","Da classificare")
        short["ucits_name_hint"]=False
        self.assertEqual(theme(short),("Semiconduttori","name_hypothesis"))
        short["source_group"]="RENTEN";self.assertIsNone(theme(short)[0])
        self.assertIsNone(theme(row("L.DE",C,"XETR","2x leverage Artificial Intelligence UCITS ETF","Da classificare"))[0])
    def test_bounded_and_no_full_catalogue_fallback(self):
        m=metadata(CONFIG)
        p=make_plan(m,{}, {},sessions(),{},CUT,150)
        self.assertEqual(len(p["reference"]),2);self.assertEqual(p["dynamic"],["XETR:"+C]);self.assertEqual(p["exploratory"],1)
        p=make_plan(m,{}, {},sessions(),{"XETR:"+C:3},CUT,150)
        self.assertEqual(p["dynamic"],["XETR:"+C])
    def test_ongoing_day_or_wrong_prior_session_not_screened(self):
        class Wrong(Fake):
            def request(self,*a):
                return {C:{"XETR":{"EUR":{"p":103,"pcp":100,"t":ts(CUT+dt.timedelta(days=1)),"pcpt":ts(CUT)}}}}
        x=metadata(CONFIG)["XETR:"+C]["listing"]
        self.assertEqual(latest_moves(Wrong(),[x],sessions(),lambda _:None),{})
    def test_holiday_quote_coverage_not_return(self):
        class Holiday(Fake):
            def request(self,*a):
                return {C:{"XETR":{"EUR":{"p":103,"pcp":103,"t":ts(CUT),"pcpt":ts(CUT)}}}}
        x=metadata(CONFIG)["XETR:"+C]["listing"]
        self.assertEqual(latest_moves(Holiday(),[x],sessions(),lambda _:None),{"XETR:"+C:None})
    def test_radar_not_backdated_or_rewritten(self):
        m=metadata(CONFIG);k="XETR:"+C;f={k:series(k),"XMIL:"+A:series(A)}
        p=make_plan(m,f,{},sessions(),{k:3},CUT,150)
        watch=advance_watch(m,f,{},p,sessions(),NOW,"XMIL:"+A)
        self.assertEqual(watch[k]["first_observed_at"],NOW.isoformat());self.assertEqual(len(watch[k]["points"]),1)
        self.assertEqual(watch[k]["reference_session"],str(CUT))
        before=watch[k]["points"][0].copy()
        f[k]=series(k,98)
        advance_watch(m,f,watch,p,sessions(),NOW+dt.timedelta(hours=1),"XMIL:"+A)
        self.assertEqual(watch[k]["points"],[before])
        self.assertEqual(make_plan(m,{},watch,sessions(),{},CUT,150)["dynamic"],[k])
    def test_realistic_rotation_encrypted_separate(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);args=(root/"shards",root/"report.json",root/"plan.json",root/"dash.json")
            api=Fake();policy={"batch_target":2,"dynamic_limit":150}
            r=run_sector(PASSWORD,api,CONFIG,{},NOW,policy,*args,calendar=cal,delay=lambda _:None,news_fetch=lambda _:b"<rss/>")
            self.assertEqual(r["daily_target"],3);self.assertEqual(r["daily_attempted"],2)
            self.assertFalse(r["operational"]);self.assertEqual(r["new_signals"],0)
            r=run_sector(PASSWORD,api,CONFIG,{},NOW+dt.timedelta(hours=1),policy,*args,calendar=cal,delay=lambda _:None,news_fetch=lambda _:b"<rss/>")
            self.assertEqual(r["daily_attempted"],3);self.assertEqual(r["daily_stored"],3)
            self.assertEqual(sum(route=="last-prices-pc" for route,_ in api.calls),1)
            self.assertEqual(sum(route=="eod" for route,_ in api.calls),3)
            self.assertIsNone(run_sector(PASSWORD,api,CONFIG,{},NOW+dt.timedelta(hours=2),policy,*args,calendar=cal,delay=lambda _:None))
            self.assertNotIn(C,args[1].read_text())
            self.assertNotIn(C,args[3].read_text())
            d=unseal(json.loads(args[3].read_text()),PASSWORD)
            self.assertTrue(all(x["probabilities"] is None and x["entry"] is None for x in d["funds"]))
            self.assertTrue(all(x["currency"] == "EUR" and x["portfolio_closes"][-1]["price"] == x["close"] for x in d["funds"]))
            self.assertEqual(d["portfolio_benchmark"]["symbol"],"SWDA.MI")
            self.assertTrue(d["portfolio_benchmark"]["closes"])
            self.assertNotIn("portfolio_closes",args[1].read_text())
    def test_news_malformed_and_future_filtered(self):
        text=b'<rss><channel><item><title>X</title><link>https://www.ecb.europa.eu/news</link><pubDate>Sat, 26 Dec 2026 10:00:00 GMT</pubDate></item><item><title>later</title><link>https://www.ecb.europa.eu/news2</link><pubDate>Sat, 26 Dec 2026 20:00:00 GMT</pubDate></item></channel></rss>'
        r=news_feed(NOW,lambda _:text)
        self.assertEqual([x["title"] for x in r["items"]],["X"])
