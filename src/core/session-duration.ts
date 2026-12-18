import { PresignedPutIssuerSessionDurationError } from './errors';

/** STS rejects `DurationSeconds` below this value. */
export const SESSION_FLOOR_SECONDS = 900;

/** Default role-chain session cap. A non-chained role can raise it. */
export const DEFAULT_MAX_SESSION_SECONDS = 3600;

/**
 * Rejects a `maxSessionSeconds` that STS cannot use as a role-session cap.
 *
 * @param maxSessionSeconds Upper bound for `expiresInSeconds`.
 * @throws PresignedPutIssuerSessionDurationError The value is below 900 or not an integer.
 */
export const assertMaxSessionSeconds = (maxSessionSeconds: number): void => {
  if (Number.isInteger(maxSessionSeconds) && maxSessionSeconds >= SESSION_FLOOR_SECONDS) {
    return;
  }

  throw new PresignedPutIssuerSessionDurationError(
    `maxSessionSeconds is ${maxSessionSeconds}, expected an integer greater than or equal to ${SESSION_FLOOR_SECONDS}`,
  );
};

const assertExpiresInSeconds = (expiresInSeconds: number, maxSessionSeconds: number): void => {
  if (
    Number.isInteger(expiresInSeconds)
    && expiresInSeconds >= 1
    && expiresInSeconds <= maxSessionSeconds
  ) {
    return;
  }

  throw new PresignedPutIssuerSessionDurationError(
    `expiresInSeconds is ${expiresInSeconds}, expected an integer greater than or equal to 1 and less than or equal to maxSessionSeconds`,
  );
};

/**
 * STS `DurationSeconds` for one AssumeRole.
 *
 * A shorter URL lifetime still requests the STS floor.
 * `expiresInSeconds` must fit in `maxSessionSeconds`, because the session cannot outlive that cap.
 *
 * @param input URL lifetime and the role session max, in seconds.
 * @returns Duration to send as `DurationSeconds`.
 * @throws PresignedPutIssuerSessionDurationError A limit is not an integer in range.
 */
export const sessionDurationSeconds = (
  input: {
    readonly expiresInSeconds: number;
    readonly maxSessionSeconds: number;
  },
): number => {
  assertMaxSessionSeconds(input.maxSessionSeconds);
  assertExpiresInSeconds(input.expiresInSeconds, input.maxSessionSeconds);
  return Math.max(SESSION_FLOOR_SECONDS, input.expiresInSeconds);
};
