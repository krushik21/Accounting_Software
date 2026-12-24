export const IMPORT_KINDS = [
  'customers',
  'suppliers',
  'items',
  'opening-receivables',
  'opening-payables',
  'opening-stock',
  'journals',
] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export interface Column {
  key: string;
  header: string;
  required?: boolean;
  help: string;
  example: string;
}

const party: Column[] = [
  { key: 'type', header: 'Type', help: 'Company, Individual or Partnership. Empty = Company', example: 'Company' },
  { key: 'gstType', header: 'GST type', help: 'Registered, Unregistered, Composition, SEZ, Overseas. Empty = Registered when a GSTIN is given, else Unregistered', example: 'Registered' },
  { key: 'gstin', header: 'GSTIN', help: '15 characters; needed for registered parties', example: '24AAACR5055K1ZD' },
  { key: 'pan', header: 'PAN', help: 'Only when there is no GSTIN', example: '' },
  { key: 'line1', header: 'Address line 1', required: true, help: 'Billing address', example: '12 Ring Road' },
  { key: 'line2', header: 'Address line 2', help: '', example: 'Near Textile Market' },
  { key: 'city', header: 'City', required: true, help: '', example: 'Surat' },
  { key: 'state', header: 'State', required: true, help: 'State name or its 2-digit GST code (see Allowed values)', example: 'Gujarat' },
  { key: 'pincode', header: 'PIN code', required: true, help: '6 digits', example: '395002' },
  { key: 'contact', header: 'Contact name', help: 'Needed when a mobile or email is given', example: 'Ramesh Shah' },
  { key: 'mobile', header: 'Mobile', help: '10 digits', example: '9876543210' },
  { key: 'email', header: 'Email', help: '', example: 'accounts@example.com' },
];

const billColumns = (party: string, example: string): Column[] => [
  { key: 'name', header: party, required: true, help: `Name of a ${party.toLowerCase()} already added here`, example },
  { key: 'billNo', header: 'Bill number', required: true, help: 'Its number in the old books', example: 'OLD-112' },
  { key: 'billDate', header: 'Bill date', required: true, help: 'DD-MM-YYYY', example: '10-02-2026' },
  { key: 'dueDate', header: 'Due date', help: 'DD-MM-YYYY. Empty = the bill date', example: '12-03-2026' },
  { key: 'amount', header: 'Unpaid amount', required: true, help: 'Only what is still unpaid, in rupees', example: '40000' },
];

export const COLUMNS: Record<ImportKind, Column[]> = {
  customers: [
    { key: 'name', header: 'Name', required: true, help: 'Customer name; must be new', example: 'Meera Garments' },
    { key: 'group', header: 'Customer group', help: 'Empty = the company default', example: '' },
    { key: 'territory', header: 'Territory', help: 'Empty = the company default', example: '' },
    ...party,
    { key: 'creditLimit', header: 'Credit limit', help: 'Rupees, optional', example: '500000' },
  ],
  suppliers: [
    { key: 'name', header: 'Name', required: true, help: 'Supplier name; must be new', example: 'Ramesh Textile Mills' },
    { key: 'group', header: 'Supplier group', required: true, help: 'One of your supplier groups (see Allowed values)', example: '' },
    ...party,
  ],
  'opening-receivables': billColumns('Customer', 'Meera Garments'),
  'opening-payables': billColumns('Supplier', 'Ramesh Textile Mills'),
  journals: [
    { key: 'name', header: 'Entry', required: true, help: 'Your own number for the entry: rows with the same value make one entry', example: '1' },
    { key: 'date', header: 'Date', required: true, help: 'DD-MM-YYYY. Enough on the first row of an entry', example: '01-04-2026' },
    { key: 'account', header: 'Account', required: true, help: 'One of your accounts (see Allowed values)', example: '' },
    { key: 'debit', header: 'Debit', help: 'Rupees. Give debit or credit, not both', example: '500' },
    { key: 'credit', header: 'Credit', help: 'Rupees', example: '' },
    { key: 'note', header: 'Note', help: 'The first note of an entry also becomes the note of the whole entry', example: 'Bank charges' },
    { key: 'kind', header: 'Kind', help: 'Journal, Contra, Depreciation or Opening. Empty = Journal. For Opening the Temporary Opening side is added by itself', example: '' },
  ],
  'opening-stock': [
    { key: 'name', header: 'Item', required: true, help: 'Name or code of an item already added here', example: 'Cotton grey cloth 60 inch' },
    { key: 'warehouse', header: 'Warehouse', required: true, help: 'One of your warehouses', example: '' },
    { key: 'unit', header: 'Unit', help: 'Empty = the unit the item is stocked in', example: '' },
    { key: 'lot', header: 'Lot number', help: 'Only for items tracked by lot', example: '' },
    { key: 'qty', header: 'Quantity', required: true, help: '', example: '500' },
    { key: 'rate', header: 'Rate', required: true, help: 'Purchase rate of one unit, before GST', example: '100' },
    { key: 'asOnDate', header: 'As on date', help: 'DD-MM-YYYY. Empty = the day the books start', example: '' },
  ],
  items: [
    { key: 'name', header: 'Item name', required: true, help: 'Must be new', example: 'Cotton grey cloth 60 inch' },
    { key: 'code', header: 'Item code', help: 'Empty = numbered automatically', example: '' },
    { key: 'type', header: 'Type', help: 'Goods or Service. Empty = Goods', example: 'Goods' },
    { key: 'group', header: 'Item group', required: true, help: 'One of your item groups', example: '' },
    { key: 'unit', header: 'Unit', help: 'Unit stock is counted in; needed for goods', example: 'Meter' },
    { key: 'hsn', header: 'HSN code', required: true, help: 'A code already added under HSN codes, with its GST rate', example: '520812' },
    { key: 'sellingRate', header: 'Selling rate', help: 'Rupees, optional', example: '120' },
    { key: 'buyingRate', header: 'Buying rate', help: 'Rupees, optional', example: '95' },
    { key: 'description', header: 'Description', help: '', example: '' },
  ],
};

/** GST state codes by the name people type. */
export const STATES: Record<string, string> = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa',
  '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
  '97': 'Other Territory',
};
