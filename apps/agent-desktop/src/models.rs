use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskSnapshot {
    pub mount: String,
    pub used_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TechnologySnapshot {
    pub name: String,
    pub category: String,
    pub version: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContainerSnapshot {
    pub id: String,
    pub name: String,
    pub image: String,
    pub state: String,
    pub health: String,
    pub restart_count: u64,
    pub cpu_percent: f64,
    pub memory_used_bytes: u64,
    pub memory_limit_bytes: u64,
    pub network_received_bytes: u64,
    pub network_transmitted_bytes: u64,
    pub block_read_bytes: u64,
    pub block_written_bytes: u64,
    pub compose_project: Option<String>,
    pub compose_service: Option<String>,
    pub ports: Vec<String>,
    pub started_at: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContainerRuntimeSnapshot {
    pub engine_version: String,
    pub containers: Vec<ContainerSnapshot>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostSnapshot {
    pub snapshot_id: String,
    pub hostname: String,
    pub platform: String,
    pub version: String,
    pub uptime_seconds: u64,
    pub cpu_percent: f32,
    pub load_average: f64,
    pub memory_used_bytes: u64,
    pub memory_total_bytes: u64,
    pub swap_used_bytes: u64,
    pub swap_total_bytes: u64,
    pub process_count: usize,
    pub network_received_bytes: u64,
    pub network_transmitted_bytes: u64,
    pub disks: Vec<DiskSnapshot>,
    pub technologies: Vec<TechnologySnapshot>,
    pub container_runtime: Option<ContainerRuntimeSnapshot>,
    pub observed_at: String,
}

const MAX_DISKS: usize = 128;
const MAX_MOUNT_CHARACTERS: usize = 260;
const MAX_CONTAINERS: usize = 500;
const MAX_CONTAINER_PORTS: usize = 128;

impl HostSnapshot {
    pub fn bounded(mut self) -> Self {
        self.hostname = bounded_text(&self.hostname, 255, "unknown");
        self.platform = bounded_text(&self.platform, 100, std::env::consts::OS);
        self.cpu_percent = if self.cpu_percent.is_finite() {
            self.cpu_percent.clamp(0.0, 100.0)
        } else {
            0.0
        };
        if !self.load_average.is_finite() || self.load_average < 0.0 {
            self.load_average = 0.0;
        }
        self.disks.retain(|disk| {
            !disk.mount.is_empty() && disk.mount.chars().count() <= MAX_MOUNT_CHARACTERS
        });
        self.disks.truncate(MAX_DISKS);
        if let Some(runtime) = self.container_runtime.as_mut() {
            runtime.engine_version = bounded_text(&runtime.engine_version, 100, "unknown");
            runtime.containers.truncate(MAX_CONTAINERS);
            for container in &mut runtime.containers {
                container.name = bounded_text(&container.name, 255, "unknown");
                container.image = bounded_text(&container.image, 500, "unknown");
                if !container.cpu_percent.is_finite() || container.cpu_percent < 0.0 {
                    container.cpu_percent = 0.0;
                }
                container.compose_project = bounded_label(container.compose_project.take());
                container.compose_service = bounded_label(container.compose_service.take());
                container.ports.truncate(MAX_CONTAINER_PORTS);
            }
        }
        self
    }
}

fn bounded_text(value: &str, maximum: usize, fallback: &str) -> String {
    let value = value.trim();
    if value.is_empty() {
        fallback.to_owned()
    } else {
        value.chars().take(maximum).collect()
    }
}

fn bounded_label(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().chars().take(255).collect::<String>())
        .filter(|value| !value.is_empty())
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentTask {
    pub id: String,
    #[serde(rename = "checkId")]
    pub _check_id: String,
    #[serde(rename = "type")]
    pub check_type: CheckType,
    pub timeout_ms: u64,
    pub config: Value,
    pub secret: Option<String>,
    pub favicon_request_id: Option<String>,
    #[serde(rename = "issuedAt")]
    pub _issued_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentPollResponse {
    pub collection_interval_seconds: u64,
    pub collect_host_telemetry: bool,
    pub tasks: Vec<AgentTask>,
    pub plan: String,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CheckType {
    Http,
    Tcp,
    Dns,
    Icmp,
    Wan,
    Host,
    Disk,
    Docker,
    Database,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskResult {
    pub task_id: String,
    pub status: CheckState,
    pub latency_ms: Option<f64>,
    pub status_code: Option<u16>,
    pub message: Option<String>,
    pub metrics: BTreeMap<String, Value>,
    pub checked_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub favicon: Option<FaviconResult>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    tag = "status"
)]
pub enum FaviconResult {
    Retrieved {
        request_id: String,
        data_base64: String,
    },
    Failed {
        request_id: String,
        message: String,
    },
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CheckState {
    Up,
    Degraded,
    Down,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeartbeatRequest {
    pub agent_version: &'static str,
    pub snapshots: Vec<HostSnapshot>,
    pub results: Vec<TaskResult>,
    pub capabilities: Vec<&'static str>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeartbeatResponse {
    pub accepted_at: String,
    pub accepted_snapshots: usize,
    pub accepted_results: usize,
}

#[cfg(test)]
#[path = "models_tests.rs"]
mod tests;
