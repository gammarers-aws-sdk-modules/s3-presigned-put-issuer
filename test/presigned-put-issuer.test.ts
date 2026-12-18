import { S3Client } from '@aws-sdk/client-s3';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import {
  S3PresignedPutIssuer,
  PresignedPutIssuerContentLengthError,
  PresignedPutIssuerMetadataValueError,
  PresignedPutIssuerSessionDurationError,
} from '../src';

const accessKeyId = 'AKIAIOSFODNN7EXAMPLE';
const secretAccessKey = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';

const signerConfig = {
  region: 'us-east-1',
  credentials: {
    accessKeyId,
    secretAccessKey,
  },
};

const signerClient = (issuer: S3PresignedPutIssuer): S3Client => {
  // The checksum mode lives on the signer client. This SDK build does not copy it into the URL.
  const signing = (issuer as unknown as {
    signing: { kind: 'client'; client: S3Client };
  }).signing;
  return signing.client;
};

const signedHeaderNames = (url: string): string[] => {
  const signed = new URL(url).searchParams.get('X-Amz-SignedHeaders');
  return signed === null ? [] : signed.split(';');
};

describe('S3PresignedPutIssuer', () => {
  test('constructs without options', () => {
    expect(() => new S3PresignedPutIssuer()).not.toThrow();
  });

  test('signs a PUT and returns the locked headers', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'folder/file.txt',
      expiresInSeconds: 100,
      contentType: 'text/plain',
      contentDisposition: 'attachment; filename="a.txt"',
      metadata: { File: 'ok' },
    });

    const params = new URL(issued.url).searchParams;

    expect(issued.method).toBe('PUT');
    expect(new URL(issued.url).pathname).toBe('/folder/file.txt');
    expect(params.get('X-Amz-Expires')).toBe('100');
    expect(params.get('x-amz-meta-file')).toBe('ok');
    expect(signedHeaderNames(issued.url)).toEqual(expect.arrayContaining([
      'content-type',
      'content-disposition',
    ]));
    expect(issued.headers).toEqual({
      'Content-Type': 'text/plain',
      'Content-Disposition': 'attachment; filename="a.txt"',
      'x-amz-meta-file': 'ok',
    });
  });

  test('omits optional headers that were not requested', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
    });

    expect(issued.headers).toEqual({});
    expect(signedHeaderNames(issued.url)).not.toContain('content-type');
    expect(signedHeaderNames(issued.url)).not.toContain('content-disposition');
    expect(signedHeaderNames(issued.url)).not.toContain('content-length');
    expect(signedHeaderNames(issued.url)).not.toContain('if-none-match');
  });

  test('signs If-None-Match when overwrite is prevented', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
      preventOverwrite: true,
    });

    expect(signedHeaderNames(issued.url)).toContain('if-none-match');
    expect(issued.headers).toEqual({
      'If-None-Match': '*',
    });
  });

  test('omits If-None-Match when preventOverwrite is false', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
      preventOverwrite: false,
    });

    expect(issued.headers).toEqual({});
    expect(signedHeaderNames(issued.url)).not.toContain('if-none-match');
  });

  test('signs Content-Length and returns the same value', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
      contentLength: 12,
    });

    expect(signedHeaderNames(issued.url)).toContain('content-length');
    expect(issued.headers).toEqual({
      'Content-Length': '12',
    });
  });

  test('signs a zero Content-Length', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
      contentLength: 0,
    });

    expect(signedHeaderNames(issued.url)).toContain('content-length');
    expect(issued.headers).toEqual({
      'Content-Length': '0',
    });
  });

  test('keeps a caller request handler', async () => {
    const requestHandler = new NodeHttpHandler();
    const issuer = new S3PresignedPutIssuer({
      s3ClientConfig: {
        ...signerConfig,
        requestHandler,
      },
    });
    const configured: unknown = signerClient(issuer).config.requestHandler;
    const resolved = typeof configured === 'function'
      ? await (configured as () => Promise<unknown>)()
      : configured;

    expect(resolved).toBe(requestHandler);
  });

  test('keeps request checksum calculation at WHEN_REQUIRED', async () => {
    const issuer = new S3PresignedPutIssuer({
      s3ClientConfig: {
        ...signerConfig,
        requestChecksumCalculation: 'WHEN_SUPPORTED',
      },
    });
    const calculation = signerClient(issuer).config.requestChecksumCalculation;
    const resolved = typeof calculation === 'function' ? await calculation() : calculation;

    expect(resolved).toBe('WHEN_REQUIRED');
  });

  test('reuses the signer client', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });
    const client = signerClient(issuer);

    await issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
    });

    expect(signerClient(issuer)).toBe(client);
  });

  test('rounds expiresAt down to the credential expiration', async () => {
    const expiration = new Date(Date.now() + 30_000);
    const issuer = new S3PresignedPutIssuer({
      s3ClientConfig: {
        region: 'us-east-1',
        credentials: {
          accessKeyId,
          secretAccessKey,
          expiration,
        },
      },
    });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 3600,
    });

    expect(new URL(issued.url).searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(issued.expiresAt.getTime()).toBe(expiration.getTime());
  });

  test('uses the URL lifetime when credentials expire later', async () => {
    const expiration = new Date(Date.now() + 7_200_000);
    const before = Date.now();
    const issuer = new S3PresignedPutIssuer({
      s3ClientConfig: {
        region: 'us-east-1',
        credentials: {
          accessKeyId,
          secretAccessKey,
          expiration,
        },
      },
    });
    const issued = await issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
    });
    const after = Date.now();

    expect(issued.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 100_000);
    expect(issued.expiresAt.getTime()).toBeLessThanOrEqual(after + 100_000);
    expect(issued.expiresAt.getTime()).toBeLessThan(expiration.getTime());
  });

  test('rejects maxSessionSeconds below 900', () => {
    expect(() => new S3PresignedPutIssuer({ maxSessionSeconds: 899 })).toThrow(
      PresignedPutIssuerSessionDurationError,
    );
  });

  test('rejects expiresInSeconds above the session max', async () => {
    const issuer = new S3PresignedPutIssuer({
      maxSessionSeconds: 900,
      s3ClientConfig: signerConfig,
    });

    await expect(issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 901,
    })).rejects.toBeInstanceOf(PresignedPutIssuerSessionDurationError);
  });

  test('rejects a contentLength that is not a non-negative safe integer', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });

    await expect(issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
      contentLength: -1,
    })).rejects.toBeInstanceOf(PresignedPutIssuerContentLengthError);
  });

  test('rejects a metadata value that is not printable ASCII', async () => {
    const issuer = new S3PresignedPutIssuer({ s3ClientConfig: signerConfig });

    await expect(issuer.issue({
      bucket: 'example-bucket',
      key: 'file.txt',
      expiresInSeconds: 100,
      metadata: { name: 'あ' },
    })).rejects.toBeInstanceOf(PresignedPutIssuerMetadataValueError);
  });
});
