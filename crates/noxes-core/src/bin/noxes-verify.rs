use noxes_core::{detect_capabilities, verify_resource};
use std::path::Path;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().collect();
    let Some(cmd) = args.get(1).map(String::as_str) else {
        eprintln!("Usage:\n  noxes-verify verify <resource_dir>\n  noxes-verify capabilities");
        return ExitCode::from(2);
    };

    match cmd {
        "verify" => {
            let Some(dir) = args.get(2) else {
                eprintln!("Missing <resource_dir>");
                return ExitCode::from(2);
            };
            let report = verify_resource(Path::new(dir));
            match serde_json::to_string_pretty(&report) {
                Ok(json) => println!("{json}"),
                Err(e) => {
                    eprintln!("Serialization error: {e}");
                    return ExitCode::from(1);
                }
            }
            if report.passed {
                ExitCode::SUCCESS
            } else {
                ExitCode::from(1)
            }
        }
        "capabilities" => {
            let report = detect_capabilities();
            match serde_json::to_string_pretty(&report) {
                Ok(json) => {
                    println!("{json}");
                    ExitCode::SUCCESS
                }
                Err(e) => {
                    eprintln!("Serialization error: {e}");
                    ExitCode::from(1)
                }
            }
        }
        other => {
            eprintln!("Unknown command: {other}");
            ExitCode::from(2)
        }
    }
}
