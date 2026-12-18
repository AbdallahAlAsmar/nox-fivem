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
    apply_change, cancel_change, create_server, create_thread, exchange_desktop_token,
    generate_studio_3d, get_me, get_thread_messages, list_changes, list_models, list_players,
    list_servers, list_threads, mint_session_token, rollback_change, scan_server,
    send_chat_message, stream_chat_message, ApiError, ChangeActionResponse, ChatMessageDto,
    ChatResponse, ChatStreamEvent, ChatThread, CreatedServer, MeResponse, ModelOption,
    ModelsResponse, RemoteChange, RemotePlayer, RemoteServer, ScanServerResponse,
    StudioGenerateResponse,
};
pub use cloud::{CloudJobKind, CloudJobRequest, CloudJobStatus, ComputeTarget};
pub use config::{load_config, save_config, NoxesConfig, DEFAULT_ORCHESTRATOR_URL, DEFAULT_WEB_URL};
pub use filesystem::{ensure_scoped, ensure_scoped_allow_missing, ScopedFileEntry};
pub use fivem::{
    find_resource_errors, parse_console_line, send_rcon_command, tail_console_log,
    ConsoleLogEntry, LogLevel, TxAdminConfig,
};
pub use git::{
    create_checkpoint, git_log, git_status, init_git_repo, rollback_files_to_sha,
    rollback_to_sha, CheckpointCommit, GitStatus,
};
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
