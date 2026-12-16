//! Changes view — local fail-closed git checkpoints + Cloud change history.

use crate::icons::{self, Icon};
use crate::theme;
use crate::widgets;
use crate::{Message, Page};
use iced::font::Weight;
use iced::widget::{button, column, container, row, scrollable, text, Space};
use iced::{Alignment, Element, Length};

pub struct ChangesProps<'a> {
    pub git_summary: &'a str,
    pub git_commits: &'a [String],
    pub cloud_changes: &'a [noxes_core::RemoteChange],
    pub signed_in: bool,
    pub has_server: bool,
}

pub fn view<'a>(p: ChangesProps<'a>) -> Element<'a, Message> {
    let mut content = column![
        row![
            widgets::page_header(
                "Changes",
                "Fail-closed git checkpoints, rollback commits, and cloud-proposed diffs.",
            ),
            Space::new().width(Length::Fill),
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
            button(
                text("Create checkpoint")
                    .size(13)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::CANVAS),
            )
            .on_press(Message::CreateCheckpoint)
            .padding([8, 14])
            .style(|_, s| theme::btn_primary(s)),
        ]
        .spacing(10)
        .align_y(Alignment::Center),
    ]
    .spacing(18)
    .width(Length::Fill);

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
                text("No commits loaded yet. Click Refresh to read local git history.")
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

        content = content.push(
            container(
                column![
                    text("Local git checkpoint status")
                        .size(13)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::TEXT),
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
        let mut cloud_list = column![].width(Length::Fill);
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
                    "pending" => theme::WARNING,
                    "rolled_back" => theme::TEXT_MUTED,
                    _ => theme::TEXT_SECONDARY,
                };
                cloud_list = cloud_list.push(
                    container(
                        row![
                            text(ch.id.clone())
                                .size(12)
                                .font(theme::mono(Weight::Medium))
                                .color(theme::TEXT),
                            Space::new().width(Length::Fill),
                            widgets::mono_tag(ch.status.clone(), st_color),
                        ]
                        .align_y(Alignment::Center),
                    )
                    .padding([10, 0]),
                );
            }
        }

        content = content.push(
            container(
                column![
                    text("Cloud change queue")
                        .size(13)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::TEXT),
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
