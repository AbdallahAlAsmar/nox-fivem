//! Flagship Studio Chat view — spacious centered workbench with real Noxes
//! Cloud Orchestrator messaging, starter prompts, slash chips, and inline auth.

use crate::icons::{self, Icon};
use crate::theme;
use crate::widgets;
use crate::{ChatEntry, ChatRole, LiveToolStep, Message, Page};
use iced::font::Weight;
use iced::widget::image as img_widget;
use iced::widget::{button, column, container, row, scrollable, text, text_input, Space};
use iced::{Alignment, Element, Length};

const STARTERS: &[(&str, &str)] = &[
    (
        "Build a resource + 3D props",
        "Design a complete QBCore weed growing script with ox_inventory items and Blender prop specs for each growth stage.",
    ),
    (
        "Audit server resources",
        "/verify",
    ),
    (
        "Original tactical SMG spec",
        "Design an original tactical SMG weapon resource for FiveM (inspired by compact stamped-steel SMGs, original geometry) with recoil config and ox_inventory item.",
    ),
    (
        "Inspect local tools",
        "/caps",
    ),
];

pub struct ChatProps<'a> {
    pub messages: &'a [ChatEntry],
    pub draft: &'a str,
    pub sending: bool,
    pub signed_in: bool,
    pub auth_email: Option<&'a str>,
    pub cloud_server_label: Option<&'a str>,
    pub active_model: &'a str,
    pub expanded_thinking: Option<usize>,
    pub live_status: &'a str,
    pub live_thinking: &'a str,
    pub live_text: &'a str,
    pub live_tools: &'a [LiveToolStep],
}

pub fn view<'a>(p: ChatProps<'a>) -> Element<'a, Message> {
    let mut header_row = row![
        widgets::page_header(
            "Chat",
            "Build FiveM scripts, run verification checks, or generate 3D asset specs with Noxes Cloud.",
        ),
        Space::new().width(Length::Fill),
    ]
    .align_y(Alignment::Center);

    if p.signed_in {
        let label = p.cloud_server_label.unwrap_or("Cloud thread ready");
        header_row = header_row.push(
            row![
                widgets::status_badge(label, theme::SUCCESS, theme::TEXT_BODY),
                button(
                    text("New chat")
                        .size(12)
                        .wrapping(iced::widget::text::Wrapping::None)
                        .color(theme::TEXT_SECONDARY),
                )
                .on_press(Message::NewChatThread)
                .padding([6, 14])
                .style(|_, s| theme::btn_chip(s)),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
        );
    }

    let mut thread_col = column![].spacing(18).width(Length::Fill);

    if !p.signed_in {
        thread_col = thread_col.push(widgets::inline_banner(
            "Not signed in — Cloud AI chat requires your NOXES account. Local commands (/caps, /verify, /assets) work offline.",
            theme::SURFACE,
            theme::BORDER_STRONG,
            theme::TEXT_BODY,
            Some(("Sign in", Message::Navigate(Page::Account))),
        ));
    }

    if p.messages.is_empty() {
        let mut grid = column![].spacing(10);
        for pair in STARTERS.chunks(2) {
            let mut r = row![].spacing(10).width(Length::Fill);
            for (title, prompt) in pair {
                let prompt_owned = (*prompt).to_string();
                let title_owned = (*title).to_string();
                let preview = if prompt.starts_with('/') {
                    format!("Run {prompt}")
                } else {
                    prompt.chars().take(68).collect::<String>() + "…"
                };
                r = r.push(
                    button(
                        column![
                            text(title_owned)
                                .size(13)
                                .font(theme::sans(Weight::Medium))
                                .color(theme::TEXT),
                            text(preview).size(12).color(theme::TEXT_MUTED),
                        ]
                        .spacing(4)
                        .width(Length::Fill),
                    )
                    .on_press(Message::ChatQuickPrompt(prompt_owned))
                    .padding([12, 14])
                    .width(Length::Fill)
                    .style(|_, s| theme::btn_row(s, false)),
                );
            }
            grid = grid.push(r);
        }

        thread_col = thread_col.push(
            column![
                Space::new().height(Length::Fixed(18.0)),
                row![
                    img_widget(img_widget::Handle::from_bytes(theme::NOXES_APP_ICON.to_vec()))
                        .width(Length::Fixed(28.0))
                        .height(Length::Fixed(28.0)),
                    text("Start a session")
                        .size(16)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::TEXT),
                ]
                .spacing(10)
                .align_y(Alignment::Center),
                text(if p.signed_in {
                    p.auth_email
                        .map(|e| format!("Signed in as {e}. Pick a starter or describe what you want to ship."))
                        .unwrap_or_else(|| "Signed in to Noxes Cloud. Pick a starter or describe what you want to ship.".into())
                } else {
                    "Pick a local command or sign in under Account to message Noxes Cloud.".into()
                })
                .size(13)
                .color(theme::TEXT_SECONDARY),
                Space::new().height(Length::Fixed(6.0)),
                grid,
            ]
            .spacing(10)
            .width(Length::Fill),
        );
    } else {
        for (idx, entry) in p.messages.iter().enumerate() {
            thread_col = thread_col.push(message_row(idx, entry, p.expanded_thinking == Some(idx)));
        }
        if p.sending {
            thread_col = thread_col.push(live_streaming_card(
                p.live_status,
                p.live_thinking,
                p.live_text,
                p.live_tools,
            ));
        }
    }

    let mut chips = ["/caps", "/verify", "/assets", "/help", "/clear"]
        .iter()
        .fold(row![].spacing(6).align_y(Alignment::Center), |r, cmd| {
            r.push(
                button(
                    text(*cmd)
                        .size(11)
                        .font(theme::mono(Weight::Normal))
                        .color(theme::TEXT_SECONDARY),
                )
                .on_press(Message::ChatQuickPrompt((*cmd).to_string()))
                .padding([5, 10])
                .style(|_, s| theme::btn_chip(s)),
            )
        });
    if p.signed_in {
        let model_short = p.active_model.rsplit('/').next().unwrap_or(p.active_model);
        chips = chips.push(Space::new().width(Length::Fill)).push(
            button(
                text(format!("Model: {model_short}"))
                    .size(11)
                    .font(theme::mono(Weight::Medium))
                    .color(theme::TEXT),
            )
            .on_press(Message::CycleChatModel)
            .padding([5, 10])
            .style(|_, s| theme::btn_chip(s)),
        );
    }

    let send_enabled = !p.sending && !p.draft.trim().is_empty();
    let mut send_btn = button(
        row![
            icons::render(
                Icon::Send,
                if send_enabled {
                    theme::CANVAS
                } else {
                    theme::TEXT_MUTED
                },
                14.0
            ),
            text(if p.sending { "Sending" } else { "Send" })
                .size(13)
                .font(theme::sans(Weight::Medium))
                .color(if send_enabled {
                    theme::CANVAS
                } else {
                    theme::TEXT_MUTED
                }),
        ]
        .spacing(7)
        .align_y(Alignment::Center),
    )
    .padding([9, 14])
    .style(|_, s| theme::btn_primary(s));
    if send_enabled {
        send_btn = send_btn.on_press(Message::ChatSend);
    }

    let composer = container(
        row![
            text_input(
                "Ask Noxes to write code, verify resources, or design 3D assets…",
                p.draft
            )
            .on_input(Message::ChatDraftChanged)
            .on_submit(Message::ChatSend)
            .padding([8, 6])
            .size(14)
            .font(theme::sans(Weight::Normal))
            .style(theme::composer_input_style)
            .width(Length::Fill),
            send_btn,
        ]
        .spacing(10)
        .align_y(Alignment::Center),
    )
    .padding([8, 10])
    .width(Length::Fill)
    .style(|_| theme::card_border(theme::SURFACE, theme::BORDER_STRONG, 10.0));

    let body = column![
        container(header_row)
            .width(Length::Fill)
            .padding([0, 0]),
        scrollable(container(thread_col).padding([8, 4]).width(Length::Fill))
            .width(Length::Fill)
            .height(Length::Fill)
            .style(theme::scroll_style),
        column![chips, composer].spacing(10).width(Length::Fill),
    ]
    .spacing(16)
    .max_width(840)
    .width(Length::Fill)
    .height(Length::Fill);

    container(
        container(body)
            .center_x(Length::Fill)
            .width(Length::Fill)
            .height(Length::Fill),
    )
    .padding([24, 32])
    .width(Length::Fill)
    .height(Length::Fill)
    .style(|_| theme::flat(theme::CANVAS))
    .into()
}

fn render_tool_steps_panel<'a>(steps: &'a [LiveToolStep]) -> Element<'a, Message> {
    let mut col = column![].spacing(5).width(Length::Fill);
    for step in steps {
        let dot_col = if !step.done {
            theme::ACCENT
        } else if step.ok {
            theme::SUCCESS
        } else {
            theme::DANGER
        };
        let state_txt = if !step.done {
            "running"
        } else if step.ok {
            "done"
        } else {
            "failed"
        };
        let detail = if !step.summary.is_empty() {
            step.summary.as_str()
        } else {
            step.detail.as_str()
        };
        let mut r = row![
            container(Space::new())
                .width(Length::Fixed(6.0))
                .height(Length::Fixed(6.0))
                .style(move |_| theme::dot(dot_col)),
            text(step.name.clone())
                .size(11)
                .font(theme::mono(Weight::Medium))
                .color(theme::TEXT),
        ]
        .spacing(8)
        .align_y(Alignment::Center);
        if !detail.is_empty() {
            let short_detail: String = detail.chars().take(78).collect();
            r = r.push(
                text(short_detail)
                    .size(11)
                    .font(theme::mono(Weight::Normal))
                    .color(theme::TEXT_MUTED),
            );
        }
        r = r
            .push(Space::new().width(Length::Fill))
            .push(widgets::mono_tag(state_txt.to_string(), dot_col));
        col = col.push(r);
    }
    container(col)
        .padding([8, 10])
        .width(Length::Fill)
        .style(|_| theme::card(theme::CANVAS, 6.0))
        .into()
}

fn live_streaming_card<'a>(
    status: &'a str,
    thinking: &'a str,
    live_text: &'a str,
    tools: &'a [LiveToolStep],
) -> Element<'a, Message> {
    let hdr_label = if status.trim().is_empty() {
        "Working…"
    } else {
        status
    };
    let mut col = column![
        row![
            container(Space::new())
                .width(Length::Fixed(7.0))
                .height(Length::Fixed(7.0))
                .style(|_| theme::dot(theme::ACCENT)),
            text("NOXES Cloud")
                .size(11)
                .font(theme::mono(Weight::Medium))
                .color(theme::TEXT_SECONDARY),
            Space::new().width(Length::Fill),
            text(hdr_label.to_string())
                .size(11)
                .font(theme::mono(Weight::Normal))
                .color(theme::ACCENT),
        ]
        .spacing(8)
        .align_y(Alignment::Center),
    ]
    .spacing(10)
    .width(Length::Fill);

    if !tools.is_empty() {
        col = col.push(render_tool_steps_panel(tools));
    }

    if !thinking.trim().is_empty() {
        let total_chars = thinking.chars().count();
        let tail: String = if total_chars > 520 {
            format!(
                "…{}",
                thinking
                    .chars()
                    .skip(total_chars - 520)
                    .collect::<String>()
            )
        } else {
            thinking.to_string()
        };
        col = col.push(
            container(
                column![
                    text("THINKING")
                        .size(10)
                        .font(theme::mono(Weight::Medium))
                        .color(theme::TEXT_MUTED),
                    text(tail)
                        .size(12)
                        .font(theme::mono(Weight::Normal))
                        .color(theme::TEXT_SECONDARY),
                ]
                .spacing(5),
            )
            .padding([8, 12])
            .width(Length::Fill)
            .style(|_| theme::card(theme::CANVAS, 6.0)),
        );
    }

    if !live_text.trim().is_empty() {
        col = col.push(render_markdown_body(live_text));
    }

    container(col)
        .padding([14, 18])
        .width(Length::Fill)
        .style(|_| theme::card(theme::SURFACE, 8.0))
        .into()
}

fn message_row<'a>(idx: usize, entry: &'a ChatEntry, show_thinking: bool) -> Element<'a, Message> {
    match entry.role {
        ChatRole::User => row![
            Space::new().width(Length::FillPortion(2)),
            container(
                text(entry.body.clone())
                    .size(14)
                    .font(theme::sans(Weight::Normal))
                    .color(theme::TEXT),
            )
            .padding([11, 15])
            .max_width(560)
            .style(|_| theme::card(theme::ELEVATED, 10.0)),
        ]
        .width(Length::Fill)
        .into(),
        ChatRole::Assistant => {
            let mut hdr = row![
                img_widget(img_widget::Handle::from_bytes(theme::NOXES_APP_ICON.to_vec()))
                    .width(Length::Fixed(18.0))
                    .height(Length::Fixed(18.0)),
                text(entry.sender.clone())
                    .size(11)
                    .font(theme::mono(Weight::Medium))
                    .color(theme::TEXT_SECONDARY),
            ]
            .spacing(7)
            .align_y(Alignment::Center);

            let staged_edit = entry
                .tools
                .iter()
                .any(|t| t == "propose_remote_write" || t == "propose_file_change");
            let built_3d = entry.tools.iter().any(|t| {
                matches!(
                    t.as_str(),
                    "generate_sand3d_model"
                        | "generate_ai_3d_from_prompt"
                        | "generate_prop_assets"
                        | "build_custom_weapon_pack"
                        | "build_vehicle_pack"
                        | "build_feature_bundle"
                )
            });

            if !entry.thinking.trim().is_empty() {
                hdr = hdr.push(
                    button(
                        text(if show_thinking {
                            "Hide thinking"
                        } else {
                            "Thinking"
                        })
                        .size(10)
                        .font(theme::mono(Weight::Normal))
                        .color(theme::TEXT_MUTED),
                    )
                    .on_press(Message::ToggleEntryThinking(idx))
                    .padding([3, 8])
                    .style(|_, s| theme::btn_chip(s)),
                );
            }

            if staged_edit || built_3d {
                hdr = hdr.push(Space::new().width(Length::Fill));
                if built_3d {
                    hdr = hdr.push(
                        button(
                            text("View in 3D Studio →")
                                .size(11)
                                .font(theme::sans(Weight::Medium))
                                .color(theme::TEXT),
                        )
                        .on_press(Message::Navigate(Page::Assets))
                        .padding([4, 10])
                        .style(|_, s| theme::btn_secondary(s)),
                    );
                }
                if staged_edit {
                    hdr = hdr.push(
                        button(
                            text("Changes staged · Review →")
                                .size(11)
                                .font(theme::sans(Weight::Medium))
                                .color(theme::CANVAS),
                        )
                        .on_press(Message::Navigate(Page::Changes))
                        .padding([4, 10])
                        .style(|_, s| theme::btn_primary(s)),
                    );
                }
            }

            let mut msg_col = column![hdr].spacing(10).width(Length::Fill);

            if show_thinking && !entry.thinking.trim().is_empty() {
                msg_col = msg_col.push(
                    container(
                        column![
                            text("THINKING")
                                .size(10)
                                .font(theme::mono(Weight::Medium))
                                .color(theme::TEXT_MUTED),
                            text(entry.thinking.clone())
                                .size(12)
                                .font(theme::mono(Weight::Normal))
                                .color(theme::TEXT_SECONDARY),
                        ]
                        .spacing(5),
                    )
                    .padding([8, 12])
                    .width(Length::Fill)
                    .style(|_| theme::card(theme::CANVAS, 6.0)),
                );
            }

            if !entry.tool_steps.is_empty() {
                msg_col = msg_col.push(render_tool_steps_panel(&entry.tool_steps));
            } else if !entry.tools.is_empty() {
                let chips = entry.tools.iter().fold(row![].spacing(6), |r, t| {
                    r.push(
                        container(
                            text(t.clone())
                                .size(10)
                                .font(theme::mono(Weight::Normal))
                                .color(theme::TEXT_SECONDARY),
                        )
                        .padding([3, 8])
                        .style(|_| theme::card(theme::CANVAS, 4.0)),
                    )
                });
                msg_col = msg_col.push(chips);
            }

            msg_col = msg_col.push(render_markdown_body(&entry.body));

            container(msg_col)
                .padding([14, 18])
                .width(Length::Fill)
                .style(|_| theme::card(theme::SURFACE, 8.0))
                .into()
        }
        ChatRole::System => container(
            row![
                icons::render(Icon::Alert, theme::WARNING, 14.0),
                text(entry.body.clone())
                    .size(12)
                    .font(theme::mono(Weight::Normal))
                    .color(theme::TEXT_SECONDARY),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
        )
        .padding([9, 12])
        .width(Length::Fill)
        .style(|_| theme::card(theme::SURFACE, 6.0))
        .into(),
    }
}

fn render_markdown_body<'a>(body: &'a str) -> Element<'a, Message> {
    let mut blocks = column![].spacing(8).width(Length::Fill);
    let mut in_code = false;
    let mut code_lang = String::new();
    let mut code_lines: Vec<String> = Vec::new();
    let mut prose_lines: Vec<String> = Vec::new();

    let flush_prose = |blocks: &mut iced::widget::Column<'a, Message>, lines: &mut Vec<String>| {
        if lines.is_empty() {
            return;
        }
        let joined = lines.join("\n").trim().to_string();
        lines.clear();
        if !joined.is_empty() {
            *blocks = std::mem::replace(blocks, column![]).push(
                text(joined)
                    .size(14)
                    .font(theme::sans(Weight::Normal))
                    .color(theme::TEXT_BODY),
            );
        }
    };

    for raw_line in body.lines() {
        let trimmed = raw_line.trim();
        if let Some(rest) = trimmed.strip_prefix("```") {
            if in_code {
                let code_text = code_lines.join("\n");
                let lang_label = if code_lang.is_empty() {
                    "CODE".to_string()
                } else {
                    code_lang.to_uppercase()
                };
                code_lines.clear();
                code_lang.clear();
                in_code = false;
                blocks = blocks.push(
                    container(
                        column![
                            container(
                                text(lang_label)
                                    .size(10)
                                    .font(theme::mono(Weight::Medium))
                                    .color(theme::TEXT_MUTED),
                            )
                            .padding([6, 12])
                            .width(Length::Fill)
                            .style(|_| theme::flat(theme::ELEVATED)),
                            widgets::hairline_h(),
                            container(
                                text(code_text)
                                    .size(12)
                                    .font(theme::mono(Weight::Normal))
                                    .color(theme::TEXT_BODY),
                            )
                            .padding([10, 12])
                            .width(Length::Fill),
                        ]
                        .spacing(0),
                    )
                    .width(Length::Fill)
                    .style(|_| theme::card(theme::SURFACE, 6.0)),
                );
            } else {
                flush_prose(&mut blocks, &mut prose_lines);
                in_code = true;
                code_lang = rest.trim().to_string();
            }
            continue;
        }

        if in_code {
            code_lines.push(raw_line.to_string());
            continue;
        }

        if trimmed == "---" || trimmed == "***" {
            flush_prose(&mut blocks, &mut prose_lines);
            blocks = blocks.push(widgets::hairline_h());
            continue;
        }

        if let Some(h) = trimmed
            .strip_prefix("### ")
            .or_else(|| trimmed.strip_prefix("## "))
            .or_else(|| trimmed.strip_prefix("# "))
        {
            flush_prose(&mut blocks, &mut prose_lines);
            blocks = blocks.push(
                text(strip_md_inline(h))
                    .size(15)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::TEXT),
            );
            continue;
        }

        // Numbered section headers like "1. **Renewed-Banking**" or "1. MugShotBase64"
        if let Some((num, rest)) = trimmed.split_once(". ") {
            if !num.is_empty() && num.chars().all(|c| c.is_ascii_digit()) {
                flush_prose(&mut blocks, &mut prose_lines);
                blocks = blocks.push(
                    row![
                        container(
                            text(num.to_string())
                                .size(11)
                                .font(theme::mono(Weight::Medium))
                                .color(theme::ACCENT),
                        )
                        .padding([2, 6])
                        .style(|_| theme::card(theme::CANVAS, 4.0)),
                        text(strip_md_inline(rest))
                            .size(14)
                            .font(theme::sans(Weight::Medium))
                            .color(theme::TEXT),
                    ]
                    .spacing(8)
                    .align_y(Alignment::Center),
                );
                continue;
            }
        }

        // Bullet lines "- **Label**: text" or "  - text"
        if let Some(bullet) = trimmed.strip_prefix("- ").or_else(|| trimmed.strip_prefix("* ")) {
            flush_prose(&mut blocks, &mut prose_lines);
            let indent = if raw_line.starts_with("  ") { 18.0 } else { 4.0 };
            blocks = blocks.push(
                row![
                    Space::new().width(Length::Fixed(indent)),
                    container(Space::new())
                        .width(Length::Fixed(5.0))
                        .height(Length::Fixed(5.0))
                        .style(|_| theme::dot(theme::ACCENT)),
                    text(strip_md_inline(bullet))
                        .size(13)
                        .font(theme::sans(Weight::Normal))
                        .color(theme::TEXT_BODY),
                ]
                .spacing(8)
                .align_y(Alignment::Center),
            );
            continue;
        }

        let clean = strip_md_inline(raw_line);
        if clean.trim().is_empty() {
            flush_prose(&mut blocks, &mut prose_lines);
        } else {
            prose_lines.push(clean);
        }
    }

    if in_code && !code_lines.is_empty() {
        let code_text = code_lines.join("\n");
        blocks = blocks.push(
            container(
                text(code_text)
                    .size(12)
                    .font(theme::mono(Weight::Normal))
                    .color(theme::TEXT_BODY),
            )
            .padding([10, 12])
            .width(Length::Fill)
            .style(|_| theme::card(theme::SURFACE, 6.0)),
        );
    } else {
        flush_prose(&mut blocks, &mut prose_lines);
    }

    blocks.into()
}

fn strip_md_inline(s: &str) -> String {
    s.replace("**", "")
        .replace('`', "")
        .replace("\\+", "+")
        .replace("\\-", "-")
}
