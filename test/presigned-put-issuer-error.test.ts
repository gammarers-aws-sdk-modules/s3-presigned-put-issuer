import {
  Hello,
  PresignedPutIssuerCredentialError,
  PresignedPutIssuerError,
  PresignedPutIssuerMetadataKeyError,
  PresignedPutIssuerMetadataValueError,
  PresignedPutIssuerRoleSessionNameError,
  PresignedPutIssuerSessionDurationError,
} from '../src';

describe('PresignedPutIssuerError', () => {
  test.each([
    ['PresignedPutIssuerCredentialError', PresignedPutIssuerCredentialError],
    ['PresignedPutIssuerMetadataKeyError', PresignedPutIssuerMetadataKeyError],
    ['PresignedPutIssuerMetadataValueError', PresignedPutIssuerMetadataValueError],
    ['PresignedPutIssuerRoleSessionNameError', PresignedPutIssuerRoleSessionNameError],
    ['PresignedPutIssuerSessionDurationError', PresignedPutIssuerSessionDurationError],
  ] as const)('%s is a PresignedPutIssuerError', (expectedName, ErrorClass) => {
    const message = 'request failed';
    const error = new ErrorClass(message);

    expect(error).toBeInstanceOf(ErrorClass);
    expect(error).toBeInstanceOf(PresignedPutIssuerError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe(expectedName);
    expect(error.message).toBe(message);
  });
});

describe('Hello', () => {
  test('says hello', () => {
    expect(new Hello().sayHello()).toBe('hello, world!');
  });
});
