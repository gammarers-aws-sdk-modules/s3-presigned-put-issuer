import { AssumeRoleCommand, STSClient } from '@aws-sdk/client-sts';
import { mockClient } from 'aws-sdk-client-mock';
import 'aws-sdk-client-mock-jest';
import {
  S3PresignedPutIssuer,
  type PresignedPutIssuerOptions,
  PresignedPutIssuerCredentialError,
  PresignedPutIssuerRoleSessionNameError,
  PresignedPutIssuerSessionDurationError,
} from '../src';

const stsMock = mockClient(STSClient);

const roleArn = 'arn:aws:iam::123456789012:role/UploadSigner';
const assumedAccessKeyId = 'ASIAIOSFODNN7EXAMPLE';
const assumedSecretAccessKey = 'assumedSecretAccessKeyValue1';
const assumedSessionToken = 'session-token';

const s3ClientConfig = {
  region: 'us-east-1',
};

const issueInput = {
  bucket: 'example-bucket',
  key: 'folder/file.txt',
  expiresInSeconds: 100,
};

const issuer = (
  options: Pick<PresignedPutIssuerOptions, 'maxSessionSeconds' | 'roleSessionNamePrefix' | 'stsClientConfig'> = {},
): S3PresignedPutIssuer => new S3PresignedPutIssuer({
  signerRoleArn: roleArn,
  s3ClientConfig,
  ...options,
});

const stsClientOf = (target: S3PresignedPutIssuer): STSClient => {
  const signing = (target as unknown as {
    signing: { kind: 'role'; stsClient: STSClient };
  }).signing;
  return signing.stsClient;
};

describe('signer role', () => {
  beforeEach(() => {
    stsMock.reset();
    stsMock.on(AssumeRoleCommand).resolves({
      Credentials: {
        AccessKeyId: assumedAccessKeyId,
        SecretAccessKey: assumedSecretAccessKey,
        SessionToken: assumedSessionToken,
        Expiration: new Date(Date.now() + 3_600_000),
      },
    });
  });

  test.each([
    [100, 3600, 900],
    [1800, 3600, 1800],
    [3600, 3600, 3600],
    [4000, 7200, 4000],
  ])(
    'expiresInSeconds %i and maxSessionSeconds %i request DurationSeconds %i',
    async (expiresInSeconds, maxSessionSeconds, durationSeconds) => {
      await issuer({ maxSessionSeconds }).issue({
        ...issueInput,
        expiresInSeconds,
      });

      expect(stsMock).toHaveReceivedCommandWith(AssumeRoleCommand, {
        RoleArn: roleArn,
        DurationSeconds: durationSeconds,
      });
    },
  );

  test('uses the default session name prefix', async () => {
    await issuer().issue(issueInput);

    expect(stsMock).toHaveReceivedCommandWith(AssumeRoleCommand, {
      RoleSessionName: expect.stringMatching(
        /^presigned-put-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      ),
    });
  });

  test('uses a caller session name prefix', async () => {
    await issuer({ roleSessionNamePrefix: 'upload' }).issue(issueInput);

    expect(stsMock).toHaveReceivedCommandWith(AssumeRoleCommand, {
      RoleSessionName: expect.stringMatching(
        /^upload-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      ),
    });
  });

  test('signs with the assumed credentials', async () => {
    const issued = await issuer({ stsClientConfig: { region: 'us-east-1' } }).issue(issueInput);
    const params = new URL(issued.url).searchParams;

    expect(params.get('X-Amz-Credential')).toContain(assumedAccessKeyId);
    expect(params.get('X-Amz-Security-Token')).toBe(assumedSessionToken);
    expect(params.get('X-Amz-Expires')).toBe('100');
  });

  test('reuses the STS client', async () => {
    const target = issuer();
    const stsClient = stsClientOf(target);

    await target.issue(issueInput);
    await target.issue(issueInput);

    expect(stsClientOf(target)).toBe(stsClient);
    expect(stsMock).toHaveReceivedCommandTimes(AssumeRoleCommand, 2);
  });

  test('rounds expiresAt to the assumed credential expiration', async () => {
    const expiration = new Date(Date.now() + 30_000);
    stsMock.on(AssumeRoleCommand).resolves({
      Credentials: {
        AccessKeyId: assumedAccessKeyId,
        SecretAccessKey: assumedSecretAccessKey,
        SessionToken: assumedSessionToken,
        Expiration: expiration,
      },
    });
    const issued = await issuer().issue({
      ...issueInput,
      expiresInSeconds: 3600,
    });

    expect(new URL(issued.url).searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(issued.expiresAt.getTime()).toBe(expiration.getTime());
  });

  test('uses the URL lifetime when AssumeRole omits expiration', async () => {
    stsMock.on(AssumeRoleCommand).resolves({
      Credentials: {
        AccessKeyId: assumedAccessKeyId,
        SecretAccessKey: assumedSecretAccessKey,
        SessionToken: assumedSessionToken,
        Expiration: undefined,
      },
    });
    const before = Date.now();
    const issued = await issuer().issue(issueInput);
    const after = Date.now();

    expect(issued.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 100_000);
    expect(issued.expiresAt.getTime()).toBeLessThanOrEqual(after + 100_000);
  });

  test('does not assume a role when expiresInSeconds is above the max', async () => {
    const target = issuer();

    await expect(target.issue({
      ...issueInput,
      expiresInSeconds: 3601,
    })).rejects.toBeInstanceOf(PresignedPutIssuerSessionDurationError);
    expect(stsMock).not.toHaveReceivedCommand(AssumeRoleCommand);
  });

  test('rejects a session name prefix STS will not accept', () => {
    expect(() => issuer({ roleSessionNamePrefix: 'bad prefix' })).toThrow(
      PresignedPutIssuerRoleSessionNameError,
    );
  });

  // Credentials lists every field as required with type `T | undefined`.
  // A field the service omits is passed as undefined.
  test.each([
    [
      'credentials',
      () => {
        stsMock.on(AssumeRoleCommand).resolves({});
      },
    ],
    [
      'AccessKeyId',
      () => {
        stsMock.on(AssumeRoleCommand).resolves({
          Credentials: {
            AccessKeyId: undefined,
            SecretAccessKey: assumedSecretAccessKey,
            SessionToken: assumedSessionToken,
            Expiration: undefined,
          },
        });
      },
    ],
    [
      'SecretAccessKey',
      () => {
        stsMock.on(AssumeRoleCommand).resolves({
          Credentials: {
            AccessKeyId: assumedAccessKeyId,
            SecretAccessKey: undefined,
            SessionToken: assumedSessionToken,
            Expiration: undefined,
          },
        });
      },
    ],
    [
      'SessionToken',
      () => {
        stsMock.on(AssumeRoleCommand).resolves({
          Credentials: {
            AccessKeyId: assumedAccessKeyId,
            SecretAccessKey: assumedSecretAccessKey,
            SessionToken: '',
            Expiration: undefined,
          },
        });
      },
    ],
  ])('rejects AssumeRole output missing %s', async (_missing, arrange) => {
    arrange();

    await expect(issuer().issue(issueInput)).rejects.toBeInstanceOf(PresignedPutIssuerCredentialError);
  });

  test('keeps the secret out of the credential error', async () => {
    stsMock.on(AssumeRoleCommand).resolves({
      Credentials: {
        AccessKeyId: assumedAccessKeyId,
        SecretAccessKey: assumedSecretAccessKey,
        SessionToken: undefined,
        Expiration: undefined,
      },
    });

    await expect(issuer().issue(issueInput)).rejects.toThrow(
      new PresignedPutIssuerCredentialError('AssumeRole did not return SessionToken'),
    );
  });
});
