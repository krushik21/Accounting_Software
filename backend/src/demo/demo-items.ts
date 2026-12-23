/**
 * Made-up textile items for the testing button. The HSN codes are real codes from the official
 * list, but their 5% rate here is for testing only (docs/ACCOUNTING_INFO/CA_QUESTIONS.md).
 */
export const DEMO_RATE = { validFrom: '2025-09-22', gstRate: 5, gstTreatment: 'TAXABLE' as const };

export interface DemoItem {
  itemName: string;
  hsn: string;
  unit: 'Meter' | 'Kg';
  group: 'Products' | 'Raw Material';
  standardBuyingRate: number;
  standardSellingRate: number;
}

const item = (
  itemName: string,
  hsn: string,
  buy: number,
  sell: number,
  unit: DemoItem['unit'] = 'Meter',
  group: DemoItem['group'] = 'Products',
): DemoItem => ({
  itemName,
  hsn,
  unit,
  group,
  standardBuyingRate: buy,
  standardSellingRate: sell,
});

export const DEMO_ITEMS: DemoItem[] = [
  item('Polyester Dyed Fabric', '540752', 85, 110),
  item('Polyester Grey Fabric', '540761', 45, 60),
  item('Cotton Printed Fabric', '520852', 120, 155),
  item('Silk Fabric', '500720', 450, 560),
  item('Polyester Textured Yarn', '54023300', 130, 150, 'Kg', 'Raw Material'),
];
