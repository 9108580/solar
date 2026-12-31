// Israel Electricity Authority decisions 75705, table 6.7-5 (pp. 36–38), and 75704 §12.
// Use marginal prices, never the worked examples at 100, 300, 410, 520 or 630 kW.
import { calculateTariffFromSettings } from './pricingSettings';
import { normalizeCityForMatch, resolveUrbanPremiumFromCity } from './urbanPremiumCities';

const localDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone:'Asia/Jerusalem', year:'numeric', month:'2-digit', day:'2-digit'
});
export function israelDate(now = Date.now()) { return localDate.format(now); }

export function period(date) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0,10) !== date) throw new Error('תאריך לא תקין');
  return date < '2027-01-01' ? 'legacy' : date < '2027-07-01' ? '2027H1' :
    date < '2028-01-01' ? '2027H2' : 'pending';
}

export const OPERATION_DELAY_DAYS = 90;

// Calendar dates only. Adding days in UTC avoids changes in Israel's UTC offset.
export function estimatedStart(signingDate) {
  period(signingDate);
  const day = new Date(signingDate);
  day.setUTCDate(day.getUTCDate() + OPERATION_DELAY_DAYS);
  return day.toISOString().slice(0,10);
}

export function createTariffPlan(form, ac, settings, cities, today) {
  const active = period(today) !== 'legacy';
  const date = active && form.applicationDate || today;
  const band = period(date);
  const existing = Number(active && form.priorAc || 0);
  const capacity = Number(ac);
  // No signed agreement at quote time. Use the quote day as the assumed signing date.
  const assumedSigningDate = active && !form.operationDate ? today : undefined;
  const start = active ? (form.operationDate || estimatedStart(assumedSigningDate)) : today;
  period(start);
  if (date < '2026-01-01' || band === 'pending') throw new Error('נדרש תעריף מאומת לשנת הגשת הבקשה');
  if (start < date || start < today) throw new Error('מועד ההפעלה הצפוי לא יכול להיות לפני היום או לפני הגשת הבקשה');
  if (!(capacity > 0 && existing >= 0) || !Number.isFinite(capacity+existing) ||
      (active && capacity+existing > 630)) throw new Error('נדרש חישוב פרטני להספק מצטבר מעל 630 קילוואט או להספק לא תקין');
  const modern = band !== 'legacy';
  const factor = modern ? (band === '2027H1' ? 0.9588 : 0.9176) : 1;
  const add = modern ? 6 : Number(settings.urbanPremiumAgorotPerKwh);
  const premiumEnd = modern ? 2037 : Number(settings.urbanPremiumValidUntilYear);
  const cityList = active ? [...cities,'חריש','דאלית אל-כרמל','נהרייה','קרית ביאליק','קרית אתא','קרית מוצקין','קרית ים','קרית גת','קרית שמונה','קרית אונו','קרית מלאכי'] : cities;
  const match = resolveUrbanPremiumFromCity(form.clientCity,cityList,active ? 1 : undefined);
  const eligible = match.eligible && (!active || normalizeCityForMatch(match.matchedCity) === normalizeCityForMatch(form.clientCity));
  const tariffBands = modern ? [[15,48],[100,37.31],[300,34.37],[630,28.44]]
    .map(([upToKw,agorotPerKwh])=>({upToKw,agorotPerKwh})) : settings.tariffBands;
  const total = kw => kw ? calculateTariffFromSettings(kw,{tariffBands}) * kw : 0;
  const base = existing === 0 ? calculateTariffFromSettings(capacity,{tariffBands}) * factor :
    (total(existing + capacity) - total(existing)) / capacity * factor;
  const last = modern ? '2049-01-01' : anniversary(start,25);
  if (start >= last) throw new Error('מועד ההפעלה חורג מתקופת התעריף');
  return { date, estimated: !form.applicationDate || date > today, assumedSigningDate, start, band, existing,
    factor, base, eligible, city:eligible ? match.matchedCity : null, add, premiumEnd,
    last, tariffBands, years: modern ? 2049-Number(start.slice(0,4)) : 25 };
}

function anniversary(start,offset) {
  const d=new Date(start);
  const month=d.getUTCMonth();
  d.setUTCFullYear(d.getUTCFullYear()+offset);
  if (d.getUTCMonth() !== month) d.setUTCDate(0);
  return d.toISOString().slice(0,10);
}

// Model operating years. Prorate ongoing production and the premium independently at calendar cutoffs.
export function annualTerms(plan,year) {
  const from=Date.parse(anniversary(plan.start,year-1));
  const to=Date.parse(anniversary(plan.start,year));
  const share=end=>Math.max(0,Math.min(1,(Date.parse(end)-from)/(to-from)));
  const fraction=share(plan.last);
  const bonus=plan.eligible ? Math.min(fraction,share((plan.premiumEnd+1)+'-01-01')) : 0;
  return {fraction, rate:plan.base*fraction+bonus*plan.add/100};
}

export function stale(plan,today) {
  return !plan ? period(today)!=='legacy' :
    (plan.estimated && plan.date < today);
}

// Exclusive end (1 Jan 2049) includes all of 31 Dec 2048. Use calendar months,
// not 365-day years. All regulatory cutoffs are the first day of January.
export function termLabel(start, endExclusive = '2049-01-01') {
  period(start);
  period(endExclusive);
  if (start >= endExclusive) return '0 ימים';
  const [year,month,day] = start.split('-').map(Number);
  const endYear = Number(endExclusive.slice(0,4));
  const months = (endYear-year)*12 + 1-month - (day === 1 ? 0 : 1);
  const days = day === 1 ? 0 : new Date(Date.UTC(year,month,0)).getUTCDate() - day + 1;
  const years = Math.floor(months/12);
  const parts = [];
  if (years) parts.push(years===1 ? 'שנה' : years===2 ? 'שנתיים' : years+' שנים');
  if (months%12) parts.push(months%12===1 ? 'חודש' : months%12===2 ? 'חודשיים' : months%12+' חודשים');
  if (days) parts.push(days===1 ? 'יום' : days===2 ? 'יומיים' : days+' ימים');
  return parts.join(' ו־').replace(/ו־(?=[א-ת])/g,'ו');
}

export function operatingDates(plan, year) {
  const from = anniversary(plan.start,year-1);
  const to = Math.min(Date.parse(anniversary(plan.start,year)),Date.parse(plan.last));
  const through = new Date(to-86400000).toISOString().slice(0,10);
  const show = date => date.split('-').reverse().join('.');
  return show(from) + ' – ' + show(through);
}
