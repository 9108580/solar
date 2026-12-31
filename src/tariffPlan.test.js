import {estimatedStart,termLabel,operatingDates,annualTerms,createTariffPlan,israelDate,period,stale} from './tariffPlan';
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
  const p=plan({clientCity:'נהריה',operationDate:'2027-01-01'});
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
  const p=plan({applicationDate:'2026-12-31',operationDate:'2027-01-01',clientCity:'נהריה'});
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

test.each([
 ['2027-01-01','22 שנים'],['2027-04-01','21 שנים ו־9 חודשים'],
 ['2027-07-01','21 שנים ו־6 חודשים'],['2027-10-15','21 שנים וחודשיים ו־17 ימים'],
 ['2028-01-01','21 שנים'],['2028-02-29','20 שנים ו־10 חודשים ויום'],
 ['2048-12-31','יום']
])('actual duration for a start on %s',(start,label)=>{
  const p=plan({operationDate:start});
  expect(termLabel(p.start,p.last)).toBe(label);
  expect(operatingDates(p,p.years).endsWith('31.12.2048')).toBe(true);
  expect(annualTerms(p,p.years+1).rate).toBe(0);
});
test('same filing date keeps its rate while each day of delayed start reduces the paid term',()=>{
  const a=plan({operationDate:'2027-10-15'}),b=plan({operationDate:'2027-10-16'});
  expect(a.base).toBe(b.base);
  expect(operatingDates(a,22)).toBe('15.10.2048 – 31.12.2048');
  expect(annualTerms(a,22).fraction).toBeCloseTo(78/365,10);
  expect(annualTerms(b,22).fraction).toBeCloseTo(77/365,10);
});

test.each([
  ['2027-01-01','2027-04-01','2027H1'],['2027-06-30','2027-09-28','2027H1'],
  ['2027-07-01','2027-09-29','2027H2'],['2027-09-01','2027-11-30','2027H2'],
  ['2027-10-03','2028-01-01','2027H2'],['2027-12-01','2028-02-29','2027H2'],
  ['2027-12-31','2028-03-30','2027H2']
])('automatic dates on %s include weekends and DST', (day,start,band)=>{
  const p=plan({},15,day);
  expect(p).toMatchObject({date:day,estimated:true,assumedSigningDate:day,start,band,last:'2049-01-01'});
  expect(estimatedStart(day)).toBe(start);
  expect(Date.parse(p.start)-Date.parse(p.date)).toBe(90*86400000);
  expect(operatingDates(p,p.years)).toMatch(/31[.]12[.]2048$/);
});
test('January estimate prorates the urban premium and last payment, then expires the next day',()=>{
  const p=plan({clientCity:'נהריה'});
  expect(termLabel(p.start)).toBe('21 שנים ו־9 חודשים');
  expect(annualTerms(p,11).rate).toBeCloseTo(.460224+.06*275/365,9);
  expect(annualTerms(p,22).fraction).toBeCloseTo(275/365,9);
  expect(stale(p,'2027-01-01')).toBe(false);
  expect(stale(p,'2027-01-02')).toBe(true);
  expect(plan({},15,'2026-12-31').start).toBe('2026-12-31');
});
