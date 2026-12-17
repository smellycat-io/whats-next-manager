import { Construct } from "constructs";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";

export interface FirewallConstructProps {
  /** CLOUDFRONT for the site's distribution (made in us-east-1), REGIONAL for the API. */
  scope: "CLOUDFRONT" | "REGIONAL";
  /** Requests one address may make in five minutes before it's blocked for a while. */
  requestsPerFiveMinutes: number;
  /** Where the connector's OAuth paths start as this ACL sees them: "/oauth/" at the site, "/<stage>/oauth/" at the API. */
  oauthPathPrefix: string;
}

/** Sign-in requests one address may make in five minutes; connecting takes a handful. */
const OAUTH_REQUESTS_PER_FIVE_MINUTES = 100;

/**
 * An AWS WAF web ACL (SECURITY.md, Firewall): blocks addresses AWS knows
 * are bad and requests known to exploit common bugs, and slows any one
 * address that floods the site, or the connector's sign-in. AWS's common rules also check request
 * bodies, but notes, pasted meeting notes and tracker imports are long and
 * can hold code-like text, so those body checks only count, never block.
 */
export class FirewallConstruct extends Construct {
  public readonly webAcl: wafv2.CfnWebACL;

  constructor(scope: Construct, id: string, props: FirewallConstructProps) {
    super(scope, id);

    const visibility = (metricName: string): wafv2.CfnWebACL.VisibilityConfigProperty => ({
      cloudWatchMetricsEnabled: true,
      sampledRequestsEnabled: true,
      metricName,
    });
    const managed = (priority: number, name: string, countOnly: string[] = []): wafv2.CfnWebACL.RuleProperty => ({
      name,
      priority,
      overrideAction: { none: {} },
      statement: {
        managedRuleGroupStatement: {
          vendorName: "AWS",
          name,
          ruleActionOverrides: countOnly.map((rule) => ({ name: rule, actionToUse: { count: {} } })),
        },
      },
      visibilityConfig: visibility(name),
    });

    this.webAcl = new wafv2.CfnWebACL(this, "WebAcl", {
      scope: props.scope,
      defaultAction: { allow: {} },
      visibilityConfig: visibility(`${id}-acl`),
      rules: [
        {
          name: "RateLimitPerAddress",
          priority: 0,
          action: { block: {} },
          statement: { rateBasedStatement: { limit: props.requestsPerFiveMinutes, aggregateKeyType: "IP" } },
          visibilityConfig: visibility("RateLimitPerAddress"),
        },
        {
          name: "OAuthPerAddress",
          priority: 1,
          action: { block: {} },
          statement: {
            rateBasedStatement: {
              limit: OAUTH_REQUESTS_PER_FIVE_MINUTES,
              aggregateKeyType: "IP",
              scopeDownStatement: {
                byteMatchStatement: {
                  fieldToMatch: { uriPath: {} },
                  positionalConstraint: "STARTS_WITH",
                  searchString: props.oauthPathPrefix,
                  textTransformations: [{ priority: 0, type: "NONE" }],
                },
              },
            },
          },
          visibilityConfig: visibility("OAuthPerAddress"),
        },
        managed(2, "AWSManagedRulesAmazonIpReputationList"),
        managed(3, "AWSManagedRulesKnownBadInputsRuleSet"),
        managed(4, "AWSManagedRulesCommonRuleSet", ["SizeRestrictions_BODY", "CrossSiteScripting_BODY", "GenericLFI_BODY", "GenericRFI_BODY", "EC2MetaDataSSRF_BODY"]),
      ],
    });
  }
}
