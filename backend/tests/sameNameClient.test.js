jest.mock('../models/User', () => ({
  find: () => ({
    select: () => ({
      lean: async () => [
        { _id: 'u1', fullName: 'محمد أحمد', role: 'student' },
        { _id: 'u2', fullName: 'د. سامي', role: 'doctor' },
      ],
    }),
  }),
}));
const { findSameNameClient, sameNameMessage } = require('../services/clientDirectoryPolicy');

describe('one client name = one account', () => {
  test('a second student with the same name is found (spelling and spaces normalized)', async () => {
    expect(await findSameNameClient('محمد  احمد')).toMatchObject({ _id: 'u1' });
  });
  test('a name with something extra is a different person', async () => {
    expect(await findSameNameClient('محمد أحمد - 0101')).toBeNull();
  });
  test('renaming an account to its own name is fine', async () => {
    expect(await findSameNameClient('محمد أحمد', 'u1')).toBeNull();
  });
  test('the message tells how to tell them apart', () => {
    expect(sameNameMessage('محمد أحمد')).toContain('محمد أحمد - 0101');
  });
});
