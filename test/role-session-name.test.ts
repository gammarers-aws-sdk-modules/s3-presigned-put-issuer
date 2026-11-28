import { PresignedPutIssuerRoleSessionNameError } from '../src';
import {
  assertRoleSessionNamePrefix,
  DEFAULT_ROLE_SESSION_NAME_PREFIX,
  roleSessionName,
} from '../src/core/role-session-name';

describe('roleSessionNamePrefix', () => {
  test('defaults to presigned-put', () => {
    expect(DEFAULT_ROLE_SESSION_NAME_PREFIX).toBe('presigned-put');
  });

  test.each([
    'presigned-put',
    'upload',
    'a',
    'A1_.@+=,-',
    '',
    'a'.repeat(27),
  ])('accepts %j', (prefix) => {
    expect(() => assertRoleSessionNamePrefix(prefix)).not.toThrow();
  });

  test.each([
    'bad prefix',
    'あ',
    'a/b',
    'a'.repeat(28),
  ])('rejects %j', (prefix) => {
    expect(() => assertRoleSessionNamePrefix(prefix)).toThrow(
      new PresignedPutIssuerRoleSessionNameError(
        `roleSessionNamePrefix is ${prefix}, expected a RoleSessionName matching /^[\\w+=,.@-]+$/ of at most 64 characters`,
      ),
    );
  });

  test('appends a uuid', () => {
    expect(roleSessionName('upload')).toMatch(
      /^upload-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});
