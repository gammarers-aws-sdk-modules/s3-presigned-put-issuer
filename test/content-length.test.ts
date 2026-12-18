import { PresignedPutIssuerContentLengthError } from '../src';
import { assertContentLength } from '../src/core/content-length';

describe('assertContentLength', () => {
  test.each([
    0,
    1,
    Number.MAX_SAFE_INTEGER,
  ])('accepts %s', (contentLength) => {
    expect(() => assertContentLength(contentLength)).not.toThrow();
  });

  test.each([
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ])('rejects %s', (contentLength) => {
    const run = () => assertContentLength(contentLength);

    expect(run).toThrow(PresignedPutIssuerContentLengthError);
    expect(run).toThrow(`contentLength is ${contentLength}, expected a non-negative safe integer`);
  });
});
