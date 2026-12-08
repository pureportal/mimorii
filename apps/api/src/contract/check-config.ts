import { databaseEngines, smtpSecurityModes } from "@mimorii/contracts";
import * as z from "zod";

const host = z.string().min(1).max(253);
const port = z.number().int().min(1).max(65_535);
const percent = z.number().min(0).max(100);
const milliseconds = z.number().int().min(1).max(300_000);
const warningDays = z.number().int().min(1).max(365);
const count = z.number().int().min(0).max(100_000);
const headers = z.record(z.string().min(1).max(100), z.string().max(2_048));
const expectedValue = z.union([z.string().max(2_000), z.number(), z.boolean(), z.null()]);

const httpMethod = z.string().max(7).describe("GET, HEAD, POST, PUT, PATCH, DELETE or OPTIONS.");
const jsonAssertionOperator = z
  .string()
  .max(32)
  .describe(
    "equals, notEquals, contains, exists, greaterThan, greaterThanOrEqual, lessThan or lessThanOrEqual."
  );

const jsonAssertion = z.strictObject({
  kind: z.literal("assertion"),
  name: z.string().min(1).max(80),
  pointer: z.string().max(512).describe("JSON Pointer into the response body, such as /status."),
  operator: jsonAssertionOperator,
  expectedValue: expectedValue.optional(),
});

type JsonAssertionGroup = {
  kind: "group";
  operator: "and" | "or";
  conditions: Array<z.infer<typeof jsonAssertion> | JsonAssertionGroup>;
};

const jsonAssertionGroup: z.ZodType<JsonAssertionGroup> = z.strictObject({
  kind: z.literal("group"),
  operator: z.enum(["and", "or"]),
  get conditions() {
    return z
      .array(z.union([jsonAssertion, jsonAssertionGroup]))
      .min(1)
      .max(20);
  },
});

type Defaulted<Input extends boolean, Schema extends z.ZodType> = Input extends true
  ? z.ZodOptional<Schema>
  : Schema;

function configSchemas<Input extends boolean>(input: Input) {
  const defaulted = <Schema extends z.ZodType>(schema: Schema) =>
    (input ? schema.optional() : schema) as Defaulted<Input, Schema>;

  const http = z.strictObject({
    target: z.strictObject({
      url: z.url().max(2_048),
      method: defaulted(httpMethod),
      headers: headers.optional(),
      secretHeaderName: z.string().min(1).max(100).optional(),
      body: z.string().max(65_536).optional(),
    }),
    expectedStatuses: defaulted(z.array(z.number().int().min(100).max(599)).min(1).max(20)),
    responseContains: z.string().max(512).optional(),
    expectedHeaders: headers.optional(),
    jsonAssertions: jsonAssertionGroup.optional(),
    latencyWarningMs: milliseconds.optional(),
    certificateWarningDays: warningDays.optional(),
    followRedirects: defaulted(z.boolean()),
    validateTls: defaulted(z.boolean()),
  });

  const tcp = z.strictObject({ target: z.strictObject({ host, port }) });

  const dns = z.strictObject({
    target: z.strictObject({ hostname: host }),
    recordType: defaulted(z.string().max(5).describe("A, AAAA, CNAME, MX, NS, SRV or TXT.")),
    expectedValue: z.string().max(512).optional(),
  });

  const icmp = z.strictObject({
    target: z.strictObject({ host }),
    packetCount: defaulted(z.number().int().min(1).max(20)),
    minimumSuccessPercent: defaulted(percent),
    latencyWarningMs: milliseconds.optional(),
  });

  const wan = z.strictObject({
    targets: z
      .array(z.strictObject({ name: z.string().min(1).max(80), host }))
      .min(1)
      .max(12),
    requiredSuccessfulTargets: defaulted(z.number().int().min(1).max(12)),
    packetCount: defaulted(z.number().int().min(1).max(20)),
    latencyWarningMs: milliseconds.optional(),
  });

  const tls = z.strictObject({
    target: z.strictObject({ host, port: defaulted(port), serverName: host.optional() }),
    certificateWarningDays: defaulted(warningDays),
    validateTls: defaulted(z.boolean()),
  });

  const smtp = z.strictObject({
    target: z.strictObject({
      host,
      port: defaulted(port),
      security: defaulted(z.enum(smtpSecurityModes)),
    }),
    certificateWarningDays: warningDays.optional(),
    validateTls: defaulted(z.boolean()),
  });

  const grpc = z.strictObject({
    target: z.strictObject({
      host,
      port: defaulted(port),
      tls: defaulted(z.boolean()),
      service: z.string().max(200).optional(),
    }),
    validateTls: defaulted(z.boolean()),
  });

  const ntp = z.strictObject({
    target: z.strictObject({ host, port: defaulted(port) }),
    offsetWarningMs: defaulted(milliseconds),
  });

  const domain = z.strictObject({
    target: z.strictObject({ domain: host }),
    expiryWarningDays: defaulted(warningDays),
  });

  const hostMaintenance = z.strictObject({
    securityUpdates: defaulted(z.boolean()),
    softwareUpdates: defaulted(z.boolean()),
    rebootRequired: defaulted(z.boolean()),
    security: defaulted(z.boolean()),
    failedServices: defaulted(z.boolean()),
    securityUpdateCriticalCount: defaulted(count),
    softwareUpdateWarningCount: defaulted(count),
    failedServiceWarningCount: defaulted(count),
    maxUpdateAgeHours: defaulted(z.number().int().min(1).max(8_760)),
  });

  const hostHealth = z.strictObject({
    cpuWarningPercent: defaulted(percent),
    cpuCriticalPercent: defaulted(percent),
    memoryWarningPercent: defaulted(percent),
    memoryCriticalPercent: defaulted(percent),
    loadWarning: z.number().min(0).optional(),
    loadCritical: z.number().min(0).optional(),
    swapWarningPercent: defaulted(percent),
    swapCriticalPercent: defaulted(percent),
    maintenance: hostMaintenance.optional(),
  });

  const disk = z.strictObject({
    mount: z.string().min(1).max(260),
    warningPercent: defaulted(percent),
    criticalPercent: defaulted(percent),
  });

  const docker = z.strictObject({
    containerNamePattern: z.string().max(120).optional(),
    requireHealthy: defaulted(z.boolean()),
    requireRunning: defaulted(z.boolean()),
    maximumRestarts: defaulted(count),
    cpuWarningPercent: defaulted(percent),
    memoryWarningPercent: defaulted(percent),
  });

  const database = z.strictObject({
    target: z.strictObject({
      engine: z.enum(databaseEngines),
      host,
      port: defaulted(port),
      database: z.string().min(1).max(128).optional(),
      username: z.string().min(1).max(128).optional(),
      tls: defaulted(z.boolean()),
    }),
    connectionWarningPercent: defaulted(percent),
    replicationLagWarningSeconds: z.number().int().min(0).max(86_400).optional(),
    slowQueryWarningCount: z.number().int().min(0).max(1_000_000_000).optional(),
    query: z
      .strictObject({
        statement: z.string().min(1).max(4_096),
        expectedValue: expectedValue.optional(),
      })
      .optional(),
  });

  return {
    http,
    tls,
    domain,
    all: z.union([
      http,
      tcp,
      dns,
      icmp,
      wan,
      tls,
      smtp,
      grpc,
      ntp,
      domain,
      hostHealth,
      disk,
      docker,
      database,
    ]),
  };
}

export const checkConfigs = configSchemas(false);

export const checkConfig = checkConfigs.all.describe("Settings for the check type.");

export const checkConfigInput = configSchemas(true).all.describe(
  "Settings for the check type. Omitted settings use defaults; get_check shows the settings of an existing check."
);
