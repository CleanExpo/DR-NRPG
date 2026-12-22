import { sameAnswers } from '@/lib/forms/same-answers';

describe('sameAnswers', () => {
  const stored = {
    id: 'C1',
    suburb: 'Ipswich',
    postcode: '4305',
    phone: null,
    incidentDate: new Date('2026-12-19T23:30:00.000Z'),
    isOngoing: false,
  };

  it('accepts the same answers, with an empty box and a missing one read alike', () => {
    expect(
      sameAnswers(
        { suburb: 'Ipswich', postcode: '4305', phone: '', incidentDate: new Date('2026-12-19T23:30:00Z'), isOngoing: false },
        stored
      )
    ).toBe(true);
  });

  it.each([
    ['postcode', '4350'],
    ['phone', '0400 000 000'],
    ['incidentDate', new Date('2026-12-20T23:30:00Z')],
    ['isOngoing', true],
  ])('a different %s is a correction', (key, value) => {
    expect(sameAnswers({ ...stored, [key]: value }, stored)).toBe(false);
  });
});
