import { getStateFromPostcode } from '@/lib/validation/australia';

it.each([
  ['0800', 'NT'],
  ['0872', 'NT'],
  ['0200', 'ACT'],
  ['2600', 'ACT'],
  ['2905', 'ACT'],
  ['2000', 'NSW'],
  ['3000', 'VIC'],
  ['4305', 'QLD'],
  ['5000', 'SA'],
  ['6000', 'WA'],
  ['7000', 'TAS'],
])('%s is in %s', (postcode, state) => expect(getStateFromPostcode(postcode)).toBe(state));
