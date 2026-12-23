import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { REQUIRED_PRICING_SETTINGS } from './pricingSettings';
import { getSupabase } from './supabaseClient';

jest.mock('./supabaseClient');

test('saving an advisor is independent from password confirmation for a changed price', async () => {
  const payload = {
    ...Object.fromEntries(REQUIRED_PRICING_SETTINGS.map(key => [key, 1])),
    agents: [], panels: [{id:'p1', powerWatts:500, pricePerWattUsd:0.12}],
    inverters:[{id:'i1',name:'Solis 15',cost:3400,capacityKw:15}],
    optimizerPrices:{se1to1:0,se1to2:0,tigo:0,sungrow:0},
    tariffBands:[{upToKw:null,agorotPerKwh:48}],
  };
  let revision = 0;
  const rpc = jest.fn(async (_, { changes, expected_revision, price_password }) => {
    expect(expected_revision).toBe(revision);
    if (!changes.agents && price_password !== 'test-only-price-password') {
      return { data: { status: price_password ? 'wrong_password' : 'password_required' } };
    }
    return { data: { status:'saved', revision:++revision } };
  });
  const query = { select:()=>query, eq:()=>query, maybeSingle:async()=>({data:{payload,revision}}), order:async()=>({data:[]}) };
  getSupabase.mockReturnValue({ from:()=>query,rpc });
  const {container} = render(<MemoryRouter><App /></MemoryRouter>);
  fireEvent.change(container.querySelector('input'), {target:{value:'coca777'}});
  fireEvent.submit(container.querySelector('input').closest('form'));
  fireEvent.click(await screen.findByRole('button',{name:/ניהול עלויות/}));
  fireEvent.click(screen.getByRole('button',{name:/ניהול יועצי מכירות/}));
  fireEvent.click(screen.getByRole('button',{name:/הוסף יועץ למערכת/}));
  fireEvent.click(screen.getByRole('button',{name:/שמור לענן עכשיו/}));
  await waitFor(()=>expect(revision).toBe(1));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(rpc.mock.calls[0][1].changes.agents).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:/פאנלים והמרות מטבע/}));
  const price = screen.getByDisplayValue('0.12');
  fireEvent.change(price,{target:{value:'0.2'}});
  fireEvent.click(screen.getByRole('button',{name:/שמור לענן עכשיו/}));
  await screen.findByRole('dialog');
  const password = screen.getByLabelText('נדרשת סיסמה נוספת לשמירת שינוי במחיר',{selector:'input'});
  expect(password.type).toBe('password');
  fireEvent.change(password,{target:{value:'wrong'}});
  fireEvent.click(screen.getByRole('button',{name:'אישור ושמירה'}));
  await screen.findByRole('alert');
  expect(revision).toBe(1);
  fireEvent.change(password,{target:{value:'test-only-price-password'}});
  fireEvent.click(screen.getByRole('button',{name:'אישור ושמירה'}));
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
  expect(revision).toBe(2);
  fireEvent.change(price,{target:{value:'0.1'}});
  await screen.findByRole('dialog',{}, {timeout:3000});
  fireEvent.click(screen.getByRole('button',{name:'ביטול השינוי'}));
  expect(price.value).toBe('0.2');
  expect(revision).toBe(2);
});

test('opening the price list, signing in again and returning to a tab reload newer server prices', async () => {
  const payload = {
    ...Object.fromEntries(REQUIRED_PRICING_SETTINGS.map(key => [key, 1])),
    agents: [], panels: [{id:'p1', powerWatts:500, pricePerWattUsd:0.12}],
    inverters:[{id:'solis15',name:'SOLIS 15',cost:340,capacityKw:15}],
    optimizerPrices:{se1to1:0,se1to2:0,tigo:0,sungrow:0},
    tariffBands:[{upToKw:null,agorotPerKwh:48}],
  };
  let revision = 0;
  let cost = 340;
  const query = { select:()=>query, eq:()=>query, maybeSingle:async()=>({data:{payload:{...payload,inverters:[{...payload.inverters[0],cost}]},revision}}), order:async()=>({data:[]}) };
  const rpc = jest.fn();
  getSupabase.mockReturnValue({ from:()=>query,rpc });
  const {container} = render(<MemoryRouter><App /></MemoryRouter>);
  const click = async name=>fireEvent.click(await screen.findByRole('button',{name}));
  const login = async () => {
    fireEvent.change(container.querySelector('input'), {target:{value:'coca777'}});
    fireEvent.submit(container.querySelector('input').closest('form'));
    await screen.findByRole('button',{name:/ניהול עלויות/});
  };
  await login();
  await click(/ניהול עלויות/);
  await click(/^מחירון ממירים$/);
  await screen.findByDisplayValue('340');
  await click(/התנתק/);
  revision++;
  cost = 3400;
  await login();
  await click(/ניהול עלויות/);
  await screen.findByDisplayValue('3400');
  await click(/^מכירות$/);
  revision++;
  cost = 3500;
  await click(/ניהול עלויות/);
  await screen.findByDisplayValue('3500');
  revision++;
  cost = 3600;
  fireEvent.focus(window);
  const currentPrice = await screen.findByDisplayValue('3600');
  fireEvent.change(currentPrice, {target:{value:'3550'}});
  revision++;
  cost = 3700;
  fireEvent.focus(window);
  await screen.findByRole('button',{name:/טעינה מחדש של המחירון/});
  expect(currentPrice.value).toBe('3550');
  expect(screen.getByRole('button',{name:/שמור לענן עכשיו/})).toBeDisabled();
  expect(rpc).not.toHaveBeenCalled();
});
test('the initial protection price is editable via the protected price save', async () => {
  const payload = {
    ...Object.fromEntries(REQUIRED_PRICING_SETTINGS.map(key => [key, 1])),
    agents: [], panels: [{id:'p1', powerWatts:500, pricePerWattUsd:0.12}],
    inverters:[{id:'i1',name:'Solis 15',cost:3400,capacityKw:15}],
    optimizerPrices:{se1to1:0,se1to2:0,tigo:0,sungrow:0},
    tariffBands:[{upToKw:null,agorotPerKwh:48}],
  };
  delete payload.pigeonProtectionCost;
  let revision = 0;
  const rpc = jest.fn(async (_, { changes, expected_revision, price_password }) => {
    expect(expected_revision).toBe(revision);
    if (!changes.agents && price_password !== 'test-only-price-password') {
      return { data: { status: price_password ? 'wrong_password' : 'password_required' } };
    }
    return { data: { status:'saved', revision:++revision } };
  });
  const query = { select:()=>query, eq:()=>query, maybeSingle:async()=>({data:{payload,revision}}), order:async()=>({data:[]}) };
  getSupabase.mockReturnValue({ from:()=>query,rpc });
  const {container} = render(<MemoryRouter><App /></MemoryRouter>);
  fireEvent.change(container.querySelector('input'), {target:{value:'coca777'}});
  fireEvent.submit(container.querySelector('input').closest('form'));
  fireEvent.click(await screen.findByRole('button',{name:/ניהול עלויות/}));
  fireEvent.click(screen.getByRole('button',{name:/תוספות, רווחים ומס/}));
  const price = screen.getByLabelText(/הגנה נגד יונים/);
  expect(price).toHaveValue(3000);
  fireEvent.change(price,{target:{value:'3750'}});
  fireEvent.click(screen.getByRole('button',{name:/שמור לענן עכשיו/}));
  await screen.findByRole('dialog');
  expect(revision).toBe(0);
  fireEvent.change(screen.getByLabelText('נדרשת סיסמה נוספת לשמירת שינוי במחיר',{selector:'input'}),
    {target:{value:'test-only-price-password'}});
  fireEvent.click(screen.getByRole('button',{name:'אישור ושמירה'}));
  await waitFor(()=>expect(revision).toBe(1));
  expect(rpc.mock.calls[1][1].changes).toEqual({pigeonProtectionCost:3750});
});
