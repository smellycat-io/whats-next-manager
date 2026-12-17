import { Stack, StackProps, CfnOutput } from "aws-cdk-lib";
import * as ses from "aws-cdk-lib/aws-ses";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";
import { FirewallConstruct } from "./constructs/firewall-construct";
import { MonitoringConstruct } from "./constructs/monitoring-construct";
import { Construct } from "constructs";
import { DatabaseConstruct } from "./constructs/database-construct";
import { AuthConstruct } from "./constructs/auth-construct";
import { StorageConstruct } from "./constructs/storage-construct";
import { ApiConstruct } from "./constructs/api-construct";
import { CiCdConstruct } from "./constructs/cicd-construct";
import { WebHostingConstruct, type CustomDomain } from "./constructs/web-hosting-construct";

const GITHUB_ORG = "smellycat-io";
const GITHUB_REPO = "whats-next-manager";
// Numeric ids GitHub embeds in the OIDC `sub` claim (see cicd-construct.ts).
// From `gh api users/smellycat-io --jq .id` and
// `gh api repos/smellycat-io/whats-next-manager --jq .id`.
const GITHUB_ORG_ID = "199698335";
const GITHUB_REPO_ID = "1365035550";

// The stage stack created the account's GitHub OIDC provider and keeps
// owning it; prod imports it (see ownsGithubOidcProvider in
// cicd-construct.ts for why this can't be decided by a lookup).
const GITHUB_OIDC_PROVIDER_OWNER_ENV = "stage";

// This stack's own deploy branch — matches Deploy & repo flow in
// ARCHITECTURE.md (feature branch → stage → main).
const TRUSTED_BRANCH_BY_ENV: Record<string, string> = {
  stage: "stage",
  prod: "main",
};

// Browser origins allowed to call each env's API besides the hosted web
// app's, which is added below (see CORS in ARCHITECTURE.md). Stage also
// allows the Vite dev server, so apps/web can run locally against it.
const WEB_DEV_ORIGIN = "http://localhost:5173";
const ALLOWED_ORIGINS_BY_ENV: Record<string, string[]> = {
  stage: [WEB_DEV_ORIGIN],
  prod: [],
};

// Custom domains for the hosted web app. whatsnext.locker's DNS is at
// Namecheap (ALIAS @ and CNAME www to the distribution), and its certificate
// was requested by hand and validated there, since CDK can only validate
// through Route 53 (ARCHITECTURE.md, Custom domain).
const DOMAIN_BY_ENV: Record<string, CustomDomain> = {
  prod: {
    names: ["whatsnext.locker", "www.whatsnext.locker"],
    certificateArn: "arn:aws:acm:us-east-1:110695445537:certificate/1e7ad6e2-1fe9-4276-9fb8-327127165eac",
  },
};

// The app's email (invites) comes from this domain, verified in SES once
// for the account by the prod stack, which owns the identity; stage sends
// through it too. Its DKIM records are CNAMEs at Namecheap (stack outputs
// DkimRecord1..3).
const EMAIL_DOMAIN = "whatsnext.locker";
const EMAIL_FROM = `What's Next <invites@${EMAIL_DOMAIN}>`;
const EMAIL_IDENTITY_OWNER_ENV = "prod";

// The prod stack owns the account-wide watchers, CloudTrail and GuardDuty
// (SECURITY.md); one of each per account.
const ACCOUNT_WATCHERS_OWNER_ENV = "prod";

export interface LifeDashboardStackProps extends StackProps {
  envName: string;
  /** Who's emailed about alarms: `--context alertEmail=…`, from the deploy workflows. */
  alertEmail?: string;
}

/**
 * Composes the six constructs into one deployable stack. Each construct
 * owns one concern (database, auth, storage, API, web hosting, CI/CD trust) per
 * CLAUDE.md's single-responsibility rule — this file just wires them
 * together.
 */
export class LifeDashboardStack extends Stack {
  constructor(scope: Construct, id: string, props: LifeDashboardStackProps) {
    super(scope, id, props);

    const database = new DatabaseConstruct(this, "Database", {
      envName: props.envName,
    });

    const auth = new AuthConstruct(this, "Auth", {
      envName: props.envName,
    });

    const storage = new StorageConstruct(this, "Storage", {
      envName: props.envName,
    });

    const api = new ApiConstruct(this, "Api", {
      envName: props.envName,
      table: database.table,
      userPool: auth.userPool,
      tokenEncryptionKey: storage.tokenEncryptionKey,
      exportsBucket: storage.exportsBucket,
      filesBucket: storage.filesBucket,
      allowedOrigins: ALLOWED_ORIGINS_BY_ENV[props.envName] ?? [],
    });

    // WAF in front of the site and the API (SECURITY.md, Firewall). The
    // browser calls the API at its own address, so it has its own ACL.
    const siteFirewall = new FirewallConstruct(this, "SiteFirewall", { scope: "CLOUDFRONT", requestsPerFiveMinutes: 2000, oauthPathPrefix: "/oauth/" });
    const apiFirewall = new FirewallConstruct(this, "ApiFirewall", { scope: "REGIONAL", requestsPerFiveMinutes: 1500, oauthPathPrefix: `/${props.envName}/oauth/` });
    new wafv2.CfnWebACLAssociation(this, "ApiFirewallAssociation", {
      resourceArn: api.api.deploymentStage.stageArn,
      webAclArn: apiFirewall.webAcl.attrArn,
    });

    new MonitoringConstruct(this, "Monitoring", {
      envName: props.envName,
      api: api.api,
      functions: api.functions,
      alertEmail: props.alertEmail,
      accountWide: props.envName === ACCOUNT_WATCHERS_OWNER_ENV,
    });

    const web = new WebHostingConstruct(this, "Web", {
      webAclArn: siteFirewall.webAcl.attrArn,
      domain: DOMAIN_BY_ENV[props.envName],
      config: {
        apiUrl: api.api.url,
        userPoolId: auth.userPool.userPoolId,
        webClientId: auth.webClient.userPoolClientId,
      },
      connectOrigins: [api.origin, `https://cognito-idp.${this.region}.${this.urlSuffix}`, storage.filesOrigin],
      api: { domainName: api.domainName, stagePath: api.stagePath },
    });
    web.origins.forEach((origin) => api.allowOrigin(origin));
    storage.allowBrowserUploadsFrom([...web.origins, ...(ALLOWED_ORIGINS_BY_ENV[props.envName] ?? [])]);
    auth.sendEmailLinksTo(web.origin);
    api.sendEmailFrom(EMAIL_FROM, EMAIL_DOMAIN, web.origin);
    if (props.envName === EMAIL_IDENTITY_OWNER_ENV) {
      const identity = new ses.EmailIdentity(this, "EmailDomain", { identity: ses.Identity.domain(EMAIL_DOMAIN) });
      identity.dkimRecords.forEach((record, index) => new CfnOutput(this, `DkimRecord${index + 1}`, { value: `CNAME ${record.name} -> ${record.value}` }));
    }

    const cicd = new CiCdConstruct(this, "CiCd", {
      envName: props.envName,
      githubOrg: GITHUB_ORG,
      githubOrgId: GITHUB_ORG_ID,
      githubRepo: GITHUB_REPO,
      githubRepoId: GITHUB_REPO_ID,
      trustedBranch: TRUSTED_BRANCH_BY_ENV[props.envName] ?? props.envName,
      ownsGithubOidcProvider: props.envName === GITHUB_OIDC_PROVIDER_OWNER_ENV,
    });

    // Outputs the clients need to configure themselves against this
    // environment. The agent client's secret is deliberately not an output;
    // read it with `aws cognito-idp describe-user-pool-client`.
    new CfnOutput(this, "ApiUrl", { value: api.api.url });
    new CfnOutput(this, "UserPoolId", { value: auth.userPool.userPoolId });
    new CfnOutput(this, "MobileClientId", {
      value: auth.mobileClient.userPoolClientId,
    });
    new CfnOutput(this, "WebClientId", {
      value: auth.webClient.userPoolClientId,
    });
    new CfnOutput(this, "AgentClientId", {
      value: auth.agentClient.userPoolClientId,
    });
    new CfnOutput(this, "WebUrl", { value: web.origin });
    new CfnOutput(this, "TableName", { value: database.table.tableName });
    new CfnOutput(this, "GitHubActionsRoleArn", {
      value: cicd.deployRole.roleArn,
    });
  }
}
