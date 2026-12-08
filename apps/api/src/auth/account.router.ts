import { Injectable } from "@nestjs/common";
import { implement } from "@orpc/server";
import { actorOf, ApiError, guard, streamDownload, type ApiContext } from "@pureportal/api";
import { accountContract } from "../contract/account.js";
import { httpErrors } from "../pureportal/http-errors.js";
import { AccountService } from "./account.service.js";
import { AuthService } from "./auth.service.js";
import { PasswordResetService } from "./password-reset.service.js";
import { SessionService } from "./session.service.js";
import { TwoFactorSettingsService } from "./two-factor-settings.service.js";

const BEARER = /^Bearer\s+(\S+)$/i;

function noStore(context: ApiContext): void {
  context.resHeaders?.set("cache-control", "no-store");
}

@Injectable()
export class AccountRouter {
  constructor(
    private readonly auth: AuthService,
    private readonly account: AccountService,
    private readonly passwordResets: PasswordResetService,
    private readonly twoFactor: TwoFactorSettingsService,
    private readonly sessions: SessionService
  ) {}

  create() {
    const api = implement(accountContract).$context<ApiContext>().use(guard).use(httpErrors);
    const session = async (context: ApiContext) => {
      const token = BEARER.exec(context.reqHeaders?.get("authorization") ?? "")?.[1];
      const current = token ? await this.sessions.authenticate(token) : null;
      if (!current) throw new ApiError("unauthorized", "Sign in to Mimorii to continue.");
      return current;
    };
    return implement(accountContract)
      .$context<ApiContext>()
      .router({
        register: api.register.handler(({ input, context }) => {
          noStore(context);
          return this.auth.register(input);
        }),
        signIn: api.signIn.handler(({ input, context }) => {
          noStore(context);
          return this.auth.login(input);
        }),
        verifyTwoFactor: api.verifyTwoFactor.handler(({ input, context }) => {
          noStore(context);
          return this.auth.verifyTwoFactor(input);
        }),
        enrollTwoFactor: api.enrollTwoFactor.handler(({ input, context }) => {
          noStore(context);
          return this.auth.enrollTwoFactor(input);
        }),
        refreshSession: api.refreshSession.handler(({ input, context }) => {
          noStore(context);
          return this.auth.refreshSession(input.refreshToken);
        }),
        signOut: api.signOut.handler(async ({ input }) => {
          await this.auth.revokeSession(input.refreshToken);
          return { signedOut: true as const };
        }),
        requestPasswordReset: api.requestPasswordReset.handler(async ({ input, context }) => {
          noStore(context);
          await this.passwordResets.request(input.email);
          return { accepted: true as const };
        }),
        inspectPasswordReset: api.inspectPasswordReset.handler(({ input, context }) => {
          noStore(context);
          return this.passwordResets.inspect(input.token);
        }),
        completePasswordReset: api.completePasswordReset.handler(async ({ input, context }) => {
          noStore(context);
          await this.passwordResets.complete(input);
          return { completed: true as const };
        }),
        me: api.me.handler(({ context }) => this.auth.current(actorOf(context).userId)),
        updateProfile: api.updateProfile.handler(({ input, context }) =>
          this.auth.updateProfile(actorOf(context).userId, input)
        ),
        deleteAccount: api.deleteAccount.handler(async ({ input, context }) => {
          await this.account.delete((await session(context)).user, input.password);
        }),
        exportPersonalData: api.exportPersonalData.handler(async ({ context }) => {
          noStore(context);
          const data = await this.account.export((await session(context)).user);
          return streamDownload(
            (async function* () {
              yield JSON.stringify(data, null, 2);
            })(),
            { name: "mimorii-personal-data.json", type: "application/json" }
          );
        }),
        acknowledgeTour: api.acknowledgeTour.handler(({ input, context }) =>
          this.auth.acknowledgeTour(actorOf(context).userId, input.tourId)
        ),
        changePassword: api.changePassword.handler(async ({ input, context }) => {
          await this.auth.changePassword(actorOf(context).userId, input);
          return { changed: true as const };
        }),
        twoFactor: api.twoFactor.handler(({ context }) =>
          this.twoFactor.status(actorOf(context).userId)
        ),
        regenerateRecoveryCodes: api.regenerateRecoveryCodes.handler(async ({ input, context }) => {
          noStore(context);
          return this.twoFactor.regenerateRecoveryCodes((await session(context)).user, input);
        }),
        startTwoFactorReplacement: api.startTwoFactorReplacement.handler(
          async ({ input, context }) => {
            noStore(context);
            return this.twoFactor.startReplacement((await session(context)).user, input);
          }
        ),
        confirmTwoFactorReplacement: api.confirmTwoFactorReplacement.handler(
          async ({ input, context }) => {
            const { user, sessionId } = await session(context);
            await this.twoFactor.confirmReplacement(user, sessionId, input);
            return { replaced: true as const };
          }
        ),
      });
  }
}
