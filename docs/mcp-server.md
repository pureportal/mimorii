# MCP server integration

Mimorii serves MCP over Streamable HTTP at `POST /mcp` on its public origin. The endpoint, OAuth and access tokens come from `pureportal-kit` (`@pureportal/server` and `@pureportal/oauth`), so Mimorii follows the shared PurePortal rules for authorization, tool surface and request security.

See [MCP client compatibility](mcp-client-compatibility.md) for the current client assessment.

## Routes

| Route                                                                  | Purpose                        |
| ---------------------------------------------------------------------- | ------------------------------ |
| `/mcp`                                                                 | MCP endpoint                   |
| `/.well-known/oauth-protected-resource/mcp`                            | Protected resource metadata    |
| `/.well-known/oauth-authorization-server`                              | Authorization server metadata  |
| `/oauth/authorize`, `/oauth/token`, `/oauth/register`, `/oauth/revoke` | OAuth endpoints                |
| `/oauth/consent`                                                       | Consent page (web app)         |
| `/settings/connect-agent`                                              | Connect an agent               |
| `/settings/connected-apps`                                             | OAuth grants and access tokens |
| `/settings/access-tokens`                                              | Personal access tokens         |

## Authorization

Clients identify themselves with a Client ID Metadata Document or register through Dynamic Client Registration. Authorization uses the code flow with PKCE S256, and `resource` must be the canonical MCP URL derived from `MIMORII_PUBLIC_URL`:

```text
https://mimorii.example/mcp
```

The consent page is part of the web app. It reads the pending request through `GET /api/v1/authorization-requests/{requestId}` and records the decision through `POST /api/v1/authorization-requests/{requestId}/decide`. Both need a browser session. The page shows the client name and logo, one trust line (the client's domain, "Desktop app on this device" for loopback redirects, or "Unverified app" with the redirect host) and the scopes as toggles with `mcp:read` fixed. It is served with `Content-Security-Policy: frame-ancestors 'none'`.

Access tokens last one hour and are bound to the grant, resource and scopes. Refresh tokens rotate on every use; reusing a rotated refresh token revokes the grant. Changing the password, deleting the account, an administrator disabling the account or resetting its two-factor authentication, and revoking the app in settings revoke the affected grants and access tokens.

## Personal access tokens

Scripts and headless agents use personal access tokens created under Settings → Access tokens with a name, scopes and an expiry of at most one year. A token is shown once, stored hashed, and works on `/mcp` and on `/api/v1` with the same scopes as an OAuth grant. Tokens appear next to OAuth grants in the connected apps list.

## Scopes and permissions

| Scope       | Allows                           |
| ----------- | -------------------------------- |
| `mcp:read`  | Read operations. Always granted. |
| `mcp:write` | Create and change data.          |

Scopes never widen a user's team role. Every operation still checks the caller's role in the team it touches. Session-only operations such as account, administration and token management are not available to OAuth grants or access tokens.

## Tools

The tool surface is projected from the `/api/v1` contract (`openapi/mimorii.openapi.json`). Mimorii has more operations than fit in one tool list, so clients see consolidated task tools plus the catalog tools `search_operations`, `run_read_operation`, `run_write_operation` and `run_script`. `show_team_health` adds the team health dashboard as an MCP Apps view (`ui://mimorii/team-health`). Entities are exposed as resources at `mimorii://<type>/{id}`.

## Deployment

```text
MIMORII_PUBLIC_URL=https://mimorii.example
```

Production requires HTTPS; HTTP is accepted only for loopback deployments. Use `MIMORII_MCP_ALLOWED_HOSTS` only when a trusted proxy sends a different `Host` value.
