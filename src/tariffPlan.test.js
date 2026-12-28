import {annualTerms,createTariffPlan,israelDate,period,stale} from './tariffPlan';
const settings = {urbanPremiumAgorotPerKwh:6,urbanPremiumValidUntilYear:2042,
  tariffBands:[{upToKw:15,agorotPerKwh:48},{upToKw:100,agorotPerKwh:37.31},
    {upToKw:300,agorotPerKwh:34.37},{upToKw:null,agorotPerKwh:28.44}]};
const plan=(form={},kw=15,day='2027-01-01')=>createTariffPlan(form,kw,settings,['נהריה'],day);
test.each([
 ['2026-12-31T21:59:59.999Z','legacy'],['2026-12-31T22:00:00Z','2027H1'],
 ['2027-06-30T20:59:59.999Z','2027H1'],['2027-06-30T21:00:00Z','2027H2']
])('Israel date %s', (time,b)=>expect(period(israelDate(Date.parse(time)))).toBe(b));
test.each([[15,46.0224,44.0448],[27,41.46703467,39.68518044],[100,37.3102638,35.7070276],
 [300,34.4060586,32.9276172],[410,32.49104268,31.09489024],[450,32.0267964,30.6505928],
 [520,31.38622581,30.03754777],[630,30.667218,29.349436]])('weighted AC %d',(ac,h1,h2)=>{
  expect(plan({},ac).base*100).toBeCloseTo(h1,6);
  expect(plan({},ac,'2027-07-01').base*100).toBeCloseTo(h2,6);
});
test('existing installed AC contributes no second allowance',()=>{
  expect(plan({priorAc:15},12).base).toBeCloseTo(.3731*.9588,8);
  expect(plan({priorAc:10},10).base).toBeCloseTo((.48+.3731)/2*.9588,8);
  expect(plan({priorAc:299},2).base).toBeCloseTo((.3437+.2844)/2*.9588,8);
});
test('premium cutoffs, partial year, no unearned year 2049',()=>{
  const p=plan({clientCity:'נהריה'});
  expect(p.years).toBe(22);
  expect(annualTerms(p,11).rate).toBeCloseTo(.520224,9);
  expect(annualTerms(p,12).rate).toBeCloseTo(.460224,9);
  expect(annualTerms(p,22).rate).toBeCloseTo(.460224,9);
  expect(annualTerms(p,23).rate).toBe(0);
  const q=plan({operationDate:'2027-07-01',clientCity:'חריש'});
  expect(annualTerms(q,11).rate).toBeCloseTo(.460224+.06*184/365,8);
  expect(annualTerms(q,22).fraction).toBeCloseTo(184/365,8);
  expect(plan({clientCity:'נהריח'}).eligible).toBe(false);
});
test('a 2026 filing stays at the original tariff despite a 2027 start',()=>{
  const p=plan({applicationDate:'2026-12-31',clientCity:'נהריה'});
  expect(p.base).toBeCloseTo(.48);expect(p.premiumEnd).toBe(2042);
  expect(annualTerms(p,16).rate).toBeCloseTo(.54);
  expect(annualTerms(p,17).rate).toBeCloseTo(.48);
  expect(stale(p,'2027-08-01')).toBe(false);
  expect(stale(undefined,'2027-01-01')).toBe(true);
  expect(stale(plan(),'2027-07-01')).toBe(true);
});
test('unverified dates and capacities are rejected',()=>{
  for(const bad of [0,-1,NaN,631])expect(()=>plan({},bad)).toThrow();
  for(const f of [{priorAc:616},{applicationDate:'2027-02-29'},{operationDate:'2049-01-01'},
    {applicationDate:'2028-01-01'},{operationDate:'2027-07-01',applicationDate:'2027-08-01'}])
    expect(()=>plan(f)).toThrow();
});
