import {
  buildConsentedOfflineMap,
  hasAllRegisteredSeatsConsent,
  hasBoundSeatConsent,
  parseConsentedOfflineSeats,
} from './assignment-offline-consent';

describe('assignment-offline-consent', () => {
  const validSeat = {
    sessionId: 'sess-1',
    attendanceId: 'att-1',
    updatedAtMs: 1700000000000,
  };

  it('parses valid consented offline seats and binds consent to attendanceId and updatedAtMs', () => {
    const raw = [
      {
        userId: 'u-1',
        courseId: 'c-1',
        sessionIds: ['sess-2', 'sess-1', 'sess-1'],
        seats: [validSeat],
      },
      { invalid: true },
    ];

    const parsed = parseConsentedOfflineSeats(raw);
    expect(parsed).toEqual([
      {
        userId: 'u-1',
        courseId: 'c-1',
        sessionIds: ['sess-1', 'sess-2'],
        seats: [validSeat],
      },
    ]);

    const map = buildConsentedOfflineMap(raw);
    const entry = map.get('u-1:c-1');
    expect(hasBoundSeatConsent(true, entry, validSeat)).toBe(true);
    expect(hasAllRegisteredSeatsConsent(true, entry, [validSeat])).toBe(true);
  });

  it('fails closed on missing, stale, or ambiguous offline seat consent', () => {
    const raw = [
      {
        userId: 'u-1',
        courseId: 'c-1',
        sessionIds: ['sess-1'],
        seats: [validSeat],
      },
      {
        userId: 'u-2',
        courseId: 'c-1',
        sessionIds: ['sess-1'],
      },
    ];
    const map = buildConsentedOfflineMap(raw);

    expect(hasBoundSeatConsent(false, map.get('u-1:c-1'), validSeat)).toBe(
      false,
    );
    expect(hasBoundSeatConsent(true, undefined, validSeat)).toBe(false);
    expect(
      hasBoundSeatConsent(true, map.get('u-1:c-1'), {
        ...validSeat,
        updatedAtMs: validSeat.updatedAtMs + 1,
      }),
    ).toBe(false);
    expect(
      hasBoundSeatConsent(true, map.get('u-1:c-1'), {
        ...validSeat,
        attendanceId: 'att-other',
      }),
    ).toBe(false);
    expect(hasBoundSeatConsent(true, map.get('u-2:c-1'), validSeat)).toBe(
      false,
    );
    expect(
      hasAllRegisteredSeatsConsent(true, map.get('u-1:c-1'), [
        validSeat,
        { sessionId: 'sess-2', attendanceId: 'att-2', updatedAtMs: 123 },
      ]),
    ).toBe(false);
  });
});
