# Agent parity: mimorii

| Layer                                    | Count |
| ---------------------------------------- | ----- |
| Task tools                               | 3     |
| Operations listed as tools               | 18    |
| Operations reachable through the catalog | 113   |
| View operations                          | 0     |
| Excluded operations                      | 53    |
| Operations in total                      | 184   |

## Task tools

- `show_status_overview`
- `show_incident`
- `show_logs`

## Excluded

| Operation                         | Reason                                                                 |
| --------------------------------- | ---------------------------------------------------------------------- |
| `register_user`                   | Signing in and recovering access happen before the person has a token  |
| `sign_in`                         | Signing in and recovering access happen before the person has a token  |
| `verify_two_factor`               | Signing in and recovering access happen before the person has a token  |
| `enroll_two_factor`               | Signing in and recovering access happen before the person has a token  |
| `refresh_session`                 | Signing in and recovering access happen before the person has a token  |
| `sign_out`                        | Signing in and recovering access happen before the person has a token  |
| `request_password_reset`          | Signing in and recovering access happen before the person has a token  |
| `inspect_password_reset`          | Signing in and recovering access happen before the person has a token  |
| `complete_password_reset`         | Signing in and recovering access happen before the person has a token  |
| `delete_account`                  | Only the signed-in person manages their own account in the Mimorii app |
| `export_personal_data`            | Only the signed-in person manages their own account in the Mimorii app |
| `acknowledge_tour`                | Only the signed-in person manages their own account in the Mimorii app |
| `change_password`                 | Only the signed-in person manages their own account in the Mimorii app |
| `get_two_factor`                  | Only the signed-in person manages their own account in the Mimorii app |
| `regenerate_recovery_codes`       | Only the signed-in person manages their own account in the Mimorii app |
| `start_two_factor_replacement`    | Only the signed-in person manages their own account in the Mimorii app |
| `confirm_two_factor_replacement`  | Only the signed-in person manages their own account in the Mimorii app |
| `get_platform_statistics`         | Platform-wide administration stays in the signed-in Mimorii app        |
| `list_platform_users`             | Platform-wide administration stays in the signed-in Mimorii app        |
| `update_platform_user`            | Platform-wide administration stays in the signed-in Mimorii app        |
| `revoke_platform_user_sessions`   | Platform-wide administration stays in the signed-in Mimorii app        |
| `issue_password_reset`            | Platform-wide administration stays in the signed-in Mimorii app        |
| `reset_platform_user_two_factor`  | Platform-wide administration stays in the signed-in Mimorii app        |
| `list_platform_teams`             | Platform-wide administration stays in the signed-in Mimorii app        |
| `update_platform_team`            | Platform-wide administration stays in the signed-in Mimorii app        |
| `get_platform_settings`           | Platform-wide administration stays in the signed-in Mimorii app        |
| `update_platform_settings`        | Platform-wide administration stays in the signed-in Mimorii app        |
| `list_platform_audit_events`      | Platform-wide administration stays in the signed-in Mimorii app        |
| `get_billing_plan`                | Plans and purchases are managed by people in the signed-in Mimorii app |
| `create_checkout`                 | Plans and purchases are managed by people in the signed-in Mimorii app |
| `get_checkout`                    | Plans and purchases are managed by people in the signed-in Mimorii app |
| `restore_purchases`               | Plans and purchases are managed by people in the signed-in Mimorii app |
| `create_google_play_purchase_ids` | Plans and purchases are managed by people in the signed-in Mimorii app |
| `get_public_dashboard`            | Viewers open shared dashboards without an account                      |
| `get_push_capabilities`           | Devices register themselves from the signed-in app                     |
| `register_push_endpoint`          | Devices register themselves from the signed-in app                     |
| `delete_push_endpoint`            | Devices register themselves from the signed-in app                     |
| `download_export`                 | File download                                                          |
| `get_resource_image`              | Binary image                                                           |
| `replace_resource_image`          | Binary image upload                                                    |
| `get_public_status_page`          | Visitors of public status pages use it without an account              |
| `subscribe_to_status_page`        | Visitors of public status pages use it without an account              |
| `verify_status_page_subscription` | Visitors of public status pages use it without an account              |
| `unsubscribe_from_status_page`    | Visitors of public status pages use it without an account              |
| `get_team_logo`                   | Binary image                                                           |
| `replace_team_logo`               | Binary image upload                                                    |
| `accept_team_invitation`          | The invited person accepts in the app                                  |
| `list_connected_apps`             | Only the person manages which apps can act for them                    |
| `list_connected_app_tool_calls`   | Only the person manages which apps can act for them                    |
| `revoke_connected_app`            | Only the person manages which apps can act for them                    |
| `create_access_token`             | Only the person manages which apps can act for them                    |
| `get_authorization_request`       | Only the person manages which apps can act for them                    |
| `decide_authorization_request`    | Only the person manages which apps can act for them                    |
