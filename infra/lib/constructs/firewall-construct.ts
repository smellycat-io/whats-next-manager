import { Construct } from "constructs";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";

export interface FirewallConstructProps {
  /** CLOUDFRONT for the site's distribution (made in us-east-1), REGIONAL for the API. */
  scope: "CLOUDFRONT" | "REGIONAL";
  /** Requests one address may make in five minutes before it's blocked for a while. */
  requestsPerFiveMinutes: number;
}

/**
 * An AWS WAF web ACL (SECURITY.md, Firewall): blocks addresses AWS knows
 * are bad and requests known to exploit common bugs, and slows any one
 * address that floods the site. AWS's common rules also check request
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
        managed(1, "AWSManagedRulesAmazonIpReputationList"),
        managed(2, "AWSManagedRulesKnownBadInputsRuleSet"),
        managed(3, "AWSManagedRulesCommonRuleSet", ["SizeRestrictions_BODY", "CrossSiteScripting_BODY", "GenericLFI_BODY", "GenericRFI_BODY", "EC2MetaDataSSRF_BODY"]),
      ],
    });
  }
}
