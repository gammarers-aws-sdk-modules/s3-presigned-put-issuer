import { PresignedPutIssuerSessionDurationError } from '../src';
import {
  DEFAULT_MAX_SESSION_SECONDS,
  SESSION_FLOOR_SECONDS,
  sessionDurationSeconds,
} from '../src/core/session-duration';

describe('sessionDurationSeconds', () => {
  test('uses a 900 second floor and a 3600 second default max', () => {
    expect(SESSION_FLOOR_SECONDS).toBe(900);
    expect(DEFAULT_MAX_SESSION_SECONDS).toBe(3600);
  });

  test.each([
    [1, 3600, 900],
    [899, 3600, 900],
    [900, 3600, 900],
    [901, 3600, 901],
    [3600, 3600, 3600],
    [1, 900, 900],
    [900, 900, 900],
  ])('expiresInSeconds %i and maxSessionSeconds %i request %i', (expiresInSeconds, maxSessionSeconds, expected) => {
    expect(sessionDurationSeconds({ expiresInSeconds, maxSessionSeconds })).toBe(expected);
  });

  test.each([
    0,
    -1,
    899,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])('rejects maxSessionSeconds %p', (maxSessionSeconds) => {
    const run = () => sessionDurationSeconds({ expiresInSeconds: 1, maxSessionSeconds });

    expect(run).toThrow(PresignedPutIssuerSessionDurationError);
    expect(run).toThrow(
      `maxSessionSeconds is ${maxSessionSeconds}, expected an integer greater than or equal to 900`,
    );
  });

  test.each([
    0,
    -1,
    1.5,
    3601,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])('rejects expiresInSeconds %p', (expiresInSeconds) => {
    const run = () => sessionDurationSeconds({ expiresInSeconds, maxSessionSeconds: 3600 });

    expect(run).toThrow(PresignedPutIssuerSessionDurationError);
    expect(run).toThrow(
      `expiresInSeconds is ${expiresInSeconds}, expected an integer greater than or equal to 1 and less than or equal to maxSessionSeconds`,
    );
  });

  test('reports maxSessionSeconds when both limits are out of range', () => {
    expect(() => sessionDurationSeconds({ expiresInSeconds: 0, maxSessionSeconds: 1 })).toThrow(
      'maxSessionSeconds is 1, expected an integer greater than or equal to 900',
    );
  });
});
