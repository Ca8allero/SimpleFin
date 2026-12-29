//! Investment activity: assets, cash movements, buys, sells and the
//! portfolio summary (§13-§19).
//!
//! Rules agreed with the product owner:
//!   * Every BUY is an independent lot. Lots are never merged or averaged.
//!   * Every SELL is matched manually to the lots it consumes
//!     (`sale_allocations`). Profit/loss only exists when a sale happens.
//!   * Buying and selling never move cash automatically. Cash only changes
//!     through manual DEPOSIT / WITHDRAWAL records.
//!   * capital_invested = deposits - withdrawals
//!     portfolio_value  = capital_invested + realized_profit
//!
//! Amounts in `investment_transactions.total_amount_minor` are always
//! positive: BUY = quantity * price + fees, SELL = quantity * price - fees
//! (total received), DEPOSIT / WITHDRAWAL = the amount moved.

use std::collections::{BTreeMap, HashSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use super::AppState;
use crate::database;

/// Tolerance when comparing fractional quantities (stored as REAL).
const QTY_EPSILON: f64 = 1e-9;

const ASSET_TYPES: [&str; 6] = ["stock", "etf", "fund", "bond", "crypto", "other"];

// ────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────

fn base_currency(conn: &Connection) -> Result<String, String> {
    conn.query_row("SELECT base_currency FROM profile WHERE id = 1", [], |row| {
        row.get(0)
    })
    .map_err(|e| e.to_string())
}

fn validate_date(date: &str) -> Result<(), String> {
    let ok = date.len() == 10
        && date.chars().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                c == '-'
            } else {
                c.is_ascii_digit()
            }
        });
    if ok {
        Ok(())
    } else {
        Err("Date must be in YYYY-MM-DD format.".into())
    }
}

fn validate_positive(value: f64, label: &str) -> Result<(), String> {
    if value.is_finite() && value > 0.0 {
        Ok(())
    } else {
        Err(format!("{label} must be greater than 0."))
    }
}

fn validate_non_negative(value: f64, label: &str) -> Result<(), String> {
    if value.is_finite() && value >= 0.0 {
        Ok(())
    } else {
        Err(format!("{label} must be 0 or more."))
    }
}

fn clean_notes(notes: Option<String>) -> Option<String> {
    notes
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn fmt_qty(q: f64) -> String {
    let s = format!("{:.8}", q);
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn asset_exists(conn: &Connection, asset_id: i64) -> Result<bool, String> {
    conn.query_row(
        "SELECT COUNT(*) FROM assets WHERE id = ?1",
        params![asset_id],
        |row| row.get::<_, i64>(0),
    )
    .map(|count| count > 0)
    .map_err(|e| e.to_string())
}

/// Cost (in minor units, as a float) of the lots a sale consumed:
/// units * purchase price + the purchase fees prorated by units sold.
fn allocation_cost_minor(conn: &Connection, sell_id: i64) -> Result<f64, String> {
    conn.query_row(
        "SELECT COALESCE(SUM(sa.quantity * b.price_per_unit_minor
                            + b.fees_minor * sa.quantity / b.quantity), 0.0)
         FROM sale_allocations sa
         JOIN investment_transactions b ON b.id = sa.buy_transaction_id
         WHERE sa.sell_transaction_id = ?1",
        params![sell_id],
        |row| row.get(0),
    )
    .map_err(|e| e.to_string())
}

// ────────────────────────────────────────────────────────────
// Assets (§14)
// ────────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct Asset {
    pub id: i64,
    pub name: String,
    pub symbol: Option<String>,
    pub asset_type: String,
    pub currency_code: String,
}

#[derive(Debug, Deserialize)]
pub struct NewAsset {
    pub name: String,
    pub symbol: Option<String>,
    pub asset_type: String,
}

#[tauri::command]
pub fn create_asset(state: State<AppState>, asset: NewAsset) -> Result<i64, String> {
    let name = asset.name.trim().to_string();
    if name.is_empty() {
        return Err("Asset name is required.".into());
    }
    if !ASSET_TYPES.contains(&asset.asset_type.as_str()) {
        return Err("Unknown asset type.".into());
    }
    let symbol = asset
        .symbol
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty());

    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;
    let currency = base_currency(&conn)?;

    conn.execute(
        "INSERT INTO assets (name, symbol, asset_type, currency_code) VALUES (?1, ?2, ?3, ?4)",
        params![name, symbol, asset.asset_type, currency],
    )
    .map_err(|e| match e {
        rusqlite::Error::SqliteFailure(err, _)
            if err.code == rusqlite::ErrorCode::ConstraintViolation =>
        {
            "An asset with that symbol and type already exists.".to_string()
        }
        other => other.to_string(),
    })?;

    Ok(conn.last_insert_rowid())
}

#[tauri::command]
pub fn list_assets(state: State<AppState>) -> Result<Vec<Asset>, String> {
    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;
    let mut stmt = conn
        .prepare("SELECT id, name, symbol, asset_type, currency_code FROM assets ORDER BY name")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(Asset {
                id: row.get(0)?,
                name: row.get(1)?,
                symbol: row.get(2)?,
                asset_type: row.get(3)?,
                currency_code: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

// ────────────────────────────────────────────────────────────
// Manual cash movements: DEPOSIT / WITHDRAWAL (§13, §17)
// ────────────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
pub struct NewCashMovement {
    pub kind: String, // "DEPOSIT" | "WITHDRAWAL"
    pub amount: f64,
    pub occurred_on: String, // YYYY-MM-DD
    pub notes: Option<String>,
}

#[tauri::command]
pub fn create_cash_movement(
    state: State<AppState>,
    movement: NewCashMovement,
) -> Result<i64, String> {
    if movement.kind != "DEPOSIT" && movement.kind != "WITHDRAWAL" {
        return Err("Movement must be a deposit or a withdrawal.".into());
    }
    validate_positive(movement.amount, "Amount")?;
    validate_date(&movement.occurred_on)?;

    let amount_minor = database::to_minor_units(movement.amount);
    if amount_minor <= 0 {
        return Err("Amount is too small.".into());
    }

    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;
    let currency = base_currency(&conn)?;

    conn.execute(
        "INSERT INTO investment_transactions (type, occurred_on, total_amount_minor, currency_code, notes)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            movement.kind,
            movement.occurred_on,
            amount_minor,
            currency,
            clean_notes(movement.notes),
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(conn.last_insert_rowid())
}

// ────────────────────────────────────────────────────────────
// BUY (§15): each purchase is an independent lot
// ────────────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
pub struct NewBuy {
    pub asset_id: i64,
    pub occurred_on: String,
    pub quantity: f64,
    pub price_per_unit: f64,
    pub fees: f64,
    pub notes: Option<String>,
}

#[tauri::command]
pub fn create_buy(state: State<AppState>, buy: NewBuy) -> Result<i64, String> {
    validate_date(&buy.occurred_on)?;
    validate_positive(buy.quantity, "Quantity")?;
    validate_positive(buy.price_per_unit, "Price per unit")?;
    validate_non_negative(buy.fees, "Fees")?;

    let price_minor = database::to_minor_units(buy.price_per_unit);
    if price_minor <= 0 {
        return Err("Price per unit is too small.".into());
    }
    let fees_minor = database::to_minor_units(buy.fees);
    let total_minor = (buy.quantity * price_minor as f64).round() as i64 + fees_minor;

    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;
    if !asset_exists(&conn, buy.asset_id)? {
        return Err("Asset not found.".into());
    }
    let currency = base_currency(&conn)?;

    conn.execute(
        "INSERT INTO investment_transactions
            (type, occurred_on, asset_id, quantity, price_per_unit_minor, fees_minor,
             total_amount_minor, currency_code, notes)
         VALUES ('BUY', ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            buy.occurred_on,
            buy.asset_id,
            buy.quantity,
            price_minor,
            fees_minor,
            total_minor,
            currency,
            clean_notes(buy.notes),
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(conn.last_insert_rowid())
}

// ────────────────────────────────────────────────────────────
// SELL (§16): matched manually against specific lots
// ────────────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
pub struct SaleAllocationInput {
    pub buy_transaction_id: i64,
    pub quantity: f64,
}

#[derive(Debug, Deserialize)]
pub struct NewSell {
    pub asset_id: i64,
    pub occurred_on: String,
    pub quantity: f64,
    pub price_per_unit: f64,
    pub fees: f64,
    pub notes: Option<String>,
    pub allocations: Vec<SaleAllocationInput>,
}

#[tauri::command]
pub fn create_sell(state: State<AppState>, sell: NewSell) -> Result<i64, String> {
    validate_date(&sell.occurred_on)?;
    validate_positive(sell.quantity, "Quantity")?;
    validate_positive(sell.price_per_unit, "Price per unit")?;
    validate_non_negative(sell.fees, "Fees")?;

    if sell.allocations.is_empty() {
        return Err("Choose which purchases this sale applies to.".into());
    }

    let mut seen = HashSet::new();
    let mut allocated = 0.0_f64;
    for a in &sell.allocations {
        validate_positive(a.quantity, "Allocated quantity")?;
        if !seen.insert(a.buy_transaction_id) {
            return Err("Each purchase can only appear once per sale.".into());
        }
        allocated += a.quantity;
    }
    if (allocated - sell.quantity).abs() > QTY_EPSILON {
        return Err(format!(
            "The allocated quantity ({}) must equal the quantity sold ({}).",
            fmt_qty(allocated),
            fmt_qty(sell.quantity)
        ));
    }

    let price_minor = database::to_minor_units(sell.price_per_unit);
    if price_minor <= 0 {
        return Err("Price per unit is too small.".into());
    }
    let fees_minor = database::to_minor_units(sell.fees);
    let total_minor = (sell.quantity * price_minor as f64).round() as i64 - fees_minor;
    if total_minor < 0 {
        return Err("Fees can't be larger than the sale amount.".into());
    }

    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;
    if !asset_exists(&conn, sell.asset_id)? {
        return Err("Asset not found.".into());
    }
    let currency = base_currency(&conn)?;

    // Everything below happens in one transaction: if any check fails,
    // nothing is saved.
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;

    for a in &sell.allocations {
        let lot = tx
            .query_row(
                "SELECT type, asset_id, quantity, occurred_on
                 FROM investment_transactions WHERE id = ?1",
                params![a.buy_transaction_id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, Option<i64>>(1)?,
                        row.get::<_, Option<f64>>(2)?,
                        row.get::<_, String>(3)?,
                    ))
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let Some((kind, lot_asset, lot_qty, lot_date)) = lot else {
            return Err("A selected purchase no longer exists.".into());
        };

        if kind != "BUY" || lot_asset != Some(sell.asset_id) {
            return Err("A selected purchase belongs to a different asset.".into());
        }
        if lot_date > sell.occurred_on {
            return Err("You can't sell units before the date they were bought.".into());
        }

        let already: f64 = tx
            .query_row(
                "SELECT COALESCE(SUM(quantity), 0.0) FROM sale_allocations WHERE buy_transaction_id = ?1",
                params![a.buy_transaction_id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        let remaining = lot_qty.unwrap_or(0.0) - already;
        if a.quantity > remaining + QTY_EPSILON {
            return Err(format!(
                "Purchase #{} only has {} units left.",
                a.buy_transaction_id,
                fmt_qty(remaining.max(0.0))
            ));
        }
    }

    tx.execute(
        "INSERT INTO investment_transactions
            (type, occurred_on, asset_id, quantity, price_per_unit_minor, fees_minor,
             total_amount_minor, currency_code, notes)
         VALUES ('SELL', ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            sell.occurred_on,
            sell.asset_id,
            sell.quantity,
            price_minor,
            fees_minor,
            total_minor,
            currency,
            clean_notes(sell.notes),
        ],
    )
    .map_err(|e| e.to_string())?;
    let sell_id = tx.last_insert_rowid();

    for a in &sell.allocations {
        tx.execute(
            "INSERT INTO sale_allocations (sell_transaction_id, buy_transaction_id, quantity)
             VALUES (?1, ?2, ?3)",
            params![sell_id, a.buy_transaction_id, a.quantity],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(sell_id)
}

// ────────────────────────────────────────────────────────────
// Lots and history
// ────────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct Lot {
    pub id: i64,
    pub asset_id: i64,
    pub asset_name: String,
    pub asset_symbol: Option<String>,
    pub occurred_on: String,
    pub quantity: f64,
    pub price_per_unit: f64,
    pub fees: f64,
    /// Units of this purchase that have not been sold yet.
    pub remaining: f64,
}

#[tauri::command]
pub fn list_lots(
    state: State<AppState>,
    asset_id: Option<i64>,
    only_open: bool,
) -> Result<Vec<Lot>, String> {
    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;

    let mut stmt = conn
        .prepare(
            "SELECT t.id, t.asset_id, a.name, a.symbol, t.occurred_on, t.quantity,
                    t.price_per_unit_minor, t.fees_minor,
                    t.quantity - COALESCE(
                        (SELECT SUM(sa.quantity) FROM sale_allocations sa
                         WHERE sa.buy_transaction_id = t.id), 0.0)
             FROM investment_transactions t
             JOIN assets a ON a.id = t.asset_id
             WHERE t.type = 'BUY' AND (?1 IS NULL OR t.asset_id = ?1)
             ORDER BY t.occurred_on, t.id",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![asset_id], |row| {
            let price_minor: i64 = row.get(6)?;
            let fees_minor: i64 = row.get(7)?;
            Ok(Lot {
                id: row.get(0)?,
                asset_id: row.get(1)?,
                asset_name: row.get(2)?,
                asset_symbol: row.get(3)?,
                occurred_on: row.get(4)?,
                quantity: row.get(5)?,
                price_per_unit: database::from_minor_units(price_minor),
                fees: database::from_minor_units(fees_minor),
                remaining: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut lots = Vec::new();
    for row in rows {
        let lot = row.map_err(|e| e.to_string())?;
        if only_open && lot.remaining <= QTY_EPSILON {
            continue;
        }
        lots.push(lot);
    }
    Ok(lots)
}

#[derive(Debug, Serialize)]
pub struct InvestmentTransactionRow {
    pub id: i64,
    pub kind: String,
    pub occurred_on: String,
    pub asset_name: Option<String>,
    pub asset_symbol: Option<String>,
    pub quantity: Option<f64>,
    pub price_per_unit: Option<f64>,
    pub fees: f64,
    pub total_amount: f64,
    pub notes: Option<String>,
    /// Only for SELL rows: profit or loss realized by that sale.
    pub realized_profit: Option<f64>,
}

#[tauri::command]
pub fn list_investment_transactions(
    state: State<AppState>,
) -> Result<Vec<InvestmentTransactionRow>, String> {
    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;

    let mut stmt = conn
        .prepare(
            "SELECT t.id, t.type, t.occurred_on, a.name, a.symbol, t.quantity,
                    t.price_per_unit_minor, t.fees_minor, t.total_amount_minor, t.notes
             FROM investment_transactions t
             LEFT JOIN assets a ON a.id = t.asset_id
             ORDER BY t.occurred_on DESC, t.id DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            let price_minor: Option<i64> = row.get(6)?;
            let fees_minor: i64 = row.get(7)?;
            let total_minor: i64 = row.get(8)?;
            Ok(InvestmentTransactionRow {
                id: row.get(0)?,
                kind: row.get(1)?,
                occurred_on: row.get(2)?,
                asset_name: row.get(3)?,
                asset_symbol: row.get(4)?,
                quantity: row.get(5)?,
                price_per_unit: price_minor.map(database::from_minor_units),
                fees: database::from_minor_units(fees_minor),
                total_amount: database::from_minor_units(total_minor),
                notes: row.get(9)?,
                realized_profit: None,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut result = rows
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    for row in result.iter_mut() {
        if row.kind == "SELL" {
            let cost = allocation_cost_minor(&conn, row.id)?;
            let total_minor = database::to_minor_units(row.total_amount) as f64;
            row.realized_profit = Some(database::from_minor_units(
                (total_minor - cost).round() as i64,
            ));
        }
    }

    Ok(result)
}

// ────────────────────────────────────────────────────────────
// Portfolio summary (§18-§19)
// ────────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct PortfolioSummary {
    pub currency_code: String,
    pub total_deposits: f64,
    pub total_withdrawals: f64,
    /// deposits - withdrawals
    pub capital_invested: f64,
    /// Sum of the profit/loss of every sale
    pub realized_profit: f64,
    /// capital_invested + realized_profit
    pub portfolio_value: f64,
    /// realized_profit / capital_invested * 100 (None if capital <= 0)
    pub roi_percent: Option<f64>,
    /// Deposits registered in the requested month (actual contribution, §17)
    pub month_deposits: f64,
}

#[tauri::command]
pub fn portfolio_summary(
    state: State<AppState>,
    year: i32,
    month: u32,
) -> Result<PortfolioSummary, String> {
    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;
    let currency_code = base_currency(&conn)?;

    let sum_of = |kind: &str| -> Result<i64, String> {
        conn.query_row(
            "SELECT COALESCE(SUM(total_amount_minor), 0) FROM investment_transactions WHERE type = ?1",
            params![kind],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())
    };

    let deposits = sum_of("DEPOSIT")?;
    let withdrawals = sum_of("WITHDRAWAL")?;
    let sales_received = sum_of("SELL")?;

    let total_cost: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(sa.quantity * b.price_per_unit_minor
                                + b.fees_minor * sa.quantity / b.quantity), 0.0)
             FROM sale_allocations sa
             JOIN investment_transactions b ON b.id = sa.buy_transaction_id",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    let realized_minor = ((sales_received as f64) - total_cost).round() as i64;
    let capital_minor = deposits - withdrawals;
    let value_minor = capital_minor + realized_minor;

    let roi_percent = if capital_minor > 0 {
        Some(realized_minor as f64 / capital_minor as f64 * 100.0)
    } else {
        None
    };

    let month_prefix = format!("{:04}-{:02}%", year, month);
    let month_deposits: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(total_amount_minor), 0) FROM investment_transactions
             WHERE type = 'DEPOSIT' AND occurred_on LIKE ?1",
            params![month_prefix],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;

    Ok(PortfolioSummary {
        currency_code,
        total_deposits: database::from_minor_units(deposits),
        total_withdrawals: database::from_minor_units(withdrawals),
        capital_invested: database::from_minor_units(capital_minor),
        realized_profit: database::from_minor_units(realized_minor),
        portfolio_value: database::from_minor_units(value_minor),
        roi_percent,
        month_deposits: database::from_minor_units(month_deposits),
    })
}

// ────────────────────────────────────────────────────────────
// Monthly history (feeds Forecast, §20-§23)
// ────────────────────────────────────────────────────────────

#[derive(Debug, Serialize)]
pub struct MonthlyPoint {
    /// "YYYY-MM"
    pub month: String,
    /// Deposits minus withdrawals registered in the month
    pub net_contribution: f64,
    /// Profit/loss realized by the sales of the month
    pub realized_profit: f64,
    pub sales_count: i64,
    /// Capital invested at the end of the month (deposits - withdrawals so far)
    pub capital_end: f64,
    /// capital_end + realized profit so far
    pub portfolio_value_end: f64,
}

#[derive(Debug, Serialize)]
pub struct PortfolioHistory {
    pub currency_code: String,
    /// Day the investment plan was first saved ("YYYY-MM-DD"), if any
    pub plan_started_on: Option<String>,
    /// One entry per calendar month, from the first month with activity up to
    /// the requested month. Empty when there is no activity yet.
    pub months: Vec<MonthlyPoint>,
}

fn parse_month_key(key: &str) -> Option<(i32, u32)> {
    let year = key.get(0..4)?.parse().ok()?;
    let month = key.get(5..7)?.parse().ok()?;
    Some((year, month))
}

/// Month-by-month history of the portfolio. Activity dated after the
/// requested month is ignored. Profit is accumulated unrounded and rounded
/// once per month boundary, so the last month always matches
/// `portfolio_summary` to the cent.
#[tauri::command]
pub fn portfolio_history(
    state: State<AppState>,
    year: i32,
    month: u32,
) -> Result<PortfolioHistory, String> {
    let conn = state.db.lock().map_err(|_| "database lock poisoned")?;
    let currency_code = base_currency(&conn)?;
    let current_key = format!("{:04}-{:02}", year, month);

    let plan_started_on: Option<String> = conn
        .query_row(
            "SELECT substr(created_at, 1, 10) FROM investment_plan WHERE id = 1",
            [],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let rows: Vec<(i64, String, String, i64)> = {
        let mut stmt = conn
            .prepare(
                "SELECT id, type, occurred_on, total_amount_minor
                 FROM investment_transactions
                 WHERE type IN ('DEPOSIT', 'WITHDRAWAL', 'SELL')
                   AND substr(occurred_on, 1, 7) <= ?1
                 ORDER BY occurred_on, id",
            )
            .map_err(|e| e.to_string())?;
        let mapped = stmt
            .query_map(params![current_key], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, i64>(3)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        let collected = mapped
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        collected
    };

    // month -> (net contribution in minor units, realized profit in minor units, sales)
    let mut by_month: BTreeMap<String, (i64, f64, i64)> = BTreeMap::new();
    for (id, kind, date, total_minor) in rows {
        let Some(key) = date.get(..7) else { continue };
        let entry = by_month.entry(key.to_string()).or_insert((0, 0.0, 0));
        match kind.as_str() {
            "DEPOSIT" => entry.0 += total_minor,
            "WITHDRAWAL" => entry.0 -= total_minor,
            "SELL" => {
                let cost = allocation_cost_minor(&conn, id)?;
                entry.1 += total_minor as f64 - cost;
                entry.2 += 1;
            }
            _ => {}
        }
    }

    let Some(first_key) = by_month.keys().next().cloned() else {
        return Ok(PortfolioHistory {
            currency_code,
            plan_started_on,
            months: Vec::new(),
        });
    };
    let (mut y, mut m) = parse_month_key(&first_key).ok_or("Invalid date in history.")?;

    let mut months = Vec::new();
    let mut capital_minor: i64 = 0;
    let mut cumulative_profit: f64 = 0.0;
    let mut previous_rounded: i64 = 0;

    loop {
        let key = format!("{:04}-{:02}", y, m);
        if key > current_key {
            break;
        }

        let (net_minor, profit_minor, sales) =
            by_month.get(&key).copied().unwrap_or((0, 0.0, 0));
        capital_minor += net_minor;
        cumulative_profit += profit_minor;
        let cumulative_rounded = cumulative_profit.round() as i64;
        let month_profit = cumulative_rounded - previous_rounded;
        previous_rounded = cumulative_rounded;

        months.push(MonthlyPoint {
            month: key,
            net_contribution: database::from_minor_units(net_minor),
            realized_profit: database::from_minor_units(month_profit),
            sales_count: sales,
            capital_end: database::from_minor_units(capital_minor),
            portfolio_value_end: database::from_minor_units(capital_minor + cumulative_rounded),
        });

        if m == 12 {
            y += 1;
            m = 1;
        } else {
            m += 1;
        }
    }

    Ok(PortfolioHistory {
        currency_code,
        plan_started_on,
        months,
    })
}