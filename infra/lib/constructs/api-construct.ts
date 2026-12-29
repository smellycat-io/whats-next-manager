import { Construct } from "constructs";
import { Duration, Lazy, Stack } from "aws-cdk-lib";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import type * as lambda from "aws-cdk-lib/aws-lambda-nodejs";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as kms from "aws-cdk-lib/aws-kms";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { backendFunction } from "./backend-function";

// The OAuth scope Cognito puts on access tokens issued through its user
// APIs (SRP sign-in), as opposed to hosted-UI custom scopes.
const COGNITO_USER_SCOPE = "aws.cognito.signin.user.admin";

export interface ApiConstructProps {
  envName: string;
  table: dynamodb.Table;
  userPool: cognito.UserPool;
  tokenEncryptionKey: kms.Key;
  exportsBucket: s3.Bucket;
  filesBucket: s3.Bucket;
  /** Browser origins allowed to call the API; allowOrigin adds more. */
  allowedOrigins: string[];
}

/**
 * One Lambda running the Express app (via serverless-http), behind one
 * REST API. Matches ARCHITECTURE.md: single Lambda, not one-function-per-
 * route — keeps this small backend simple to reason about and cheap to run.
 */
export class ApiConstruct extends Construct {
  public readonly api: apigateway.RestApi;
  /** Its Lambdas, the API's own first, for alarms. */
  public readonly functions: lambda.NodejsFunction[];
  private readonly allowedOrigins: string[];
  private readonly handler: lambda.NodejsFunction;
  private readonly envName: string;

  constructor(scope: Construct, id: string, props: ApiConstructProps) {
    super(scope, id);
    this.allowedOrigins = [...props.allowedOrigins];
    this.envName = props.envName;

    const handler = (this.handler = backendFunction(this, "ApiHandler", {
      entry: "lambda.ts",
      timeout: Duration.seconds(15),
      memorySize: 256,
      environment: {
        ENV_NAME: props.envName,
        TABLE_NAME: props.table.tableName,
        USER_POOL_ID: props.userPool.userPoolId,
        TOKEN_KEY_ID: props.tokenEncryptionKey.keyId,
        EXPORTS_BUCKET_NAME: props.exportsBucket.bucketName,
        FILES_BUCKET_NAME: props.filesBucket.bucketName,
        // Lazy because the hosted web app's origin is only known after its
        // distribution exists, and that distribution's CSP needs this API's
        // origin (see allowOrigin).
        CORS_ALLOWED_ORIGINS: Lazy.string({ produce: () => this.allowedOrigins.join(",") }),
      },
    }));

    // Least-privilege grants — one call per resource, not a wildcard policy.
    props.table.grantReadWriteData(handler);
    props.tokenEncryptionKey.grantEncryptDecrypt(handler);
    props.exportsBucket.grantReadWrite(handler);
    // Presigned upload and download URLs act with these permissions; read
    // includes listing, so checking for a missing upload gets a 404, not a 403.
    props.filesBucket.grantRead(handler);
    props.filesBucket.grantPut(handler);
    props.filesBucket.grantDelete(handler);

    // The AI manager (AI-MANAGER.md). The API stores a question and invokes
    // this function asynchronously to write the reply, so a long answer
    // never runs into API Gateway's 29-second limit. The key's value is set
    // by hand, never committed: aws secretsmanager put-secret-value.
    const anthropicKey = new secretsmanager.Secret(this, "AnthropicApiKey", {
      secretName: `life-dashboard-anthropic-${props.envName}`,
      description: "The Claude API key the AI manager uses; set its value by hand.",
    });
    const managerReply = backendFunction(this, "ManagerReply", {
      entry: "manager-reply-lambda.ts",
      // Filing a dump (many rounds of tool calls on Sonnet) can take several
      // minutes. Each round is a heartbeat, so the app keeps waiting while it works.
      timeout: Duration.minutes(15),
      // Room for a PDF of up to 20 MB, base64-encoded, in the request.
      memorySize: 512,
      environment: {
        ENV_NAME: props.envName,
        TABLE_NAME: props.table.tableName,
        FILES_BUCKET_NAME: props.filesBucket.bucketName,
        ANTHROPIC_SECRET_ID: anthropicKey.secretName,
        TOKEN_KEY_ID: props.tokenEncryptionKey.keyId,
      },
    });
    props.table.grantReadWriteData(managerReply);
    props.filesBucket.grantRead(managerReply);
    // Files it unzips (AI-MANAGER.md, Unzipping): only writing, only Drive
    // files. Undo deletes them through the API.
    managerReply.addToRolePolicy(new iam.PolicyStatement({ actions: ["s3:PutObject"], resources: [props.filesBucket.arnForObjects("drive/*")] }));
    anthropicKey.grantRead(managerReply);
    // A person's own Anthropic key (PRICING.md): only decrypting, since the API saves it.
    props.tokenEncryptionKey.grantDecrypt(managerReply);
    managerReply.grantInvoke(handler);
    handler.addEnvironment("MANAGER_REPLY_FUNCTION_NAME", managerReply.functionName);
    // Desktop notifications (CHAT.md, Notifications): the Web Push signing
    // keys. The API hands out the public key; the reply function signs and
    // sends. Set by scripts/set-web-push-keys.sh, never committed.
    const webPush = new secretsmanager.Secret(this, "WebPushKeys", {
      secretName: `life-dashboard-web-push-${props.envName}`,
      description: "Web Push (VAPID) keys for desktop notifications; set by scripts/set-web-push-keys.sh.",
    });
    for (const fn of [handler, managerReply]) {
      webPush.grantRead(fn);
      fn.addEnvironment("WEB_PUSH_SECRET_ID", webPush.secretName);
    }
    // The manager listening in #general (CHAT.md): every two minutes it reads
    // the channels that have gone quiet since their last message. A pass on
    // a channel with nothing new costs one table query.
    new events.Rule(this, "ChatListening", {
      schedule: events.Schedule.rate(Duration.minutes(2)),
      targets: [new targets.LambdaFunction(managerReply, { event: events.RuleTargetInput.fromObject({ kind: "chat_sweep" }), retryAttempts: 0 })],
    });
    this.functions = [handler, managerReply];

    // Google Meet (MEETINGS.md): the OAuth client and each Workspace's one
    // Google account that meetings are made as. Its value is set by
    // scripts/connect-google-meet.mjs, never committed.
    const googleMeet = new secretsmanager.Secret(this, "GoogleMeet", {
      secretName: `life-dashboard-google-meet-${props.envName}`,
      description: "Google OAuth client and the Google accounts Workspace meetings are made as; set by scripts/connect-google-meet.mjs.",
    });
    googleMeet.grantRead(handler);
    handler.addEnvironment("GOOGLE_MEET_SECRET_ID", googleMeet.secretName);

    const integration = new apigateway.LambdaIntegration(handler);

    // Every method except the public ones below requires a valid Cognito
    // access token. API Gateway's Cognito authorizer validates ID tokens
    // unless the method declares OAuth scopes, and then it validates access
    // tokens instead. Access tokens from SRP and password sign-in carry this
    // scope, so requiring it makes the API accept access tokens, the
    // intended token for API calls.
    const authorizer = new apigateway.CognitoUserPoolsAuthorizer(
      this,
      "CognitoAuthorizer",
      { cognitoUserPools: [props.userPool] },
    );
    const requireCognitoAccessToken: apigateway.MethodOptions = {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
      authorizationScopes: [COGNITO_USER_SCOPE],
    };
    const noAuth: apigateway.MethodOptions = {
      authorizationType: apigateway.AuthorizationType.NONE,
    };

    // A plain RestApi rather than LambdaRestApi: LambdaRestApi with
    // proxy: true refuses addResource on the root, and GET /health needs its
    // own unauthenticated resource. The root ANY + {proxy+} ANY pair below
    // has the same shape (and construct ids) LambdaRestApi creates.
    this.api = new apigateway.RestApi(this, "Api", {
      deployOptions: {
        stageName: props.envName,
        // Ceilings for each route across everyone, so a flood can't run up
        // the bill; /mcp is lower, as anyone can call it. A setting names one
        // real method (MCP sends everything by POST), never ANY or "*".
        // /oauth/* is limited per address by WAF (SECURITY.md, Rate limits).
        throttlingRateLimit: 200,
        throttlingBurstLimit: 400,
        methodOptions: {
          "/mcp/POST": { throttlingRateLimit: 20, throttlingBurstLimit: 40 },
        },
      },
      defaultIntegration: integration,
    });

    // Preflight requests never carry tokens, so OPTIONS stays open. API
    // Gateway answers them itself, so they never take one of the account's
    // Lambda slots (each browser call would otherwise run the Lambda twice).
    // The same allowlist as the Lambda's CORS middleware decides: only an
    // allowed Origin gets Allow-Origin back, which the template sets the way
    // CDK's own CORS preflight does. API Gateway matches an explicit method
    // before ANY.
    const preflight = new apigateway.MockIntegration({
      requestTemplates: { "application/json": '{"statusCode": 204}' },
      integrationResponses: [
        {
          statusCode: "204",
          responseParameters: {
            "method.response.header.Access-Control-Allow-Methods": "'GET,POST,PUT,DELETE,OPTIONS'",
            "method.response.header.Access-Control-Allow-Headers": "'Authorization,Content-Type'",
            // Two hours, the most Chrome keeps a preflight for.
            "method.response.header.Access-Control-Max-Age": "'7200'",
            "method.response.header.Vary": "'Origin'",
          },
          responseTemplates: {
            "application/json": Lazy.string({
              produce: () =>
                [
                  '#set($origin = $input.params().header.get("Origin"))',
                  '#if($origin == "")',
                  '#set($origin = $input.params().header.get("origin"))',
                  "#end",
                  `#if(${this.allowedOrigins.map((origin) => `$origin == "${origin}"`).join(" || ") || "false"})`,
                  "#set($context.responseOverride.header.Access-Control-Allow-Origin = $origin)",
                  "#end",
                ].join("\n"),
            }),
          },
        },
      ],
    });
    const preflightResponse: apigateway.MethodResponse = {
      statusCode: "204",
      responseParameters: {
        "method.response.header.Access-Control-Allow-Origin": true,
        "method.response.header.Access-Control-Allow-Methods": true,
        "method.response.header.Access-Control-Allow-Headers": true,
        "method.response.header.Access-Control-Max-Age": true,
        "method.response.header.Vary": true,
      },
    };
    const allowUnauthenticatedPreflight = (resource: apigateway.IResource) =>
      resource.addMethod("OPTIONS", preflight, { ...noAuth, methodResponses: [preflightResponse] });

    // Every ANY method requires a token. They're given the options
    // explicitly, not through defaultMethodOptions: CDK merges defaults into
    // the public methods too, and their OAuth scopes are invalid there.
    const requireTokenForAnyMethod = (resource: apigateway.IResource) =>
      resource.addMethod("ANY", integration, requireCognitoAccessToken);

    requireTokenForAnyMethod(this.api.root);
    allowUnauthenticatedPreflight(this.api.root);
    const rootProxy = this.api.root.addProxy({ anyMethod: false });
    requireTokenForAnyMethod(rootProxy);
    allowUnauthenticatedPreflight(rootProxy);

    // Only the exact GET /health liveness check is public. API Gateway
    // doesn't fall back to the root {proxy+} once a request has matched the
    // /health resource, so /health needs its own authenticated {proxy+}
    // so anything below /health still requires a token.
    const health = this.api.root.addResource("health");
    health.addMethod("GET", integration, noAuth);
    const healthProxy = health.addProxy({ anyMethod: false });
    requireTokenForAnyMethod(healthProxy);
    allowUnauthenticatedPreflight(healthProxy);

    // The Claude connector (AGENT.md, Claude connector) checks its own
    // tokens: the MCP endpoint takes connector tokens, and OAuth's discovery,
    // registration, authorize and token endpoints are public by design.
    // Approving a connection stays behind the authorizer, at /connections.
    this.api.root.addResource("mcp").addMethod("ANY", integration, noAuth);
    this.api.root.addResource("oauth").addProxy({ anyMethod: false }).addMethod("ANY", integration, noAuth);
    this.api.root.addResource(".well-known").addProxy({ anyMethod: false }).addMethod("GET", integration, noAuth);

    // A request the authorizer rejects (401, 403) never reaches the Lambda,
    // so its CORS middleware can't label the response, and the browser
    // would hide the real status from the web app behind a CORS error.
    // Gateway responses can't check an allowlist, so they echo the
    // request's Origin. That's safe here: they carry only an error message,
    // and the API uses bearer tokens, not cookies, so no credentials ride
    // along with a cross-origin request.
    const corsHeaders = {
      "Access-Control-Allow-Origin": "method.request.header.Origin",
      Vary: "'Origin'",
    };
    this.api.addGatewayResponse("Default4xxCors", {
      type: apigateway.ResponseType.DEFAULT_4XX,
      responseHeaders: corsHeaders,
    });
    this.api.addGatewayResponse("Default5xxCors", {
      type: apigateway.ResponseType.DEFAULT_5XX,
      responseHeaders: corsHeaders,
    });
  }

  /** Lets a browser origin created after this construct call the API. */
  allowOrigin(origin: string): void {
    this.allowedOrigins.push(origin);
  }

  /**
   * Lets the API send email (invites, COLLABORATION.md) from `from`, an
   * address on the verified SES domain `domain`, with links to `webOrigin`.
   */
  sendEmailFrom(from: string, domain: string, webOrigin: string): void {
    const stack = Stack.of(this);
    this.handler.addEnvironment("EMAIL_FROM", from);
    this.handler.addEnvironment("WEB_ORIGIN", webOrigin);
    this.handler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ses:SendEmail"],
        resources: [stack.formatArn({ service: "ses", resource: "identity", resourceName: domain })],
      }),
    );
  }

  /** The API's https:// origin, without the stage path. */
  get origin(): string {
    return `https://${this.domainName}`;
  }

  /** The API's host name, for CloudFront to send the connector's paths to. */
  get domainName(): string {
    const stack = Stack.of(this);
    return `${this.api.restApiId}.execute-api.${stack.region}.${stack.urlSuffix}`;
  }

  /**
   * The stage path the API is served under, e.g. /prod. Spelled from the
   * env name rather than the stage resource, which CloudFront mustn't
   * depend on: the stage waits on the handler, whose policy names the
   * files bucket, whose CORS names the distribution.
   */
  get stagePath(): string {
    return `/${this.envName}`;
  }
}
