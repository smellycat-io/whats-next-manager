import { Construct } from "constructs";
import { Duration, RemovalPolicy } from "aws-cdk-lib";
import * as cloudtrail from "aws-cdk-lib/aws-cloudtrail";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as actions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as guardduty from "aws-cdk-lib/aws-guardduty";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import type * as apigateway from "aws-cdk-lib/aws-apigateway";

export interface MonitoringConstructProps {
  envName: string;
  api: apigateway.RestApi;
  /** The functions whose errors raise an alarm; the first is the API's, whose logs carry the audit events. */
  functions: lambda.IFunction[];
  /** Who's emailed about alarms; none until it's set (SECURITY.md, Alarms). */
  alertEmail?: string;
  /**
   * Account-wide watchers, made once per account: an audit trail of every
   * AWS change (CloudTrail) and threat detection (GuardDuty). The prod
   * stack owns them.
   */
  accountWide: boolean;
}

/**
 * What tells us something's wrong (SECURITY.md): alarms on errors and on a
 * connector token being replayed, sent to an email topic, plus for the
 * account as a whole CloudTrail and GuardDuty.
 */
export class MonitoringConstruct extends Construct {
  constructor(scope: Construct, id: string, props: MonitoringConstructProps) {
    super(scope, id);

    const alerts = new sns.Topic(this, "Alerts", { displayName: `What's Next ${props.envName} alerts` });
    if (props.alertEmail) alerts.addSubscription(new subscriptions.EmailSubscription(props.alertEmail));
    const notify = new actions.SnsAction(alerts);
    const alarm = (name: string, metric: cloudwatch.IMetric, threshold: number, description: string) =>
      new cloudwatch.Alarm(this, name, {
        metric,
        threshold,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        alarmDescription: description,
      }).addAlarmAction(notify);

    const fiveMinutes = { period: Duration.minutes(5), statistic: "Sum" };
    alarm("Api5xx", props.api.metricServerError(fiveMinutes), 5, "The API answered 5 or more server errors in 5 minutes.");
    alarm("Api4xxSpike", props.api.metricClientError(fiveMinutes), 200, "200+ refused requests in 5 minutes: probing, or a client bug.");
    props.functions.forEach((fn, index) => alarm(`FunctionErrors${index}`, fn.metricErrors(fiveMinutes), 3, `${fn.functionName} failed 3+ times in 5 minutes.`));

    // A spent connector refresh token used again: someone else holds a copy (lib/audit.ts).
    const reuse = new logs.MetricFilter(this, "TokenReuse", {
      logGroup: logs.LogGroup.fromLogGroupName(this, "ApiLogs", `/aws/lambda/${props.functions[0].functionName}`),
      filterPattern: logs.FilterPattern.stringValue("$.audit", "=", "connection.revoked_on_reuse"),
      metricNamespace: `WhatsNext/${props.envName}`,
      metricName: "ConnectorTokenReuse",
      metricValue: "1",
    });
    alarm("ConnectorTokenReuse", reuse.metric(fiveMinutes), 1, "A Claude connection was cut off for replaying a spent refresh token.");

    if (!props.accountWide) return;

    const trailBucket = new s3.Bucket(this, "TrailBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [{ expiration: Duration.days(400), noncurrentVersionExpiration: Duration.days(30) }],
    });
    new cloudtrail.Trail(this, "Trail", {
      bucket: trailBucket,
      isMultiRegionTrail: true,
      includeGlobalServiceEvents: true,
      enableFileValidation: true,
    });
    new guardduty.CfnDetector(this, "GuardDuty", { enable: true, findingPublishingFrequency: "FIFTEEN_MINUTES" });
  }
}
