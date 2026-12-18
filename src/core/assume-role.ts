import {
  AssumeRoleCommand,
  type Credentials,
  STSClient,
} from '@aws-sdk/client-sts';
import { PresignedPutIssuerCredentialError } from './errors';

export interface SignerCredentials {
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly sessionToken: string;
  readonly expiration?: Date;
}

/**
 * Assumes the signer role once.
 *
 * The returned secret and token are for the S3 client. They are not copied into errors.
 *
 * @param client STS client reused by the issuer.
 * @param input Role, session name, and `DurationSeconds`.
 * @returns Temporary credentials from AssumeRole.
 * @throws PresignedPutIssuerCredentialError AssumeRole omitted credentials or a required field.
 */
export const assumeSignerRole = async (
  client: STSClient,
  input: {
    readonly roleArn: string;
    readonly roleSessionName: string;
    readonly durationSeconds: number;
  },
): Promise<SignerCredentials> => {
  const output = await client.send(new AssumeRoleCommand({
    RoleArn: input.roleArn,
    RoleSessionName: input.roleSessionName,
    DurationSeconds: input.durationSeconds,
  }));

  return requiredCredentials(output.Credentials);
};

/**
 * Requires the AssumeRole credential fields the S3 signer needs.
 *
 * @param credentials AssumeRole credentials, if the service returned them.
 * @returns Access key, secret, session token, and optional expiration.
 * @throws PresignedPutIssuerCredentialError Credentials or a required field are missing.
 */
const requiredCredentials = (credentials: Credentials | undefined): SignerCredentials => {
  if (credentials === undefined) {
    throw new PresignedPutIssuerCredentialError('AssumeRole did not return credentials');
  }

  const identity: SignerCredentials = {
    accessKeyId: requiredField(credentials.AccessKeyId, 'AccessKeyId'),
    secretAccessKey: requiredField(credentials.SecretAccessKey, 'SecretAccessKey'),
    sessionToken: requiredField(credentials.SessionToken, 'SessionToken'),
  };
  const expiration = credentials.Expiration;

  if (expiration === undefined) {
    return identity;
  }

  return {
    ...identity,
    expiration,
  };
};

/**
 * Requires one non-empty AssumeRole credential field.
 *
 * @param value Field value from AssumeRole.
 * @param field Field name used in the error. The secret value is not included.
 * @returns The non-empty field value.
 * @throws PresignedPutIssuerCredentialError The field is missing or empty.
 */
const requiredField = (value: string | undefined, field: string): string => {
  if (value !== undefined && value !== '') {
    return value;
  }

  throw new PresignedPutIssuerCredentialError(`AssumeRole did not return ${field}`);
};
