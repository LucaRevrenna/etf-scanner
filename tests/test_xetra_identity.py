import datetime as dt
import unittest
from scanner import xetra_identity, require_xetra_chart, IdentityError, XETRA_SOURCE
from catalog_discovery import import_xetra
from test_catalog_discovery import row, file, SEED, B, C, D
from scan_runner import rotating_probe, finish_rotation, cursor_key

class TestXetraIdentity(unittest.TestCase):
    def setUp(self):
        cfg,_=import_xetra(file(row(B,'VUA1')),SEED,D)
        self.r=cfg['universe'][1]
        self.symbol=self.r['symbol']
        self.info={'symbol':self.symbol,'currency':'EUR','exchange':'GER','quoteType':'ETF'}
        self.chart={'symbol':self.symbol,'currency':'EUR','exchangeName':'GER','instrumentType':'ETF'}

    def resolve(self,provided=None,r=None,info=None):
        return xetra_identity(self.symbol,self.info if info is None else info,provided,B,self.r if r is None else r,D)

    def test_missing_isin_uses_exact_fresh_official_mapping(self):
        self.assertIn('ISIN non restituito',self.resolve())
        require_xetra_chart(self.symbol,self.chart)

    def test_valid_provider_match_stronger_evidence(self):
        self.assertEqual(self.resolve(B),'provider+catalogo')

    def test_conflicting_isin_never_resolved_by_listing(self):
        with self.assertRaises(IdentityError):self.resolve(C)

    def test_no_verified_catalog_or_old_date(self):
        for r in ({},{**self.r,'source':'https://example.com'},{**self.r,'checked_on':'2026-12-19'},{**self.r,'source_date':'2026-11-30'},{**self.r,'isin':C},{**self.r,'symbol':'WRONG.DE'},{**self.r,'research_only':False}):
            with self.subTest(r=r),self.assertRaises(IdentityError):self.resolve(r=r)

    def test_quote_requires_exact_symbol_venue_currency_type(self):
        for k,v in [('symbol','VUA1.F'),('exchange','FRA'),('currency','USD'),('quoteType','EQUITY'),('symbol',None)]:
            with self.subTest(k=k),self.assertRaises(IdentityError):self.resolve(info={**self.info,k:v})

    def test_chart_requires_exact_symbol_venue_currency_type(self):
        for k,v in [('symbol','VUA1.F'),('exchangeName','FRA'),('currency','USD'),('instrumentType','EQUITY'),('symbol',None)]:
            with self.subTest(k=k),self.assertRaises(IdentityError):require_xetra_chart(self.symbol,{**self.chart,k:v})

    def test_old_identity_policy_retries_earlier_failures_once(self):
        rows=[{'symbol':f'ETF{i}.DE','isin':f'IE{i:010d}','research_only':True} for i in range(100)]
        selected,state=rotating_probe(rows,None,60)
        state=finish_rotation(selected,state,[{'symbol':r['symbol'],'status':'error'} for r in selected])
        state.pop('identity_policy')
        retry,new=rotating_probe(rows,state,60)
        self.assertEqual(retry,selected)
        self.assertEqual(new['previous_identity_probe'],{'attempted':60,'errors':60})
        self.assertEqual(sum(new['cycle_counts'].values()),0)
        new=finish_rotation(retry,new,[{'symbol':r['symbol'],'status':'repaired'} for r in retry])
        nxt,latest=rotating_probe(rows,new,60)
        self.assertEqual(len(nxt),40)
        self.assertTrue(all(cursor_key(r)>new['cursor'] for r in nxt))
        self.assertEqual(latest['previous_identity_probe'],new['previous_identity_probe'])
