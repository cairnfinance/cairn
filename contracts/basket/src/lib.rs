//! A basket: one token that holds a fixed recipe of other tokens and gives them back.
//!
//! Accounting. For each token, `entitled` is the number of shares that still have a right to it: the supply plus the
//! shares that were redeemed while skipping that token. Skipping only moves shares from the first group to the second,
//! so a skipped claim is worth exactly what a share is worth, before and after any clawback, and paying one person never
//! changes what anyone else is owed.
#![no_std]
use recipe::{amount_in, keep_alive, mul_div, Component, ONE_SHARE};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token::TokenClient, Address,
    Env, MuxedAddress, String, Vec,
};
use stellar_tokens::fungible::{
    burnable::FungibleBurnable,
    total_supply::{FungibleTotalSupply, TotalSupply},
    Base, ContractOverrides, FungibleToken, BALANCE_EXTEND_AMOUNT, BALANCE_TTL_THRESHOLD,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum BasketError {
    SharesNotPositive = 10,
    /// The basket holds less of a token than its shares need, so new shares would be born short.
    Underbacked = 11,
    UnknownToken = 12,
    NothingToCollect = 13,
    /// The basket holds too little of a token to pay what was asked.
    Short = 14,
}

#[contracttype]
enum Key {
    Components,
    Card,
    Made,
    /// How many addresses have a balance above zero.
    Holders,
    /// Per component, the shares redeemed without taking that token yet.
    Skipped,
    /// The same, for one holder.
    Claims(Address),
}

/// Which card of the book this basket belongs to, and which of the card's mixes it is. Both count from 1.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Card {
    pub number: u32,
    pub mix: u32,
}

/// What a page shows about a basket, in one call.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Summary {
    pub made: u64,
    pub supply: i128,
    pub holders: u32,
    pub components: Vec<Component>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Backing {
    pub token: Address,
    pub required: i128,
    /// Nothing if the token is broken and does not answer.
    pub held: Option<i128>,
}

/// `amount` is what `shares` are worth when nothing has been clawed back.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claim {
    pub token: Address,
    pub shares: i128,
    pub amount: i128,
}

/// `paid` follows the order of the recipe. A skipped token shows 0.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Redeem {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    pub shares: i128,
    pub paid: Vec<i128>,
    pub skipped: Vec<Address>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Collect {
    #[topic]
    pub holder: Address,
    #[topic]
    pub token: Address,
    pub shares: i128,
    pub amount: i128,
}

#[contract]
pub struct Basket;

#[contractimpl]
impl Basket {
    /// The book passes the card. A copy made elsewhere can claim any, which is why the book's `is_basket` decides.
    pub fn __constructor(e: &Env, components: Vec<Component>, card: Card) {
        recipe::check(e, &components);
        let name = text(e, &[Ok(b"Cairn No. "), Err(card.number)]);
        let symbol = match card.mix {
            1 => text(e, &[Ok(b"CAIRN"), Err(card.number)]),
            mix => text(e, &[Ok(b"CAIRN"), Err(card.number), Ok(b"."), Err(mix)]),
        };
        Base::set_metadata(e, 7, name, symbol);
        e.storage().instance().set(&Key::Components, &components);
        e.storage().instance().set(&Key::Card, &card);
        e.storage().instance().set(&Key::Made, &e.ledger().timestamp());
    }

    pub fn card(e: &Env) -> Card {
        e.storage().instance().get(&Key::Card).unwrap()
    }

    /// When it was made, in seconds since 1970.
    pub fn made(e: &Env) -> u64 {
        e.storage().instance().get(&Key::Made).unwrap()
    }

    /// How many addresses have a balance above zero.
    pub fn holders(e: &Env) -> u32 {
        e.storage().instance().get(&Key::Holders).unwrap_or(0)
    }

    pub fn summary(e: &Env) -> Summary {
        Summary {
            made: Self::made(e),
            supply: TotalSupply::total_supply(e),
            holders: Self::holders(e),
            components: Self::components(e),
        }
    }

    /// Pulls the exact amounts from `from` and gives `shares` to `to`.
    pub fn mint(e: &Env, from: Address, to: Address, shares: i128) {
        from.require_auth();
        require_positive(e, shares);
        keep_alive(e);
        counting(e, &[&to], || TotalSupply::mint(e, &to, shares));
        let (supply, skipped, this) = (TotalSupply::total_supply(e), skipped(e), e.current_contract_address());
        for (c, s) in Self::components(e).iter().zip(skipped.iter()) {
            let token = TokenClient::new(e, &c.token);
            token.transfer(&from, &this, &amount_in(e, c.units, shares));
            // Asked after the transfer, this catches both an old shortfall and a token that delivers less than it says.
            if token.balance(&this) < amount_in(e, c.units, supply + s) {
                panic_with_error!(e, BasketError::Underbacked);
            }
        }
    }

    /// Burns `shares` and pays every token to `to`, except those in `skip`, which `from` can `collect` later. Exact or
    /// nothing: if the basket is short of a token, it fails until that token is skipped, so nobody loses by surprise.
    /// A skipped token is not called at all, so it cannot get in the way. Returns what was paid, in recipe order.
    pub fn redeem(e: &Env, from: Address, to: Address, shares: i128, skip: Vec<Address>) -> Vec<i128> {
        require_positive(e, shares);
        counting(e, &[&from], || TotalSupply::burn(e, &from, shares)); // asks `from` for authorisation
        release(e, from, to, shares, skip)
    }

    /// Pays `holder` for `shares` of a token they skipped earlier, all of them or a part. If the basket is short, that is an
    /// equal part of what is left, and the rest is given up: `least` is the smallest amount the holder accepts. Returns the
    /// amount. Failing keeps the claim.
    pub fn collect(e: &Env, holder: Address, token: Address, shares: i128, least: i128) -> i128 {
        holder.require_auth();
        keep_alive(e);
        let Some((i, c)) = (0..).zip(Self::components(e).iter()).find(|(_, c)| c.token == token) else {
            panic_with_error!(e, BasketError::UnknownToken)
        };
        let mut mine = claimed(e, &holder);
        let claimed = mine.get_unchecked(i);
        if shares <= 0 || shares > claimed {
            panic_with_error!(e, BasketError::NothingToCollect);
        }
        let mut skipped = skipped(e);
        let waiting = skipped.get_unchecked(i);
        mine.set(i, claimed - shares);
        skipped.set(i, waiting - shares);
        save_claims(e, &holder, &mine, &skipped);

        let amount = worth(e, &c, shares, TotalSupply::total_supply(e) + waiting);
        if amount <= 0 {
            panic_with_error!(e, BasketError::NothingToCollect);
        }
        pay(e, &c, &holder, amount, least);
        Collect { holder, token, shares, amount }.publish(e);
        amount
    }

    /// What `holder` skipped and has not collected.
    pub fn claims(e: &Env, holder: Address) -> Vec<Claim> {
        let mut out = Vec::new(e);
        for (c, shares) in Self::components(e).iter().zip(claimed(e, &holder).iter()) {
            if shares > 0 {
                out.push_back(Claim { token: c.token, shares, amount: mul_div(e, shares, c.units, ONE_SHARE) });
            }
        }
        out
    }

    pub fn components(e: &Env) -> Vec<Component> {
        e.storage().instance().get(&Key::Components).unwrap()
    }

    /// The amounts `mint` pulls for `shares`, in recipe order.
    pub fn quote(e: &Env, shares: i128) -> Vec<i128> {
        require_positive(e, shares);
        let mut out = Vec::new(e);
        for c in Self::components(e).iter() {
            out.push_back(amount_in(e, c.units, shares));
        }
        out
    }

    /// For each token, what the basket owes in total and what it really holds.
    pub fn backing(e: &Env) -> Vec<Backing> {
        let supply = TotalSupply::total_supply(e);
        let mut out = Vec::new(e);
        for (c, s) in Self::components(e).iter().zip(skipped(e).iter()) {
            let held =
                TokenClient::new(e, &c.token).try_balance(&e.current_contract_address()).ok().and_then(Result::ok);
            out.push_back(Backing { token: c.token, required: amount_in(e, c.units, supply + s), held });
        }
        out
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for Basket {
    type ContractType = TotalSupply;

    fn transfer(e: &Env, from: Address, to: MuxedAddress, amount: i128) {
        keep_alive(e);
        counting(e, &[&from, &to.address()], || TotalSupply::transfer(e, &from, &to, amount));
    }

    fn transfer_from(e: &Env, spender: Address, from: Address, to: Address, amount: i128) {
        keep_alive(e);
        counting(e, &[&from, &to], || TotalSupply::transfer_from(e, &spender, &from, &to, amount));
    }
}

#[contractimpl(contracttrait)]
impl FungibleTotalSupply for Basket {}

/// SEP-41 asks for burn. A plain burn would strand the assets for good, so here it skips every token instead: the
/// shares are gone and their former owner can still collect.
#[contractimpl(contracttrait)]
impl FungibleBurnable for Basket {
    fn burn(e: &Env, from: Address, amount: i128) {
        require_positive(e, amount);
        counting(e, &[&from], || TotalSupply::burn(e, &from, amount));
        release(e, from.clone(), from, amount, tokens(e));
    }

    fn burn_from(e: &Env, spender: Address, from: Address, amount: i128) {
        require_positive(e, amount); // or anyone could publish empty burns in someone else's name
        counting(e, &[&from], || TotalSupply::burn_from(e, &spender, &from, amount));
        release(e, from.clone(), from, amount, tokens(e));
    }
}

/// Does what moves shares, and keeps count of who has any. `who` is everybody whose balance it can change.
fn counting(e: &Env, who: &[&Address], act: impl FnOnce()) {
    let holding = || who.iter().filter(|w| TotalSupply::balance(e, w) > 0).count() as u32;
    let before = holding();
    act();
    let after = holding();
    if after != before {
        e.storage().instance().set(&Key::Holders, &(Basket::holders(e) + after - before));
    }
}

/// Settles `shares` that have just been burned.
fn release(e: &Env, from: Address, to: Address, shares: i128, skip: Vec<Address>) -> Vec<i128> {
    keep_alive(e);
    let components = Basket::components(e);
    if skip.iter().any(|t| !components.iter().any(|c| c.token == t)) {
        panic_with_error!(e, BasketError::UnknownToken);
    }
    let before = skipped(e);
    if !skip.is_empty() {
        let (mut mine, mut all) = (claimed(e, &from), before.clone());
        for (i, c) in (0..).zip(components.iter()) {
            if skip.contains(&c.token) {
                mine.set(i, mine.get_unchecked(i) + shares);
                all.set(i, all.get_unchecked(i) + shares);
            }
        }
        save_claims(e, &from, &mine, &all);
    }

    let supply = TotalSupply::total_supply(e) + shares;
    let mut paid = Vec::new(e);
    for (c, s) in components.iter().zip(before.iter()) {
        let mut amount = 0;
        if !skip.contains(&c.token) {
            amount = worth(e, &c, shares, supply + s);
            pay(e, &c, &to, amount, mul_div(e, shares, c.units, ONE_SHARE));
        }
        paid.push_back(amount);
    }
    Redeem { from, to, shares, paid: paid.clone(), skipped: skip }.publish(e);
    paid
}

/// What `shares` out of `entitled` get: the recipe amount, or an equal part of what is left if the basket is short.
fn worth(e: &Env, c: &Component, shares: i128, entitled: i128) -> i128 {
    let held = TokenClient::new(e, &c.token).balance(&e.current_contract_address());
    if held < amount_in(e, c.units, entitled) {
        mul_div(e, shares, held, entitled)
    } else {
        mul_div(e, shares, c.units, ONE_SHARE)
    }
}

fn pay(e: &Env, c: &Component, to: &Address, amount: i128, least: i128) {
    if amount < least {
        panic_with_error!(e, BasketError::Short);
    }
    if amount > 0 {
        TokenClient::new(e, &c.token).transfer(&e.current_contract_address(), to, &amount);
    }
}

fn tokens(e: &Env) -> Vec<Address> {
    let mut out = Vec::new(e);
    for c in Basket::components(e).iter() {
        out.push_back(c.token);
    }
    out
}

fn zeros(e: &Env) -> Vec<i128> {
    let mut out = Vec::new(e);
    for _ in 0..Basket::components(e).len() {
        out.push_back(0);
    }
    out
}

fn skipped(e: &Env) -> Vec<i128> {
    e.storage().instance().get(&Key::Skipped).unwrap_or_else(|| zeros(e))
}

fn claimed(e: &Env, holder: &Address) -> Vec<i128> {
    e.storage().persistent().get(&Key::Claims(holder.clone())).unwrap_or_else(|| zeros(e))
}

fn save_claims(e: &Env, holder: &Address, mine: &Vec<i128>, all: &Vec<i128>) {
    e.storage().instance().set(&Key::Skipped, all);
    let (key, store) = (Key::Claims(holder.clone()), e.storage().persistent());
    if mine.iter().all(|shares| shares == 0) {
        store.remove(&key);
    } else {
        store.set(&key, mine);
        store.extend_ttl(&key, BALANCE_TTL_THRESHOLD, BALANCE_EXTEND_AMOUNT);
    }
}

fn require_positive(e: &Env, shares: i128) {
    if shares <= 0 {
        panic_with_error!(e, BasketError::SharesNotPositive);
    }
}

/// Puts words and numbers behind each other: "CAIRN", 17, ".", 2.
fn text(e: &Env, parts: &[Result<&[u8], u32>]) -> String {
    let (mut out, mut end) = ([0; 32], 0);
    for part in parts {
        match *part {
            Ok(words) => {
                out[end..end + words.len()].copy_from_slice(words);
                end += words.len();
            }
            Err(number) => {
                let mut unit = 1;
                while number / unit >= 10 {
                    unit *= 10;
                }
                while unit > 0 {
                    out[end] = b'0' + (number / unit % 10) as u8;
                    end += 1;
                    unit /= 10;
                }
            }
        }
    }
    String::from_bytes(e, &out[..end])
}
