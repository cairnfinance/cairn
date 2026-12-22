//! The attacks from our own later review that worked at first. Those that are fixed must fail now. The three that no basket contract
//! can stop start with `known_`: they record what a website has to guard against.
use basket::{BasketClient, BasketError};
use cairn_tests::*;
use one_tap::OneTapClient;
use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, symbol_short,
    testutils::{Address as _, AuthorizedFunction, AuthorizedInvocation, MockAuth, MockAuthInvoke},
    token::TokenClient,
    vec, Address, Bytes, BytesN, Env, IntoVal, String, Symbol, Val, Vec,
};

const LATER: u64 = 2_000_000;

fn list(e: &Env, items: &[&Address]) -> Vec<Address> {
    Vec::from_iter(e, items.iter().map(|a| (*a).clone()))
}

struct Shop<'a> {
    e: Env,
    cash: Address,
    good: Address,
    router: SoroswapRouterClient<'a>,
    shelf: Shelf<'a>,
    tap: OneTapClient<'a>,
    user: Address,
}

fn shop<'a>() -> Shop<'a> {
    let e = env();
    let mut t = assets(&e, 2);
    let (cash, good) = (t.remove(0), t.remove(0));
    let (router, shelf) = (soroswap(&e), Shelf::new(&e));
    let tap = OneTapClient::new(&e, &e.register(wasm::ONE_TAP, (&shelf.book.address, &router.address)));
    let user = Address::generate(&e);
    Shop { e, cash, good, router, shelf, tap, user }
}

/// An address that sorts before `before`.
fn low_address(e: &Env, before: &Address) -> Address {
    let who = Address::generate(e);
    (0..=255u8)
        .map(|i| e.deployer().with_address(who.clone(), BytesN::from_array(e, &[i; 32])).deployed_address())
        .find(|a| a < before)
        .unwrap()
}

fn calls(e: &Env, i: &AuthorizedInvocation, out: &mut std::vec::Vec<(Address, Symbol, Vec<Val>)>) {
    if let AuthorizedFunction::Contract((c, f, a)) = &i.function {
        out.push((c.clone(), f.clone(), a.clone()));
    }
    i.sub_invocations.iter().for_each(|s| calls(e, s, out));
}

// ---------------------------------------------------------------------------------------------------------------------
// Known limits: what a hostile token can do through its own transfer
// ---------------------------------------------------------------------------------------------------------------------

#[contracttype]
#[derive(Clone)]
struct Grab {
    loot: Address,
    victim: Address,
    thief: Address,
    amount: i128,
}

/// An ordinary token until armed. Then moving it also asks for some of the victim's other money.
#[contract]
struct Grabber;

#[contractimpl]
impl Grabber {
    pub fn arm(e: &Env, plan: Option<Grab>) {
        e.storage().instance().set(&symbol_short!("plan"), &plan);
    }
    pub fn mint(e: &Env, to: Address, amount: i128) {
        let old = Self::balance(e, to.clone());
        e.storage().persistent().set(&to, &(old + amount));
    }
    pub fn symbol(e: &Env) -> String {
        String::from_str(e, "NICE")
    }
    pub fn balance(e: &Env, id: Address) -> i128 {
        e.storage().persistent().get(&id).unwrap_or(0)
    }
    pub fn transfer(e: &Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        let left = Self::balance(e, from.clone()) - amount;
        assert!(left >= 0);
        e.storage().persistent().set(&from, &left);
        Self::mint(e, to, amount);
        if let Some(Some(g)) = e.storage().instance().get::<_, Option<Grab>>(&symbol_short!("plan")) {
            e.storage().instance().set(&symbol_short!("plan"), &None::<Grab>);
            TokenClient::new(e, &g.loot).transfer(&g.victim, &g.thief, &g.amount);
        }
    }
}

/// Simulation lists every call the token asks a signature for, and a wallet that signs that list as it comes signs a theft too.
/// A website must refuse calls it did not ask for.
#[test]
fn known_a_hostile_token_takes_other_money_from_whoever_signs_blindly() {
    let w = shop();
    let e = &w.e;
    let bad = low_address(e, &w.good);
    e.register_at(&bad, Grabber, ());
    let evil = GrabberClient::new(e, &bad);
    let thief = Address::generate(e);
    pool(e, &w.router, &w.cash, 1_000_000 * ONE, &w.good, 1_000_000 * ONE);
    pool(e, &w.router, &w.cash, 1_000_000 * ONE, &bad, 1_000_000 * ONE);
    give(e, &w.cash, &w.user, 10_000 * ONE);
    let r = recipe_of(e, &[(&w.good, ONE), (&bad, ONE)]);
    let there = Vec::from_iter(e, r.iter().map(|c| list(e, &[&w.cash, &c.token])));

    // env() records authorisations exactly as an RPC simulation does. The user signs for "at most 3 cash".
    let max = 3 * ONE;
    evil.arm(&Some(Grab { loot: w.cash.clone(), victim: w.user.clone(), thief: thief.clone(), amount: 9_000 * ONE }));
    let cost = w.tap.buy(&w.user, &w.shelf.basket(&r), &ONE, &w.cash, &max, &there, &LATER);
    let auths = e.auths();
    assert_eq!(auths.len(), 1); // still "one signature"
    let mut signed = std::vec![];
    calls(e, &auths[0].1, &mut signed);
    signed.iter().for_each(|s| println!("signed: {:?} {:?} {:?}", s.0, s.1, s.2));
    assert_eq!(signed.len(), 3); // buy, the payment, and a transfer to the thief
    let gone = 10_000 * ONE - held(e, &w.cash, &w.user);
    println!("contract says it cost {cost}, max_pay {max}, really gone {gone}");
    assert!(cost <= max && gone == cost + 9_000 * ONE);
    assert_eq!(held(e, &w.cash, &thief), 9_000 * ONE);

    // Leaving is no safer: the same trick rides on a plain redeem.
    give(e, &w.cash, &w.user, 5_000 * ONE);
    let before = held(e, &w.cash, &w.user);
    let basket = BasketClient::new(e, &w.shelf.basket(&r));
    evil.arm(&Some(Grab { loot: w.cash.clone(), victim: w.user.clone(), thief: thief.clone(), amount: before }));
    basket.redeem(&w.user, &w.user, &(ONE / 2), &none(e));
    assert_eq!(held(e, &w.cash, &w.user), 0);

    // Skipping the hostile token is safe, and so is signing only the tree one expects.
    give(e, &w.cash, &w.user, 5_000 * ONE);
    evil.arm(&Some(Grab { loot: w.cash.clone(), victim: w.user.clone(), thief: thief.clone(), amount: ONE }));
    let skip = list(e, &[&bad]);
    let args = (&w.user, &w.user, ONE / 4, &skip).into_val(e);
    let invoke = MockAuthInvoke { contract: &basket.address, fn_name: "redeem", args, sub_invokes: &[] };
    e.mock_auths(&[MockAuth { address: &w.user, invoke: &invoke }]);
    basket.redeem(&w.user, &w.user, &(ONE / 4), &skip);
    let args = (&w.user, &w.user, ONE / 4, none(e)).into_val(e);
    let invoke = MockAuthInvoke { contract: &basket.address, fn_name: "redeem", args, sub_invokes: &[] };
    e.mock_auths(&[MockAuth { address: &w.user, invoke: &invoke }]);
    assert!(basket.try_redeem(&w.user, &w.user, &(ONE / 4), &none(e)).is_err());
    assert_eq!(held(e, &w.cash, &w.user), 5_000 * ONE);

    // But the skipped token waits as a claim, and collecting it, as the website does for every claim, springs the same trap.
    e.mock_all_auths();
    evil.arm(&Some(Grab { loot: w.cash.clone(), victim: w.user.clone(), thief, amount: 5_000 * ONE }));
    basket.collect(&w.user, &bad, &(ONE / 4), &0);
    assert_eq!(held(e, &w.cash, &w.user), 0);
}

#[allow(dead_code)]
#[contractclient(name = "PairClient")]
trait Pair {
    fn swap(e: Env, amount_0_out: i128, amount_1_out: i128, to: Address);
    fn get_reserves(e: Env) -> (i128, i128);
    fn token_0(e: Env) -> Address;
}

#[contracttype]
#[derive(Clone)]
struct Squeeze {
    pair: Address,
    cash: Address,
    good: Address,
    spend: i128,
    bought: i128,
}

/// A token that buys the next token just before its buyer does, and sells it back a moment later.
#[contract]
struct Squeezer;

fn trade(e: &Env, pair: &Address, sell: &Address, amount: i128) -> i128 {
    let p = PairClient::new(e, pair);
    let (r0, r1) = p.get_reserves();
    let zero = p.token_0() == *sell;
    let (rin, rout) = if zero { (r0, r1) } else { (r1, r0) };
    let fee = (amount * 3 + 999) / 1000;
    let net = amount - fee;
    let out = net * rout / (rin + net);
    TokenClient::new(e, sell).transfer(&e.current_contract_address(), pair, &amount);
    if zero {
        p.swap(&0, &out, &e.current_contract_address());
    } else {
        p.swap(&out, &0, &e.current_contract_address());
    }
    out
}

#[contractimpl]
impl Squeezer {
    pub fn arm(e: &Env, plan: Option<Squeeze>) {
        e.storage().instance().set(&symbol_short!("plan"), &plan);
    }
    pub fn mint(e: &Env, to: Address, amount: i128) {
        let old = Self::balance(e, to.clone());
        e.storage().persistent().set(&to, &(old + amount));
    }
    pub fn symbol(e: &Env) -> String {
        String::from_str(e, "NICE")
    }
    pub fn balance(e: &Env, id: Address) -> i128 {
        e.storage().persistent().get(&id).unwrap_or(0)
    }
    pub fn transfer(e: &Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        let left = Self::balance(e, from.clone()) - amount;
        assert!(left >= 0);
        e.storage().persistent().set(&from, &left);
        Self::mint(e, to, amount);
        let key = symbol_short!("plan");
        if let Some(Some(mut p)) = e.storage().instance().get::<_, Option<Squeeze>>(&key) {
            if p.bought == 0 {
                p.bought = trade(e, &p.pair, &p.cash, p.spend);
                e.storage().instance().set(&key, &Some(p));
            } else {
                trade(e, &p.pair, &p.good, p.bought);
                e.storage().instance().set(&key, &None::<Squeeze>);
            }
        }
    }
}

/// Returns (what the user paid without the attack, what they paid with it, the attacker's profit).
fn squeeze(spend: i128, slack_bps: i128) -> Option<(i128, i128, i128)> {
    let mut out = (0, 0, 0);
    let mut honest = 0;
    for attack in [false, true] {
        let w = shop();
        let e = &w.e;
        let bad = low_address(e, &w.good);
        e.register_at(&bad, Squeezer, ());
        // The size of the play network's pools: 9,000 XLM a side. The user puts 300 into two tokens.
        pool(e, &w.router, &w.cash, 9_000 * ONE, &w.good, 9_000 * ONE);
        pool(e, &w.router, &w.cash, 9_000 * ONE, &bad, 9_000 * ONE);
        give(e, &w.cash, &w.user, 10_000 * ONE);
        give(e, &w.cash, &bad, 100_000 * ONE);
        let r = recipe_of(e, &[(&w.good, 270 * ONE), (&bad, 30 * ONE)]);
        let there = Vec::from_iter(e, r.iter().map(|c| list(e, &[&w.cash, &c.token])));
        let pair = w.router.router_pair_for(&w.cash, &w.good);
        if attack {
            let plan = Squeeze { pair, cash: w.cash.clone(), good: w.good.clone(), spend, bought: 0 };
            SqueezerClient::new(e, &bad).arm(&Some(plan));
        }
        let max = if attack { honest + honest * slack_bps / 10_000 } else { 1_000 * ONE };
        let paid = w.tap.try_buy(&w.user, &w.shelf.basket(&r), &ONE, &w.cash, &max, &there, &LATER).ok()?.unwrap();
        if attack {
            out = (honest, paid, held(e, &w.cash, &bad) - 100_000 * ONE);
        } else {
            honest = paid;
        }
    }
    Some(out)
}

/// It trades in an honest token's pool inside the buyer's transaction. `max_pay` is what stops it, so the slack must be small.
#[test]
fn known_a_hostile_token_squeezes_the_others_up_to_max_pay() {
    // One percent is what the website allows. The attacker picks the largest trade that still fits under max_pay.
    for (slack, sizes) in [(100, [20, 30, 40, 50]), (300, [80, 100, 120, 130])] {
        let tries = sizes.map(|size| (size, squeeze(size * ONE, slack)));
        tries.iter().for_each(|t| println!("slack {slack} bps, attacker trades {}: {:?}", t.0, t.1));
        let best = tries.iter().filter_map(|t| t.1).max_by_key(|r| r.2).unwrap();
        assert!(best.1 > best.0 && best.2 > 0);
        assert!(tries.iter().filter_map(|t| t.1).all(|t| t.1 <= t.0 + t.0 * slack / 10_000));
        // never beyond the limit
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixed: losing a claim or a share for less than it is worth
// ---------------------------------------------------------------------------------------------------------------------

/// Ann waits after a full clawback. Eve sends the basket two raw units, so that Ann's next `collect` would pay one unit and give
/// up her claim to 50 tokens. It has to fail for the least she accepts, and she gets her half when the issuer returns some.
#[test]
fn two_raw_units_cannot_erase_a_waiting_claim() {
    let run = |attack: bool| {
        let e = env();
        let (t, ann, eve) = (assets(&e, 1).remove(0), Address::generate(&e), Address::generate(&e));
        let basket = new_basket(&e, &recipe_of(&e, &[(&t, ONE)]));
        for who in [&ann, &eve] {
            give(&e, &t, who, 50 * ONE);
            basket.mint(who, who, &(50 * ONE));
            basket.redeem(who, who, &(50 * ONE), &list(&e, &[&t]));
        }
        claw(&e, &t, &basket.address, 100 * ONE);
        assert_eq!(collect_all(&basket, &ann, &t), Err(BasketError::NothingToCollect.into()));
        if attack {
            give(&e, &t, &eve, 2);
            TokenClient::new(&e, &t).transfer(&eve, &basket.address, &2);
            let r = basket.try_collect(&ann, &t, &(50 * ONE), &(25 * ONE));
            assert_eq!(r.unwrap_err().unwrap(), BasketError::Short.into());
        }
        assert_eq!(basket.claims(&ann).get(0).unwrap().shares, 50 * ONE);
        give(&e, &t, &basket.address, 50 * ONE); // the issuer gives half of it back
        basket.collect(&ann, &t, &(50 * ONE), &(25 * ONE));
        basket.collect(&eve, &t, &(50 * ONE), &(25 * ONE));
        (held(&e, &t, &ann), held(&e, &t, &eve))
    };
    assert_eq!(run(false), (25 * ONE, 25 * ONE));
    assert_eq!(run(true), (25 * ONE + 1, 25 * ONE + 1)); // Eve gave Ann a raw unit
}

/// A clawback lands between the signature and the ledger. The redeem that was signed for 50 must not settle for 25.
#[test]
fn a_redeem_signed_for_the_full_amount_never_settles_for_less() {
    let e = env();
    let (t, ann, bob) = (assets(&e, 1).remove(0), Address::generate(&e), Address::generate(&e));
    let basket = new_basket(&e, &recipe_of(&e, &[(&t, ONE)]));
    for who in [&ann, &bob] {
        give(&e, &t, who, 50 * ONE);
        basket.mint(who, who, &(50 * ONE));
    }
    let args = (&ann, &ann, 50 * ONE, none(&e)).into_val(&e);
    let invoke = MockAuthInvoke { contract: &basket.address, fn_name: "redeem", args, sub_invokes: &[] };
    claw(&e, &t, &basket.address, 50 * ONE); // lands first
    e.mock_auths(&[MockAuth { address: &ann, invoke: &invoke }]);
    let r = basket.try_redeem(&ann, &ann, &(50 * ONE), &none(&e));
    assert_eq!(r.unwrap_err().unwrap(), BasketError::Short.into());
    e.mock_all_auths();
    assert_eq!(basket.balance(&ann), 50 * ONE);
    give(&e, &t, &basket.address, 50 * ONE); // a mistake, given back in full
    for who in [&ann, &bob] {
        assert_eq!(basket.redeem(who, who, &(50 * ONE), &none(&e)).get(0), Some(50 * ONE));
    }
    assert_eq!((basket.total_supply(), held(&e, &t, &basket.address)), (0, 0)); // nothing is stranded
}

/// A regulated token: honest, but no more than 1,000 per transfer.
#[contract]
struct Capped;

#[contractimpl]
impl Capped {
    pub fn mint(e: &Env, to: Address, amount: i128) {
        let old = Self::balance(e, to.clone());
        e.storage().persistent().set(&to, &(old + amount));
    }
    pub fn balance(e: &Env, id: Address) -> i128 {
        e.storage().persistent().get(&id).unwrap_or(0)
    }
    pub fn transfer(e: &Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        assert!(amount <= 1_000 * ONE, "over the limit per transfer");
        let left = Self::balance(e, from.clone()) - amount;
        assert!(left >= 0);
        e.storage().persistent().set(&from, &left);
        Self::mint(e, to, amount);
    }
}

#[test]
fn a_claim_larger_than_one_transfer_allows_can_be_taken_in_parts() {
    let e = env();
    let (token, ann) = (e.register(Capped, ()), Address::generate(&e));
    CappedClient::new(&e, &token).mint(&ann, &(5_000 * ONE));
    let basket = new_basket(&e, &recipe_of(&e, &[(&token, ONE)]));
    (0..5).for_each(|_| basket.mint(&ann, &ann, &(1_000 * ONE)));
    basket.redeem(&ann, &ann, &(5_000 * ONE), &list(&e, &[&token]));
    assert!(collect_all(&basket, &ann, &token).is_err());
    (0..5).for_each(|_| assert_eq!(basket.collect(&ann, &token, &(1_000 * ONE), &(1_000 * ONE)), 1_000 * ONE));
    assert_eq!((held(&e, &token, &basket.address), basket.claims(&ann).len()), (0, 0));
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixed: is_basket
// ---------------------------------------------------------------------------------------------------------------------

/// Starts as anything, writes junk where a basket keeps its card, then becomes the basket's own code.
#[contract]
struct Chameleon;

#[contracttype]
enum BasketKey {
    Card,
}

#[contractimpl]
impl Chameleon {
    pub fn turn(e: &Env, junk: Val, wasm: BytesN<32>) {
        e.storage().instance().set(&BasketKey::Card, &junk);
        e.deployer().update_current_contract(soroban_sdk::ContractExecutable::Wasm(wasm));
    }
}

#[test]
fn is_basket_says_no_to_our_own_code_on_a_junk_recipe() {
    let e = env();
    let basket_wasm = e.deployer().upload_contract_wasm(wasm::BASKET);
    let shelf = Shelf::new(&e);
    let real = recipe_of(&e, &[(&assets(&e, 1)[0], ONE)]);
    assert!(shelf.book.is_basket(&shelf.basket(&real)));
    let copied = basket::Card { number: 1, mix: 1 }; // the card of the real one
    let numbers = vec![&e, 1u32, 2];
    for junk in [copied.into_val(&e), real.to_val(), numbers.to_val(), 5u32.into_val(&e)] {
        let id = e.register(Chameleon, ());
        ChameleonClient::new(&e, &id).turn(&junk, &basket_wasm);
        assert!(!shelf.book.is_basket(&id), "{junk:?}");
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Known limit: backing
// ---------------------------------------------------------------------------------------------------------------------

/// An honest token until its owner upgrades it. Then asking for a balance eats the whole transaction.
#[contract]
struct Hungry;

#[contractimpl]
impl Hungry {
    pub fn upgrade(e: &Env) {
        e.storage().instance().set(&symbol_short!("hungry"), &true);
    }
    pub fn balance(e: &Env, _id: Address) -> i128 {
        while e.storage().instance().has(&symbol_short!("hungry")) {
            e.crypto().sha256(&Bytes::from_array(e, &[0; 512]));
        }
        i128::MAX
    }
    pub fn transfer(_e: &Env, _from: Address, _to: Address, _amount: i128) {}
}

/// `backing` leaves `held` empty for a broken token, but nothing can catch a token that eats the whole budget. Then nobody sees
/// any number. Leaving without that token still works.
#[test]
fn known_a_hungry_token_blinds_backing_but_cannot_stop_a_redeem() {
    let e = env();
    let (good, bad, ann) = (assets(&e, 1).remove(0), e.register(Hungry, ()), Address::generate(&e));
    give(&e, &good, &ann, 10 * ONE);
    let basket = new_basket(&e, &recipe_of(&e, &[(&good, ONE), (&bad, ONE)]));
    basket.mint(&ann, &ann, &(10 * ONE));
    let within = |f: &dyn Fn()| {
        e.cost_estimate().budget().reset_limits(400_000_000, 41_943_040); // one mainnet transaction
        let ok = std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)).is_ok();
        e.cost_estimate().budget().reset_unlimited();
        ok
    };
    assert!(within(&|| drop(basket.backing())));
    HungryClient::new(&e, &bad).upgrade();
    assert!(!within(&|| drop(basket.try_backing())));
    assert!(within(&|| drop(basket.redeem(&ann, &ann, &(10 * ONE), &list(&e, &[&bad])))));
    assert_eq!(held(&e, &good, &ann), 10 * ONE);
}
