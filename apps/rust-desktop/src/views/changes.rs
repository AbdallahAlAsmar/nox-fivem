//! Changes view — local fail-closed git checkpoints + Cloud change review/apply/rollback.

use crate::icons::{self, Icon};
use crate::theme;
use crate::widgets;
use crate::{Message, Page};
use iced::font::Weight;
use iced::widget::{button, column, container, row, scrollable, text, Space};
use iced::{Alignment, Element, Length};

pub struct ChangesProps<'a> {
    pub git_summary: &'a str,
    pub git_is_repo: bool,
    pub git_commits: &'a [String],
    pub cloud_changes: &'a [noxes_core::RemoteChange],
    pub expanded_change: Option<&'a str>,
    pub busy_change: Option<&'a str>,
    pub action_status: Option<&'a str>,
    pub selected_server_name: Option<&'a str>,
    pub signed_in: bool,
    pub has_server: bool,
}

pub fn view<'a>(p: ChangesProps<'a>) -> Element<'a, Message> {
    let mut header_actions = row![
        button(
            row![
                icons::render(Icon::Refresh, theme::TEXT, 14.0),
                text("Refresh").size(13).color(theme::TEXT),
            ]
            .spacing(7)
            .align_y(Alignment::Center),
        )
        .on_press(Message::RefreshGit)
        .padding([8, 12])
        .style(|_, s| theme::btn_secondary(s)),
    ]
    .spacing(8)
    .align_y(Alignment::Center);

    if p.has_server && !p.git_is_repo {
        header_actions = header_actions.push(
            button(
                text("Initialize Git")
                    .size(13)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::CANVAS),
            )
            .on_press(Message::InitGitRepo)
            .padding([8, 14])
            .style(|_, s| theme::btn_primary(s)),
        );
    } else if p.has_server {
        header_actions = header_actions.push(
            button(
                text("Create checkpoint")
                    .size(13)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::CANVAS),
            )
            .on_press(Message::CreateCheckpoint)
            .padding([8, 14])
            .style(|_, s| theme::btn_primary(s)),
        );
    }

    let mut content = column![
        row![
            widgets::page_header(
                "Changes",
                "Fail-closed git checkpoints, rollback commits, and cloud-proposed diffs.",
            ),
            Space::new().width(Length::Fill),
            header_actions,
        ]
        .spacing(10)
        .align_y(Alignment::Center),
    ]
    .spacing(18)
    .width(Length::Fill);

    if let Some(note) = p.action_status {
        content = content.push(widgets::inline_banner(
            note,
            theme::SURFACE,
            theme::BORDER_STRONG,
            theme::TEXT_BODY,
            None,
        ));
    }

    if !p.has_server {
        content = content.push(widgets::empty_state(
            Icon::Changes,
            "No local server selected",
            "Choose a FiveM server folder under Servers to inspect git checkpoints and create safe rollback points.",
            "Go to Servers",
            Message::Navigate(Page::Servers),
        ));
    } else {
        let mut commits = column![].spacing(6).width(Length::Fill);
        if p.git_commits.is_empty() {
            commits = commits.push(
                text(if p.git_is_repo {
                    "No commits found yet. Click Create checkpoint to make a rollback point."
                } else {
                    "This FiveM server folder does not have a Git repository yet. Click Initialize Git above to create a .gitignore + initial checkpoint before applying AI changes."
                })
                .size(12)
                .color(theme::TEXT_MUTED),
            );
        } else {
            for line in p.git_commits {
                commits = commits.push(
                    text(line.clone())
                        .size(12)
                        .font(theme::mono(Weight::Normal))
                        .color(theme::TEXT_BODY),
                );
            }
        }

        let srv_label = p.selected_server_name.unwrap_or("Local server");
        content = content.push(
            container(
                column![
                    row![
                        text(format!("Local git checkpoint status · {srv_label}"))
                            .size(13)
                            .font(theme::sans(Weight::Medium))
                            .color(theme::TEXT),
                        Space::new().width(Length::Fill),
                        widgets::mono_tag(
                            if p.git_is_repo { "git ready" } else { "uninitialized" },
                            if p.git_is_repo { theme::SUCCESS } else { theme::WARNING },
                        ),
                    ]
                    .align_y(Alignment::Center),
                    text(p.git_summary.to_owned())
                        .size(12)
                        .font(theme::mono(Weight::Normal))
                        .color(theme::TEXT_SECONDARY),
                    widgets::hairline_h(),
                    commits,
                ]
                .spacing(10),
            )
            .padding(18)
            .width(Length::Fill)
            .style(|_| theme::card(theme::SURFACE, 8.0)),
        );
    }

    if p.signed_in {
        let mut cloud_list = column![].spacing(10).width(Length::Fill);
        if p.cloud_changes.is_empty() {
            cloud_list = cloud_list.push(
                text("No cloud-proposed changes yet.")
                    .size(12)
                    .color(theme::TEXT_MUTED),
            );
        } else {
            for (i, ch) in p.cloud_changes.iter().enumerate() {
                if i > 0 {
                    cloud_list = cloud_list.push(widgets::hairline_h());
                }
                let st_color = match ch.status.as_str() {
                    "applied" => theme::SUCCESS,
                    "pending" | "approved" => theme::WARNING,
                    "failed" | "rollback_failed" => theme::DANGER,
                    "rolled_back" => theme::TEXT_MUTED,
                    _ => theme::TEXT_SECONDARY,
                };
                let is_busy = p.busy_change == Some(ch.id.as_str());
                let is_expanded = p.expanded_change == Some(ch.id.as_str());
                let files_label = if ch.files_touched.is_empty() {
                    ch.id.clone()
                } else {
                    ch.files_touched.join(", ")
                };

                let mut btn_row = row![
                    button(
                        text(if is_expanded { "Hide diff" } else { "View diff" })
                            .size(11)
                            .color(theme::TEXT_SECONDARY),
                    )
                    .on_press(Message::ToggleChangeDiff(ch.id.clone()))
                    .padding([5, 10])
                    .style(|_, s| theme::btn_chip(s)),
                ]
                .spacing(8)
                .align_y(Alignment::Center);

                if matches!(ch.status.as_str(), "pending" | "approved" | "failed") {
                    btn_row = btn_row.push(
                        button(
                            text(if is_busy { "Applying…" } else { "Apply to server" })
                                .size(11)
                                .font(theme::sans(Weight::Medium))
                                .color(theme::CANVAS),
                        )
                        .on_press_maybe((!is_busy).then_some(Message::ApplyCloudChange(ch.id.clone())))
                        .padding([5, 12])
                        .style(|_, s| theme::btn_primary(s)),
                    );
                }
                if ch.status == "pending" || ch.status == "failed" {
                    btn_row = btn_row.push(
                        button(
                            text(if ch.status == "failed" { "Dismiss" } else { "Reject" })
                                .size(11)
                                .color(theme::TEXT_SECONDARY),
                        )
                        .on_press_maybe((!is_busy).then_some(Message::CancelCloudChange(ch.id.clone())))
                        .padding([5, 10])
                        .style(|_, s| theme::btn_secondary(s)),
                    );
                }
                if ch.status == "applied" {
                    btn_row = btn_row.push(
                        button(
                            text(if is_busy { "Rolling back…" } else { "Rollback" })
                                .size(11)
                                .color(theme::TEXT),
                        )
                        .on_press_maybe((!is_busy).then_some(Message::RollbackCloudChange(ch.id.clone())))
                        .padding([5, 10])
                        .style(|_, s| theme::btn_danger(s)),
                    );
                }

                let mut item_col = column![
                    row![
                        column![
                            text(files_label)
                                .size(13)
                                .font(theme::mono(Weight::Medium))
                                .color(theme::TEXT),
                            text(match &ch.git_checkpoint_sha {
                                Some(sha) => format!("id {} · checkpoint {}", ch.id, &sha[..sha.len().min(10)]),
                                None => format!("id {}", ch.id),
                            })
                            .size(11)
                            .font(theme::mono(Weight::Normal))
                            .color(theme::TEXT_MUTED),
                        ]
                        .spacing(3),
                        Space::new().width(Length::Fill),
                        widgets::mono_tag(ch.status.clone(), st_color),
                    ]
                    .align_y(Alignment::Center),
                    btn_row,
                ]
                .spacing(8);

                if let Some(err_str) = ch
                    .apply_result
                    .as_ref()
                    .and_then(|v| v.get("error"))
                    .and_then(|e| e.as_str())
                {
                    item_col = item_col.push(
                        text(format!("Apply error: {err_str}"))
                            .size(11)
                            .font(theme::mono(Weight::Normal))
                            .color(theme::DANGER),
                    );
                }

                if is_expanded {
                    let diff_str = ch.diff.as_deref().unwrap_or("");
                    let mut diff_lines_col = column![].spacing(2).width(Length::Fill);
                    let mut shown = 0usize;
                    for raw_line in diff_str.lines() {
                        if raw_line.starts_with("```") {
                            continue;
                        }
                        if shown >= 120 {
                            diff_lines_col = diff_lines_col.push(
                                text("… diff preview truncated …")
                                    .size(11)
                                    .color(theme::TEXT_MUTED),
                            );
                            break;
                        }
                        let color = if raw_line.starts_with('+') && !raw_line.starts_with("+++") {
                            theme::SUCCESS
                        } else if raw_line.starts_with('-') && !raw_line.starts_with("---") {
                            theme::DANGER
                        } else {
                            theme::TEXT_SECONDARY
                        };
                        diff_lines_col = diff_lines_col.push(
                            text(raw_line.trim_end_matches('\r').to_string())
                                .size(11)
                                .font(theme::mono(Weight::Normal))
                                .color(color),
                        );
                        shown += 1;
                    }
                    item_col = item_col.push(
                        container(diff_lines_col)
                            .padding(10)
                            .width(Length::Fill)
                            .style(|_| theme::card(theme::CANVAS, 6.0)),
                    );
                }

                cloud_list = cloud_list.push(container(item_col).padding([8, 0]));
            }
        }

        content = content.push(
            container(
                column![
                    row![
                        text("Cloud change queue")
                            .size(13)
                            .font(theme::sans(Weight::Medium))
                            .color(theme::TEXT),
                        Space::new().width(Length::Fill),
                        widgets::mono_tag(format!("{} total", p.cloud_changes.len()), theme::TEXT_SECONDARY),
                    ]
                    .align_y(Alignment::Center),
                    cloud_list,
                ]
                .spacing(10),
            )
            .padding(18)
            .width(Length::Fill)
            .style(|_| theme::card(theme::SURFACE, 8.0)),
        );
    }

    scrollable(
        container(content)
            .padding([24, 32])
            .width(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .style(theme::scroll_style)
    .into()
}
