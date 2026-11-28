import {
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import type { STSClientConfig } from '@aws-sdk/client-sts';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { normalizeMetadata } from './core/metadata';
import {
  assertMaxSessionSeconds,
  DEFAULT_MAX_SESSION_SECONDS,
  sessionDurationSeconds,
} from './core/session-duration';

// Browsers do not send the empty-payload CRC32 that WHEN_SUPPORTED adds to a presigned PUT.
const REQUEST_CHECKSUM_WHEN_REQUIRED = 'WHEN_REQUIRED' as const;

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
  readonly stsClientConfig?: STSClientConfig;
  readonly s3ClientConfig?: S3ClientConfig;
  /**
   * Prefix of the STS `RoleSessionName`. The default is `presigned-put`.
   */
  readonly roleSessionNamePrefix?: string;
}

export interface IssuePutInput {
  readonly bucket: string;
  readonly key: string;
  /** Lifetime of the signed URL, in seconds. Must fit in `maxSessionSeconds`. */
  readonly expiresInSeconds: number;
  /** Locked into the signature. The client must send the same value. */
  readonly contentDisposition?: string;
  /** Locked into the signature. The client must send the same value. */
  readonly contentType?: string;
  /** `x-amz-meta-*` values. Printable ASCII only. */
  readonly metadata?: Record<string, string>;
}

export interface IssuedPut {
  readonly url: string;
  readonly method: 'PUT';
  /** Headers the client must send with the PUT. */
  readonly headers: Record<string, string>;
  /** The earlier of the URL lifetime and the signing credentials' expiration. */
  readonly expiresAt: Date;
}

/**
 * Issues one presigned S3 PUT URL.
 *
 * The signer client is created once. Its request checksum mode stays `WHEN_REQUIRED`.
 */
export class PresignedPutIssuer {
  private readonly s3Client: S3Client;
  private readonly maxSessionSeconds: number;

  public constructor(options: PresignedPutIssuerOptions = {}) {
    const maxSessionSeconds = options.maxSessionSeconds ?? DEFAULT_MAX_SESSION_SECONDS;
    assertMaxSessionSeconds(maxSessionSeconds);
    this.maxSessionSeconds = maxSessionSeconds;
    this.s3Client = new S3Client({
      ...options.s3ClientConfig,
      requestChecksumCalculation: REQUEST_CHECKSUM_WHEN_REQUIRED,
    });
  }

  /**
   * Signs one PUT.
   *
   * `X-Amz-Expires` stays `expiresInSeconds`. `expiresAt` may be earlier when the signing credentials expire first.
   *
   * @param input Object location, lifetime, and headers to lock into the signature.
   * @returns The URL, the headers the client must send, and when the URL stops being usable.
   * @throws PresignedPutIssuerSessionDurationError `expiresInSeconds` is outside the session limits.
   * @throws PresignedPutIssuerMetadataKeyError A metadata key cannot be stored.
   * @throws PresignedPutIssuerMetadataValueError A metadata value is not printable ASCII.
   */
  public async issue(input: IssuePutInput): Promise<IssuedPut> {
    sessionDurationSeconds({
      expiresInSeconds: input.expiresInSeconds,
      maxSessionSeconds: this.maxSessionSeconds,
    });
    const metadata = normalizeMetadata(input.metadata ?? {});
    const url = await getSignedUrl(this.s3Client, new PutObjectCommand({
      Bucket: input.bucket,
      Key: input.key,
      ContentType: input.contentType,
      ContentDisposition: input.contentDisposition,
      Metadata: Object.keys(metadata).length === 0 ? undefined : metadata,
    }), presignArguments(input.contentType, input.expiresInSeconds));

    return {
      url,
      method: 'PUT',
      headers: putHeaders(input, metadata),
      expiresAt: await this.expiresAt(input.expiresInSeconds),
    };
  }

  private async expiresAt(expiresInSeconds: number): Promise<Date> {
    const urlExpiresAt = new Date(Date.now() + expiresInSeconds * 1000);
    const credentials = await this.s3Client.config.credentials();
    const expiration = credentials.expiration;

    if (expiration !== undefined && expiration.getTime() <= urlExpiresAt.getTime()) {
      return expiration;
    }

    return urlExpiresAt;
  }
}

const presignArguments = (
  contentType: string | undefined,
  expiresIn: number,
): { expiresIn: number; unsignableHeaders?: Set<string> } => {
  if (contentType === undefined) {
    return { expiresIn };
  }

  return {
    expiresIn,
    unsignableHeaders: signedContentTypeHeaders(),
  };
};

const signedContentTypeHeaders = (): Set<string> => {
  const unsignableHeaders = new Set<string>();
  // S3RequestPresigner adds content-type to this set, which drops it from the signature.
  unsignableHeaders.add = () => unsignableHeaders;
  return unsignableHeaders;
};

const putHeaders = (
  input: IssuePutInput,
  metadata: Readonly<Record<string, string>>,
): Record<string, string> => {
  const headers: Record<string, string> = {};

  if (input.contentType !== undefined) {
    headers['Content-Type'] = input.contentType;
  }

  if (input.contentDisposition !== undefined) {
    headers['Content-Disposition'] = input.contentDisposition;
  }

  for (const [key, value] of Object.entries(metadata)) {
    headers[`x-amz-meta-${key}`] = value;
  }

  return headers;
};
