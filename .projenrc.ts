import { ProjenTypeScriptProject } from '@gammarers/projen-projects';
const project = new ProjenTypeScriptProject({
  name: 's3-presigned-put-issuer',
  description: 'Issues an S3 presigned PUT URL with optional signer-role credentials, and keeps empty-payload checksum parameters out of the URL.',
  repositoryUrl: 'https://github.com/gammarers-aws-sdk-modules/s3-presigned-put-issuer.git',
  releaseToNpm: true,
  npmTrustedPublishing: true,
  deps: [
    '@aws-sdk/client-s3@^3.726.0',
    '@aws-sdk/client-sts@^3.726.0',
    '@aws-sdk/s3-request-presigner@^3.726.0',
    '@smithy/node-http-handler@^4.14.2',
  ],
  devDeps: [
    '@gammarers/projen-projects@^0.8.2',
    'aws-sdk-client-mock@^4.1.0',
    'aws-sdk-client-mock-jest@^4.1.0',
  ],
});
project.synth();
