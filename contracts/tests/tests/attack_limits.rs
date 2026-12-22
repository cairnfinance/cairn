//! Attacks on resource limits, storage expiry and hostile tokens.
use basket::BasketClient;
use cairn_tests::*;
use one_tap::OneTapClient;
use recipe::Component;
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{Address as _, Ledger as _},
    vec,
    xdr::{self, ScAddress},
    Address, Bytes, Env, IntoVal, String, Symbol, TryFromVal, TryIntoVal, Val, Vec,
};
use std::rc::Rc;

const LATER: u64 = u64::MAX;
type List = std::vec::Vec<Address>;

struct Shop<'a> {
    e: Env,
    cash: Address,
    router: SoroswapRouterClient<'a>,
    shelf: Shelf<'a>,
    tap: OneTapClient<'a>,
    user: Address,
}

fn shop<'a>(e: Env, cash: Address, user: Address) -> Shop<'a> {
    let (router, shelf) = (soroswap(&e), Shelf::new(&e));
    let tap = OneTapClient::new(&e, &e.register(wasm::ONE_TAP, (&shelf.book.address, &router.address)));
    give(&e, &cash, &user, 1_000_000 * ONE);
    Shop { e, cash, router, shelf, tap, user }
}

impl<'a> Shop<'a> {
    fn paths(&self, r: &Vec<Component>, via: &[&Address], buying: bool) -> Vec<Vec<Address>> {
        Vec::from_iter(
            &self.e,
            r.iter().map(|c| {
                let mut p = vec![&self.e, self.cash.clone()];
                via.iter().for_each(|v| p.push_back((*v).clone()));
                p.push_back(c.token);
                if buying {
                    p
                } else {
                    Vec::from_iter(&self.e, p.iter().rev())
                }
            }),
        )
    }
    fn buy(&self, r: &Vec<Component>, via: &[&Address]) -> i128 {
        self.tap.buy(
            &self.user,
            &self.shelf.basket(r),
            &ONE,
            &self.cash,
            &(1_000 * ONE),
            &self.paths(r, via, true),
            &LATER,
        )
    }
    fn sell(&self, r: &Vec<Component>, via: &[&Address]) -> i128 {
        self.tap.sell(&self.user, &self.shelf.basket(r), &ONE, &self.cash, &0, &self.paths(r, via, false), &LATER)
    }
    fn basket(&self, r: &Vec<Component>) -> BasketClient<'a> {
        BasketClient::new(&self.e, &self.shelf.basket(r))
    }
}

fn recipe_all(e: &Env, t: &[Address]) -> Vec<Component> {
    recipe_of(e, &t.iter().map(|a| (a, ONE)).collect::<std::vec::Vec<_>>())
}

/// Every mainnet limit for one transaction that is broken. `returned` is the size of the return value, which core adds to the events.
fn over(e: &Env, what: &str, returned: u32) -> std::vec::Vec<&'static str> {
    let r = e.cost_estimate().resources();
    println!(
        "{what}: cpu {:.1}M mem {:.1}MB events {} reads {} writes {} writeBytes {} diskEntries {} diskBytes {}",
        r.instructions as f64 / 1e6,
        r.mem_bytes as f64 / 1e6,
        r.contract_events_size_bytes + returned,
        r.memory_read_entries,
        r.write_entries,
        r.write_bytes,
        r.disk_read_entries,
        r.disk_read_bytes
    );
    [
        ("instructions", r.instructions > 400_000_000),
        ("memory", r.mem_bytes > 41_943_040),
        ("events", r.contract_events_size_bytes + returned > 16_384),
        ("write entries", r.write_entries > 200),
        ("write bytes", r.write_bytes > 132_096),
        ("disk entries", r.disk_read_entries > 200),
        ("disk bytes", r.disk_read_bytes > 200_000),
        ("footprint", r.memory_read_entries + r.write_entries + r.disk_read_entries > 400),
    ]
    .into_iter()
    .filter(|x| x.1)
    .map(|x| x.0)
    .collect()
}

// ---- real accounts and the longest asset codes -----------------------------------------------------------------------

fn put(e: &Env, key: xdr::LedgerKey, data: xdr::LedgerEntryData) {
    let entry = xdr::LedgerEntry { data, last_modified_ledger_seq: 0, ext: xdr::LedgerEntryExt::V0 };
    e.host().add_ledger_entry(&Rc::new(key), &Rc::new(entry), None).unwrap();
}

fn account(e: &Env, n: u8) -> (xdr::AccountId, Address) {
    let id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256([n; 32])));
    put(
        e,
        xdr::LedgerKey::Account(xdr::LedgerKeyAccount { account_id: id.clone() }),
        xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id: id.clone(),
            balance: 1_000 * ONE as i64,
            flags: 0,
            home_domain: Default::default(),
            inflation_dest: None,
            num_sub_entries: 0,
            seq_num: xdr::SequenceNumber(0),
            thresholds: xdr::Thresholds([1; 4]),
            signers: Default::default(),
            ext: xdr::AccountEntryExt::V0,
        }),
    );
    (id.clone(), Address::try_from_val(e, &ScAddress::Account(id)).unwrap())
}

/// Assets with 12 letter codes, each of which `user` has a trustline for.
fn long_assets(e: &Env, user: &xdr::AccountId, n: u8) -> List {
    let mut out: List = (0..n)
        .map(|i| {
            let (issuer, _) = account(e, 100 + i);
            let asset = xdr::AlphaNum12 { asset_code: xdr::AssetCode12(*b"ABCDEFGHIJKL"), issuer };
            let line = xdr::TrustLineAsset::CreditAlphanum12(asset.clone());
            put(
                e,
                xdr::LedgerKey::Trustline(xdr::LedgerKeyTrustLine { account_id: user.clone(), asset: line.clone() }),
                xdr::LedgerEntryData::Trustline(xdr::TrustLineEntry {
                    account_id: user.clone(),
                    asset: line,
                    balance: 0,
                    limit: i64::MAX,
                    flags: 1,
                    ext: xdr::TrustLineEntryExt::V0,
                }),
            );
            let create = xdr::HostFunction::CreateContract(xdr::CreateContractArgs {
                contract_id_preimage: xdr::ContractIdPreimage::Asset(xdr::Asset::CreditAlphanum12(asset)),
                executable: xdr::ContractExecutable::StellarAsset,
            });
            e.host().invoke_function(create).unwrap().try_into_val(e).unwrap()
        })
        .collect();
    out.sort();
    out
}

#[test]
fn limits_with_the_longest_codes_and_a_real_account() {
    let e = env();
    let (id, user) = account(&e, 1);
    let mut t = long_assets(&e, &id, 11);
    let (cash, m1, m2) = (t.remove(5), t.remove(3), t.remove(3));
    let s = shop(e.clone(), cash.clone(), user);
    let liq = 1_000_000 * ONE;
    pool(&e, &s.router, &cash, liq, &m1, liq);
    pool(&e, &s.router, &m1, liq, &m2, liq);
    for x in &t {
        [&cash, &m1, &m2].iter().for_each(|m| pool(&e, &s.router, m, liq, x, liq));
    }
    let eight = recipe_all(&e, &t);
    s.buy(&eight, &[]);
    assert!(over(&e, "long codes: create+buy 8", 20).is_empty());
    s.buy(&eight, &[]);
    assert!(over(&e, "long codes: buy 8", 20).is_empty());
    s.sell(&eight, &[]);
    assert!(over(&e, "long codes: sell 8", 20).is_empty());
    s.basket(&eight).redeem(&s.user, &s.user, &ONE, &none(&e));
    assert!(over(&e, "long codes: redeem 8", 172).is_empty());
    let five = recipe_all(&e, &t[..5]);
    s.buy(&five, &[&m1]);
    assert!(over(&e, "long codes: create+buy 5, one detour", 20).is_empty());
    s.sell(&five, &[&m1]);
    assert!(over(&e, "long codes: sell 5, one detour", 20).is_empty());
    for n in 5..8 {
        let r = recipe_all(&e, &t[..n]);
        for (what, via) in [("one", &[&m1][..]), ("two", &[&m1, &m2][..])] {
            s.buy(&r, via);
            println!("   over: {:?}", over(&e, &format!("info: buy {n}, {what} detour(s)"), 20));
            s.sell(&r, via);
            println!("   over: {:?}", over(&e, &format!("info: sell {n}, {what} detour(s)"), 20));
        }
    }
}

// ---- tokens that are ordinary contracts, here baskets themselves -------------------------------------------------------

/// Eight baskets to use as components, all on Soroswap against `cash` and `middle`.
fn baskets_of_baskets<'a>() -> (Shop<'a>, Address, List) {
    let e = env();
    let t = assets(&e, 3);
    let user = Address::generate(&e);
    let s = shop(e.clone(), t[0].clone(), user.clone());
    let (middle, base) = (t[1].clone(), t[2].clone());
    let liq = 1_000 * ONE;
    pool(&e, &s.router, &s.cash, liq, &middle, liq);
    let lp = Address::generate(&e);
    [&s.cash, &middle, &base].iter().for_each(|x| give(&e, x, &lp, 1_000_000 * ONE));
    let mut inner: List = (1..=8)
        .map(|units| {
            let d = BasketClient::new(&e, &s.shelf.basket(&recipe_of(&e, &[(&base, units)])));
            d.mint(&lp, &lp, &(10 * liq));
            [&s.cash, &middle].iter().for_each(|x| {
                s.router.add_liquidity(x, &d.address, &liq, &liq, &0, &0, &lp, &LATER);
            });
            d.address
        })
        .collect();
    inner.sort();
    (s, middle, inner)
}

#[test]
fn limits_for_a_basket_of_baskets() {
    let (s, middle, inner) = baskets_of_baskets();
    let e = &s.e;
    let eight = recipe_all(e, &inner);
    s.buy(&eight, &[]);
    assert!(over(e, "basket of baskets: create+buy 8", 20).is_empty());
    s.buy(&eight, &[]);
    assert!(over(e, "basket of baskets: buy 8", 20).is_empty());
    s.sell(&eight, &[]);
    assert!(over(e, "basket of baskets: sell 8", 20).is_empty());
    s.basket(&eight).redeem(&s.user, &s.user, &ONE, &none(e));
    assert!(over(e, "basket of baskets: redeem 8", 172).is_empty());
    let five = recipe_all(e, &inner[..5]);
    s.buy(&five, &[&middle]);
    assert!(over(e, "basket of baskets: create+buy 5, detours", 20).is_empty());
    s.sell(&five, &[&middle]);
    assert!(over(e, "basket of baskets: sell 5, detours", 20).is_empty());
}

// ---- everything asleep -----------------------------------------------------------------------------------------------

fn sleep(e: &Env) {
    e.ledger().with_mut(|l| l.sequence_number += 200 * DAY);
}

#[test]
fn waking_everything_at_once() {
    let (s, _, inner) = baskets_of_baskets();
    let e = &s.e;
    let plain = {
        let mut t = assets(e, 8);
        t.sort();
        t
    };
    plain.iter().for_each(|t| pool(e, &s.router, &s.cash, 1_000 * ONE, t, 1_000 * ONE));
    let (easy, nested) = (recipe_all(e, &plain), recipe_all(e, &inner));
    for r in [&easy, &nested] {
        s.buy(r, &[]);
        s.buy(r, &[]);
        s.buy(r, &[]);
    }
    let skip = vec![e, easy.get(0).unwrap().token];
    s.basket(&easy).redeem(&s.user, &s.user, &ONE, &skip);

    sleep(e);
    s.basket(&easy).collect(&s.user, &skip.get(0).unwrap(), &ONE, &ONE);
    assert!(over(e, "asleep: collect", 20).is_empty());
    sleep(e);
    s.basket(&easy).redeem(&s.user, &s.user, &ONE, &none(e));
    assert!(over(e, "asleep: redeem 8", 172).is_empty());
    sleep(e);
    println!("   over: {:?}", {
        s.sell(&easy, &[]);
        over(e, "asleep: sell 8", 20)
    });
    sleep(e);
    println!("   over: {:?}", {
        s.buy(&easy, &[]);
        over(e, "asleep: buy 8", 20)
    });
    sleep(e);
    println!("   over: {:?}", {
        s.sell(&nested, &[]);
        over(e, "asleep: sell 8 baskets", 20)
    });
    sleep(e);
    println!("   over: {:?}", {
        s.buy(&nested, &[]);
        over(e, "asleep: buy 8 baskets", 20)
    });
    sleep(e);
    assert!(s.shelf.book.is_basket(&s.basket(&easy).address));
    assert_eq!(s.basket(&easy).total_supply(), ONE);
}

/// The most cards a page can ask for at once on mainnet, if every one of them is as big as a card can be.
const LARGEST_PAGE: u32 = 75;

#[test]
fn the_largest_page_fits() {
    let e = env();
    let (t, book) = (assets(&e, 8), new_book(&e));
    let (recipe, long) = (recipe_all(&e, &t), String::from_str(&e, &"W".repeat(48)));
    for _ in 0..LARGEST_PAGE {
        let (maker, manager) = (Address::generate(&e), Address::generate(&e));
        let number = book.publish(&maker, &long, &u32::MAX, &recipe);
        book.assign(&number, &manager);
        book.accept(&number, &1);
        book.assign(&number, &Address::generate(&e));
        [maker, manager].iter().for_each(|who| book.sign_as(who, &String::from_str(&e, &"W".repeat(32))));
    }
    for limit in [1, 10, 20, 40, LARGEST_PAGE] {
        assert_eq!(book.page(&u32::MAX, &limit).len(), limit);
        let r = e.cost_estimate().resources();
        let entries = r.memory_read_entries + r.disk_read_entries;
        println!("page of {limit}: {} instructions, {} bytes, {entries} entries", r.instructions, r.mem_bytes);
        assert!(r.instructions < 400_000_000 && r.mem_bytes < 41_943_040 && entries <= 400, "{limit}: {r:?}");
    }
}

// ---- hostile tokens --------------------------------------------------------------------------------------------------

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Trick {
    None,
    BurnsTheBudget,
    HoldsLessThanNothing,
    ReturnsText,
    HugeEvents,
}

#[contracttype]
enum Key {
    Trick,
}

#[contract]
struct Worse;

#[contractimpl]
impl Worse {
    pub fn set(e: &Env, trick: Trick) {
        e.storage().instance().set(&Key::Trick, &trick);
    }
    pub fn balance(e: &Env, _id: Address) -> Val {
        match trick(e) {
            Trick::HoldsLessThanNothing => i128::MIN.into_val(e),
            Trick::ReturnsText => Symbol::new(e, "lots").into_val(e),
            Trick::BurnsTheBudget => loop {
                e.crypto().sha256(&Bytes::from_array(e, &[0; 512]));
            },
            _ => i128::MAX.into_val(e),
        }
    }
    pub fn transfer(e: &Env, _from: Address, _to: Address, _amount: i128) {
        if trick(e) == Trick::HugeEvents {
            #[allow(deprecated)]
            e.events().publish((Symbol::new(e, "x"),), Bytes::from_array(e, &[7; 20_000]));
        }
    }
}

fn trick(e: &Env) -> Trick {
    e.storage().instance().get(&Key::Trick).unwrap_or(Trick::None)
}

#[test]
fn any_trick_is_escaped_with_skip() {
    let e = env();
    let good = assets(&e, 1).remove(0);
    let bad = e.register(Worse, ());
    let ann = Address::generate(&e);
    give(&e, &good, &ann, 100 * ONE);
    let basket = new_basket(&e, &recipe_of(&e, &[(&good, ONE), (&bad, ONE)]));
    let at = basket.components().iter().position(|c| c.token == good).unwrap() as u32;
    basket.mint(&ann, &ann, &(20 * ONE));
    for t in [Trick::BurnsTheBudget, Trick::HoldsLessThanNothing, Trick::ReturnsText, Trick::HugeEvents] {
        WorseClient::new(&e, &bad).set(&t);
        let plain = within_budget(&e, || basket.try_redeem(&ann, &ann, &ONE, &none(&e)).is_ok());
        println!("{t:?}: without skip {plain:?}, events {}", e.cost_estimate().resources().contract_events_size_bytes);
        assert_eq!(basket.redeem(&ann, &ann, &ONE, &vec![&e, bad.clone()]).get(at), Some(ONE), "{t:?}");
        assert!(over(&e, "redeem with skip", 60).is_empty());
    }
}

/// Fixed. One broken token used to hide the numbers of all the others.
#[test]
fn one_broken_token_does_not_hide_the_backing() {
    let e = env();
    let good = assets(&e, 1).remove(0);
    let bad = e.register(Hostile, ());
    let basket = new_basket(&e, &recipe_of(&e, &[(&good, ONE), (&bad, ONE)]));
    assert!(basket.try_backing().is_ok());
    HostileClient::new(&e, &bad).set(&Mood::Broken, &bad);
    let backing = basket.backing();
    let held = |token: &Address| backing.iter().find(|b| b.token == *token).unwrap().held;
    assert_eq!((held(&good), held(&bad)), (Some(0), None));
}

// ---- is_basket ---------------------------------------------------------------------------------------------------------

/// Never answers.
#[contract]
struct Endless;

#[contractimpl]
impl Endless {
    pub fn components(e: &Env) -> Vec<Val> {
        loop {
            e.crypto().sha256(&Bytes::from_array(e, &[0; 512]));
        }
    }
}

/// Runs `f` with one transaction's budget. None if it went over, which no contract can catch.
fn within_budget<T>(e: &Env, f: impl FnOnce() -> T) -> Option<T> {
    e.cost_estimate().budget().reset_limits(400_000_000, 41_943_040);
    let out = std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)).ok();
    e.cost_estimate().budget().reset_unlimited();
    out
}

#[test]
fn is_basket_says_no_to_everything_else() {
    let e = env();
    let book = new_book(&e);
    let (_, person) = account(&e, 9);
    assert!(!book.is_basket(&e.register(Worse, ())));
    assert!(!book.is_basket(&person)); // a plain account
    let endless = e.register(Endless, ());
    assert_eq!(within_budget(&e, || book.is_basket(&endless)), Some(false)); // its code never runs
}

// ---- selling when one slot is worth almost nothing -------------------------------------------------------------------

/// Fixed. A slot that was clawed back to zero used to be passed over by `sell`, until anyone sent it a crumb of a cheap token.
/// Now a short slot always has to be left behind, so the crumb decides nothing.
#[test]
fn a_crumb_does_not_decide_whether_a_basket_can_be_sold() {
    let e = env();
    let t = assets(&e, 3);
    let s = shop(e.clone(), t[0].clone(), Address::generate(&e));
    pool(&e, &s.router, &s.cash, 1_000_000 * ONE, &t[1], 1_000_000 * ONE);
    pool(&e, &s.router, &s.cash, 1_000 * ONE, &t[2], 1_000_000 * ONE); // a thousand to one
    let r = recipe_all(&e, &t[1..]);
    (0..2).for_each(|_| {
        s.buy(&r, &[]);
    });
    let basket = s.basket(&r);
    claw(&e, &t[2], &basket.address, 2 * ONE);
    let all = s.paths(&r, &[], false);
    let mut without = all.clone();
    without.set(r.iter().position(|c| c.token == t[2]).unwrap() as u32, vec![&e]);
    for crumb in [0, 1_000] {
        if crumb > 0 {
            give(&e, &t[2], &basket.address, crumb); // a ten-thousandth of one cheap token
        }
        assert!(s.tap.try_sell(&s.user, &s.shelf.basket(&r), &ONE, &s.cash, &0, &all, &LATER).is_err());
        assert!(s.tap.sell(&s.user, &s.shelf.basket(&r), &ONE, &s.cash, &0, &without, &LATER) > 0);
    }
    assert_eq!(collect_all(&basket, &s.user, &t[2]), Ok(1_000)); // and the crumb is hers, if she wants no more than that
}

/// No clawback needed: a healthy basket with a small slot cannot be sold in small amounts.
#[test]
fn a_small_slot_blocks_small_sales() {
    let e = env();
    let t = assets(&e, 3);
    let s = shop(e.clone(), t[0].clone(), Address::generate(&e));
    pool(&e, &s.router, &s.cash, 1_000_000 * ONE, &t[1], 1_000_000 * ONE);
    pool(&e, &s.router, &s.cash, 1_000_000 * ONE, &t[2], 1_000_000 * ONE);
    let r = recipe_of(&e, &[(&t[1], ONE), (&t[2], 1)]);
    s.buy(&r, &[]);
    assert!(s.tap.try_sell(&s.user, &s.shelf.basket(&r), &ONE, &s.cash, &0, &s.paths(&r, &[], false), &LATER).is_err());
}

/// The issuer of one asset can close one-tap for every basket that holds it, without touching a basket.
#[test]
fn freezing_one_tap_closes_it_for_every_basket_with_that_asset() {
    let e = env();
    let t = assets(&e, 3);
    let s = shop(e.clone(), t[0].clone(), Address::generate(&e));
    t[1..].iter().for_each(|x| pool(&e, &s.router, &s.cash, 1_000_000 * ONE, x, 1_000_000 * ONE));
    let r = recipe_all(&e, &t[1..]);
    s.buy(&r, &[]);
    freeze(&e, &t[1], &s.tap.address, true);
    assert!(s.tap.try_sell(&s.user, &s.shelf.basket(&r), &ONE, &s.cash, &0, &s.paths(&r, &[], false), &LATER).is_err());
    s.basket(&r).redeem(&s.user, &s.user, &ONE, &none(&e));
}
