const {
  CreateBucketCommand,
  HeadBucketCommand,
  S3Client,
} = require('@aws-sdk/client-s3');

const bucket = process.env.GLOBAL_S3_BUCKET;
const endpoint = process.env.GLOBAL_S3_ENDPOINT;
const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

if (!bucket || !endpoint || !accessKeyId || !secretAccessKey) {
  throw new Error('MinIO bucket initialization requires bucket, endpoint, and credentials.');
}

const client = new S3Client({
  endpoint,
  region: process.env.REGION || 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId, secretAccessKey },
});

async function ensureBucket() {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    console.log(`MinIO bucket "${bucket}" already exists.`);
  } catch (error) {
    if (error.$metadata?.httpStatusCode !== 404) {
      throw error;
    }

    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    console.log(`Created MinIO bucket "${bucket}".`);
  } finally {
    client.destroy();
  }
}

ensureBucket().catch((error) => {
  console.error(`Unable to initialize MinIO bucket "${bucket}": ${error.message}`);
  process.exitCode = 1;
});
