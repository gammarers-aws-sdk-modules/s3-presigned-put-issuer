/**
 * Base error for failures raised by this package.
 *
 * Subclasses identify the cause. The message must not include credentials or tokens.
 */
export abstract class PresignedPutIssuerError extends Error {
  override readonly name: string = 'PresignedPutIssuerError';

  /**
   * @param message Failure description. Must not include credentials or tokens.
   */
  protected constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, PresignedPutIssuerError.prototype);
  }
}

/**
 * `contentLength` is not a size that can be signed as `Content-Length`.
 */
export class PresignedPutIssuerContentLengthError extends PresignedPutIssuerError {
  override readonly name: string = 'PresignedPutIssuerContentLengthError';

  /**
   * @param message Failure description. Must not include credentials or tokens.
   */
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, PresignedPutIssuerContentLengthError.prototype);
  }
}

/**
 * AssumeRole did not return usable credentials.
 */
export class PresignedPutIssuerCredentialError extends PresignedPutIssuerError {
  override readonly name: string = 'PresignedPutIssuerCredentialError';

  /**
   * @param message Failure description. Must not include credentials or tokens.
   */
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, PresignedPutIssuerCredentialError.prototype);
  }
}

/**
 * A metadata key is not a usable S3 user-metadata name.
 */
export class PresignedPutIssuerMetadataKeyError extends PresignedPutIssuerError {
  override readonly name: string = 'PresignedPutIssuerMetadataKeyError';

  /**
   * @param message Failure description. Must not include credentials or tokens.
   */
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, PresignedPutIssuerMetadataKeyError.prototype);
  }
}

/**
 * A metadata value is not printable ASCII.
 */
export class PresignedPutIssuerMetadataValueError extends PresignedPutIssuerError {
  override readonly name: string = 'PresignedPutIssuerMetadataValueError';

  /**
   * @param message Failure description. Must not include credentials or tokens.
   */
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, PresignedPutIssuerMetadataValueError.prototype);
  }
}

/**
 * `RoleSessionName` is not a valid STS session name.
 */
export class PresignedPutIssuerRoleSessionNameError extends PresignedPutIssuerError {
  override readonly name: string = 'PresignedPutIssuerRoleSessionNameError';

  /**
   * @param message Failure description. Must not include credentials or tokens.
   */
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, PresignedPutIssuerRoleSessionNameError.prototype);
  }
}

/**
 * `expiresInSeconds` or `maxSessionSeconds` is outside the session limits.
 */
export class PresignedPutIssuerSessionDurationError extends PresignedPutIssuerError {
  override readonly name: string = 'PresignedPutIssuerSessionDurationError';

  /**
   * @param message Failure description. Must not include credentials or tokens.
   */
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, PresignedPutIssuerSessionDurationError.prototype);
  }
}
