export class Hello {
  public sayHello() {
    return 'hello, world!';
  }
}

export {
  PresignedPutIssuerCredentialError,
  PresignedPutIssuerError,
  PresignedPutIssuerMetadataKeyError,
  PresignedPutIssuerMetadataValueError,
  PresignedPutIssuerRoleSessionNameError,
  PresignedPutIssuerSessionDurationError,
} from './core/errors';