//! NOXES "Worlds in Motion" design system tokens and widget styles.
//!
//! Single source of truth:
//!   `C:\Users\2026\Desktop\Noxes\Noxes-Studio\NOXES-AI-Design-Guidelines.md`
//!   `C:\Users\2026\Desktop\Noxes\Noxes-Studio\NOXES-Brand-Exports\04_App_Dashboard_Mockup.png`
//!
//! Foundations: Deep Ink (#111315), Carbon (#202326), Graphite Line (#414548),
//! Chalk (#F4F1E9), Paper (#E2DCCE), Vermilion (#E83708).
//! Typeface pair: Barlow Condensed (display) + Inter (product UI).
//! Logos: exact supplied raster crops (`noxes-wordmark.png` + `noxes-app-icon.png`).

use iced::widget::button::{self, Status as ButtonStatus};
use iced::widget::container::Style as ContainerStyle;
use iced::widget::scrollable::{self, Rail, Scroller};
use iced::widget::text_input::{self, Status as InputStatus};
use iced::{Background, Border, Color, Font, Shadow};

// --- Approved "Worlds in Motion" Color System (Section 4) ---
pub const CANVAS: Color = Color::from_rgb8(17, 19, 21);          // #111315 Deep Ink
pub const SIDEBAR: Color = Color::from_rgb8(14, 16, 18);         // #0E1012 Deep Ink Inset
pub const SURFACE: Color = Color::from_rgb8(24, 26, 29);         // #181A1D Recessed panel
pub const ELEVATED: Color = Color::from_rgb8(32, 35, 38);        // #202326 Carbon
pub const HOVER: Color = Color::from_rgb8(40, 44, 48);           // #282C30 Carbon hover

pub const BORDER: Color = Color::from_rgb8(65, 69, 72);          // #414548 Graphite Line
pub const BORDER_STRONG: Color = Color::from_rgb8(104, 102, 95); // #68665F Ash

pub const TEXT: Color = Color::from_rgb8(244, 241, 233);         // #F4F1E9 Chalk
pub const TEXT_BODY: Color = Color::from_rgb8(226, 220, 206);    // #E2DCCE Paper
pub const TEXT_SECONDARY: Color = Color::from_rgb8(182, 176, 164);// #B6B0A4 Paper Line
pub const TEXT_MUTED: Color = Color::from_rgb8(134, 130, 122);   // Readable muted neutral on Deep Ink

pub const ACCENT: Color = Color::from_rgb8(232, 55, 8);          // #E83708 Vermilion
pub const ACCENT_HOVER: Color = Color::from_rgb8(212, 49, 6);    // #D43106 Vermilion deep

// Functional status colors (distinct from brand signal)
pub const SUCCESS: Color = Color::from_rgb8(78, 173, 122);       // #4EAD7A
pub const WARNING: Color = Color::from_rgb8(217, 155, 56);       // #D99B38
pub const DANGER: Color = Color::from_rgb8(220, 38, 38);         // #DC2626

pub const ACTIVE_BG: Color = Color::from_rgba8(232, 55, 8, 0.13);
pub const ERROR_BG: Color = Color::from_rgba8(220, 38, 38, 0.12);
pub const ERROR_BORDER: Color = Color::from_rgba8(220, 38, 38, 0.48);

// --- Approved Fonts (Section 5: Barlow Condensed + Inter) ---
pub const FONT_INTER: &[u8] = include_bytes!("../assets/InterVariable.ttf");
pub const FONT_BARLOW_BOLD: &[u8] = include_bytes!("../assets/BarlowCondensed-Bold.ttf");

use iced::widget::image as img_widget;
use iced::widget::svg::Handle as SvgHandle;
use std::sync::OnceLock;

// --- Exact Approved Raster Brand Assets (Section 2 Rule 3: NEVER redrawn/traced) ---
pub const NOXES_WORDMARK: &[u8] = include_bytes!("../assets/noxes-wordmark.png");
pub const NOXES_APP_ICON: &[u8] = include_bytes!("../assets/noxes-app-icon.png");
pub const NOXES_WINDOW_ICON_RGBA: &[u8] = include_bytes!("../assets/noxes-window-icon-64.rgba");
pub const NOXES_TERRAIN: &[u8] = include_bytes!("../assets/noxes-terrain.png");
pub const BRAND_TARGET: &[u8] = include_bytes!("../assets/brand-target.svg");

/// Cached handle: `Handle::from_bytes` creates a fresh `Id::Unique` on every call,
/// which causes `iced_wgpu` to repeatedly allocate new GPU textures when called inside `view()`.
pub fn wordmark_handle() -> img_widget::Handle {
    static HANDLE: OnceLock<img_widget::Handle> = OnceLock::new();
    HANDLE
        .get_or_init(|| img_widget::Handle::from_bytes(NOXES_WORDMARK))
        .clone()
}

pub fn app_icon_handle() -> img_widget::Handle {
    static HANDLE: OnceLock<img_widget::Handle> = OnceLock::new();
    HANDLE
        .get_or_init(|| img_widget::Handle::from_bytes(NOXES_APP_ICON))
        .clone()
}

pub fn terrain_handle() -> img_widget::Handle {
    static HANDLE: OnceLock<img_widget::Handle> = OnceLock::new();
    HANDLE
        .get_or_init(|| img_widget::Handle::from_bytes(NOXES_TERRAIN))
        .clone()
}

pub fn brand_target_svg_handle() -> SvgHandle {
    static HANDLE: OnceLock<SvgHandle> = OnceLock::new();
    HANDLE
        .get_or_init(|| SvgHandle::from_memory(BRAND_TARGET))
        .clone()
}

pub fn sans(weight: iced::font::Weight) -> Font {
    Font {
        weight,
        ..Font::with_name("Inter")
    }
}

pub fn display() -> Font {
    Font {
        weight: iced::font::Weight::Bold,
        ..Font::with_name("Barlow Condensed")
    }
}

pub fn mono(weight: iced::font::Weight) -> Font {
    Font {
        weight,
        ..Font::MONOSPACE
    }
}

// --- Containers (crisp 2-6px corners, Graphite Line 1px rules) ---
pub fn flat(bg: Color) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(bg)),
        text_color: Some(TEXT),
        ..ContainerStyle::default()
    }
}

pub fn card(bg: Color, radius: f32) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(bg)),
        text_color: Some(TEXT),
        border: Border {
            color: BORDER,
            width: 1.0,
            radius: radius.into(),
        },
        shadow: Shadow::default(),
        snap: true,
    }
}

pub fn card_border(bg: Color, border: Color, radius: f32) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(bg)),
        text_color: Some(TEXT),
        border: Border {
            color: border,
            width: 1.0,
            radius: radius.into(),
        },
        shadow: Shadow::default(),
        snap: true,
    }
}

pub fn pill(bg: Color, border: Color, radius: f32) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(bg)),
        border: Border {
            color: border,
            width: 1.0,
            radius: radius.into(),
        },
        ..ContainerStyle::default()
    }
}

pub fn dot(color: Color) -> ContainerStyle {
    ContainerStyle {
        background: Some(Background::Color(color)),
        border: Border {
            color,
            width: 0.0,
            radius: 99.0.into(),
        },
        ..ContainerStyle::default()
    }
}

// --- Buttons (Section 7: Vermilion fill + Deep Ink text; 4px radius) ---
pub fn btn_primary(status: ButtonStatus) -> button::Style {
    let (bg, border) = match status {
        ButtonStatus::Hovered | ButtonStatus::Pressed => (ACCENT_HOVER, ACCENT_HOVER),
        ButtonStatus::Disabled => (ELEVATED, BORDER),
        ButtonStatus::Active => (ACCENT, ACCENT),
    };
    let text_color = if matches!(status, ButtonStatus::Disabled) {
        TEXT_MUTED
    } else {
        CANVAS
    };
    button::Style {
        background: Some(Background::Color(bg)),
        text_color,
        border: Border {
            color: border,
            width: 1.0,
            radius: 4.0.into(),
        },
        ..button::Style::default()
    }
}

pub fn btn_secondary(status: ButtonStatus) -> button::Style {
    let (bg, border, text_color) = match status {
        ButtonStatus::Hovered | ButtonStatus::Pressed => (HOVER, BORDER_STRONG, TEXT),
        ButtonStatus::Disabled => (SURFACE, BORDER, TEXT_MUTED),
        ButtonStatus::Active => (ELEVATED, BORDER, TEXT),
    };
    button::Style {
        background: Some(Background::Color(bg)),
        text_color,
        border: Border {
            color: border,
            width: 1.0,
            radius: 4.0.into(),
        },
        ..button::Style::default()
    }
}

pub fn btn_ghost(status: ButtonStatus) -> button::Style {
    let (bg, text_color) = match status {
        ButtonStatus::Hovered | ButtonStatus::Pressed => (ELEVATED, TEXT),
        ButtonStatus::Disabled => (Color::TRANSPARENT, TEXT_MUTED),
        ButtonStatus::Active => (Color::TRANSPARENT, TEXT_SECONDARY),
    };
    button::Style {
        background: Some(Background::Color(bg)),
        text_color,
        border: Border {
            color: Color::TRANSPARENT,
            width: 0.0,
            radius: 4.0.into(),
        },
        ..button::Style::default()
    }
}

pub fn btn_danger(status: ButtonStatus) -> button::Style {
    let bg = match status {
        ButtonStatus::Hovered | ButtonStatus::Pressed => Color::from_rgb8(185, 28, 28),
        ButtonStatus::Disabled => ELEVATED,
        ButtonStatus::Active => DANGER,
    };
    button::Style {
        background: Some(Background::Color(bg)),
        text_color: TEXT,
        border: Border {
            color: bg,
            width: 1.0,
            radius: 4.0.into(),
        },
        ..button::Style::default()
    }
}

pub fn btn_nav(status: ButtonStatus, active: bool) -> button::Style {
    let bg = if active {
        ACTIVE_BG
    } else if matches!(status, ButtonStatus::Hovered | ButtonStatus::Pressed) {
        ELEVATED
    } else {
        Color::TRANSPARENT
    };
    button::Style {
        background: Some(Background::Color(bg)),
        text_color: if active { TEXT } else { TEXT_SECONDARY },
        border: Border {
            color: Color::TRANSPARENT,
            width: 0.0,
            radius: 4.0.into(),
        },
        ..button::Style::default()
    }
}

pub fn btn_chip(status: ButtonStatus) -> button::Style {
    let (bg, border, text_color) = match status {
        ButtonStatus::Hovered | ButtonStatus::Pressed => (HOVER, BORDER_STRONG, TEXT),
        ButtonStatus::Disabled => (SURFACE, BORDER, TEXT_MUTED),
        ButtonStatus::Active => (SURFACE, BORDER, TEXT_SECONDARY),
    };
    button::Style {
        background: Some(Background::Color(bg)),
        text_color,
        border: Border {
            color: border,
            width: 1.0,
            radius: 4.0.into(),
        },
        ..button::Style::default()
    }
}

pub fn btn_row(status: ButtonStatus, selected: bool) -> button::Style {
    let (bg, border) = if selected {
        (ELEVATED, ACCENT)
    } else if matches!(status, ButtonStatus::Hovered | ButtonStatus::Pressed) {
        (ELEVATED, BORDER_STRONG)
    } else {
        (SURFACE, BORDER)
    };
    button::Style {
        background: Some(Background::Color(bg)),
        text_color: TEXT,
        border: Border {
            color: border,
            width: 1.0,
            radius: 4.0.into(),
        },
        ..button::Style::default()
    }
}

// --- Text Inputs ---
pub fn input_style(_theme: &iced::Theme, status: InputStatus) -> text_input::Style {
    let (border, bg) = match status {
        InputStatus::Focused { .. } => (ACCENT, SIDEBAR),
        InputStatus::Hovered => (BORDER_STRONG, SIDEBAR),
        InputStatus::Disabled => (BORDER, CANVAS),
        InputStatus::Active => (BORDER, SIDEBAR),
    };
    text_input::Style {
        background: Background::Color(bg),
        border: Border {
            color: border,
            width: 1.0,
            radius: 4.0.into(),
        },
        icon: TEXT_MUTED,
        placeholder: TEXT_MUTED,
        value: TEXT,
        selection: ACTIVE_BG,
    }
}

pub fn composer_input_style(_theme: &iced::Theme, _status: InputStatus) -> text_input::Style {
    text_input::Style {
        background: Background::Color(Color::TRANSPARENT),
        border: Border::default(),
        icon: TEXT_MUTED,
        placeholder: TEXT_MUTED,
        value: TEXT,
        selection: ACTIVE_BG,
    }
}

// --- Dark scrollbar ---
pub fn scroll_style(_theme: &iced::Theme, status: scrollable::Status) -> scrollable::Style {
    let scroller_color = match status {
        scrollable::Status::Hovered { .. } | scrollable::Status::Dragged { .. } => BORDER_STRONG,
        scrollable::Status::Active { .. } => BORDER,
    };
    let rail = Rail {
        background: None,
        border: Border::default(),
        scroller: Scroller {
            background: Background::Color(scroller_color),
            border: Border {
                radius: 2.0.into(),
                width: 0.0,
                color: Color::TRANSPARENT,
            },
        },
    };
    scrollable::Style {
        container: ContainerStyle::default(),
        vertical_rail: rail,
        horizontal_rail: rail,
        gap: None,
        auto_scroll: scrollable::AutoScroll {
            background: Background::Color(SURFACE),
            border: Border::default(),
            shadow: Shadow::default(),
            icon: TEXT_SECONDARY,
        },
    }
}

/// Apply native Windows dark Deep Ink (#111315) titlebar color.
#[cfg(windows)]
pub fn apply_dark_titlebar() -> bool {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR,
        DWMWA_USE_IMMERSIVE_DARK_MODE,
    };
    extern "system" {
        fn GetActiveWindow() -> HWND;
    }

    let hwnd = unsafe { GetActiveWindow() };
    if hwnd.is_null() {
        return false;
    }
    let dark: i32 = 1;
    // COLORREF is 0x00BBGGRR: #111315 -> 0x00151311, #F4F1E9 -> 0x00E9F1F4, #414548 -> 0x00484541
    let caption: u32 = 0x0015_1311;
    let text_col: u32 = 0x00E9_F1F4;
    let border_col: u32 = 0x0048_4541;
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE as u32,
            (&dark as *const i32).cast(),
            std::mem::size_of::<i32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_CAPTION_COLOR as u32,
            (&caption as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_TEXT_COLOR as u32,
            (&text_col as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR as u32,
            (&border_col as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
    }
    true
}

#[cfg(not(windows))]
pub fn apply_dark_titlebar() -> bool {
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cached_brand_handles_reuse_same_id() {
        assert_eq!(wordmark_handle().id(), wordmark_handle().id());
        assert_eq!(app_icon_handle().id(), app_icon_handle().id());
        assert_eq!(terrain_handle().id(), terrain_handle().id());
        assert_eq!(
            brand_target_svg_handle().id(),
            brand_target_svg_handle().id()
        );
    }
}
