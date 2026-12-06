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
