import { calculateCanonicalPricing, deriveCanonicalDc, panelQuantityForTargetDc } from './pricingEngine';
import { validateQuoteForSave } from './pricingSettings';

const settings = () => ({
  usdExchangeRate: 3.3,
  constructionConcretePerKw: 0,
  constructionOtherPerKw: 0,
  logisticsCost: 0,
  logisticsCostCommercial: 0,
  laborPerKwResidential: 650,
  laborPerKwCommercial: 550,
  hybridBatteryInstallCost: 0,
  planningCost: 0,
  constructorEngineer: 0,
  privateCheckResidential: 0,
  privateCheckCommercial: 0,
  electricianResidential: 0,
  electricianCommercial: 0,
  acCableOnGridResidential: 0,
  acCableHybridResidential: 0,
  acCableCommercial: 0,
  antennaCost: 0,
  communicationLine: 0,
  electricalBoxResidential: 0,
  electricalBoxCommercialPerKw: 0,
  pigeonProtectionCost: 3000,
  washingSystemBase: 0,
  feesCost: 0,
  profitResidentialFixed: 21000,
  profitCommercialPerKw: 630,
  vatRate: 18,
  productionHours: 1700,
  primeRate: 0,
  loanMargin: 0,
  productionMeterSurcharge: 0,
  urbanPremiumAgorotPerKwh: 0,
  urbanPremiumValidUntilYear: 0,
  optimizerPrices: { se1to1: 0, se1to2: 0, tigo: 0, sungrow: 0 },
  tariffBands: [{ upToKw: null, agorotPerKwh: 0 }],
  panels: [{ id: 'p', powerWatts: 533, pricePerWattUsd: 0 }],
  inverters: [{ id: 'i', name: 'Inverter', cost: 0 }],
  invertersHybrid: [{ id: 'h', name: 'Solis Hybrid', cost: 0 }],
  batteries: [{ id: 'b', name: 'Solis Battery', cost: 0 }],
});

const form = (quantity, systemType = 'residential') => ({
  systemType,
  roofType: 'concrete',
  residentialTrack: 'green',
  inverterSystemType: 'ongrid',
  selectedPanels: [{ id: 'p', quantity }],
  selectedInverters: [{ id: 'i', quantity: 1 }],
  selectedHybridInverters: [{ id: 'h', quantity: 1 }],
  selectedBatteries: [{ id: 'b', quantity: 1 }],
  includesBatteries: false,
  includesOptimizers: false,
  includesWashing: false,
  feesPayer: 'client',
  tigoQuantity: 0,
  sungrowQuantity: 0,
});

describe('pigeon protection', () => {
  test.each([3000, 4250, 0])('charges a fixed %s exactly once, independently of washing', (price) => {
    const current = { ...settings(), pigeonProtectionCost: price, washingSystemBase: 1200 };
    const input = { ...form(35), roofType: 'other', includesWashing: true };
    const baseline = calculateCanonicalPricing(input, current);
    const result = calculateCanonicalPricing({ ...input, includesPigeonProtection: true }, current);
    expect(result.breakdown.washing).toBe(1200);
    expect(result.breakdown.pigeonProtection).toBe(price);
    expect(result.breakdown.finalPrice - baseline.breakdown.finalPrice).toBeCloseTo(price);
    const quote = { ...result.system, breakdown: result.breakdown };
    expect(validateQuoteForSave(quote, current, result.breakdown)).toBe(true);
    expect(() => validateQuoteForSave(quote, { ...current, pigeonProtectionCost: price + 1 })).toThrow(/protection/);
    expect(() => validateQuoteForSave({ ...quote, roofType: 'concrete' }, current)).toThrow(/roof/);
  });

  test.each(['concrete', '', undefined, 'unknown'])('ignores stale selection for roof %s', (roofType) => {
    const input = { ...form(80, 'commercial'), roofType };
    const plain = calculateCanonicalPricing(input, settings());
    const result = calculateCanonicalPricing({ ...input, includesPigeonProtection: true }, settings());
    expect(result.system.includesPigeonProtection).toBe(false);
    expect(result.breakdown).toEqual(plain.breakdown);
  });
});

describe('canonical pricing engine', () => {
  test.each([[false, true], [true, false], [true, true], [false, false]])(
    'storage independently prices batteries=%s and boards=%s', (withBattery, withBoard) => {
      const current = settings();
      current.hybridBatteryInstallCost = 1000;
      current.batteries[0].cost = 4000;
      current.storageElectricalBoards = [{ id: 'board', name: 'Board', cost: 1200 }];
      const input = { ...form(30), inverterSystemType: 'hybrid', includesBatteries: true,
        selectedBatteries: withBattery ? [{ id: 'b', quantity: 2 }] : [],
        selectedStorageElectricalBoards: withBoard ? [{ id: 'board', quantity: 3 }] : [] };
      const result = calculateCanonicalPricing(input, current, { acKw: 15 });
      expect(result.hasBatteries).toBe(withBattery);
      expect(result.breakdown.batteries).toBe(withBattery ? 8000 : 0);
      expect(result.breakdown.storageElectricalBoards).toBe(withBoard ? 3600 : 0);
      expect(result.breakdown.labor).toBe(result.dcKw * 650 + (withBattery ? 1000 : 0));
      expect(validateQuoteForSave({ ...result.system, hasBatteries: result.hasBatteries, breakdown: result.breakdown }, current, result.breakdown)).toBe(true);
      const disabled = calculateCanonicalPricing({ ...input, includesBatteries: false }, current, { acKw: 15 });
      expect(disabled.breakdown.batteries).toBe(0);
      expect(disabled.breakdown.storageElectricalBoards).toBe(0);
      expect(result.breakdown.finalPrice - disabled.breakdown.finalPrice).toBe((withBattery ? 9000 : 0) + (withBoard ? 3600 : 0));
    }
  );
  test('delivery follows DC threshold and current independent admin prices', () => {
    const current = settings();
    current.panels[0].powerWatts = 1000;
    current.logisticsCost = 3300;
    current.logisticsCostCommercial = 7200;
    const calculate = (quantity, type = 'residential') => calculateCanonicalPricing(form(quantity, type), current, { acKw: 15 });
    expect(calculate(30).breakdown.logistics).toBe(3300);
    expect(calculate(30, 'commercial').breakdown.logistics).toBe(3300);
    expect(calculate(35).breakdown.logistics).toBe(3300);
    expect(calculate(36).breakdown.logistics).toBe(3300);
    const before = calculate(51);
    expect(before.system.systemType).toBe('commercial');
    expect(before.breakdown.logistics).toBe(7200);
    current.logisticsCostCommercial = 8100;
    const after = calculate(51);
    expect(after.breakdown.logistics).toBe(8100);
    expect(after.breakdown.totalCost - before.breakdown.totalCost).toBe(900);
    expect(after.breakdown.finalPrice - before.breakdown.finalPrice).toBe(900);
    expect(calculate(30).breakdown.logistics).toBe(3300);
    current.logisticsCostCommercial = 0;
    expect(calculate(51).breakdown.logistics).toBe(0);
    current.logisticsCostCommercial = '';
    expect(() => calculate(51)).toThrow('logisticsCostCommercial');
  });
  test.each([[34.99, 3300, 'residential'], [35, 3300, 'commercial'], [49.99, 3300, 'commercial'], [50, 3300, 'commercial'], [50.01, 7200, 'commercial']])(
    'delivery boundary at %s kW uses %s without changing system type', (dc, delivery, type) => {
      const current = settings();
      current.panels[0].powerWatts = 10;
      current.logisticsCost = 3300;
      current.logisticsCostCommercial = 7200;
      const result = calculateCanonicalPricing(form(Math.round(dc * 100)), current, { acKw: 15 });
      expect(result.dcKw).toBe(dc);
      expect(result.breakdown.logistics).toBe(delivery);
      expect(result.system.systemType).toBe(type);
      expect(result.breakdown.labor).toBe(dc * (type === 'commercial' ? 550 : 650));
      expect(result.breakdown.marginValue).toBe(type === 'commercial' ? dc * 630 : 21000);
    }
  );
  test('pricing rejects a battery from another hybrid inverter brand', () => {
    const current = settings();
    current.batteries[0].name = 'GROWATT 5kWh';
    const hybrid = { ...form(65), inverterSystemType: 'hybrid', includesBatteries: true };
    expect(() => calculateCanonicalPricing(hybrid, current, { acKw: 15 })).toThrow('מותג');
    current.invertersHybrid[0].name = 'GROWATT 20kW';
    expect(() => calculateCanonicalPricing(hybrid, current, { acKw: 15 })).not.toThrow();
  });
  test('storage board costs use current prices and quantities in totals and save validation', () => {
    const current = settings();
    current.storageElectricalBoards = [{ id: 'a', cost: 1200 }, { id: 'b', cost: 450 }];
    const hybrid = { ...form(65), inverterSystemType: 'hybrid', includesBatteries: true };
    const baseline = calculateCanonicalPricing(hybrid, current, { acKw: 15 });
    hybrid.selectedStorageElectricalBoards = [{ id: 'a', quantity: 2 }, { id: 'b', quantity: 3 }];
    const result = calculateCanonicalPricing(hybrid, current, { acKw: 15 });
    expect(result.breakdown.storageElectricalBoards).toBe(3750);
    expect(result.breakdown.finalPrice - baseline.breakdown.finalPrice).toBe(3750);
    expect(result.storageElectricalBoardDetailsList[0]).toMatchObject({ unitCost: 1200, totalCost: 2400 });
    const quote = { ...result.system, hasBatteries: true, breakdown: result.breakdown };
    expect(validateQuoteForSave(quote, current, result.breakdown)).toBe(true);
    current.storageElectricalBoards[0].cost = 1500;
    const updated = calculateCanonicalPricing(hybrid, current, { acKw: 15 });
    expect(updated.breakdown.storageElectricalBoards).toBe(4350);
    expect(() => validateQuoteForSave(quote, current, updated.breakdown)).toThrow();
    expect(calculateCanonicalPricing({ ...hybrid, includesBatteries: false }, current, { acKw: 15 }).breakdown.storageElectricalBoards).toBe(0);
    current.storageElectricalBoards[0].cost = '';
    expect(() => calculateCanonicalPricing(hybrid, current, { acKw: 15 })).toThrow('cost');
    current.storageElectricalBoards[0].cost = 0;
    expect(calculateCanonicalPricing(hybrid, current, { acKw: 15 }).breakdown.storageElectricalBoards).toBe(1350);
  });
  test.each([
    [22.5, 650, 34],
    [50, 650, 76],
    [50, 665, 75],
    [35, 650, 53],
    [34.99, 650, 53],
    [22.1, 650, 34],
    [16.9, 650, 26],
    [0.65, 650, 1],
  ])('target %s kWp with %sW panels resolves to %s whole panels', (target, watts, quantity) => {
    expect(panelQuantityForTargetDc(target, watts)).toBe(quantity);
    expect(quantity * watts / 1000).toBeLessThanOrEqual(target);
    expect((quantity + 1) * watts / 1000).toBeGreaterThan(target);
  });

  test('target DC resolves to an actual panel-derived DC used by commercial rule and pricing', () => {
    const current = settings();
    current.panels[0].powerWatts = 650;
    const quantity = panelQuantityForTargetDc(35, 650);
    const result = calculateCanonicalPricing(form(quantity), current, { acKw: 23.4 });
    expect(quantity).toBe(53);
    expect(result.dcKw).toBe(34.45);
    expect(result.system.systemType).toBe('residential');
    const increased = calculateCanonicalPricing(form(quantity + 1), current, { acKw: 23.4 });
    expect(increased.dcKw).toBe(35.1);
    expect(increased.system.systemType).toBe('commercial');
  });

  test.each([[null, 650], [0, 650], [-1, 650], [50, 0], [50, null], [0.5, 650]])(
    'invalid target/panel pair %p/%p is rejected',
    (target, watts) => expect(() => panelQuantityForTargetDc(target, watts)).toThrow()
  );
  test.each([
    [65, 34.645, 'residential'],
    [66, 35.178, 'commercial'],
    [100, 53.3, 'commercial'],
  ])('panel-derived DC for %s panels is %s and canonical type is %s', (quantity, dc, type) => {
    const result = calculateCanonicalPricing(form(quantity), settings(), { acKw: 15 });
    expect(result.dcKw).toBeCloseTo(dc, 8);
    expect(result.system.systemSizeKw).toBeCloseTo(dc, 8);
    expect(result.system.systemType).toBe(type);
  });

  test('53.3 kWp uses current commercial labor and profit settings', () => {
    const current = settings();
    const before = calculateCanonicalPricing(form(100), current, { acKw: 50 });
    expect(before.breakdown.labor).toBeCloseTo(29315, 8);
    expect(before.breakdown.marginValue).toBeCloseTo(33579, 8);
    current.laborPerKwCommercial = 700;
    current.profitCommercialPerKw = 800;
    const after = calculateCanonicalPricing(form(100), current, { acKw: 50 });
    expect(after.breakdown.labor).toBeCloseTo(37310, 8);
    expect(after.breakdown.marginValue).toBeCloseTo(42640, 8);
  });

  test('manual residential choice at commercial DC cannot restore residential pricing', () => {
    const result = calculateCanonicalPricing(form(100, 'residential'), settings(), { acKw: 50 });
    expect(result.system.systemType).toBe('commercial');
    expect(result.breakdown.labor).toBeCloseTo(29315, 8);
  });

  test('product price zero is accepted; missing product cost is blocked', () => {
    expect(calculateCanonicalPricing(form(65), settings(), { acKw: 15 }).breakdown.inverter).toBe(0);
    const broken = settings();
    delete broken.inverters[0].cost;
    expect(() => calculateCanonicalPricing(form(65), broken, { acKw: 15 })).toThrow('cost');
  });

  test.each([
    ['panels', 'panel'],
    ['inverters', 'inverter'],
  ])('an out-of-stock %s selection is blocked by canonical pricing', (catalogKey, label) => {
    const current = settings();
    current[catalogKey][0].inStock = false;
    expect(() => calculateCanonicalPricing(form(65), current, { acKw: 15 })).toThrow(`Selected ${label} is not in stock`);
  });

  test('an out-of-stock battery is blocked for a hybrid system', () => {
    const current = settings();
    current.batteries[0].inStock = false;
    const hybrid = {
      ...form(65),
      inverterSystemType: 'hybrid',
      includesBatteries: true,
    };
    expect(() => calculateCanonicalPricing(hybrid, current, { acKw: 15 })).toThrow('Selected battery is not in stock');
  });

  test('production meter surcharge comes from settings and accepts zero', () => {
    const productionMeterForm = { ...form(65), residentialTrack: 'production_meter' };
    const current = settings();
    current.productionMeterSurcharge = 1000;
    expect(calculateCanonicalPricing(productionMeterForm, current, { acKw: 15 }).breakdown.productionMeter).toBe(1000);
    current.productionMeterSurcharge = 0;
    expect(calculateCanonicalPricing(productionMeterForm, current, { acKw: 15 }).breakdown.productionMeter).toBe(0);
  });

  test('canonical DC ignores stale form systemSizeKw', () => {
    const stale = { ...form(100), systemSizeKw: 30 };
    expect(deriveCanonicalDc(stale, settings())).toBe(53.3);
    expect(calculateCanonicalPricing(stale, settings(), { acKw: 50 }).system.systemSizeKw).toBe(53.3);
  });
});
