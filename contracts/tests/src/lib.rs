//! Shared set-up for the tests, and the hostile tokens.
use recipe::Component;
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{Address as _, EnvTestConfig, IssuerFlags, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    Address, Env, Error, IntoVal, String, Symbol, Vec,
};
use std::cell::RefCell;

pub const ONE: i128 = recipe::ONE_SHARE;
pub const DAY: u32 = 17_280;

/// An empty ledger with mainnet's storage lifetimes (read from mainnet on 22 December 2026).
pub fn env() -> Env {
    let e = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false });
    e.mock_all_auths();
    e.cost_estimate().budget().reset_unlimited();
    e.cost_estimate().disable_resource_limits();
    e.ledger().with_mut(|l| {
        l.sequence_number = 1_000;
        l.timestamp = 1_000_000;
        l.min_persistent_entry_ttl = 2_073_600;
        l.min_temp_entry_ttl = 17_280;
        l.max_entry_ttl = 3_110_400;
    });
    e
}

/// `n` real Stellar assets that can be frozen and clawed back, in recipe order.
pub fn assets(e: &Env, n: u32) -> std::vec::Vec<Address> {
    let mut out: std::vec::Vec<Address> = (0..n)
        .map(|_| {
            let sac = e.register_stellar_asset_contract_v2(Address::generate(e));
            sac.issuer().set_flag(IssuerFlags::RevocableFlag);
            sac.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
            sac.address()
        })
        .collect();
    out.sort();
    out
}

pub fn recipe_of(e: &Env, parts: &[(&Address, i128)]) -> Vec<Component> {
    let mut parts = parts.to_vec();
    parts.sort_by(|a, b| a.0.cmp(b.0));
    Vec::from_iter(e, parts.into_iter().map(|(t, units)| Component { token: t.clone(), units }))
}

pub fn new_basket<'a>(e: &Env, components: &Vec<Component>) -> basket::BasketClient<'a> {
    basket::BasketClient::new(e, &e.register(basket::Basket, (components.clone(), basket::Card { number: 1, mix: 1 })))
}

pub fn give(e: &Env, token: &Address, to: &Address, amount: i128) {
    StellarAssetClient::new(e, token).mint(to, &amount);
}

pub fn held(e: &Env, token: &Address, who: &Address) -> i128 {
    TokenClient::new(e, token).balance(who)
}

pub fn freeze(e: &Env, token: &Address, who: &Address, frozen: bool) {
    StellarAssetClient::new(e, token).set_authorized(who, &!frozen);
}

pub fn claw(e: &Env, token: &Address, who: &Address, amount: i128) {
    StellarAssetClient::new(e, token).clawback(who, &amount);
}

/// Settles everything `who` has waiting of `token`, for whatever it is worth right now.
pub fn collect_all(basket: &basket::BasketClient, who: &Address, token: &Address) -> Result<i128, Error> {
    let shares = basket.claims(who).iter().find(|c| c.token == *token).map_or(1, |c| c.shares);
    let result = basket.try_collect(who, token, &shares, &0);
    result.map(|amount| amount.unwrap()).map_err(|e| e.unwrap_or(Error::from_contract_error(0)))
}

/// The tokens a basket cannot pay in full, or cannot even ask.
pub fn short_of(basket: &basket::BasketClient) -> Vec<Address> {
    let short = basket.backing().iter().filter(|b| b.held.is_none_or(|held| held < b.required)).map(|b| b.token);
    Vec::from_iter(&basket.env, short)
}

pub fn none(e: &Env) -> Vec<Address> {
    Vec::new(e)
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Mood {
    Honest,
    /// Delivers one percent less than it was told to.
    TakesACut,
    /// Says yes and moves nothing.
    MovesNothing,
    ClaimsToHoldALot,
    ClaimsToHoldNothing,
    Broken,
    /// Calls back into the basket while the basket is calling it.
    Reenters,
}

#[contracttype]
enum Key {
    Mood,
    Target,
    Balance(Address),
}

/// A token that behaves until told otherwise. It never asks for authorisation, which only makes it worse.
#[contract]
pub struct Hostile;

#[contractimpl]
impl Hostile {
    pub fn set(e: &Env, mood: Mood, target: Address) {
        e.storage().instance().set(&Key::Mood, &mood);
        e.storage().instance().set(&Key::Target, &target);
    }

    pub fn give(e: &Env, to: Address, amount: i128) {
        let old = read(e, &to);
        e.storage().persistent().set(&Key::Balance(to), &(old + amount));
    }

    pub fn balance(e: &Env, id: Address) -> i128 {
        match mood(e) {
            Mood::ClaimsToHoldALot => i128::MAX,
            Mood::ClaimsToHoldNothing => 0,
            Mood::Broken => panic!("broken"),
            _ => read(e, &id),
        }
    }

    pub fn transfer(e: &Env, from: Address, to: Address, amount: i128) {
        let mood = mood(e);
        if mood == Mood::Broken {
            panic!("broken");
        }
        if mood == Mood::Reenters {
            let basket: Address = e.storage().instance().get(&Key::Target).unwrap();
            let args = (from.clone(), from.clone(), amount, Vec::<Address>::new(e)).into_val(e);
            e.invoke_contract::<Vec<i128>>(&basket, &Symbol::new(e, "redeem"), args);
        }
        if mood == Mood::MovesNothing {
            return;
        }
        let arrives = if mood == Mood::TakesACut { amount - amount / 100 } else { amount };
        let left = read(e, &from) - amount;
        assert!(left >= 0, "not enough");
        e.storage().persistent().set(&Key::Balance(from), &left);
        let old = read(e, &to);
        e.storage().persistent().set(&Key::Balance(to), &(old + arrives));
    }
}

fn mood(e: &Env) -> Mood {
    e.storage().instance().get(&Key::Mood).unwrap_or(Mood::Honest)
}

fn read(e: &Env, id: &Address) -> i128 {
    e.storage().persistent().get(&Key::Balance(id.clone())).unwrap_or(0)
}

/// The compiled contracts. Run `stellar contract build` before the tests.
pub mod wasm {
    pub const BASKET: &[u8] = include_bytes!("../../target/wasm32v1-none/release/basket.wasm");
    pub const BOOK: &[u8] = include_bytes!("../../target/wasm32v1-none/release/book.wasm");
    pub const ONE_TAP: &[u8] = include_bytes!("../../target/wasm32v1-none/release/one_tap.wasm");
    /// Soroswap's own mainnet contracts, see vendor/soroswap.
    pub mod soroswap {
        pub const FACTORY: &[u8] = include_bytes!("../../vendor/soroswap/factory.wasm");
        pub const PAIR: &[u8] = include_bytes!("../../vendor/soroswap/pair.wasm");
        pub const ROUTER: &[u8] = include_bytes!("../../vendor/soroswap/router.wasm");
    }
}

pub fn new_book<'a>(e: &Env) -> book::BookClient<'a> {
    let basket = e.deployer().upload_contract_wasm(wasm::BASKET);
    book::BookClient::new(e, &e.register(wasm::BOOK, (basket,)))
}

/// A book in which every recipe has one card, for tests that are about baskets and not about cards.
pub struct Shelf<'a> {
    pub book: book::BookClient<'a>,
    made: RefCell<std::vec::Vec<(Vec<Component>, Address)>>,
}

impl Shelf<'_> {
    pub fn new(e: &Env) -> Self {
        Shelf { book: new_book(e), made: Default::default() }
    }

    /// The basket of this recipe, published the first time somebody asks.
    pub fn basket(&self, recipe: &Vec<Component>) -> Address {
        let known = self.made.borrow().iter().find(|(r, _)| r == recipe).map(|(_, basket)| basket.clone());
        known.unwrap_or_else(|| {
            let (e, maker) = (&self.book.env, Address::generate(&self.book.env));
            let number = self.book.publish(&maker, &String::from_str(e, "Test"), &0, recipe);
            let basket = self.book.basket_of(&number, &1);
            self.made.borrow_mut().push((recipe.clone(), basket.clone()));
            basket
        })
    }
}

#[soroban_sdk::contractclient(name = "SoroswapFactoryClient")]
pub trait SoroswapFactory {
    fn initialize(e: Env, setter: Address, pair_wasm_hash: soroban_sdk::BytesN<32>);
}

#[soroban_sdk::contractclient(name = "SoroswapRouterClient")]
pub trait SoroswapRouter {
    fn initialize(e: Env, factory: Address);
    #[allow(clippy::too_many_arguments)]
    fn add_liquidity(
        e: Env,
        token_a: Address,
        token_b: Address,
        amount_a_desired: i128,
        amount_b_desired: i128,
        amount_a_min: i128,
        amount_b_min: i128,
        to: Address,
        deadline: u64,
    ) -> (i128, i128, i128);
    fn router_get_amounts_in(e: Env, amount_out: i128, path: Vec<Address>) -> Vec<i128>;
    fn router_pair_for(e: Env, token_a: Address, token_b: Address) -> Address;
}

/// Soroswap's real router, with nothing listed yet.
pub fn soroswap<'a>(e: &Env) -> SoroswapRouterClient<'a> {
    let pair = e.deployer().upload_contract_wasm(wasm::soroswap::PAIR);
    let factory = e.register(wasm::soroswap::FACTORY, ());
    SoroswapFactoryClient::new(e, &factory).initialize(&Address::generate(e), &pair);
    let router = SoroswapRouterClient::new(e, &e.register(wasm::soroswap::ROUTER, ()));
    router.initialize(&factory);
    router
}

/// Opens a pool holding `a_amount` of `a` and `b_amount` of `b`.
pub fn pool(e: &Env, router: &SoroswapRouterClient, a: &Address, a_amount: i128, b: &Address, b_amount: i128) {
    let owner = Address::generate(e);
    give(e, a, &owner, a_amount);
    give(e, b, &owner, b_amount);
    router.add_liquidity(a, b, &a_amount, &b_amount, &0, &0, &owner, &u64::MAX);
}

/// Mainnet's limits for one transaction, read on 22 December 2026. Events are the tight one.
pub fn assert_fits(e: &Env, what: &str) {
    let r = e.cost_estimate().resources();
    println!("{what}: {r:?}");
    assert!(r.instructions < 400_000_000, "{what} instructions {}", r.instructions);
    assert!(r.mem_bytes < 41_943_040, "{what} memory {}", r.mem_bytes);
    assert!(r.write_entries < 200 && r.write_bytes < 132_096, "{what} writes");
    assert!(r.contract_events_size_bytes < 16_384, "{what} events {}", r.contract_events_size_bytes);
}
