# S3 Presigned Put Issuer

[![npm version](https://img.shields.io/npm/v/s3-presigned-put-issuer?style=flat-square)](https://www.npmjs.com/package/s3-presigned-put-issuer)
[![license](https://img.shields.io/npm/l/s3-presigned-put-issuer?style=flat-square)](https://www.npmjs.com/package/s3-presigned-put-issuer)
[![Node.js](https://img.shields.io/node/v/s3-presigned-put-issuer?style=flat-square)](https://www.npmjs.com/package/s3-presigned-put-issuer)
[![build](https://img.shields.io/github/actions/workflow/status/gammarers-aws-sdk-modules/s3-presigned-put-issuer/build.yml?label=build&style=flat-square)](https://github.com/gammarers-aws-sdk-modules/s3-presigned-put-issuer/actions/workflows/build.yml)

Issues an S3 presigned PUT URL with optional signer-role credentials, and keeps empty-payload checksum parameters out of the URL. The client sends the returned headers with the PUT.

## Features

- Sign with the credentials on `s3ClientConfig`, or with a role assumed for each URL.
- Lock `Content-Type`, `Content-Length`, `Content-Disposition`, `If-None-Match`, and user metadata into the signature, and return the headers the client must send.
- Leave `x-amz-checksum-crc32` and `x-amz-sdk-checksum-algorithm` out of the URL.
- Set `expiresAt` to the earlier of the URL lifetime and the signing credentials' expiration.

## How it works

`issue()` checks `expiresInSeconds`, `contentLength`, and the metadata, then signs one `PutObject`. `method` is `PUT`. `X-Amz-Expires` stays `expiresInSeconds`.

Without `signerRoleArn`, the instance keeps one S3 client and uses it for every URL. `requestChecksumCalculation` is set to `WHEN_REQUIRED` after `s3ClientConfig`, so the caller cannot turn the empty-payload checksum back on.

With `signerRoleArn`, the instance keeps one STS client built from `stsClientConfig`. Each `issue()` calls `AssumeRole`. `DurationSeconds` is `max(900, expiresInSeconds)`. `RoleSessionName` is `{prefix}-{uuid}` and the default prefix is `presigned-put`. A new S3 client signs with only those temporary credentials. Region and the request handler still come from `s3ClientConfig`. Credentials on `s3ClientConfig` are not used for signing.

When `contentType` is set, it stays in the signature. When `contentLength` is set, `Content-Length` is a signed header and the same value is returned in `headers`. When `preventOverwrite` is true, `If-None-Match: *` is a signed header and the same value is returned in `headers`. `Content-Disposition` is a signed header. Metadata is signed as `x-amz-meta-*` query parameters, with lowercase keys, and the same pairs are returned in `headers`. When `contentType` is omitted, `content-type` is not signed, so the client must not send one. When `contentLength` is omitted, `content-length` is not signed. When `preventOverwrite` is omitted or false, `if-none-match` is not signed.

## Installation

### npm

```bash
npm install s3-presigned-put-issuer
```

### yarn

```bash
yarn add s3-presigned-put-issuer
```

### pnpm

```bash
pnpm add s3-presigned-put-issuer
```

## Usage

### Sign a PUT

```typescript
import { S3PresignedPutIssuer } from 's3-presigned-put-issuer';

const issuer = new S3PresignedPutIssuer();

const issued = await issuer.issue({
  bucket: 'example-bucket',
  key: 'folder/file.txt',
  expiresInSeconds: 900,
});
```

Send `issued.method` and `issued.headers` with the PUT. `issued.expiresAt` is when the URL stops being usable.

### Browser upload

```typescript
const issued = await issuer.issue({
  bucket: 'example-bucket',
  key: 'folder/file.txt',
  expiresInSeconds: 900,
  contentType: file.type,
  contentLength: file.size,
  contentDisposition: 'attachment; filename="a.txt"',
  preventOverwrite: true,
  metadata: { file: 'ok' },
});

const headers = { ...issued.headers };
delete headers['Content-Length'];

await fetch(issued.url, {
  method: issued.method,
  headers,
  body: file,
});
```

`issued.headers` then contains `Content-Type`, `Content-Length`, `Content-Disposition`, `If-None-Match`, and `x-amz-meta-file`. The bucket CORS rule must allow `PUT` from the page origin and must allow the request headers `Content-Type`, `Content-Disposition`, `If-None-Match`, and `x-amz-meta-*`. Send those headers with the same values that were signed. `fetch` sets `Content-Length` from `file.size`, so the browser example omits that header. A Node client must send the returned `Content-Length`. An existing key then fails with `412`.

### Signer role

```typescript
const issuer = new S3PresignedPutIssuer({
  signerRoleArn: 'arn:aws:iam::123456789012:role/UploadSigner',
});
```

The SDK default credential chain in `stsClientConfig` calls `AssumeRole`. Signing uses only the assumed credentials.

## Options

### `S3PresignedPutIssuer`

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| `signerRoleArn` | `string` | no | Role that signs the URL. Omit it to sign with the credentials on `s3ClientConfig`. |
| `maxSessionSeconds` | `number` | no | Upper bound for `expiresInSeconds`. Default `3600`. Integer greater than or equal to `900`. |
| `stsClientConfig` | `STSClientConfig` from `@aws-sdk/client-sts` | no | Client settings for `AssumeRole`, including the caller credentials. Used only when `signerRoleArn` is set. |
| `s3ClientConfig` | `S3ClientConfig` from `@aws-sdk/client-s3` | no | Region and request handler for the signing client. Its credentials sign the URL only when `signerRoleArn` is omitted. |
| `roleSessionNamePrefix` | `string` | no | Prefix of the STS `RoleSessionName`. Default `presigned-put`. The prefix, a hyphen, and a UUID must be at most 64 characters in `[\w+=,.@-]`. |

### `issue()`

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| `bucket` | `string` | yes | Bucket name. |
| `key` | `string` | yes | Object key. |
| `expiresInSeconds` | `number` | yes | URL lifetime in seconds. An integer from `1` through `maxSessionSeconds`. |
| `contentDisposition` | `string` | no | Signed `Content-Disposition`. The client must send the same value. |
| `contentType` | `string` | no | Signed `Content-Type`. The client must send the same value. |
| `contentLength` | `number` | no | Signed `Content-Length`. A non-negative safe integer. The client must send a body of that size. |
| `preventOverwrite` | `boolean` | no | When true, signs `If-None-Match: *`. The client must send the same header. An existing key fails with `412`. |
| `metadata` | `Record<string, string>` | no | User metadata without the `x-amz-meta-` prefix. Keys match `^[A-Za-z0-9][A-Za-z0-9_.-]*$`. Values are printable ASCII. Keys are stored in lowercase. Two keys that differ only by case are rejected. |

### `IssuedPut`

| Name | Type | Description |
| --- | --- | --- |
| `url` | `string` | Presigned PUT URL. |
| `method` | `'PUT'` | HTTP method. |
| `headers` | `Record<string, string>` | Headers the client must send. Includes `Content-Type`, `Content-Length`, `Content-Disposition`, `If-None-Match`, and `x-amz-meta-*` only when those values were signed. |
| `expiresAt` | `Date` | The earlier of the URL lifetime and the signing credentials' expiration. |

## Requirements

- Node.js `>= 20.0.0`
- `@aws-sdk/client-s3`, `@aws-sdk/client-sts`, and `@aws-sdk/s3-request-presigner` at `^3.726.0` (dependencies of this package)

## Notes

### Empty-payload checksum

`WHEN_SUPPORTED` puts `x-amz-checksum-crc32` for an empty body and `x-amz-sdk-checksum-algorithm=CRC32` on a presigned PUT. A browser does not send that checksum, and S3 then rejects the upload. This library forces `WHEN_REQUIRED`, so those parameters stay out of the URL. Do not add them on the client.

### Role-chain session

The default `maxSessionSeconds` is 3600 because a role chain cannot last longer than one hour. `AssumeRole` asks for `max(900, expiresInSeconds)` seconds, which cannot exceed that cap. `X-Amz-Expires` stays `expiresInSeconds`, and `expiresAt` moves earlier when the temporary credentials expire first. Raise `maxSessionSeconds` only when this caller assumes the signer role directly and the role allows the longer session.

### Conditional write

`preventOverwrite: true` signs `If-None-Match: *`. S3 stores the object only when the key is absent. An existing key returns `412 Precondition Failed`. A conflicting write during the upload returns `409 ConditionalRequestConflict`; retry that upload. Directory buckets and S3 on Outposts do not support this precondition.

### Signer role permissions

The signer role trusts the principal that calls `AssumeRole`. Grant `s3:PutObject` only on the object prefix this issuer signs. With the default session cap, set the role maximum session duration to one hour.

## License

This project is licensed under the Apache-2.0 License.
