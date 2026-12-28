import { render, screen, fireEvent } from '@testing-library/react';
import { QuotePanelCards } from './App';
import { prepareAdminPricesForCloud } from './adminCloudPayload';
import { prepareSavedQuoteForViewing } from './savedQuoteView';

const logo = { mimeType: 'image/jpeg', fileName: 'logo.jpg', dataBase64: 'YWJj' };
const pdf = { mimeType: 'application/pdf', fileName: 'panel.pdf', dataBase64: 'JVBERg==' };
const panel = { id: 'ss', name: 'SOLAR SPACE', logo, datasheet: pdf, quantity: 34 };
const quote = { calculatedNumPanels: 34, panelDetailsList: [panel] };

test('a stored PDF and an inline logo survive saving and reopening a quote', async () => {
  const previous = process.env.REACT_APP_SUPABASE_URL;
  process.env.REACT_APP_SUPABASE_URL = 'https://storage.test';
  try {
    const upload = jest.fn().mockResolvedValue({ error: null });
    const catalog = await prepareAdminPricesForCloud({ storage: { from: () => ({ upload }) } }, {
      panels: [{ ...panel, datasheet: { ...pdf, dataBase64: 'AAAA'.repeat(32000) } }],
    });
    expect(upload).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(JSON.stringify({ ...quote, panelDetailsList: catalog.panels }));
    const open = jest.fn();
    render(<QuotePanelCards quote={prepareSavedQuoteForViewing(saved)} onOpen={open} />);
    expect(screen.getByRole('img', { name: panel.name })).toHaveAttribute('src', 'data:image/jpeg;base64,YWJj');
    fireEvent.click(screen.getByRole('button', { name: /מפרט טכני/ }));
    fireEvent.click(screen.getByText('לחץ לצפייה במפרט'));
    expect(open).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledWith('מפרט טכני — SOLAR SPACE', expect.objectContaining({ storagePath: 'panels/ss/datasheet' }));
  } finally {
    if (previous === undefined) delete process.env.REACT_APP_SUPABASE_URL;
    else process.env.REACT_APP_SUPABASE_URL = previous;
  }
});

test('each model has its own files, with no borrowed PDF on logo-only models', () => {
  const open = jest.fn();
  const models = [{ ...panel, logo: null }, { id: 'b', name: 'Second', logo }];
  render(<QuotePanelCards quote={{ ...quote, panelDetailsList: models, panelDatasheet: pdf }} onOpen={open} />);
  expect(screen.getAllByText('לחץ לצפייה במפרט')).toHaveLength(1);
  expect(screen.getByRole('img', { name: 'Second' }).closest('button')).toBeNull();
  fireEvent.click(screen.getByText(panel.name));
  expect(open).toHaveBeenCalledWith(expect.stringContaining(panel.name), pdf);
});

test('old snapshots, missing files and quotes without panels', () => {
  const { rerender, container } = render(<QuotePanelCards quote={{ calculatedNumPanels: 1, panelLogo: logo, panelDatasheet: pdf }} />);
  expect(screen.getByRole('img')).toHaveAttribute('src', 'data:image/jpeg;base64,YWJj');
  expect(screen.getByText('לחץ לצפייה במפרט')).toBeInTheDocument();
  rerender(<QuotePanelCards quote={{ calculatedNumPanels: 1 }} />);
  expect(container.querySelector('img').src).toMatch(/hero-solar-rooftop.png$/);
  expect(screen.queryByRole('button')).toBeNull();
  rerender(<QuotePanelCards quote={{ calculatedNumPanels: 0 }} />);
  expect(container).toBeEmptyDOMElement();
});
