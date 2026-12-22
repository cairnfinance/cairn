//! one-tap-aquarius against Aquarius's own mainnet code and pools, in a snapshot of the live ledger that
//! scripts/aquarius-snapshot.mjs downloads. Without that file the tests skip themselves. Amounts are fractions of the pools and
//! costs are compared with the pools' own quotes, so a snapshot from any day will do.
//!
//! A crate of its own because Aquarius's code needs the protocol 29 host or newer, which comes with soroban-sdk 30. Our
//! contracts are loaded the way the network loads them: compiled.
#![cfg(test)]
use soroban_sdk::{
    contractclient,
    testutils::{Address as _, EnvTestConfig, HostError, Ledger as _, LedgerInfo, SnapshotSource, SnapshotSourceInput},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{self, ReadXdr},
    Address, BytesN, Env, Error, FromVal, String, Val, Vec,
};
use std::{io::Write, rc::Rc, sync::Once};

mod basket {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/basket.wasm");
}
mod book {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/book.wasm");
}
mod tap {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/one_tap_aquarius.wasm");
}
use basket::{Client as BasketClient, Component};

const ONE: i128 = 10_000_000;

const ROUTER: &str = "CBQDHNBFBZYE4MKPWBSJOPIYLW4SFSXAXUTSXJN76GNKYVYPCKWC6QUK";
const XLM: &str = "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA";
const USDC: &str = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
const AQUA: &str = "CAUIKL3IYGMERDRUN6YSCLWVAKIFG5Q4YJHUKM4S4NJZQIA3BAS6OJPK";
/// The deepest ordinary pools: XLM/USDC with 0.1% fee and XLM/AQUA with 0.3%.
const XLM_USDC: &str = "b2e02fcfca6c96f8ad5cbd84e7784a777b36d9c96a2459402c4f458462aab7f0";
const XLM_AQUA: &str = "9ac7a9cde23ac2ada11105eeaa42e43c2ea8332ca0aa8f41f58d7160274d718e";

/// What the tests ask Aquarius directly.
#[allow(dead_code)]
#[contractclient(name = "RouterClient")]
trait Router {
    fn get_pool(e: Env, tokens: Vec<Address>, pool_index: BytesN<32>) -> Address;
    fn share_id(e: Env, tokens: Vec<Address>, pool_index: BytesN<32>) -> Address;
    fn deposit(
        e: Env,
        user: Address,
        tokens: Vec<Address>,
        pool_index: BytesN<32>,
        desired_amounts: Vec<u128>,
        min_shares: u128,
    ) -> (Vec<u128>, u128);
}

/// Token 0 is XLM in both pools.
#[allow(dead_code)]
#[contractclient(name = "PoolClient")]
trait Pool {
    fn get_reserves(e: Env) -> Vec<u128>;
    fn estimate_swap(e: Env, in_idx: u32, out_idx: u32, in_amount: u128) -> u128;
    fn estimate_swap_strict_receive(e: Env, in_idx: u32, out_idx: u32, out_amount: u128) -> u128;
}

type Step = (Vec<Address>, BytesN<32>, Address);

struct World<'a> {
    e: Env,
    router: RouterClient<'a>,
    xlm_usdc: PoolClient<'a>,
    xlm_aqua: PoolClient<'a>,
    xlm: Address,
    usdc: Address,
    aqua: Address,
    recipe: Vec<Component>,
    book: book::Client<'a>,
    basket: Address,
    tap: tap::Client<'a>,
    user: Address,
    later: u64,
}

fn step(e: &Env, a: &Address, b: &Address, pool: &str, out: &Address) -> Step {
    let bytes: std::vec::Vec<u8> =
        (0..64).step_by(2).map(|i| u8::from_str_radix(&pool[i..i + 2], 16).unwrap()).collect();
    let tokens = if a < b { vec![e, a.clone(), b.clone()] } else { vec![e, b.clone(), a.clone()] };
    (tokens, BytesN::from_array(e, &bytes.try_into().unwrap()), out.clone())
}

/// One share holds a 50,000th of the XLM in the XLM/USDC pool, a millionth of its USDC, and a millionth of the AQUA in the
/// XLM/AQUA pool. The user has a thousandth of the USDC. None if there is no snapshot.
fn world<'a>() -> Option<World<'a>> {
    let e = mainnet()?;
    let [router, xlm, usdc, aqua] = [ROUTER, XLM, USDC, AQUA].map(|a| Address::from_str(&e, a));
    let router = RouterClient::new(&e, &router);
    let pool = |other: &Address, index: &str| {
        let (tokens, index, _) = step(&e, &xlm, other, index, other);
        PoolClient::new(&e, &router.get_pool(&tokens, &index))
    };
    let (xlm_usdc, xlm_aqua) = (pool(&usdc, XLM_USDC), pool(&aqua, XLM_AQUA));
    let code = e.deployer().upload_contract_wasm(basket::WASM);
    let book = book::Client::new(&e, &e.register(book::WASM, (code,)));
    let tap = tap::Client::new(&e, &e.register(tap::WASM, (&book.address, &router.address)));
    let user = Address::generate(&e);
    let in_pool = |pool: &PoolClient, i: u32| pool.get_reserves().get(i).unwrap() as i128;
    give(&e, &usdc, &user, in_pool(&xlm_usdc, 1) / 1_000);
    let recipe = recipe_of(
        &e,
        &[
            (&xlm, in_pool(&xlm_usdc, 0) / 50_000),
            (&usdc, in_pool(&xlm_usdc, 1) / 1_000_000),
            (&aqua, in_pool(&xlm_aqua, 1) / 1_000_000),
        ],
    );
    let basket = publish(&book, &recipe);
    let later = e.ledger().timestamp() + 60;
    Some(World { e, router, xlm_usdc, xlm_aqua, xlm, usdc, aqua, recipe, book, basket, tap, user, later })
}

impl<'a> World<'a> {
    fn path(&self, token: &Address, buying: bool) -> Vec<Step> {
        let (e, xu) = (&self.e, |out: &Address| step(&self.e, &self.xlm, &self.usdc, XLM_USDC, out));
        let xa = |out: &Address| step(&self.e, &self.xlm, &self.aqua, XLM_AQUA, out);
        match (token == &self.xlm, token == &self.aqua, buying) {
            (true, _, true) => vec![e, xu(&self.xlm)],
            (true, _, false) => vec![e, xu(&self.usdc)],
            (_, true, true) => vec![e, xu(&self.xlm), xa(&self.aqua)], // USDC to XLM to AQUA
            (_, true, false) => vec![e, xa(&self.xlm), xu(&self.usdc)],
            _ => vec![e],
        }
    }
    fn paths(&self, buying: bool) -> Vec<Vec<Step>> {
        Vec::from_iter(&self.e, self.recipe.iter().map(|c| self.path(&c.token, buying)))
    }
    fn basket(&self) -> BasketClient<'a> {
        BasketClient::new(&self.e, &self.basket)
    }
    fn units(&self, token: &Address) -> i128 {
        self.recipe.iter().find(|c| c.token == *token).unwrap().units
    }
    fn cash(&self) -> i128 {
        held(&self.e, &self.usdc, &self.user)
    }
    /// What the pools ask for `shares` right now, each swap on its own.
    fn quote_to_buy(&self, shares: i128) -> i128 {
        let part = |token| (self.units(token) * shares / ONE) as u128;
        let xlm = self.xlm_usdc.estimate_swap_strict_receive(&1, &0, &part(&self.xlm));
        let xlm_for_aqua = self.xlm_aqua.estimate_swap_strict_receive(&0, &1, &part(&self.aqua));
        let aqua = self.xlm_usdc.estimate_swap_strict_receive(&1, &0, &xlm_for_aqua);
        (xlm + aqua + part(&self.usdc)) as i128
    }
    /// What the pools offer for `shares` right now, each swap on its own.
    fn quote_to_sell(&self, shares: i128) -> i128 {
        let part = |token| (self.units(token) * shares / ONE) as u128;
        let xlm = self.xlm_usdc.estimate_swap(&0, &1, &part(&self.xlm));
        let aqua = self.xlm_usdc.estimate_swap(&0, &1, &self.xlm_aqua.estimate_swap(&1, &0, &part(&self.aqua)));
        (xlm + aqua + part(&self.usdc)) as i128
    }
    fn buy(&self, shares: i128, max: i128) -> i128 {
        self.tap.buy(&self.user, &self.basket, &shares, &self.usdc, &max, &self.paths(true), &self.later)
    }
    fn assert_tap_is_empty(&self) {
        for token in [&self.xlm, &self.usdc, &self.aqua, &self.basket().address] {
            assert_eq!(held(&self.e, token, &self.tap.address), 0);
        }
    }
}

fn error<T: core::fmt::Debug, X: core::fmt::Debug>(r: Result<T, Result<Error, X>>) -> Error {
    r.unwrap_err().unwrap()
}

/// The two quotes ignore that each swap moves the price for the next, which at these sizes is far below 0.1%.
fn close(real: i128, quote: i128) -> bool {
    (real - quote).abs() <= quote / 1_000
}

#[test]
fn buy_and_sell_through_the_real_pools() {
    let Some(w) = world() else { return };
    let (cash, quote) = (w.cash(), w.quote_to_buy(2 * ONE));
    let spent = w.buy(2 * ONE, cash);
    assert_fits(&w.e, "aquarius: create and buy 3");
    assert_eq!(w.e.auths().len(), 1); // one signature
    println!("two shares cost {}, quoted {}", spent as f64 / 1e7, quote as f64 / 1e7);
    assert!(close(spent, quote), "{spent} {quote}");
    assert_eq!(w.cash(), cash - spent);
    assert_eq!(w.basket().balance(&w.user), 2 * ONE);
    w.basket().backing().iter().for_each(|b| assert_eq!(b.held, Some(b.required)));
    w.assert_tap_is_empty();

    let quote = w.quote_to_sell(2 * ONE);
    let min = quote - quote / 1_000;
    let got = w.tap.sell(&w.user, &w.basket, &(2 * ONE), &w.usdc, &min, &w.paths(false), &w.later);
    assert_fits(&w.e, "aquarius: sell 3");
    println!("and sold for {}, quoted {}", got as f64 / 1e7, quote as f64 / 1e7);
    assert!(close(got, quote) && got < spent, "{got} {quote} {spent}");
    assert_eq!(w.cash(), cash - spent + got);
    assert_eq!(w.basket().total_supply(), 0);
    w.assert_tap_is_empty();
}

#[test]
fn the_limits_are_exact() {
    let Some(w) = world() else { return };
    let cost = w.buy(ONE, w.cash());
    let w = world().unwrap(); // the same ledger again
    let cash = w.cash();
    let buy = |max: i128| w.tap.try_buy(&w.user, &w.basket, &ONE, &w.usdc, &max, &w.paths(true), &w.later);
    assert!(buy(cost - 1).is_err());
    assert_eq!(w.cash(), cash);
    assert_eq!(buy(cost).unwrap().unwrap(), cost);
    let r = w.tap.try_sell(&w.user, &w.basket, &ONE, &w.usdc, &cost, &w.paths(false), &w.later);
    assert_eq!(error(r), tap::OneTapError::ReturnsTooLittle.into());

    w.e.ledger().with_mut(|l| l.timestamp = w.later);
    assert_eq!(error(buy(w.cash())), tap::OneTapError::DeadlinePassed.into());
    let r = w.tap.try_sell(&w.user, &w.basket, &ONE, &w.usdc, &0, &w.paths(false), &w.later);
    assert_eq!(error(r), tap::OneTapError::DeadlinePassed.into());
}

#[test]
fn a_path_must_end_at_the_right_token() {
    let Some(w) = world() else { return };
    let xlm = w.recipe.iter().position(|c| c.token == w.xlm).unwrap() as u32;
    for wrong in [w.path(&w.aqua, true), w.path(&w.xlm, false)] {
        let mut paths = w.paths(true);
        paths.set(xlm, wrong);
        let r = w.tap.try_buy(&w.user, &w.basket, &ONE, &w.usdc, &w.cash(), &paths, &w.later);
        assert_eq!(error(r), tap::OneTapError::WrongPaths.into());
    }
}

#[test]
fn an_asset_can_be_left_behind_when_selling() {
    let Some(w) = world() else { return };
    w.buy(ONE, w.cash());
    let paths = Vec::from_iter(
        &w.e,
        w.recipe.iter().map(|c| if c.token == w.aqua { vec![&w.e] } else { w.path(&c.token, false) }),
    );
    w.tap.sell(&w.user, &w.basket, &ONE, &w.usdc, &0, &paths, &w.later);
    w.assert_tap_is_empty();
    assert_eq!(w.basket().collect(&w.user, &w.aqua, &ONE, &w.units(&w.aqua)), w.units(&w.aqua));
}

/// A pool share is an ordinary token whose transfers call back into its pool. A basket can hold it like any other.
#[test]
fn a_basket_can_hold_a_real_pool_share() {
    let Some(w) = world() else { return };
    // Join the pool with the XLM of one share and the USDC that belongs next to it.
    let xlm = recipe_of(&w.e, &[(&w.xlm, w.units(&w.xlm))]);
    let basket = publish(&w.book, &xlm);
    w.tap.buy(&w.user, &basket, &ONE, &w.usdc, &w.cash(), &vec![&w.e, w.path(&w.xlm, true)], &w.later);
    let xlm_only = BasketClient::new(&w.e, &basket);
    xlm_only.redeem(&w.user, &w.user, &ONE, &none(&w.e));
    let (tokens, index, _) = step(&w.e, &w.xlm, &w.usdc, XLM_USDC, &w.xlm);
    let share = w.router.share_id(&tokens, &index);
    let amounts = vec![&w.e, w.units(&w.xlm) as u128, w.cash() as u128];
    w.router.deposit(&w.user, &tokens, &index, &amounts, &0);
    let mine = held(&w.e, &share, &w.user);
    let half = mine / 4; // of what one basket share holds
    assert!(half > 0);

    let recipe = recipe_of(&w.e, &[(&share, 2 * half), (&w.usdc, w.units(&w.usdc))]);
    let basket = BasketClient::new(&w.e, &publish(&w.book, &recipe));
    let at = basket.components().iter().position(|c| c.token == share).unwrap() as u32;
    basket.mint(&w.user, &w.user, &ONE);
    assert_fits(&w.e, "mint with a pool share");
    assert_eq!(held(&w.e, &share, &basket.address), 2 * half);
    assert_eq!(basket.redeem(&w.user, &w.user, &(ONE / 2), &none(&w.e)).get(at), Some(half));
    assert_eq!(basket.redeem(&w.user, &w.user, &(ONE / 2), &vec![&w.e, share.clone()]).get(at), Some(0));
    assert_eq!(basket.collect(&w.user, &share, &(ONE / 2), &half), half);
    assert_eq!(held(&w.e, &share, &w.user), mine);
}

// ---------- set-up ----------

fn recipe_of(e: &Env, parts: &[(&Address, i128)]) -> Vec<Component> {
    let mut parts = parts.to_vec();
    parts.sort_by(|a, b| a.0.cmp(b.0));
    Vec::from_iter(e, parts.into_iter().map(|(token, units)| Component { token: token.clone(), units }))
}

fn publish(book: &book::Client, recipe: &Vec<Component>) -> Address {
    let number = book.publish(&Address::generate(&book.env), &String::from_str(&book.env, "Test"), &0, &same(recipe));
    book.basket_of(&number, &1)
}

/// Each imported contract brings its own `Component` type. They are the same on the wire.
fn same<T>(recipe: &Vec<Component>) -> Vec<T>
where
    Vec<T>: FromVal<Env, Val>,
{
    Vec::from_val(recipe.env(), &recipe.to_val())
}

fn give(e: &Env, token: &Address, to: &Address, amount: i128) {
    StellarAssetClient::new(e, token).mint(to, &amount);
}

fn held(e: &Env, token: &Address, who: &Address) -> i128 {
    TokenClient::new(e, token).balance(who)
}

fn none(e: &Env) -> Vec<Address> {
    Vec::new(e)
}

/// Mainnet's limits for one transaction, read on 22 December 2026. Events are the tight one.
fn assert_fits(e: &Env, what: &str) {
    let r = e.cost_estimate().resources();
    println!("{what}: {r:?}");
    assert!(r.instructions < 400_000_000, "{what} instructions {}", r.instructions);
    assert!(r.mem_bytes < 41_943_040, "{what} memory {}", r.mem_bytes);
    assert!(r.write_entries < 200 && r.write_bytes < 132_096, "{what} writes");
    assert!(r.contract_events_size_bytes < 16_384, "{what} events {}", r.contract_events_size_bytes);
}

/// SHA-256 of "Public Global Stellar Network ; September 2015".
const MAINNET_ID: [u8; 32] = [
    122, 195, 57, 151, 84, 78, 49, 117, 210, 102, 189, 2, 36, 57, 178, 44, //
    219, 22, 80, 140, 1, 22, 63, 38, 229, 203, 42, 62, 16, 69, 169, 121,
];

/// Ledger entries copied from mainnet.
struct Mainnet(std::collections::BTreeMap<xdr::LedgerKey, (xdr::LedgerEntry, Option<u32>)>);

impl SnapshotSource for Mainnet {
    fn get(&self, key: &Rc<xdr::LedgerKey>) -> Result<Option<(Rc<xdr::LedgerEntry>, Option<u32>)>, HostError> {
        Ok(self.0.get(key).map(|(entry, live)| (Rc::new(entry.clone()), *live)))
    }
}

/// Mainnet as it was when the entries were copied: Aquarius's router and pools with their real code and real balances. None if
/// nobody downloaded them yet.
fn mainnet() -> Option<Env> {
    static SAY_ONCE: Once = Once::new();
    let Ok(text) = std::fs::read_to_string("../vendor/aquarius/mainnet-pools.txt") else {
        // Straight to stderr, because cargo hides what a passing test prints.
        SAY_ONCE.call_once(|| {
            let how = "SKIPPED all five Aquarius tests: no mainnet snapshot. Get one with: cd scripts && npm ci && node aquarius-snapshot.mjs";
            writeln!(std::io::stderr(), "\n{how}").unwrap();
        });
        return None;
    };
    let (first, rest) = text.split_once('\n').unwrap();
    let number = |i: usize| first.split(' ').nth(i).unwrap().trim().parse::<u64>().unwrap();
    let (sequence, timestamp) = (number(2) as u32, number(4));
    let limits = || xdr::Limits::none();
    let entries = rest.lines().map(|line| {
        let mut parts = line.split(' ');
        let key = xdr::LedgerKey::from_xdr_base64(parts.next().unwrap(), limits()).unwrap();
        let data = xdr::LedgerEntryData::from_xdr_base64(parts.next().unwrap(), limits()).unwrap();
        let live: u32 = parts.next().unwrap().trim().parse().unwrap();
        let entry = xdr::LedgerEntry { last_modified_ledger_seq: 1, data, ext: xdr::LedgerEntryExt::V0 };
        (key, (entry, (live > 0).then_some(live)))
    });
    let mut e = Env::from_ledger_snapshot(SnapshotSourceInput {
        source: Rc::new(Mainnet(entries.collect())),
        ledger_info: Some(LedgerInfo {
            protocol_version: 30,
            sequence_number: sequence,
            timestamp,
            network_id: MAINNET_ID,
            base_reserve: 5_000_000,
            min_temp_entry_ttl: 17_280,
            min_persistent_entry_ttl: 2_073_600,
            max_entry_ttl: 3_110_400,
        }),
        snapshot: None,
    });
    e.set_config(EnvTestConfig { capture_snapshot_at_drop: false });
    e.mock_all_auths();
    e.cost_estimate().budget().reset_unlimited();
    e.cost_estimate().disable_resource_limits();
    Some(e)
}
