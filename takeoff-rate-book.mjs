// Snapshot of public evidence used by this release. Unit rates are USD.
const districtWorkbook = 'https://www.vdot.virginia.gov/media/vdotvirginiagov/doing-business/technical-guidance-and-support/construction/items-codes/1YearDistrictAverages_acc.xlsx';
const adjustmentTable = 'https://www.vdot.virginia.gov/doing-business/technical-guidance-and-support/construction/adjustment-indices/';
const subdivisionWorkbook = 'https://www.cityofchesapeake.net/DocumentCenter/View/32458';

function subdivisionPipe(rate, diameter, row) {
  return {
    label: diameter + '-inch PVC water main', rate, unit: 'LF', date: '2026-06-17',
    title: 'Chesapeake · subdivision planning allowance', url: subdivisionWorkbook,
    note: 'Appendix 26, Water, row ' + row + '. City bond valuation for ' + diameter + '-inch PVC. Check pressure class, depth, bedding and local installed quotes before bid. The worksheet lists bedding separately.'
  };
}

function district(rate, unit, itemCode, note) {
  return {
    rate, unit, date: '2026-12-01', url: districtWorkbook,
    title: 'VDOT Richmond District · ' + itemCode,
    note: 'Public works bids, Aug 2025–Sep 2026. ' + note
  };
}

export const rateBook = {
  sidewalk: district(11.19, 'SF', '504SD20-0003',
    '4-inch concrete walk averaged $100.69/SY. Divide by 9 and round to cents for the SF rate. Published range $85–$105/SY. Confirm concrete thickness, base preparation and stone against the project detail and installer quote.'),
  hydrant: district(7887.50, 'EA', '520SD20-0162',
    'Published range $5,250–$14,550 each. Compare lead, valve, box, fittings and excavation to the quote before pricing those separately.'),
  gate6: district(3100.75, 'EA', '520SD20-0089',
    '6-inch gate valve and box. Published range $3,000–$3,365 each. Check hydrant and main quote inclusions.'),
  gate8: district(6548, 'EA', '520SD20-0090',
    '8-inch gate valve and box. Published minimum and maximum both $6,548. Seek a second local comparison.'),
  asphaltSurface: district(250, 'TON', '315SD20-0007',
    'SM-9.5A. Published minimum and maximum both $250 per US ton. Confirm plant, delivery distance and tonnage with the paving contractor.'),
  asphaltBase: district(230.98, 'TON', '315SD20-0010',
    'BM-25.0 base mix. Published range $166.70–$666.40 per US ton. Check placement quantity, haul and section.'),
  stoneBase: {
    rate: 54.80, unit: 'TON', date: '2026-07-22', title: 'VDOT Prince George · 308SD20-0012',
    url: 'https://www.vdot.virginia.gov/media/vdotvirginiagov/doing-business/business-opportunities/highway-contractors/bidding/260722tabs_acc.pdf#page=174',
    note: 'Nearby roundabout, 2,994 US tons of #21B aggregate base. Confirm quarry, trucking and installed basis with supplier and contractor.'
  },
  water6: subdivisionPipe(44.20, 6, 204),
  water8: subdivisionPipe(48.30, 8, 205),
  siltFenceA: district(4.78, 'LF', '303SD20-0034',
    'Temporary Type A silt fence. Published range $2.25–$21.10/LF. Neighboring Prince George bid $4.00/LF for 3,045 LF. Compare new fence by phase and separate fence reused or relocated.'),
  "structure:DI-3B, L=8'": district(10000, 'EA', '302SD20-0313',
    'DI-3B with an 8-foot opening. Published minimum and maximum both $10,000. Check inlet depth, grate and excavation.'),
  "structure:DI-3B, L=6'": district(7826.39, 'EA', '302SD20-0312',
    'DI-3B with a 6-foot opening. Published range $7,675–$9,000 each. Check structure depth and cover.'),
  "structure:DI-3C, L=8'": district(8035, 'EA', '302SD20-0330',
    'DI-3C with an 8-foot opening. Published minimum and maximum both $8,035. Check structure depth and cover.'),
  "structure:DI-3A, L=2.5'": district(5998.75, 'EA', '302SD20-0309',
    'Comparable standard DI-3A. Published range $5,840–$6,475. The bid description omits opening length. Confirm dimensions and depth before bid.'),
  storm8: {
    rate: 225.60, unit: 'LF', date: '2026-07-22',
    title: 'VDOT Prince George · 302SD20-0135',
    url: 'https://www.vdot.virginia.gov/media/vdotvirginiagov/doing-business/business-opportunities/highway-contractors/bidding/260722tabs_acc.pdf#page=172',
    note: 'A Prince George roundabout priced 182 LF of 30 × 19-inch elliptical concrete pipe. Confirm class, profile, bedding and trench conditions.'
  }
};

const itemLabels = {
  sidewalk: '4-inch concrete sidewalk', hydrant: 'Fire hydrant', gate6: '6-inch gate valve and box',
  gate8: '8-inch gate valve and box', asphaltSurface: 'SM-9.5A asphalt surface',
  asphaltBase: 'BM-25.0 asphalt base', stoneBase: '#21B aggregate base',
  storm8: '30 × 19-inch elliptical concrete pipe', siltFenceA: 'Temporary Type A silt fence'
};
for (const [key, item] of Object.entries(rateBook)) {
  if (!item.label) item.label = itemLabels[key] || key.replace('structure:', 'Drop inlet ');
}

export const marketSignals = [
  {
    label: 'Virginia asphalt binder · PG 64-S-22', value: '$738.13', unit: 'per US ton of binder',
    date: '2026-12-01', source: 'VDOT asphalt index', url: adjustmentTable,
    note: 'December 2025 was $586.88. Use the change only on the binder share of a comparable mix. Finished asphalt includes aggregate, production, hauling and placement.'
  },
  {
    label: 'Virginia fuel adjustment index', value: '$5.53', unit: 'per gallon',
    date: '2026-12-01', source: 'VDOT fuel index', url: adjustmentTable,
    note: 'Check the fuel date and surcharge on a dated hauling quote. A delivered price may already cover the change.'
  },
  {
    label: 'US ready-mix concrete', value: '397.341', unit: 'producer price index (1982 = 100)',
    date: '2026-11', source: 'BLS via FRED · WPU1333', url: 'https://fred.stlouisfed.org/series/WPU1333',
    note: 'October was 394.188, a 0.8% monthly increase. This national material index helps check a supplier quote. Local delivery and installation are separate.'
  }
];
