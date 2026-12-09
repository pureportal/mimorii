import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import type { Connection } from "@pureportal/auth";
import { AuditService } from "../common/audit.service.js";
import { signInProviderTemplates, type SignInProvider } from "../contract/admin.js";
import { IdentityService } from "./identity.service.js";

type ProviderConnection = Connection & { template: SignInProvider["template"] };

function isProviderConnection(connection: Connection): connection is ProviderConnection {
  return (signInProviderTemplates as readonly string[]).includes(connection.template);
}

function toProvider(connection: ProviderConnection): SignInProvider {
  return {
    template: connection.template,
    issuer: connection.issuer,
    clientId: connection.clientId,
    createsAccounts: connection.jitMode !== "off",
  };
}

@Injectable()
export class SignInProviderService {
  private readonly logger = new Logger("SignInProvider");

  constructor(
    private readonly identity: IdentityService,
    private readonly audit: AuditService
  ) {}

  async get(): Promise<SignInProvider | null> {
    const connection = await this.connection();
    return connection ? toProvider(connection) : null;
  }

  async save(
    actorId: string,
    input: SignInProvider & { clientSecret: string | null }
  ): Promise<SignInProvider> {
    const existing = await this.connection();
    if (!input.clientSecret && existing?.template !== input.template) {
      throw new UnprocessableEntityException("Enter the client secret.");
    }
    let saved: Connection;
    try {
      saved = await this.identity.auth.saveInstanceConnection({
        template: input.template,
        issuer: input.issuer,
        clientId: input.clientId,
        clientAuth: "client_secret_post",
        clientSecret: input.clientSecret,
        jitMode: input.createsAccounts ? "verified_domains" : "off",
        defaultRole: "member",
        enforced: false,
      });
    } catch (error) {
      this.logger.warn(`Sign-in provider discovery failed: ${String(error)}`);
      throw new UnprocessableEntityException(
        "The provider could not be reached. Check the issuer URL."
      );
    }
    if (existing && existing.id !== saved.id) {
      await this.identity.auth.removeInstanceConnection(existing.id);
    }
    await this.audit.record({
      userId: actorId,
      action: "global_admin.sign_in_provider_saved",
      subjectType: "sign_in_provider",
      metadata: { template: input.template, issuer: input.issuer },
    });
    return toProvider({ ...saved, template: input.template });
  }

  async remove(actorId: string): Promise<void> {
    const existing = await this.connection();
    if (!existing) throw new NotFoundException("No sign-in provider is connected.");
    await this.identity.auth.removeInstanceConnection(existing.id);
    await this.audit.record({
      userId: actorId,
      action: "global_admin.sign_in_provider_removed",
      subjectType: "sign_in_provider",
    });
  }

  private async connection(): Promise<ProviderConnection | null> {
    return (await this.identity.auth.instanceConnections()).find(isProviderConnection) ?? null;
  }
}
