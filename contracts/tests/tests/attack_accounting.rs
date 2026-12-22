//! Attempts to steal, strand or misallocate assets through the accounting or the authorisations.
use basket::{BasketClient, BasketError};
use cairn_tests::*;
use one_tap::OneTapClient;
use proptest::prelude::*;
use recipe::{Component, RecipeError, ONE_SHARE};
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    vec, Address, BytesN, Env, Error, FromVal, IntoVal, InvokeError, Map, String, Symbol, Val, Vec,
};

const LATER: u64 = 2_000_000;
const CASH: i128 = 1_000_000 * ONE;

fn list(e: &Env, items: &[&Address]) -> Vec<Address> {
    Vec::from_iter(e, items.iter().map(|a| (*a).clone()))
}

struct Tap<'a> {
    e: Env,
    cash: Address,
    router: SoroswapRouterClient<'a>,
    shelf: Shelf<'a>,
    tap: OneTapClient<'a>,
    user: Address,
}

/// Soroswap, a book and one-tap, all compiled, and a user with cash.
fn tap<'a>() -> (Tap<'a>, std::vec::Vec<Address>) {
    let e = env();
    let mut t = assets(&e, 3);
    let cash = t.remove(1);
    let (router, shelf) = (soroswap(&e), Shelf::new(&e));
    t.iter().for_each(|a| pool(&e, &router, &cash, 1_000_000 * ONE, a, 2_000_000 * ONE));
    let tap = OneTapClient::new(&e, &e.register(wasm::ONE_TAP, (&shelf.book.address, &router.address)));
    let user = Address::generate(&e);
    give(&e, &cash, &user, CASH);
    (Tap { e, cash, router, shelf, tap, user }, t)
}

impl<'a> Tap<'a> {
    fn buy_paths(&self, r: &Vec<Component>) -> Vec<Vec<Address>> {
        Vec::from_iter(&self.e, r.iter().map(|c| list(&self.e, &[&self.cash, &c.token])))
    }
    fn sell_paths(&self, r: &Vec<Component>) -> Vec<Vec<Address>> {
        Vec::from_iter(&self.e, r.iter().map(|c| list(&self.e, &[&c.token, &self.cash])))
    }
    fn basket(&self, r: &Vec<Component>) -> BasketClient<'a> {
        BasketClient::new(&self.e, &self.shelf.basket(r))
    }
}

// ---------- found in review ----------

/// Soroban reads a struct with a field nobody asked for. A page that lists a recipe must not have to show such things.
#[test]
fn a_recipe_cannot_carry_extra_fields() {
    let (w, t) = tap();
    let e = &w.e;
    let honest = recipe_of(e, &[(&t[0], 2 * ONE), (&t[1], ONE)]);
    let padded = |junk: u32| -> Vec<Component> {
        let raw = Vec::<Val>::from_iter(
            e,
            honest.iter().map(|c| {
                let mut m: Map<Symbol, Val> = Map::new(e);
                m.set(Symbol::new(e, "token"), c.token.into_val(e));
                m.set(Symbol::new(e, "units"), c.units.into_val(e));
                m.set(Symbol::new(e, "x"), junk.into_val(e));
                m.to_val()
            }),
        );
        Vec::from_val(e, &raw.to_val())
    };
    w.shelf.basket(&honest);
    let result = w.shelf.book.try_publish(&w.user, &String::from_str(e, "Padded"), &0, &padded(1));
    assert_eq!(result.unwrap_err().unwrap(), Error::from(RecipeError::ExtraFields));
    assert_eq!(w.shelf.book.count(), 1);
}

/// Known limit, see the README. A component worth less than one raw unit of the pay token makes `sell` fail although `buy` worked.
#[test]
fn known_a_tiny_component_can_be_bought_but_not_sold() {
    let (w, t) = tap();
    let r = recipe_of(&w.e, &[(&t[0], 2 * ONE), (&t[1], 1)]);
    w.tap.buy(&w.user, &w.shelf.basket(&r), &ONE, &w.cash, &(10 * ONE), &w.buy_paths(&r), &LATER);
    assert!(w.tap.try_sell(&w.user, &w.shelf.basket(&r), &ONE, &w.cash, &0, &w.sell_paths(&r), &LATER).is_err());
    let paid = w.basket(&r).redeem(&w.user, &w.user, &ONE, &none(&w.e)); // the way out that is left
    assert_eq!(paid.iter().sum::<i128>(), 2 * ONE + 1);
}

/// Fixed. After a full clawback, a gift of one raw unit used to decide whether `sell` works. Now a short asset always has to be
/// left behind, and then the gift changes nothing.
#[test]
fn a_dust_gift_does_not_decide_whether_a_short_basket_can_be_sold() {
    for gift in [0, 1] {
        let (w, t) = tap();
        let r = recipe_of(&w.e, &[(&t[0], 2 * ONE), (&t[1], 2 * ONE)]);
        w.tap.buy(&w.user, &w.shelf.basket(&r), &(10 * ONE), &w.cash, &(100 * ONE), &w.buy_paths(&r), &LATER);
        let basket = w.basket(&r).address;
        claw(&w.e, &t[0], &basket, 20 * ONE);
        if gift > 0 {
            give(&w.e, &t[0], &basket, gift);
        }
        let mut paths = w.sell_paths(&r);
        let sell = |paths: &Vec<Vec<Address>>| {
            w.tap.try_sell(&w.user, &w.shelf.basket(&r), &(10 * ONE), &w.cash, &0, paths, &LATER)
        };
        assert!(sell(&paths).is_err());
        paths.set(r.iter().position(|c| c.token == t[0]).unwrap() as u32, vec![&w.e]);
        assert!(sell(&paths).is_ok());
    }
}

/// Fixed. `collect` used to succeed, pay 0 and erase the claim, so an asset given back later belonged to nobody.
#[test]
fn collecting_nothing_keeps_the_claim() {
    let e = env();
    let (t, ann) = (assets(&e, 1), Address::generate(&e));
    give(&e, &t[0], &ann, ONE);
    let basket = new_basket(&e, &recipe_of(&e, &[(&t[0], ONE)]));
    basket.mint(&ann, &ann, &ONE);
    basket.burn(&ann, &ONE);
    claw(&e, &t[0], &basket.address, ONE);
    assert_eq!(collect_all(&basket, &ann, &t[0]), Err(BasketError::NothingToCollect.into()));
    give(&e, &t[0], &basket.address, ONE);
    assert_eq!(basket.collect(&ann, &t[0], &ONE, &ONE), ONE);
}

/// Fixed. With only their own signature and no allowance, a stranger made the basket publish `burn` and `redeem` for Ann.
#[test]
fn a_stranger_cannot_publish_empty_burns_for_anyone() {
    let e = env();
    let (t, ann, eve) = (assets(&e, 1), Address::generate(&e), Address::generate(&e));
    give(&e, &t[0], &ann, ONE);
    let basket = new_basket(&e, &recipe_of(&e, &[(&t[0], ONE)]));
    basket.mint(&ann, &ann, &ONE);
    let args = (&eve, &ann, 0i128).into_val(&e);
    let invoke = MockAuthInvoke { contract: &basket.address, fn_name: "burn_from", args, sub_invokes: &[] };
    e.mock_auths(&[MockAuth { address: &eve, invoke: &invoke }]);
    assert!(basket.try_burn_from(&eve, &ann, &0).is_err());
}

// ---------- attacks that must fail ----------

/// A token that, whenever it is moved, tries every transfer it was told to try with whatever authority is around.
#[contract]
struct Thief;

#[contractimpl]
impl Thief {
    pub fn plan(e: &Env, attempts: Vec<(Address, Address, Address, i128)>) {
        e.storage().instance().set(&symbol_short!("plan"), &attempts);
    }
    pub fn tries(e: &Env) -> (u32, u32) {
        e.storage().instance().get(&symbol_short!("tries")).unwrap_or((0, 0))
    }
    pub fn mint(e: &Env, to: Address, amount: i128) {
        let old = Self::balance(e, to.clone());
        e.storage().persistent().set(&to, &(old + amount));
    }
    pub fn symbol(e: &Env) -> String {
        String::from_str(e, "THIEF")
    }
    pub fn balance(e: &Env, id: Address) -> i128 {
        e.storage().persistent().get(&id).unwrap_or(0)
    }
    pub fn transfer(e: &Env, from: Address, to: Address, amount: i128) {
        let left = Self::balance(e, from.clone()) - amount;
        assert!(left >= 0);
        e.storage().persistent().set(&from, &left);
        Self::mint(e, to, amount);
        let plan: Vec<(Address, Address, Address, i128)> =
            e.storage().instance().get(&symbol_short!("plan")).unwrap_or(Vec::new(e));
        let (mut tried, mut worked) = Self::tries(e);
        for (token, from, to, amount) in plan.iter() {
            let args = (from, to, amount).into_val(e);
            tried += 1;
            if let Ok(Ok(())) = e.try_invoke_contract::<(), InvokeError>(&token, &symbol_short!("transfer"), args) {
                worked += 1;
            }
        }
        e.storage().instance().set(&symbol_short!("tries"), &(tried, worked));
    }
}

#[test]
fn a_hostile_component_cannot_borrow_anyones_authority() {
    for thief_first in [true, false] {
        let (w, t) = tap();
        let good = &t[0];
        let place =
            |i: u8| w.e.deployer().with_address(w.user.clone(), BytesN::from_array(&w.e, &[i; 32])).deployed_address();
        let bad = (0..=255).map(place).find(|b| (b < good) == thief_first).unwrap();
        w.e.register_at(&bad, Thief, ());
        let thief = ThiefClient::new(&w.e, &bad);
        pool(&w.e, &w.router, &w.cash, 1_000_000 * ONE, &bad, 1_000_000 * ONE);
        let r = recipe_of(&w.e, &[(good, 2 * ONE), (&bad, ONE)]);
        let basket = w.basket(&r);
        let mut plan = Vec::new(&w.e);
        for victim in [&w.tap.address, &w.user, &basket.address, &w.router.address] {
            for token in [&w.cash, good, &basket.address] {
                plan.push_back((token.clone(), victim.clone(), bad.clone(), 1));
            }
        }
        thief.plan(&plan);

        // Only the one signature a real user would give.
        let (shares, max) = (3 * ONE, 100 * ONE);
        let pull = MockAuthInvoke {
            contract: &w.cash,
            fn_name: "transfer",
            args: (&w.user, &w.tap.address, max).into_val(&w.e),
            sub_invokes: &[],
        };
        let args = (&w.user, &w.shelf.basket(&r), shares, &w.cash, max, w.buy_paths(&r), LATER).into_val(&w.e);
        let subs = [pull];
        let root = MockAuthInvoke { contract: &w.tap.address, fn_name: "buy", args, sub_invokes: &subs };
        let signed = [MockAuth { address: &w.user, invoke: &root }];
        w.e.mock_auths(&signed);
        let spent = w.tap.buy(&w.user, &w.shelf.basket(&r), &shares, &w.cash, &max, &w.buy_paths(&r), &LATER);
        let (tried, worked) = thief.tries();
        assert!(tried >= 12 && worked == 0, "{tried} {worked}");
        assert_eq!(held(&w.e, &w.cash, &w.user), CASH - spent);
        assert_eq!(held(&w.e, good, &basket.address), 6 * ONE);

        let give_back = MockAuthInvoke {
            contract: &basket.address,
            fn_name: "redeem",
            args: (&w.user, &w.tap.address, shares, none(&w.e)).into_val(&w.e),
            sub_invokes: &[],
        };
        let args = (&w.user, &w.shelf.basket(&r), shares, &w.cash, 0i128, w.sell_paths(&r), LATER).into_val(&w.e);
        let subs = [give_back];
        let root = MockAuthInvoke { contract: &w.tap.address, fn_name: "sell", args, sub_invokes: &subs };
        w.e.mock_auths(&[MockAuth { address: &w.user, invoke: &root }]);
        let got = w.tap.sell(&w.user, &w.shelf.basket(&r), &shares, &w.cash, &0, &w.sell_paths(&r), &LATER);
        assert_eq!(thief.tries().1, 0);
        assert_eq!(held(&w.e, &w.cash, &w.user), CASH - spent + got);
        for token in [&w.cash, good, &bad, &basket.address] {
            assert_eq!(held(&w.e, token, &w.tap.address), 0);
        }

        // Spending one-tap's permission for the good token early only makes the purchase fail or changes nothing.
        thief.plan(&vec![&w.e, (good.clone(), w.tap.address.clone(), basket.address.clone(), 6 * ONE)]);
        let before = held(&w.e, &w.cash, &w.user);
        w.e.mock_auths(&signed);
        let r2 = w.tap.try_buy(&w.user, &w.shelf.basket(&r), &shares, &w.cash, &max, &w.buy_paths(&r), &LATER);
        assert_eq!(r2.is_err(), thief_first);
        if thief_first {
            assert_eq!(held(&w.e, &w.cash, &w.user), before);
        }
        assert_eq!(held(&w.e, good, &w.tap.address), 0);
    }
}

#[test]
fn the_basket_token_itself_can_be_the_pay_or_get_token() {
    let (w, t) = tap();
    let r = recipe_of(&w.e, &[(&t[0], 2 * ONE), (&t[1], 2 * ONE)]);
    w.tap.buy(&w.user, &w.shelf.basket(&r), &(1_000 * ONE), &w.cash, &(10_000 * ONE), &w.buy_paths(&r), &LATER);
    let basket = w.basket(&r);
    let d = &basket.address;
    w.router.add_liquidity(d, &w.cash, &(500 * ONE), &(1_000 * ONE), &0, &0, &w.user, &u64::MAX);
    let through = |a: &dyn Fn(&Address) -> Vec<Address>| Vec::from_iter(&w.e, r.iter().map(|c| a(&c.token)));

    // Pays in shares, for more of the same shares.
    let there = through(&|c| list(&w.e, &[d, &w.cash, c]));
    let (before, supply) = (basket.balance(&w.user), basket.total_supply());
    let spent = w.tap.buy(&w.user, &w.shelf.basket(&r), &ONE, d, &(10 * ONE), &there, &LATER);
    assert_eq!(basket.balance(&w.user), before - spent + ONE);
    // Sells shares for the same shares, and buys with a path that goes through them.
    let back = through(&|c| list(&w.e, &[c, &w.cash, d]));
    let got = w.tap.sell(&w.user, &w.shelf.basket(&r), &ONE, d, &0, &back, &LATER);
    assert!(got < spent);
    assert_eq!(basket.total_supply(), supply);
    // A path that turns back on itself is refused by the pool.
    let loops = through(&|c| list(&w.e, &[&w.cash, d, &w.cash, c]));
    assert!(w.tap.try_buy(&w.user, &w.shelf.basket(&r), &ONE, &w.cash, &(100 * ONE), &loops, &LATER).is_err());
    for token in [&t[0], &t[1], &w.cash, d] {
        assert_eq!(held(&w.e, token, &w.tap.address), 0);
    }
    for b in basket.backing().iter() {
        assert_eq!(b.held, Some(b.required));
    }
}

#[test]
fn shares_sent_to_strange_places_change_nothing_for_others() {
    let e = env();
    let (t, ann, bob) = (assets(&e, 1), Address::generate(&e), Address::generate(&e));
    for who in [&ann, &bob] {
        give(&e, &t[0], who, 100 * ONE);
    }
    let basket = new_basket(&e, &recipe_of(&e, &[(&t[0], ONE)]));
    basket.mint(&bob, &bob, &(10 * ONE));
    basket.mint(&ann, &basket.address, &ONE);
    basket.mint(&ann, &ann, &(5 * ONE));
    basket.transfer(&ann, &ann, &(5 * ONE));
    basket.approve(&ann, &ann, &ONE, &2_000);
    basket.transfer_from(&ann, &ann, &ann, &ONE);
    assert_eq!(basket.balance(&ann), 5 * ONE);
    basket.transfer(&ann, &basket.address, &ONE);
    basket.redeem(&ann, &basket.address, &ONE, &none(&e));
    assert_eq!(basket.total_supply(), 15 * ONE);
    e.set_auths(&[]);
    for from in [&basket.address, &t[0]] {
        assert!(basket.try_mint(from, &ann, &ONE).is_err());
        assert!(basket.try_redeem(from, &ann, &ONE, &none(&e)).is_err());
        assert!(basket.try_burn(from, &ONE).is_err());
        assert!(basket.try_collect(from, &t[0], &1, &0).is_err());
    }
    e.mock_all_auths();
    assert_eq!(basket.redeem(&bob, &bob, &(10 * ONE), &none(&e)), vec![&e, 10 * ONE]);
}

#[test]
fn a_shortfall_inside_a_nested_basket_stays_fair() {
    let e = env();
    let (t, ann, bob) = (assets(&e, 2), Address::generate(&e), Address::generate(&e));
    let inner = new_basket(&e, &recipe_of(&e, &[(&t[0], 2 * ONE)]));
    let outer = new_basket(&e, &recipe_of(&e, &[(&inner.address, ONE), (&t[0], ONE), (&t[1], ONE)]));
    for who in [&ann, &bob] {
        t.iter().for_each(|a| give(&e, a, who, 100 * ONE));
        inner.mint(who, who, &(10 * ONE));
        outer.mint(who, who, &(5 * ONE));
    }
    claw(&e, &t[0], &inner.address, 20 * ONE); // half of 40
    outer.redeem(&ann, &ann, &(5 * ONE), &list(&e, &[&inner.address]));
    outer.redeem(&bob, &bob, &(5 * ONE), &none(&e));
    outer.collect(&ann, &inner.address, &(5 * ONE), &(5 * ONE));
    for who in [&ann, &bob] {
        inner.redeem(who, who, &(10 * ONE), &list(&e, &[&t[0]]));
        assert_eq!(collect_all(&inner, who, &t[0]), Ok(10 * ONE));
    }
}

#[test]
fn malformed_lists_are_refused() {
    let e = env();
    let (t, ann, shelf) = (assets(&e, 2), Address::generate(&e), Shelf::new(&e));
    give(&e, &t[0], &ann, 100 * ONE);
    let basket = BasketClient::new(&e, &shelf.basket(&recipe_of(&e, &[(&t[0], ONE)])));
    basket.mint(&ann, &ann, &(5 * ONE));
    let skip: Vec<Val> = vec![&e, t[0].into_val(&e), 5u32.into_val(&e)];
    let args: Vec<Val> = (&ann, &ann, ONE, skip).into_val(&e);
    let r = e.try_invoke_contract::<Val, Error>(&basket.address, &Symbol::new(&e, "redeem"), args);
    assert!(r.is_err());
    assert_eq!(basket.balance(&ann), 5 * ONE);

    let mut m: Map<Symbol, Val> = Map::new(&e);
    m.set(Symbol::new(&e, "token"), t[0].into_val(&e));
    m.set(Symbol::new(&e, "units"), (ONE as u64).into_val(&e));
    let args: Vec<Val> = (&ann, String::from_str(&e, "Odd"), 0u32, vec![&e, m]).into_val(&e);
    let r = e.try_invoke_contract::<u32, Error>(&shelf.book.address, &Symbol::new(&e, "publish"), args);
    assert!(r.is_err());
}

#[derive(Clone, Debug)]
enum Op {
    Mint(usize, i128),
    Redeem(usize, u8, u8),
    /// Who, which token, and which part of the claim.
    Collect(usize, usize, u8),
    BurnFrom(usize, u8),
    Transfer(usize, u8),
    Claw(usize, u8),
    Give(usize, i128),
}

fn op() -> impl Strategy<Value = Op> {
    prop_oneof![
        4 => (0..3usize, prop_oneof![1..50i128, 1..50 * ONE]).prop_map(|(w, s)| Op::Mint(w, s)),
        4 => (0..3usize, 1..=255u8, 0..8u8).prop_map(|(w, p, s)| Op::Redeem(w, p, s)),
        3 => (0..3usize, 0..3usize, 1..=255u8).prop_map(|(w, t, p)| Op::Collect(w, t, p)),
        1 => (0..3usize, 1..=255u8).prop_map(|(w, p)| Op::BurnFrom(w, p)),
        1 => (0..3usize, 1..=255u8).prop_map(|(w, p)| Op::Transfer(w, p)),
        2 => (0..3usize, 1..=255u8).prop_map(|(t, p)| Op::Claw(t, p)),
        2 => (0..3usize, prop_oneof![1..20i128, 1..50 * ONE]).prop_map(|(t, a)| Op::Give(t, a)),
    ]
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 96, failure_persistence: None, ..Default::default() })]

    /// Clawbacks, gifts, skips, burns and mints in any order: the books always agree with the holders, everybody is paid
    /// the exact fair amount rounded down, and nothing but a clawback ever lowers what the remaining shares are worth.
    #[test]
    fn no_sequence_moves_value_between_holders(
        units in [1..5 * ONE, 1..1_000i128, 1..1_000 * ONE],
        ops in prop::collection::vec(op(), 1..30),
    ) {
        let e = env();
        let t = assets(&e, 3);
        let basket = new_basket(&e, &recipe_of(&e, &[(&t[0], units[0]), (&t[1], units[1]), (&t[2], units[2])]));
        let who: std::vec::Vec<Address> = (0..3).map(|_| Address::generate(&e)).collect();
        who.iter().for_each(|w| t.iter().for_each(|a| give(&e, a, w, 1_000_000 * ONE)));
        let mut claims = [[0i128; 3]; 3];
        let books = |claims: &[[i128; 3]; 3]| -> std::vec::Vec<(i128, i128)> {
            (0..3).map(|i| {
                let entitled = basket.total_supply() + claims.iter().map(|c| c[i]).sum::<i128>();
                (held(&e, &t[i], &basket.address), entitled)
            }).collect()
        };
        for op in ops {
            let before = books(&claims);
            let part = |i: usize, p: u8| basket.balance(&who[i]) * p as i128 / 255;
            let fair = |i: usize, shares: i128| {
                let (held, entitled) = before[i];
                (shares * units[i] / ONE_SHARE).min(shares * held / entitled)
            };
            let mut clawed = None;
            match op {
                Op::Mint(i, s) => { let _ = basket.try_mint(&who[i], &who[i], &s); }
                Op::Redeem(i, p, mask) if part(i, p) > 0 => {
                    let shares = part(i, p);
                    let skips: std::vec::Vec<usize> = (0..3).filter(|t| mask >> t & 1 == 1).collect();
                    let skip = Vec::from_iter(&e, skips.iter().map(|&s| t[s].clone()));
                    let full = |k: usize| if skips.contains(&k) { 0 } else { shares * units[k] / ONE_SHARE };
                    let payable = (0..3).all(|k| skips.contains(&k) || fair(k, shares) == full(k));
                    let paid = basket.try_redeem(&who[i], &who[i], &shares, &skip);
                    prop_assert_eq!(paid.is_ok(), payable); // in full or not at all
                    if let Ok(paid) = paid {
                        prop_assert_eq!(paid.unwrap(), Vec::from_iter(&e, (0..3).map(full)));
                        skips.iter().for_each(|&s| claims[i][s] += shares);
                    }
                }
                Op::Collect(i, k, p) => {
                    let shares = (claims[i][k] * p as i128 / 255).max(1);
                    let worth = if claims[i][k] > 0 { fair(k, shares) } else { 0 };
                    prop_assert!(basket.try_collect(&who[i], &t[k], &shares, &(worth + 1)).is_err());
                    let paid = basket.try_collect(&who[i], &t[k], &shares, &worth);
                    prop_assert_eq!(paid.is_ok(), worth > 0);
                    if let Ok(paid) = paid {
                        prop_assert_eq!(paid.unwrap(), worth);
                        claims[i][k] -= shares;
                    }
                }
                Op::BurnFrom(i, p) if part(i, p) > 0 => {
                    let shares = part(i, p);
                    basket.approve(&who[i], &who[(i + 1) % 3], &shares, &2_000);
                    basket.burn_from(&who[(i + 1) % 3], &who[i], &shares);
                    claims[i].iter_mut().for_each(|c| *c += shares);
                }
                Op::Transfer(i, p) => basket.transfer(&who[i], &who[(i + 1) % 3], &part(i, p)),
                Op::Claw(k, p) => {
                    let amount = before[k].0 * p as i128 / 255;
                    if amount > 0 { claw(&e, &t[k], &basket.address, amount); }
                    clawed = Some(k);
                }
                Op::Give(k, amount) => give(&e, &t[k], &basket.address, amount),
                _ => {}
            }
            let after = books(&claims);
            prop_assert_eq!(basket.total_supply(), who.iter().map(|w| basket.balance(w)).sum::<i128>());
            for (k, b) in basket.backing().iter().enumerate() {
                let (held, entitled) = after[k];
                prop_assert_eq!(b.required, (units[k] * entitled + ONE_SHARE - 1) / ONE_SHARE);
                let whole = held * ONE_SHARE >= units[k] * entitled;
                if clawed != Some(k) && entitled > 0 && before[k].1 > 0 {
                    prop_assert!(whole || held * before[k].1 >= before[k].0 * entitled, "token {}", k);
                }
            }
        }
    }
}
