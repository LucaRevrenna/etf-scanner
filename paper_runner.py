"""Advance the virtual BOOST book using the same JS ranking as the UI.
The ledger and all paper prices are returned only to the encrypted snapshot.
"""
import json, subprocess
from pathlib import Path
from scanner import ROOT, CALENDARS


def advance_paper(result, prior=None):
    import exchange_calendars as xc
    # Include the benchmark and all non-research funds. Xetra research never
    # enters the portfolio; don't marshal thousands of raw series into Node.
    private={k:result[k] for k in ('benchmark','requested_symbols','updated_at','attempts')}
    private['funds']=[f for f in result['funds'] if not f.get('research_only')]
    next_sessions={}
    bench=next((f for f in private['funds'] if f['symbol']==result['benchmark'] and f.get('bars')),None)
    if bench:
        session=bench['bars'][-1][0]
        for exchange in {f.get('exchange') for f in private['funds']} & set(CALENDARS):
            try:
                cal=xc.get_calendar(CALENDARS[exchange])
                next_sessions[exchange]=str(cal.next_session(session).date())
            except (ValueError,TypeError,IndexError):
                continue
    config=json.loads((ROOT/'config'/'virtual-boost.json').read_text())
    payload=json.dumps({'snapshot':private,'prior':prior,'nextSessions':next_sessions,'config':config},allow_nan=False)
    # stdout is parsed privately, stderr never printed (may contain provider values).
    script="const fs=require('node:fs'),V=require('./docs/virtual.js');const x=JSON.parse(fs.readFileSync(0,'utf8'));process.stdout.write(JSON.stringify(V.advance(x.snapshot,x.prior,x.nextSessions,x.config)))"
    r=subprocess.run(['node','-e',script],cwd=ROOT,input=payload,text=True,capture_output=True,timeout=90,check=True)
    state=json.loads(r.stdout)
    if state.get('schema')!=1 or state.get('mode')!='paper':raise ValueError('Portafoglio virtuale non valido')
    return state
