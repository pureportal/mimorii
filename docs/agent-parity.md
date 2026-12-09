# Agent parity: mimorii

| Layer                                    | Count |
| ---------------------------------------- | ----- |
| Task tools                               | 1     |
| Operations listed as tools               | 18    |
| Operations reachable through the catalog | 113   |
| View operations                          | 0     |
| Excluded operations                      | 53    |
| Operations in total                      | 184   |

## Task tools

- `show_team_health`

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

## Not used by any UI

- `sign_in`
- `verify_two_factor`
- `refresh_session`
- `sign_out`
- `request_password_reset`
- `inspect_password_reset`
- `complete_password_reset`
- `delete_account`
- `update_profile`
- `export_personal_data`
- `change_password`
- `regenerate_recovery_codes`
- `start_two_factor_replacement`
- `confirm_two_factor_replacement`
- `get_platform_statistics`
- `list_platform_users`
- `update_platform_user`
- `revoke_platform_user_sessions`
- `issue_password_reset`
- `reset_platform_user_two_factor`
- `list_platform_teams`
- `update_platform_team`
- `get_platform_settings`
- `update_platform_settings`
- `list_platform_audit_events`
- `create_agent`
- `get_agent`
- `delete_agent`
- `update_agent`
- `rotate_agent_key`
- `list_agent_snapshots`
- `create_app`
- `create_checkout`
- `get_checkout`
- `restore_purchases`
- `create_google_play_purchase_ids`
- `create_check`
- `get_check`
- `delete_check`
- `update_check`
- `batch_update_checks`
- `get_check_history`
- `run_check`
- `create_dashboard`
- `get_dashboard`
- `delete_dashboard`
- `update_dashboard`
- `rotate_dashboard_access_key`
- `revoke_dashboard_access_key`
- `get_public_dashboard`
- `get_heartbeat`
- `delete_heartbeat`
- `update_heartbeat`
- `get_heartbeat_history`
- `rotate_heartbeat_token`
- `get_incident`
- `update_incident`
- `add_incident_update`
- `add_incident_note`
- `acknowledge_incident`
- `get_log_settings`
- `update_log_settings`
- `list_log_sources`
- `create_log_source`
- `delete_log_source`
- `update_log_source`
- `test_log_source`
- `rotate_log_source_token`
- `list_saved_log_searches`
- `create_saved_log_search`
- `delete_saved_log_search`
- `list_log_alerts`
- `create_log_alert`
- `preview_log_alert`
- `delete_log_alert`
- `update_log_alert`
- `search_logs`
- `get_log_volume`
- `get_log_patterns`
- `get_log_fields`
- `get_log_labels`
- `get_log_context`
- `get_incident_logs`
- `create_maintenance_window`
- `get_maintenance_window`
- `delete_maintenance_window`
- `update_maintenance_window`
- `cancel_maintenance_window`
- `create_notification_channel`
- `delete_notification_channel`
- `update_notification_channel`
- `test_notification_channel`
- `create_notification_policy`
- `delete_notification_policy`
- `update_notification_policy`
- `retry_notification_delivery`
- `create_objective`
- `delete_objective`
- `update_objective`
- `register_push_endpoint`
- `delete_push_endpoint`
- `list_audit_events`
- `list_exports`
- `download_export`
- `list_resource_alerts`
- `create_resource_alert`
- `delete_resource_alert`
- `update_resource_alert`
- `get_resource`
- `delete_resource`
- `update_resource`
- `discover_resources`
- `get_resource_metrics`
- `get_resource_image`
- `replace_resource_image`
- `refresh_resource_favicon`
- `list_resource_technologies`
- `delete_status_page`
- `update_status_page`
- `list_status_page_subscribers`
- `remove_status_page_subscriber`
- `get_public_status_page`
- `subscribe_to_status_page`
- `verify_status_page_subscription`
- `unsubscribe_from_status_page`
- `list_teams`
- `create_team`
- `delete_team`
- `update_team`
- `get_team_logo`
- `replace_team_logo`
- `remove_team_member`
- `update_team_member`
- `create_team_invitation`
- `delete_team_invitation`
- `accept_team_invitation`
- `create_traffic_site`
- `get_traffic_site`
- `delete_traffic_site`
- `update_traffic_site`
- `get_traffic_report`
- `get_traffic_heatmap`
- `get_live_traffic`
- `create_heatmap_link`
- `list_connected_app_tool_calls`
- `revoke_connected_app`
- `create_access_token`
- `get_authorization_request`
- `decide_authorization_request`
- `list_event_types`
- `create_webhook_subscription`
- `delete_webhook_subscription`
- `list_webhook_deliveries`
- `redeliver_webhook_delivery`
