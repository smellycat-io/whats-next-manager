import { Construct } from "constructs";
import { Duration, RemovalPolicy } from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as fs from "fs";
import * as path from "path";

const WEB_DIST = path.join(__dirname, "../../../apps/web/dist");

// Vite puts every content-hashed file under assets/, so those can be cached
// forever; index.html and config.json keep their names across deploys and
// must be revalidated so a deploy shows up on the next load.
const HASHED_ASSETS_DIR = "assets";

/** What the app needs to reach this environment, served as /config.json. */
export interface WebAppConfig {
  apiUrl: string;
  userPoolId: string;
  webClientId: string;
}

/** A domain the site is served at besides CloudFront's own. */
export interface CustomDomain {
  /** The primary name first; email links and the WebUrl output use it. */
  names: string[];
  /** An issued ACM certificate in us-east-1 covering every name. */
  certificateArn: string;
}

export interface WebHostingConstructProps {
  config: WebAppConfig;
  domain?: CustomDomain;
  /** Origins the page may call besides its own: the API, Cognito and file storage (for uploads). */
  connectOrigins: string[];
  /** The CLOUDFRONT-scope web ACL guarding the site (SECURITY.md, Firewall). */
  webAclArn: string;
  /** The API, which also serves the Claude connector's paths at the site's own address. */
  api: { domainName: string; stagePath: string };
}

// The Claude connector's MCP endpoint and OAuth paths (AGENT.md, Claude
// connector), served from the site's address so Claude connects to
// https://<site>/mcp and finds its sign-in on the same origin.
const CONNECTOR_PATHS = ["/mcp", "/oauth/*", "/.well-known/*"];

/**
 * The built apps/web bundle in a private S3 bucket behind CloudFront, which
 * serves the strict Content-Security-Policy the localStorage token decision
 * depends on (Client — Web in ARCHITECTURE.md).
 */
export class WebHostingConstruct extends Construct {
  public readonly distribution: cloudfront.Distribution;
  private readonly domainNames: string[];

  constructor(scope: Construct, id: string, props: WebHostingConstructProps) {
    super(scope, id);

    if (!fs.existsSync(path.join(WEB_DIST, "index.html"))) {
      throw new Error(`${WEB_DIST} has no build; run \`npm run build --workspace=apps/web\` first`);
    }

    // Only build output lives here, so it's safe to delete with the stack.
    const bucket = new s3.Bucket(this, "SiteBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    this.domainNames = props.domain?.names ?? [];
    const apiBehavior: cloudfront.BehaviorOptions = {
      origin: new origins.HttpOrigin(props.api.domainName, { originPath: props.api.stagePath }),
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      // Everything but Host, which must be API Gateway's own.
      originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
      functionAssociations: [{ eventType: cloudfront.FunctionEventType.VIEWER_RESPONSE, function: this.restoreWwwAuthenticate() }],
    };
    this.distribution = new cloudfront.Distribution(this, "Distribution", {
      defaultRootObject: "index.html",
      domainNames: props.domain?.names,
      certificate: props.domain && acm.Certificate.fromCertificateArn(this, "Certificate", props.domain.certificateArn),
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      webAclId: props.webAclArn,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: this.securityHeaders(props.connectOrigins),
      },
      additionalBehaviors: Object.fromEntries(CONNECTOR_PATHS.map((pathPattern) => [pathPattern, apiBehavior])),
    });

    new s3deploy.BucketDeployment(this, "DeployAssets", {
      destinationBucket: bucket,
      destinationKeyPrefix: `${HASHED_ASSETS_DIR}/`,
      sources: [s3deploy.Source.asset(path.join(WEB_DIST, HASHED_ASSETS_DIR))],
      cacheControl: [
        s3deploy.CacheControl.setPublic(),
        s3deploy.CacheControl.maxAge(Duration.days(365)),
        s3deploy.CacheControl.immutable(),
      ],
    });

    // The exclude skips assets/ in the source and also keeps this deployment
    // from pruning the files the deployment above put there.
    new s3deploy.BucketDeployment(this, "DeployPages", {
      destinationBucket: bucket,
      sources: [
        s3deploy.Source.asset(WEB_DIST),
        s3deploy.Source.jsonData("config.json", props.config),
      ],
      exclude: [`${HASHED_ASSETS_DIR}/*`],
      cacheControl: [s3deploy.CacheControl.noCache()],
    });
  }

  /** Every https:// origin the site is served at, for CORS allowlists. */
  get origins(): string[] {
    return [...this.domainNames, this.distribution.distributionDomainName].map((name) => `https://${name}`);
  }

  /** The site's main https:// origin: its custom domain if it has one, for email links. */
  get origin(): string {
    return this.origins[0];
  }

  // Tokens sit in localStorage, so the policy's job is to stop any script
  // but the app's own bundle from running and to keep the page from sending
  // anything anywhere but the API and Cognito.
  private securityHeaders(connectOrigins: string[]): cloudfront.ResponseHeadersPolicy {
    const contentSecurityPolicy = [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      // The web app manifest, for installing it as a desktop app (BRAND.md).
      "manifest-src 'self'",
      `connect-src 'self' ${connectOrigins.join(" ")}`,
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
    ].join("; ");

    return new cloudfront.ResponseHeadersPolicy(this, "SecurityHeaders", {
      securityHeadersBehavior: {
        contentSecurityPolicy: { contentSecurityPolicy, override: true },
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(365),
          includeSubdomains: true,
          override: true,
        },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.NO_REFERRER, override: true },
      },
    });
  }

  /**
   * API Gateway renames a Lambda's WWW-Authenticate header to
   * x-amzn-remapped-www-authenticate, but Claude finds where to sign in
   * from WWW-Authenticate on /mcp's 401 (AGENT.md, Claude connector), so
   * this puts it back on the way out.
   */
  private restoreWwwAuthenticate(): cloudfront.Function {
    return new cloudfront.Function(this, "RestoreWwwAuthenticate", {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var headers = event.response.headers;
  var remapped = headers["x-amzn-remapped-www-authenticate"];
  if (remapped) {
    headers["www-authenticate"] = { value: remapped.value };
    delete headers["x-amzn-remapped-www-authenticate"];
  }
  return event.response;
}`),
    });
  }
}
