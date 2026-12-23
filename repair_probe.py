"""Read-only Yahoo Finance repair experiment. No prices or user data published.
A repaired/inferred bar is not independent market confirmation. This experiment
never changes the scanner, the private snapshot, scores or notifications.
"""
import contextlib, io, json, math, sys
import pandas as pd
from scanner import bar_fields_missing, clean_price_bars, usable_history

SYMBOLS=('SWDA.MI','XNAS.MI','URNU.MI','AGGH.MI','XEON.MI')
FIELDS=('Open','Close','Adj Close','High','Low','Volume')

def assess(frame,cal,expected,currency):
    day=expected.date()
    current=frame[[d.date()==day for d in frame.index]] if not frame.empty else frame
    # No substitute with previous or future session.
    res={'rows':len(frame),'expected_session':str(day),'expected_row':len(current)==1,
         'missing_expected_fields':bar_fields_missing(current),'currency_confirmed':currency=='EUR',
         'reported_repaired_rows':int(frame['Repaired?'].eq(True).sum()) if 'Repaired?' in frame else None,
         'expected_marked_repaired':bool(current['Repaired?'].eq(True).any()) if 'Repaired?' in current else None}
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            good,rejected=clean_price_bars(frame)
            good=good[[d.date()<=day for d in good.index]]
            accepted,q=usable_history(good,cal,expected)
        res.update(quality_pass=bool(len(accepted)>=220 and currency=='EUR'),usable_sessions=len(accepted),coverage_pct=q['coverage_pct'],rejected_rows=len(rejected))
    except (ValueError,TypeError,KeyError,IndexError):
        res['quality_pass']=False
    return res

def changed_fields(raw,fixed,expected):
    """Count revisions, including Adj Close-only changes not flagged by yfinance."""
    day=expected.date();a=raw[[d.date()==day for d in raw.index]];b=fixed[[d.date()==day for d in fixed.index]]
    if len(b)!=1:return []
    def numeric(frame,k):
        try:return float(frame.iloc[0][k])
        except (ValueError,TypeError,IndexError,KeyError):return float('nan')
    changes=[]
    for key in FIELDS:
        x,y=numeric(a,key),numeric(b,key)
        if math.isfinite(y) and (not math.isfinite(x) or not math.isclose(x,y,rel_tol=1e-8,abs_tol=1e-9)):changes.append(key)
    return changes

def main():
    from feed_policy import require_authorized
    require_authorized()
    import exchange_calendars as xc
    import yfinance as yf
    cal=xc.get_calendar('XMIL');now=pd.Timestamp.now(tz='UTC')
    # Fixed target: investigate the exact historically observed missing close.
    expected=cal.date_to_session('2026-12-18',direction='none')
    if cal.session_close(expected)>now:raise RuntimeError('Seduta diagnostica non conclusa')
    start=str((expected-pd.Timedelta(days=365*2)).date());end=str((expected+pd.Timedelta(days=1)).date())
    print('REPAIR_VERSION',yf.__version__,flush=True)
    for symbol in SYMBOLS:
        report={'symbol':symbol,'diagnostic_only':True};results={}
        for repair,label in ((False,'raw'),(True,'repair')):
            try:
                ticker=yf.Ticker(symbol)
                data=ticker.history(start=start,end=end,interval='1d',auto_adjust=False,repair=repair,keepna=True,actions=True,timeout=20,raise_errors=True)
                currency=ticker.history_metadata.get('currency')
                results[label]=data;report[label]=assess(data,cal,expected,currency)
            except Exception as exc:
                report[label]={'error_type':type(exc).__name__,'quality_pass':False}
        if 'raw' in results and 'repair' in results:
            report['expected_changed_fields']=changed_fields(results['raw'],results['repair'],expected)
        print('REPAIR_PROBE',json.dumps(report,ensure_ascii=False),flush=True)

if __name__=='__main__':main()

