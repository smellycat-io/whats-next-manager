import { Construct } from "constructs";
import { Duration } from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda-nodejs";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { RetentionDays } from "aws-cdk-lib/aws-logs";
import * as path from "path";

// backend/ is a sibling npm project, not a subdirectory of infra/ — its
// own package-lock.json must be passed explicitly. Left to auto-discovery,
// NodejsFunction resolves the lock file (and project root) from wherever
// `cdk` is invoked rather than from `entry`, which would find infra/'s
// lock file instead and reject backend/'s entry as outside that root.
const BACKEND_ROOT = path.join(__dirname, "../../../backend");

export interface BackendFunctionProps {
  /** The entry file, relative to backend/src; it exports `handler`. */
  entry: string;
  timeout: Duration;
  memorySize: number;
  environment: Record<string, string>;
}

/** A Lambda bundled from a backend/ entry point. */
export function backendFunction(scope: Construct, id: string, props: BackendFunctionProps): lambda.NodejsFunction {
  return new lambda.NodejsFunction(scope, id, {
    entry: path.join(BACKEND_ROOT, "src", props.entry),
    depsLockFilePath: path.join(BACKEND_ROOT, "package-lock.json"),
    projectRoot: BACKEND_ROOT,
    handler: "handler",
    // NodejsFunction still defaults to the long-deprecated Node 16 runtime
    // when this isn't set explicitly (true as of aws-cdk-lib 2.269.0) —
    // pin a current, actively-supported LTS instead.
    runtime: Runtime.NODEJS_22_X,
    timeout: props.timeout,
    memorySize: props.memorySize,
    environment: props.environment,
    // Logs, audit events included, are kept a year (SECURITY.md, Audit
    // logging). logRetention is deprecated in favor of an owned logGroup,
    // but these functions' log groups already exist, and CloudFormation
    // can't take over an existing one; this sets retention on them instead.
    logRetention: RetentionDays.ONE_YEAR,
    bundling: {
      // The runtime provides the SDK's clients and libs, so they stay out of
      // the bundle (NodejsFunction's default leaves out all of @aws-sdk/*).
      // Anything else from @aws-sdk, such as the S3 request presigner, is
      // bundled rather than trusted to be in the runtime.
      externalModules: ["@aws-sdk/client-*", "@aws-sdk/lib-*"],
    },
  });
}
