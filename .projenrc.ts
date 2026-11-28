import { ProjenTypeScriptProject } from '@gammarers/projen-projects';
const project = new ProjenTypeScriptProject({
  name: 's3-presigned-put-issuer',
  repositoryUrl: 'https://github.com/gammarers-aws-sdk-modules/s3-presigned-put-issuer.git',
  devDeps: [
    '@gammarers/projen-projects@^0.8.2',
  ],
});
project.synth();