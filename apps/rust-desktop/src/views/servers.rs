//! Servers workspace view with clean architectural topographic field artwork,
//! read-only folder scanner, review form, and contextual right inspector.

use crate::icons::{self, Icon};
use crate::storage::LocalServer;
use crate::theme;
use crate::widgets;
use crate::Message;
use iced::font::Weight;
use iced::widget::image as img_widget;
use iced::widget::svg::Handle as SvgHandle;
use iced::widget::{button, column, container, row, scrollable, svg, text, text_input, Space};
use iced::{Alignment, Element, Length};

pub struct ServersProps<'a> {
    pub servers: &'a [LocalServer],
    pub selected: Option<usize>,
    pub adding: bool,
    pub pending: Option<&'a LocalServer>,
    pub draft_name: &'a str,
    pub scanning: bool,
    #[allow(dead_code)]
    pub phase: usize,
    pub confirm_remove: bool,
    pub has_removed: bool,
    pub load_error: Option<&'a str>,
    pub error: Option<&'a str>,
}

pub fn view<'a>(p: ServersProps<'a>) -> Element<'a, Message> {
    let mut header = row![
        widgets::page_header(
            "Servers",
            "Scan local FiveM server-data folders read-only or connect to Noxes Cloud.",
        ),
        Space::new().width(Length::Fill),
        button(
            row![
                icons::render(Icon::Plus, theme::CANVAS, 14.0),
                text(if p.scanning { "Cancel scan" } else { "Add server" })
                    .size(13)
                    .font(theme::sans(Weight::Medium))
                    .color(theme::CANVAS),
            ]
            .spacing(7)
            .align_y(Alignment::Center),
        )
        .on_press(if p.scanning {
            Message::CancelScan
        } else {
            Message::AddServer
        })
        .padding([8, 14])
        .style(|_, s| theme::btn_primary(s)),
    ]
    .align_y(Alignment::Center);

    if p.load_error.is_some() {
        header = header.push(Space::new().width(Length::Fixed(8.0)));
    }

    let mut content = column![header].spacing(20).width(Length::Fill);

    if let Some(err) = p.load_error {
        content = content.push(widgets::inline_banner(
            format!("Saved workspace could not be loaded: {err}"),
            theme::ERROR_BG,
            theme::ERROR_BORDER,
            theme::TEXT,
            Some(("Retry", Message::ReloadWorkspace)),
        ));
    }

    if let Some(err) = p.error {
        content = content.push(widgets::inline_banner(
            err,
            theme::ERROR_BG,
            theme::ERROR_BORDER,
            theme::TEXT,
            None,
        ));
    }

    if p.adding {
        content = content.push(review_form(p.pending, p.draft_name));
    } else {
        let selected_srv = p.selected.and_then(|i| p.servers.get(i));
        let map_label = selected_srv
            .map(|s| s.name.as_str())
            .unwrap_or("No server selected");
        let badge_txt = if p.scanning {
            "Scanning"
        } else if selected_srv.is_some() {
            "Local ready"
        } else {
            "Standby"
        };
        let badge_dot = if p.scanning {
            theme::ACCENT
        } else if selected_srv.is_some() {
            theme::SUCCESS
        } else {
            theme::TEXT_MUTED
        };

        let topo = img_widget(img_widget::Handle::from_bytes(theme::NOXES_TERRAIN.to_vec()))
            .width(Length::Fill)
            .height(Length::Fixed(250.0));

        let topo_card = container(
            column![
                row![
                    svg(SvgHandle::from_memory(theme::BRAND_TARGET.to_vec()))
                        .width(Length::Fixed(22.0))
                        .height(Length::Fixed(22.0)),
                    text(map_label.to_owned())
                        .size(16)
                        .font(theme::display())
                        .color(theme::TEXT),
                    Space::new().width(Length::Fill),
                    widgets::status_badge(badge_txt, badge_dot, theme::TEXT_BODY),
                ]
                .spacing(10)
                .align_y(Alignment::Center)
                .padding([12, 16]),
                widgets::hairline_h(),
                container(topo)
                    .center_x(Length::Fill)
                    .width(Length::Fill)
                    .height(Length::Fixed(250.0))
                    .style(|_| theme::flat(iced::Color::from_rgb8(11, 12, 14))),
                widgets::hairline_h(),
                container(
                    row![
                        text("Concept terrain artwork — Worlds in Motion (illustrative, not live telemetry)")
                            .size(11)
                            .color(theme::TEXT_MUTED),
                        Space::new().width(Length::Fill),
                        text("NOXES FOR FIVEM")
                            .size(10)
                            .font(theme::sans(Weight::Semibold))
                            .color(theme::TEXT_SECONDARY),
                    ]
                    .align_y(Alignment::Center),
                )
                .padding([8, 16])
                .width(Length::Fill),
            ]
            .width(Length::Fill),
        )
        .width(Length::Fill)
        .style(|_| theme::card(theme::SURFACE, 4.0));

        content = content.push(topo_card);

        if p.servers.is_empty() {
            content = content.push(widgets::empty_state(
                Icon::Servers,
                "No local server added",
                "Select your FiveM server-data folder (containing server.cfg or resources) to run static checks and inspect resources without modifying any files.",
                "Add server folder",
                Message::AddServer,
            ));
        } else {
            let mut list = column![].spacing(8).width(Length::Fill);
            for (i, srv) in p.servers.iter().enumerate() {
                let is_sel = p.selected == Some(i);
                let row_btn = button(
                    row![
                        column![
                            text(srv.name.clone())
                                .size(14)
                                .font(theme::sans(Weight::Medium))
                                .color(theme::TEXT),
                            text(srv.path.clone())
                                .size(12)
                                .font(theme::mono(Weight::Normal))
                                .color(theme::TEXT_MUTED),
                        ]
                        .spacing(3),
                        Space::new().width(Length::Fill),
                        widgets::mono_tag(srv.framework.clone(), theme::TEXT_SECONDARY),
                        text(format!("{} res", srv.resources.len()))
                            .size(12)
                            .font(theme::mono(Weight::Normal))
                            .color(theme::TEXT_MUTED),
                        widgets::mono_tag(
                            if srv.has_server_cfg { "cfg ok" } else { "no cfg" },
                            if srv.has_server_cfg {
                                theme::SUCCESS
                            } else {
                                theme::WARNING
                            },
                        ),
                    ]
                    .spacing(12)
                    .align_y(Alignment::Center)
                    .width(Length::Fill),
                )
                .on_press(Message::SelectServer(i))
                .padding([13, 16])
                .width(Length::Fill)
                .style(move |_, s| theme::btn_row(s, is_sel));
                list = list.push(row_btn);
            }
            content = content.push(list);

            if p.has_removed {
                content = content.push(widgets::inline_banner(
                    "Server removed from this local workspace.",
                    theme::SURFACE,
                    theme::BORDER_STRONG,
                    theme::TEXT_SECONDARY,
                    Some(("Undo", Message::UndoRemove)),
                ));
            }
        }
    }

    let main_scroll = scrollable(
        container(content)
            .padding([24, 32])
            .width(Length::Fill),
    )
    .width(Length::Fill)
    .height(Length::Fill)
    .style(theme::scroll_style);

    row![
        main_scroll,
        widgets::hairline_v(),
        inspector(p.servers, p.selected, p.confirm_remove),
    ]
    .width(Length::Fill)
    .height(Length::Fill)
    .into()
}

fn review_form<'a>(pending: Option<&'a LocalServer>, draft_name: &'a str) -> Element<'a, Message> {
    let path = pending.map(|s| s.path.as_str()).unwrap_or("");
    let cfg = pending.map(|s| s.has_server_cfg).unwrap_or(false);
    let count = pending.map(|s| s.resources.len()).unwrap_or(0);

    container(
        column![
            text("Confirm server folder")
                .size(16)
                .font(theme::sans(Weight::Medium))
                .color(theme::TEXT),
            text("Folder inspection is read-only. Give this server a display name to add it to your workspace.")
                .size(13)
                .color(theme::TEXT_SECONDARY),
            text_input("Server display name", draft_name)
                .on_input(Message::NameChanged)
                .padding([9, 12])
                .size(13)
                .style(theme::input_style),
            text(path.to_owned())
                .size(12)
                .font(theme::mono(Weight::Normal))
                .color(theme::TEXT_MUTED),
            row![
                widgets::mono_tag(
                    if cfg { "server.cfg found" } else { "server.cfg missing" },
                    if cfg { theme::SUCCESS } else { theme::WARNING },
                ),
                widgets::mono_tag(format!("{count} resources"), theme::TEXT_SECONDARY),
            ]
            .spacing(8),
            row![
                button(
                    text("Add to workspace")
                        .size(13)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::CANVAS),
                )
                .on_press(Message::ConfirmAdd)
                .padding([8, 16])
                .style(|_, s| theme::btn_primary(s)),
                button(text("Cancel").size(13).color(theme::TEXT_SECONDARY))
                    .on_press(Message::CancelAdd)
                    .padding([8, 14])
                    .style(|_, s| theme::btn_secondary(s)),
            ]
            .spacing(8),
        ]
        .spacing(12),
    )
    .padding(22)
    .width(Length::Fill)
    .style(|_| theme::card(theme::SURFACE, 8.0))
    .into()
}

fn inspector<'a>(
    servers: &'a [LocalServer],
    selected: Option<usize>,
    confirm_remove: bool,
) -> Element<'a, Message> {
    let mut col = column![
        text("Inspector")
            .size(13)
            .font(theme::sans(Weight::Medium))
            .color(theme::TEXT),
    ]
    .spacing(14)
    .width(Length::Fill);

    if let Some(srv) = selected.and_then(|i| servers.get(i)) {
        col = col
            .push(
                column![
                    text(srv.name.clone())
                        .size(14)
                        .font(theme::sans(Weight::Medium))
                        .color(theme::TEXT),
                    text(srv.path.clone())
                        .size(11)
                        .font(theme::mono(Weight::Normal))
                        .color(theme::TEXT_MUTED),
                ]
                .spacing(4),
            )
            .push(widgets::hairline_h())
            .push(widgets::kv_row("Framework", srv.framework.clone()))
            .push(widgets::kv_row("Resources", srv.resources.len().to_string()))
            .push(widgets::kv_row(
                "server.cfg",
                if srv.has_server_cfg { "Found" } else { "Missing" },
            ))
            .push(widgets::kv_row("Compute", "Cloud-first"))
            .push(widgets::kv_row("Escrow guard", "Blocked"))
            .push(widgets::hairline_h())
            .push(
                button(
                    row![
                        icons::render(Icon::Folder, theme::TEXT, 14.0),
                        text("Open folder").size(13).color(theme::TEXT),
                    ]
                    .spacing(8)
                    .align_y(Alignment::Center),
                )
                .on_press(Message::OpenSelectedFolder)
                .padding([8, 12])
                .width(Length::Fill)
                .style(|_, s| theme::btn_secondary(s)),
            );

        if confirm_remove {
            col = col.push(
                column![
                    text("Remove from workspace?").size(12).color(theme::TEXT_SECONDARY),
                    row![
                        button(text("Remove").size(12).color(theme::TEXT))
                            .on_press(Message::ConfirmRemove)
                            .padding([7, 12])
                            .style(|_, s| theme::btn_danger(s)),
                        button(text("Keep").size(12).color(theme::TEXT_SECONDARY))
                            .on_press(Message::CancelRemove)
                            .padding([7, 12])
                            .style(|_, s| theme::btn_secondary(s)),
                    ]
                    .spacing(8),
                ]
                .spacing(8),
            );
        } else {
            col = col.push(
                button(text("Remove server").size(12).color(theme::TEXT_MUTED))
                    .on_press(Message::RemoveServer)
                    .padding([7, 12])
                    .width(Length::Fill)
                    .style(|_, s| theme::btn_ghost(s)),
            );
        }
    } else {
        col = col.push(
            text("Select a server row to inspect its framework, resource count, and safety policy.")
                .size(12)
                .color(theme::TEXT_MUTED),
        );
    }

    container(col)
        .padding([24, 20])
        .width(Length::Fixed(272.0))
        .height(Length::Fill)
        .style(|_| theme::flat(theme::SIDEBAR))
        .into()
}


