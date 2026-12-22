//! What a basket is made of. Shared by the three contracts so they can never disagree about it.
#![no_std]
use soroban_sdk::{contracterror, contracttype, panic_with_error, Address, Env, Vec, I256};

/// One whole share. Shares have 7 decimals.
pub const ONE_SHARE: i128 = 10_000_000;
pub const MAX_COMPONENTS: u32 = 8;

const DAY: u32 = 17_280;

/// `units` is the raw amount of `token` behind one whole share.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Component {
    pub token: Address,
    pub units: i128,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum RecipeError {
    /// A recipe has 1 to 8 components.
    WrongSize = 1,
    /// Tokens must be strictly ascending by address, which also rules out duplicates.
    NotAscending = 2,
    UnitsNotPositive = 3,
    /// A component carries something besides `token` and `units`.
    ExtraFields = 4,
}

/// Fails unless this is a list a basket can be made of.
pub fn check(e: &Env, components: &Vec<Component>) {
    if components.is_empty() || components.len() > MAX_COMPONENTS {
        panic_with_error!(e, RecipeError::WrongSize);
    }
    let mut previous: Option<Address> = None;
    for c in components.iter() {
        if c.units <= 0 {
            panic_with_error!(e, RecipeError::UnitsNotPositive);
        }
        if previous.is_some_and(|p| p >= c.token) {
            panic_with_error!(e, RecipeError::NotAscending);
        }
        previous = Some(c.token);
    }
    // Reading a component ignores fields it does not know, but a page that lists the recipe would show them.
    if Vec::from_iter(e, components.iter()) != *components {
        panic_with_error!(e, RecipeError::ExtraFields);
    }
}

/// The raw amount of a token that `shares` need, rounded up so the basket is never short.
pub fn amount_in(e: &Env, units: i128, shares: i128) -> i128 {
    -mul_div(e, units, -shares, ONE_SHARE)
}

/// `a * b / c` rounded down, for a positive `c`. The product may be larger than an i128, the result may not.
pub fn mul_div(e: &Env, a: i128, b: i128, c: i128) -> i128 {
    let wide = |n| I256::from_i128(e, n);
    let product = wide(a).mul(&wide(b));
    product.sub(&product.rem_euclid(&wide(c))).div(&wide(c)).to_i128().unwrap()
}

/// Below 30 days of storage left, adds one day per use. Storing code costs real money, so whoever comes along after a quiet
/// month must not be billed for the whole month.
pub fn keep_alive(e: &Env) {
    e.storage().instance().extend_ttl_with_limits(30 * DAY, DAY, DAY);
}
