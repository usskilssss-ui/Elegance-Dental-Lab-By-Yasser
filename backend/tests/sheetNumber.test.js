const { formatSheetNo, deliveryText, monthSequence } = require('../services/sheetNumber');

describe('printed sheet: number and delivery date', () => {
  test('3rd request of December → 3/12', () => {
    expect(formatSheetNo(3, 12)).toBe('3/12');
  });

  test('delivery date with and without time', () => {
    expect(deliveryText({ deliveryDate: '2026-12-05', deliveryTime: '14:00' })).toBe('05/12/2026 2:00 PM');
    expect(deliveryText({ deliveryDate: '2026-12-05' })).toBe('05/12/2026');
    expect(deliveryText({})).toBe('');
  });

  test('rank counts only earlier cases of the same Cairo month', async () => {
    const calls = [];
    const fake = { countDocuments: async (q) => { calls.push(q); return 2; } };
    const r = await monthSequence(fake, { _id: 'b', createdAt: '2026-12-02T10:00:00Z' });
    expect(r).toEqual({ seq: 3, month: 12 });
    expect(calls[0].$or[0].createdAt.$gte.toISOString()).toBe('2026-11-30T22:00:00.000Z'); // 1 Dec 00:00 Cairo
  });
});
