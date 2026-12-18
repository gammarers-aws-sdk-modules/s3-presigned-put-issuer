import { PresignedPutIssuerContentLengthError } from './errors';

/**
 * Rejects a `contentLength` that cannot be a signed `Content-Length`.
 *
 * @param contentLength Object size in bytes.
 * @throws PresignedPutIssuerContentLengthError The value is not a non-negative safe integer.
 */
export const assertContentLength = (contentLength: number): void => {
  if (Number.isSafeInteger(contentLength) && contentLength >= 0) {
    return;
  }

  throw new PresignedPutIssuerContentLengthError(
    `contentLength is ${contentLength}, expected a non-negative safe integer`,
  );
};
