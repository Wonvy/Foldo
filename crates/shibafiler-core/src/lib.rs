//! ShibaFiler 核心引擎：规则解析 → 扫描 → 匹配 → 生成计划 → 执行 → 记录日志 → 撤销。
//!
//! 这个 crate 不依赖任何 UI，CLI 和以后的 Tauri GUI 都只是它外面的一层。

pub mod categories;
pub mod condition;
pub mod config;
pub mod error;
pub mod exec;
pub mod fields;
pub mod fileinfo;
pub mod fsops;
pub mod i18n;
pub mod journal;
pub mod meta;
pub mod paths;
pub mod plan;
pub mod progress;
pub mod protect;
pub mod regex_debug;
pub mod rule;
pub mod scan;
pub mod schedule;
pub mod template;
pub mod undo;
pub mod units;

/// 内置的示例规则，`shibafiler init` 和图形界面的“生成示例规则”都用它。
pub const EXAMPLE_RULES: &str = include_str!("../../../examples/rules.yaml");

pub use config::RuleFile;
pub use error::{Error, Result};
pub use exec::{ExecReport, execute};
pub use journal::Journal;
pub use plan::{
    Op, OpKind, Plan, Skip, build_plan, build_plan_at, build_plan_for_paths, build_plan_with,
};
pub use progress::ScanControl;
pub use protect::SkipKind;
pub use rule::{Folder, Rule, RuleSet, load_rule_file, migrate, parse_rule_file};
pub use undo::{
    UndoCheck, UndoOutcome, UndoReport, preview_undo, preview_undo_with_depth, undo_batch,
    undo_batch_with_depth,
};
