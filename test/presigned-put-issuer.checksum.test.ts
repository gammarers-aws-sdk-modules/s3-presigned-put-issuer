import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { S3PresignedPutIssuer } from '../src';

const accessKeyId = 'AKIAIOSFODNN7EXAMPLE';
const secretAccessKey = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';

const signerConfig = {
  region: 'us-east-1',
  credentials: {
    accessKeyId,
    secretAccessKey,
  },
};

const CHECKSUM_QUERY = Object.freeze({
  CRC32: 'x-amz-checksum-crc32',
  ALGORITHM: 'x-amz-sdk-checksum-algorithm',
} as const);

// CRC32 of an empty body is zero. The SDK base64-encodes those four bytes.
const EMPTY_PAYLOAD_CRC32 = 'AAAAAA==';

const signedHeaderNames = (url: string): string[] => {
  const signed = new URL(url).searchParams.get('X-Amz-SignedHeaders');
  return signed === null ? [] : signed.split(';');
};

describe('presigned PUT checksum parameters', () => {
  test('omits empty-payload checksum parameters and signs metadata and content-disposition', async () => {
    const issuer = new S3PresignedPutIssuer({
      s3ClientConfig: {
        ...signerConfig,
        requestChecksumCalculation: 'WHEN_SUPPORTED',
      },
    });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'folder/file.txt',
      expiresInSeconds: 100,
      contentDisposition: 'attachment; filename="a.txt"',
      metadata: { File: 'ok' },
    });
    const params = new URL(issued.url).searchParams;

    expect(params.get(CHECKSUM_QUERY.CRC32)).toBeNull();
    expect(params.get(CHECKSUM_QUERY.ALGORITHM)).toBeNull();
    expect(params.get('x-amz-meta-file')).toBe('ok');
    expect(signedHeaderNames(issued.url)).toContain('content-disposition');
  });

  test.each([
    {
      mode: 'WHEN_REQUIRED' as const,
      crc32: null,
      algorithm: null,
    },
    {
      mode: 'WHEN_SUPPORTED' as const,
      crc32: EMPTY_PAYLOAD_CRC32,
      algorithm: 'CRC32',
    },
  ])('a raw $mode client', async ({ mode, crc32, algorithm }) => {
    const client = new S3Client({
      ...signerConfig,
      requestChecksumCalculation: mode,
    });
    const url = await getSignedUrl(client, new PutObjectCommand({
      Bucket: 'example-bucket',
      Key: 'folder/file.txt',
    }), { expiresIn: 100 });
    const params = new URL(url).searchParams;

    expect(params.get(CHECKSUM_QUERY.CRC32)).toBe(crc32);
    expect(params.get(CHECKSUM_QUERY.ALGORITHM)).toBe(algorithm);
  });
});
