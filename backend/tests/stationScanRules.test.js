const { assertStationTransition } = require('../services/caseWorkflowService');

describe('station scanners move cases with no stage conditions', () => {
  test('a ready case goes back to design or finishing', () => {
    expect(assertStationTransition('design', 'completed', 'design')).toEqual({ ok: true, same: false });
    expect(assertStationTransition('finishing', 'completed', 'finishing')).toEqual({ ok: true, same: false });
  });

  test('any open stage to any station, forward or back', () => {
    expect(assertStationTransition('design', 'finishing', 'design').ok).toBe(true);
    expect(assertStationTransition('finishing', 'waiting', 'finishing').ok).toBe(true);
    expect(assertStationTransition('reception', 'waiting', 'completed').ok).toBe(true);
  });

  test('re-scan at the same stage is acknowledged', () => {
    expect(assertStationTransition('design', 'design', 'design')).toEqual({ ok: true, same: true });
  });

  test('a delivered (exited) case is still refused', () => {
    expect(assertStationTransition('design', 'exited', 'design').ok).toBe(false);
  });
});
