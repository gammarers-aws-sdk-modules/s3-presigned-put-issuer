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

const requiredField = (value: string | undefined, field: string): string => {
  if (value !== undefined && value !== '') {
    return value;
  }

  throw new PresignedPutIssuerCredentialError(`AssumeRole did not return ${field}`);
};
