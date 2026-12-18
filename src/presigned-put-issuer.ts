import {
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import {
  STSClient,
  type STSClientConfig,
} from '@aws-sdk/client-sts';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { AwsCredentialIdentity } from '@aws-sdk/types';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import {
  assumeSignerRole,
  type SignerCredentials,
} from './core/assume-role';
import { assertContentLength } from './core/content-length';
import { normalizeMetadata } from './core/metadata';
import {
  assertRoleSessionNamePrefix,
  DEFAULT_ROLE_SESSION_NAME_PREFIX,
  roleSessionName,
} from './core/role-session-name';
import {
  assertMaxSessionSeconds,
  DEFAULT_MAX_SESSION_SECONDS,
  sessionDurationSeconds,
} from './core/session-duration';

// Browsers do not send the empty-payload CRC32 that WHEN_SUPPORTED adds to a presigned PUT.
const REQUEST_CHECKSUM_WHEN_REQUIRED = 'WHEN_REQUIRED' as const;

// S3 PutObject accepts only '*' for If-None-Match create-if-absent.
const IF_NONE_MATCH_CREATE = '*';

// Bound AssumeRole and any later SDK HTTP so a hung endpoint cannot stall issue() indefinitely.
const HTTP_CONNECTION_TIMEOUT_MS = 5_000;
const HTTP_REQUEST_TIMEOUT_MS = 30_000;

export interface PresignedPutIssuerOptions {
  /**
   * Role that should sign the URL.
   * Omit it to sign with the credentials on `s3ClientConfig`.
   */
  readonly signerRoleArn?: string;
  /**
   * Upper bound for `expiresInSeconds`.
   * The default is 3600 seconds, the role-chain maximum. Raise it when the signer role is assumed directly.
   */
  readonly maxSessionSeconds?: number;
  /** Client settings for `AssumeRole`, including the caller credentials. Used only when `signerRoleArn` is set. */
  readonly stsClientConfig?: STSClientConfig;
  /** Region and request handler for the signing client. Its credentials sign the URL only when `signerRoleArn` is omitted. */
  readonly s3ClientConfig?: S3ClientConfig;
  /**
   * Prefix of the STS `RoleSessionName`. The default is `presigned-put`.
   */
  readonly roleSessionNamePrefix?: string;
}

export interface IssuePutInput {
  /** Bucket name. */
  readonly bucket: string;
  /** Object key. */
  readonly key: string;
  /** Lifetime of the signed URL, in seconds. Must fit in `maxSessionSeconds`. */
  readonly expiresInSeconds: number;
  /** Locked into the signature. The client must send the same value. */
  readonly contentDisposition?: string;
  /** Locked into the signature. The client must send the same value. */
  readonly contentType?: string;
  /** Object size in bytes. Locked into the signature as `Content-Length`. A non-negative safe integer. */
  readonly contentLength?: number;
  /** When true, signs `If-None-Match: *`. An existing key then fails with 412. */
  readonly preventOverwrite?: boolean;
  /** `x-amz-meta-*` values. Printable ASCII only. */
  readonly metadata?: Record<string, string>;
}

export interface IssuedPut {
  /** Presigned PUT URL. */
  readonly url: string;
  /** HTTP method. */
  readonly method: 'PUT';
  /** Headers the client must send with the PUT. */
  readonly headers: Record<string, string>;
  /** The earlier of the URL lifetime and the signing credentials' expiration. */
  readonly expiresAt: Date;
}

interface ClientSigning {
  readonly kind: 'client';
  readonly client: S3Client;
}

interface RoleSigning {
  readonly kind: 'role';
  readonly roleArn: string;
  readonly stsClient: STSClient;
  readonly s3ClientConfig?: S3ClientConfig;
}

/**
 * Issues one presigned S3 PUT URL.
 *
 * Without `signerRoleArn`, one S3 client signs every URL.
 * With `signerRoleArn`, one STS client assumes that role on each call, and a new S3 client signs with the temporary credentials.
 * Request checksum calculation stays `WHEN_REQUIRED`.
 */
export class S3PresignedPutIssuer {
  private readonly signing: ClientSigning | RoleSigning;
  private readonly maxSessionSeconds: number;
  private readonly roleSessionNamePrefix: string;

  /**
   * @param options Signer role, session cap, and client settings.
   * @throws PresignedPutIssuerSessionDurationError `maxSessionSeconds` is below 900 or not an integer.
   * @throws PresignedPutIssuerRoleSessionNameError `roleSessionNamePrefix` cannot form an STS session name.
   */
  public constructor(options: PresignedPutIssuerOptions = {}) {
    const maxSessionSeconds = options.maxSessionSeconds ?? DEFAULT_MAX_SESSION_SECONDS;
    assertMaxSessionSeconds(maxSessionSeconds);
    this.maxSessionSeconds = maxSessionSeconds;
    this.roleSessionNamePrefix = options.roleSessionNamePrefix ?? DEFAULT_ROLE_SESSION_NAME_PREFIX;
    assertRoleSessionNamePrefix(this.roleSessionNamePrefix);
    this.signing = signingFrom(options);
  }

  /**
   * Signs one PUT.
   *
   * `X-Amz-Expires` stays `expiresInSeconds`. `expiresAt` may be earlier when the signing credentials expire first.
   *
   * @param input Object location, lifetime, and headers to lock into the signature.
   * @returns The URL, the headers the client must send, and when the URL stops being usable.
   * @throws PresignedPutIssuerSessionDurationError `expiresInSeconds` is outside the session limits.
   * @throws PresignedPutIssuerContentLengthError `contentLength` is not a non-negative safe integer.
   * @throws PresignedPutIssuerMetadataKeyError A metadata key cannot be stored.
   * @throws PresignedPutIssuerMetadataValueError A metadata value is not printable ASCII.
   * @throws PresignedPutIssuerCredentialError AssumeRole did not return usable credentials.
   */
  public async issue(input: IssuePutInput): Promise<IssuedPut> {
    const durationSeconds = sessionDurationSeconds({
      expiresInSeconds: input.expiresInSeconds,
      maxSessionSeconds: this.maxSessionSeconds,
    });
    if (input.contentLength !== undefined) {
      assertContentLength(input.contentLength);
    }
    const metadata = normalizeMetadata(input.metadata ?? {});
    const signer = await this.signerFor(durationSeconds);
    const url = await getSignedUrl(signer, new PutObjectCommand({
      Bucket: input.bucket,
      Key: input.key,
      ContentType: input.contentType,
      ContentDisposition: input.contentDisposition,
      ContentLength: input.contentLength,
      IfNoneMatch: input.preventOverwrite === true ? IF_NONE_MATCH_CREATE : undefined,
      Metadata: Object.keys(metadata).length === 0 ? undefined : metadata,
    }), presignArguments(input.contentType, input.expiresInSeconds));

    return {
      url,
      method: 'PUT',
      headers: putHeaders(input, metadata),
      expiresAt: await this.expiresAt(signer, input.expiresInSeconds),
    };
  }

  private async signerFor(durationSeconds: number): Promise<S3Client> {
    if (this.signing.kind === 'client') {
      return this.signing.client;
    }

    const credentials = await assumeSignerRole(this.signing.stsClient, {
      roleArn: this.signing.roleArn,
      roleSessionName: roleSessionName(this.roleSessionNamePrefix),
      durationSeconds,
    });

    return new S3Client({
      ...this.signing.s3ClientConfig,
      credentials: assumedCredentials(credentials),
      requestChecksumCalculation: REQUEST_CHECKSUM_WHEN_REQUIRED,
      requestHandler: timedRequestHandler(this.signing.s3ClientConfig?.requestHandler),
    });
  }

  private async expiresAt(signer: S3Client, expiresInSeconds: number): Promise<Date> {
    const urlExpiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    const credentials: AwsCredentialIdentity = await signer.config.credentials();
    const expiration = credentials.expiration;

    if (expiration !== undefined && expiration.getTime() <= urlExpiresAt.getTime()) {
      return expiration;
    }

    return urlExpiresAt;
  }
}

/**
 * Copies AssumeRole credentials into the S3 client identity.
 *
 * `AwsCredentialIdentity.expiration` is optional. A missing AssumeRole date must be omitted, not set to undefined.
 *
 * @param credentials Temporary credentials from AssumeRole.
 * @returns Credentials the signing client can use.
 */
const assumedCredentials = (credentials: SignerCredentials): AwsCredentialIdentity => {
  const identity: AwsCredentialIdentity = {
    accessKeyId: credentials.accessKeyId,
    secretAccessKey: credentials.secretAccessKey,
    sessionToken: credentials.sessionToken,
  };

  if (credentials.expiration === undefined) {
    return identity;
  }

  return {
    ...identity,
    expiration: credentials.expiration,
  };
};

/**
 * Uses the caller request handler when one was provided.
 *
 * @param requestHandler Handler from `s3ClientConfig` or `stsClientConfig`.
 * @returns The caller handler, or a Node handler with connection and request timeouts.
 */
const timedRequestHandler = (
  requestHandler: S3ClientConfig['requestHandler'],
): NonNullable<S3ClientConfig['requestHandler']> => {
  if (requestHandler !== undefined) {
    return requestHandler;
  }

  return new NodeHttpHandler({
    connectionTimeout: HTTP_CONNECTION_TIMEOUT_MS,
    requestTimeout: HTTP_REQUEST_TIMEOUT_MS,
  });
};

/**
 * Builds the client that signs every URL, or the STS client used to assume the signer role.
 *
 * @param options Signer role and client settings.
 * @returns Signing state for later `issue()` calls.
 */
const signingFrom = (options: PresignedPutIssuerOptions): ClientSigning | RoleSigning => {
  if (options.signerRoleArn === undefined) {
    return {
      kind: 'client',
      client: new S3Client({
        ...options.s3ClientConfig,
        requestChecksumCalculation: REQUEST_CHECKSUM_WHEN_REQUIRED,
        requestHandler: timedRequestHandler(options.s3ClientConfig?.requestHandler),
      }),
    };
  }

  return {
    kind: 'role',
    roleArn: options.signerRoleArn,
    stsClient: new STSClient({
      ...options.stsClientConfig,
      requestHandler: timedRequestHandler(options.stsClientConfig?.requestHandler),
    }),
    s3ClientConfig: options.s3ClientConfig,
  };
};

/**
 * Builds `getSignedUrl` options for one PUT.
 *
 * When `contentType` is set, `signableHeaders` keeps `content-type` in the signature.
 *
 * @param contentType Locked `Content-Type`, or omitted to leave it unsigned.
 * @param expiresIn URL lifetime in seconds.
 * @returns Presign options for this PUT.
 */
const presignArguments = (
  contentType: string | undefined,
  expiresIn: number,
): { expiresIn: number; signableHeaders?: Set<string> } => {
  if (contentType === undefined) {
    return { expiresIn };
  }

  // S3RequestPresigner marks content-type unsignable. signableHeaders overrides that so the locked value stays in the signature.
  return {
    expiresIn,
    signableHeaders: new Set(['content-type']),
  };
};

/**
 * Collects the headers the client must send with the PUT.
 *
 * @param input Signed header values from `issue()`.
 * @param metadata Normalized user metadata.
 * @returns Headers for the values that were locked into the signature.
 */
const putHeaders = (
  input: IssuePutInput,
  metadata: Readonly<Record<string, string>>,
): Record<string, string> => {
  const headers: Record<string, string> = {};

  if (input.contentType !== undefined) {
    headers['Content-Type'] = input.contentType;
  }

  if (input.contentLength !== undefined) {
    headers['Content-Length'] = String(input.contentLength);
  }

  if (input.contentDisposition !== undefined) {
    headers['Content-Disposition'] = input.contentDisposition;
  }

  if (input.preventOverwrite === true) {
    headers['If-None-Match'] = IF_NONE_MATCH_CREATE;
  }

  for (const [key, value] of Object.entries(metadata)) {
    headers[`x-amz-meta-${key}`] = value;
  }

  return headers;
};
