import { Construct } from "constructs";
import { RemovalPolicy, Duration, Stack } from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as kms from "aws-cdk-lib/aws-kms";

export interface StorageConstructProps {
  envName: string;
}

/**
 * S3 for exports (PDF/CSV snapshots — not core data) and a single shared
 * KMS key for encrypting per-user OAuth refresh tokens (Google now, Plaid
 * later). One key for all users, not one per user — see ARCHITECTURE.md
 * "Google Calendar token handling" for the cost reasoning.
 */
export class StorageConstruct extends Construct {
  public readonly exportsBucket: s3.Bucket;
  /** Files uploaded to the Drives (AI-MANAGER.md, Storage). */
  public readonly filesBucket: s3.Bucket;
  private readonly filesBucketName: string;
  public readonly tokenEncryptionKey: kms.Key;

  constructor(scope: Construct, id: string, props: StorageConstructProps) {
    super(scope, id);

    this.exportsBucket = new s3.Bucket(this, "ExportsBucket", {
      bucketName: `life-dashboard-exports-${props.envName}-${scope.node.addr.slice(0, 8)}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy:
        props.envName === "prod" ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
      autoDeleteObjects: props.envName !== "prod",
      lifecycleRules: [
        // Exports are re-generatable — no need to keep them forever.
        { expiration: Duration.days(90) },
      ],
    });

    // Browsers upload and download straight to it through presigned URLs
    // from the API; allowBrowserUploadsFrom lets them PUT across origins.
    // Named up front so its origin is a plain string: the web app's CSP
    // needs it, and its CORS rule needs the web app's origin, so referring
    // to the bucket's attributes would make a dependency loop.
    this.filesBucketName = `life-dashboard-files-${props.envName}-${scope.node.addr.slice(0, 8)}`;
    this.filesBucket = new s3.Bucket(this, "FilesBucket", {
      bucketName: this.filesBucketName,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // A deleted or replaced file can be got back for 30 days (SECURITY.md, Backups).
      versioned: true,
      lifecycleRules: [{ noncurrentVersionExpiration: Duration.days(30), expiredObjectDeleteMarker: true }],
      removalPolicy: props.envName === "prod" ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
      autoDeleteObjects: props.envName !== "prod",
    });

    this.tokenEncryptionKey = new kms.Key(this, "TokenEncryptionKey", {
      alias: `life-dashboard-tokens-${props.envName}`,
      description:
        "Shared key for encrypting per-user OAuth refresh tokens (Google, Plaid)",
      enableKeyRotation: true,
      removalPolicy:
        props.envName === "prod" ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });
  }

  /** Lets pages on these origins PUT files to presigned upload URLs. */
  allowBrowserUploadsFrom(origins: string[]): void {
    this.filesBucket.addCorsRule({
      allowedMethods: [s3.HttpMethods.PUT],
      allowedOrigins: origins,
      allowedHeaders: ["content-type"],
      maxAge: 3600,
    });
  }

  /** The https:// origin presigned file URLs point at, for the web app's CSP. */
  get filesOrigin(): string {
    const stack = Stack.of(this);
    return `https://${this.filesBucketName}.s3.${stack.region}.${stack.urlSuffix}`;
  }
}
