pub mod api;
pub mod cloud;
pub mod config;
pub mod filesystem;
pub mod fivem;
pub mod git;
pub mod glb_preview;
pub mod oauth;
pub mod scanner;
pub mod toolchain;
pub mod verifier;
pub mod ws_agent;

pub use api::{
    create_server, create_thread, exchange_desktop_token, get_thread_messages, list_changes,
    list_players, list_servers,
    list_threads, mint_session_token, send_chat_message, ApiError, ChatMessageDto, ChatResponse,
    ChatThread, CreatedServer, RemoteChange, RemotePlayer, RemoteServer,
};
pub use cloud::{CloudJobKind, CloudJobRequest, CloudJobStatus, ComputeTarget};
pub use config::{load_config, save_config, NoxesConfig, DEFAULT_ORCHESTRATOR_URL, DEFAULT_WEB_URL};
pub use filesystem::{ensure_scoped, ensure_scoped_allow_missing, ScopedFileEntry};
pub use fivem::{
    find_resource_errors, parse_console_line, send_rcon_command, tail_console_log,
    ConsoleLogEntry, LogLevel, TxAdminConfig,
};
pub use git::{create_checkpoint, git_log, git_status, rollback_to_sha, CheckpointCommit, GitStatus};
pub use glb_preview::{inspect_glb, GlbSummary};
pub use oauth::{
    await_oauth_callback, build_desktop_auth_url, build_sign_in_url, extract_query_param,
    open_system_browser, DEFAULT_OAUTH_PORT,
};
pub use scanner::{ResourceInfo, ScanResult, Scanner};
pub use toolchain::{detect_capabilities, CapabilityReport, ToolStatus};
pub use verifier::{
    verify_resource, CheckResult, Diagnostic, Severity, VerificationReport,
};
pub use ws_agent::{
    connect_ws_agent, dispatch_agent_action, orchestrator_ws_url, sha256_hex,
    AgentConnectionConfig, AgentStatus, WsAgentHandle,
};
