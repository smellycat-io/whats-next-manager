import { Construct } from "constructs";
import { RemovalPolicy, Duration } from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import type * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import { backendFunction } from "./backend-function";

export interface AuthConstructProps {
  envName: string;
}

/**
 * Own, standalone Cognito user pool — no shared infra with other projects.
 * Real multi-tenant pool from day one (see ARCHITECTURE.md Product context),
 * not a single-user placeholder.
 */
export class AuthConstruct extends Construct {
  public readonly userPool: cognito.UserPool;
  public readonly mobileClient: cognito.UserPoolClient;
  public readonly agentClient: cognito.UserPoolClient;
  public readonly webClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: AuthConstructProps) {
    super(scope, id);

    this.userPool = new cognito.UserPool(this, "UserPool", {
      userPoolName: `life-dashboard-users-${props.envName}`,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy:
        props.envName === "prod" ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });

    // No client secret — the Expo app is a public client (mobile), can't
    // safely hold a secret.
    this.mobileClient = this.userPool.addClient("MobileClient", {
      authFlows: { userSrp: true },
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
      generateSecret: false,
    });

    // Agent workers (see AGENT-WORKERS.md) run on machines the user
    // controls, so unlike the mobile app this client can hold a secret.
    // Plain password auth instead of SRP keeps the Python worker free of
    // an SRP library. Its access tokens still carry the
    // aws.cognito.signin.user.admin scope the API authorizer requires.
    this.agentClient = this.userPool.addClient("AgentClient", {
      authFlows: { userPassword: true },
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
      generateSecret: true,
    });

    // The web app (apps/web) is a public client in the browser, so no
    // secret, and SRP like mobile. Separate from mobile so each platform's
    // access can be revoked on its own (see ARCHITECTURE.md).
    this.webClient = this.userPool.addClient("WebClient", {
      authFlows: { userSrp: true },
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
      generateSecret: false,
    });
  }

  /**
   * Makes Cognito's forgot-password email a link into the web app at
   * webOrigin instead of a bare code (backend/src/auth/password-link.ts).
   * Called once the web app's origin exists; the pool doesn't depend on
   * the distribution any other way, so this adds no cycle.
   */
  sendPasswordLinksTo(webOrigin: string): void {
    const trigger = backendFunction(this, "PasswordLinkMessage", {
      entry: "password-link-lambda.ts",
      timeout: Duration.seconds(5),
      memorySize: 128,
      environment: { WEB_ORIGIN: webOrigin },
    });
    this.userPool.addTrigger(cognito.UserPoolOperation.CUSTOM_MESSAGE, trigger);
  }

  /**
   * Self sign-up stays on so invitees can make an account, but only with a
   * working invite link (backend/src/auth/invite-sign-up.ts, COLLABORATION.md
   * Signing up). The check only reads single items (an invite link and its
   * Project), so it's granted GetItem and nothing else.
   */
  requireInvitesToSignUp(table: dynamodb.ITable): void {
    const trigger = backendFunction(this, "InviteSignUpCheck", {
      entry: "invite-sign-up-lambda.ts",
      timeout: Duration.seconds(5),
      memorySize: 128,
      environment: { TABLE_NAME: table.tableName },
    });
    trigger.addToRolePolicy(new iam.PolicyStatement({ actions: ["dynamodb:GetItem"], resources: [table.tableArn] }));
    this.userPool.addTrigger(cognito.UserPoolOperation.PRE_SIGN_UP, trigger);
  }
}
