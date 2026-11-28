import { randomUUID } from 'node:crypto';
import { PresignedPutIssuerRoleSessionNameError } from './errors';

/** Default `RoleSessionName` prefix. */
export const DEFAULT_ROLE_SESSION_NAME_PREFIX = 'presigned-put';

const ROLE_SESSION_NAME_MAX_LENGTH = 64;
const ROLE_SESSION_NAME_PATTERN = /^[\w+=,.@-]+$/;
const ROLE_SESSION_UUID = '00000000-0000-4000-8000-000000000000';

/**
 * Rejects a prefix that cannot form an STS `RoleSessionName`.
 *
 * The name is the prefix, a hyphen, and a UUID. STS allows at most 64 characters in `[\w+=,.@-]`.
 *
 * @param prefix Session name prefix without the UUID suffix.
 * @throws PresignedPutIssuerRoleSessionNameError The composed name is too long or contains other characters.
 */
export const assertRoleSessionNamePrefix = (prefix: string): void => {
  const sessionName = `${prefix}-${ROLE_SESSION_UUID}`;

  if (
    sessionName.length <= ROLE_SESSION_NAME_MAX_LENGTH
    && ROLE_SESSION_NAME_PATTERN.test(sessionName)
  ) {
    return;
  }

  throw new PresignedPutIssuerRoleSessionNameError(
    `roleSessionNamePrefix is ${prefix}, expected a RoleSessionName matching `
    + `${ROLE_SESSION_NAME_PATTERN} of at most ${ROLE_SESSION_NAME_MAX_LENGTH} characters`,
  );
};

/**
 * @param prefix Validated session name prefix.
 * @returns `RoleSessionName` for one AssumeRole call.
 */
export const roleSessionName = (prefix: string): string => `${prefix}-${randomUUID()}`;
