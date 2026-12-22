//! Attacks on the book of cards, on the count of holders and on what a signature is good for.
use basket::BasketClient;
use book::{BookClient, BookError};
use cairn_tests::*;
use recipe::Component;
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    testutils::{Address as _, Ledger as _},
    vec,
    xdr::{
        InvokeContractArgs, ScAddress, ScSymbol, ScVal, SorobanAddressCredentials, SorobanAuthorizationEntry,
        SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials,
    },
    Address, Env, Error, IntoVal, String, Symbol, TryFromVal, Val, Vec,
};

fn text(e: &Env, s: &str) -> String {
    String::from_str(e, s)
}

// ---- a wallet that signs with real, single-use authorisation entries -------------------------------------------------

#[contracterror]
#[derive(Copy, Clone, Debug)]
#[repr(u32)]
pub enum Never {
    Never = 1,
}

#[contracttype]
#[derive(Clone)]
enum Plan {
    /// While its signature is checked, call this contract and function with these arguments.
    Call(Address, Symbol, Vec<Val>),
}

#[contracttype]
enum Slot {
    Plan,
    Ran,
    GotIn,
}

/// Accepts every signature. With a plan, it also tries to call back into whoever asked for the signature.
#[contract]
struct Wallet;

#[contractimpl]
impl Wallet {
    pub fn plan(e: &Env, to: Address, function: Symbol, args: Vec<Val>) {
        e.storage().instance().set(&Slot::Plan, &Plan::Call(to, function, args));
    }
    pub fn ran(e: &Env) -> bool {
        e.storage().instance().has(&Slot::Ran)
    }
    pub fn got_in(e: &Env) -> bool {
        e.storage().instance().has(&Slot::GotIn)
    }
}

#[contractimpl]
impl CustomAccountInterface for Wallet {
    type Signature = Val;
    type Error = Never;
    fn __check_auth(e: Env, _payload: Hash<32>, _signature: Val, _contexts: Vec<Context>) -> Result<(), Never> {
        if let Some(Plan::Call(to, function, args)) = e.storage().instance().get(&Slot::Plan) {
            e.storage().instance().set(&Slot::Ran, &true);
            if e.try_invoke_contract::<Val, Error>(&to, &function, args).is_ok() {
                e.storage().instance().set(&Slot::GotIn, &true);
            }
        }
        Ok(())
    }
}

/// What `who` signed: one call, usable once, good for about half a year.
fn signed(
    e: &Env,
    who: &Address,
    contract: &Address,
    function: &str,
    args: Vec<Val>,
    nonce: i64,
) -> SorobanAuthorizationEntry {
    let args: std::vec::Vec<ScVal> = args.iter().map(|v| ScVal::try_from_val(e, &v).unwrap()).collect();
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: ScAddress::from(who),
            nonce,
            signature_expiration_ledger: e.ledger().sequence() + 3_000_000,
            signature: ScVal::Void,
        }),
        root_invocation: SorobanAuthorizedInvocation {
            function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
                contract_address: ScAddress::from(contract),
                function_name: ScSymbol(function.try_into().unwrap()),
                args: args.try_into().unwrap(),
            }),
            sub_invocations: Default::default(),
        },
    }
}

struct Scene<'a> {
    e: Env,
    book: BookClient<'a>,
    t: std::vec::Vec<Address>,
    maker: Address,
    ann: Address,
    bob: Address,
}

fn scene<'a>() -> Scene<'a> {
    let e = env();
    let (t, book) = (assets(&e, 3), new_book(&e));
    let [maker, ann, bob] = [(); 3].map(|_| e.register(Wallet, ()));
    book.publish(&maker, &text(&e, "First Light"), &0, &recipe_of(&e, &[(&t[0], ONE)]));
    Scene { e, book, t, maker, ann, bob }
}

impl Scene<'_> {
    fn mix(&self, units: i128) -> Vec<Component> {
        recipe_of(&self.e, &[(&self.t[1], units)])
    }
    fn sign(
        &self,
        who: &Address,
        function: &str,
        args: impl IntoVal<Env, Vec<Val>>,
        nonce: i64,
    ) -> SorobanAuthorizationEntry {
        signed(&self.e, who, &self.book.address, function, args.into_val(&self.e), nonce)
    }
    /// A stranger sends the call, with nothing but this signature.
    fn send(&self, entry: &SorobanAuthorizationEntry) -> bool {
        let SorobanAuthorizedFunction::ContractFn(call) = &entry.root_invocation.function else { unreachable!() };
        let args = Vec::from_iter(&self.e, call.args.iter().map(|v| Val::try_from_val(&self.e, v).unwrap()));
        let function = Symbol::new(&self.e, core::str::from_utf8(call.function_name.0.as_slice()).unwrap());
        self.e.set_auths(&[entry.clone()]);
        let ok = self.e.try_invoke_contract::<Val, Error>(&self.book.address, &function, args).is_ok();
        self.e.mock_all_auths();
        ok
    }
}

// ---- signatures ------------------------------------------------------------------------------------------------------

/// Fixed. Ann agrees to manage a card with a mix she looked at, and the maker swaps the mix before her signature lands. The card
/// must not say that Ann manages a mix she never saw.
#[test]
fn an_accept_does_not_carry_over_to_another_mix() {
    let s = scene();
    s.book.assign(&1, &s.ann);
    let yes = s.sign(&s.ann, "accept", (1u32, 1u32), 1);
    let junk = s.e.register(Hostile, ());
    s.book.change(&1, &2, &recipe_of(&s.e, &[(&junk, ONE)])); // the maker still manages it
    assert!(!s.send(&yes));
    assert_eq!((s.book.card(&1).manager, s.book.card(&1).invited), (s.maker.clone(), Some(s.ann.clone())));
    assert_eq!(s.book.try_accept(&1, &1).unwrap_err().unwrap(), BookError::MixMoved.into());
    assert!(s.send(&s.sign(&s.ann, "accept", (1u32, 2u32), 2))); // she can still say yes to what is there now
}

/// Partly fixed. A signature that was never sent stays good for months in a contract wallet. It must not bring back a mix from an
/// earlier term. An old `resign`, or an old `accept` for a mix that never moved, still works after a new invitation, so a page
/// has to sign with a short expiry.
#[test]
fn old_signatures_do_not_bring_back_an_old_mix() {
    let s = scene();
    s.book.assign(&1, &s.ann);
    s.book.accept(&1, &1);
    let old_change = s.sign(&s.ann, "change", (1u32, 2u32, s.mix(5)), 1);
    let old_resign = s.sign(&s.ann, "resign", (1u32,), 2);
    let old_accept = s.sign(&s.ann, "accept", (1u32, 1u32), 3);
    s.book.assign(&1, &s.maker);
    assert!(!s.send(&old_change) && !s.send(&old_resign) && !s.send(&old_accept)); // while she is out, nothing works

    s.e.ledger().with_mut(|l| l.sequence_number += 90 * DAY);
    s.book.change(&1, &2, &s.mix(9));
    s.book.assign(&1, &s.ann); // three months later she is asked again, and has not answered
    assert!(!s.send(&old_accept));
    s.book.accept(&1, &2);
    assert!(!s.send(&old_change));
    assert_eq!((s.book.card(&1).mix, s.book.card(&1).components), (2, s.mix(9)));
    assert!(s.send(&old_resign)); // the part that is left to the expiry
}

/// Fixed. Two mixes signed one after the other cannot land the other way round.
#[test]
fn changes_land_in_the_order_they_were_signed() {
    let s = scene();
    let first = s.sign(&s.maker, "change", (1u32, 2u32, s.mix(5)), 1);
    let second = s.sign(&s.maker, "change", (1u32, 3u32, s.mix(6)), 2);
    assert!(!s.send(&second)); // too early
    assert!(s.send(&first) && s.send(&second));
    assert_eq!((s.book.card(&1).mix, s.book.card(&1).components), (3, s.mix(6)));
}

/// While Ann manages, `assign(1, ann)` takes back Bob's invitation. If Ann resigns first, the same signature invites her. It gives
/// her nothing she does not accept.
#[test]
fn known_taking_an_invitation_back_can_become_an_invitation() {
    let s = scene();
    s.book.assign(&1, &s.ann);
    s.book.accept(&1, &1);
    s.book.assign(&1, &s.bob);
    let take_back = s.sign(&s.maker, "assign", (1u32, &s.ann), 1);
    s.book.resign(&1);
    assert!(s.send(&take_back));
    assert_eq!((s.book.card(&1).manager, s.book.card(&1).invited), (s.maker.clone(), Some(s.ann.clone())));
}

/// A wallet that is a contract runs code while its signature is checked, in the middle of the book or a basket. It cannot get
/// back in, so neither the card nor the count of holders can go stale.
#[test]
fn a_wallet_cannot_get_back_in_while_it_signs() {
    let s = scene();
    let e = &s.e;
    let ann = WalletClient::new(e, &s.ann);
    s.book.assign(&1, &s.ann);
    s.book.accept(&1, &1);
    ann.plan(&s.book.address, &Symbol::new(e, "resign"), &(1u32,).into_val(e));
    assert!(s.send(&s.sign(&s.ann, "change", (1u32, 2u32, s.mix(5)), 1)));
    assert!(ann.ran() && !ann.got_in());
    assert_eq!(s.book.card(&1).manager, s.ann);

    let basket = BasketClient::new(e, &s.book.basket_of(&1, &1));
    let bob = WalletClient::new(e, &s.bob);
    give(e, &s.t[0], &s.bob, 10 * ONE);
    basket.mint(&s.bob, &s.bob, &(2 * ONE));
    bob.plan(&basket.address, &Symbol::new(e, "transfer"), &(&s.bob, &s.maker, 2 * ONE).into_val(e));
    let entry = signed(e, &s.bob, &basket.address, "transfer", (&s.bob, &s.ann, ONE).into_val(e), 9);
    e.set_auths(&[entry]);
    basket.transfer(&s.bob, &s.ann, &ONE);
    e.mock_all_auths();
    assert!(bob.ran() && !bob.got_in());
    assert_eq!((basket.holders(), basket.balance(&s.bob), basket.balance(&s.ann)), (2, ONE, ONE));
}

// ---- holders ---------------------------------------------------------------------------------------------------------

/// Three thousand random moves between five addresses, one of them the basket itself, with zero amounts, transfers to oneself and
/// moves that fail.
#[test]
fn holders_is_always_the_number_of_balances_above_zero() {
    let s = scene();
    let (e, basket) = (&s.e, BasketClient::new(&s.e, &s.book.basket_of(&1, &1)));
    let mut who = std::vec![basket.address.clone()];
    who.extend((0..4).map(|_| Address::generate(e)));
    who.iter().for_each(|w| give(e, &s.t[0], w, 1_000_000));
    let mut seed = 7u64;
    let mut next = |n: u64| {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        (seed >> 33) % n
    };
    let (mut failed, mut most) = (0, 0);
    for step in 0..300 {
        let (a, b, c) = (&who[next(5) as usize], &who[next(5) as usize], &who[next(5) as usize]);
        let n = if next(3) == 0 { basket.balance(a) } else { next(4) as i128 };
        let ok = match next(7) {
            0 => basket.try_mint(b, a, &n).is_ok(),
            1 | 2 => basket.try_transfer(a, b, &n).is_ok(),
            3 => {
                basket.approve(a, c, &n, &(e.ledger().sequence() + 10));
                basket.try_transfer_from(c, a, b, &n).is_ok()
            }
            4 => basket.try_redeem(a, b, &n, &none(e)).is_ok(),
            5 => basket.try_burn(a, &n).is_ok(),
            _ => {
                basket.approve(a, c, &n, &(e.ledger().sequence() + 10));
                basket.try_burn_from(c, a, &n).is_ok()
            }
        };
        failed += !ok as u32;
        let real = who.iter().filter(|w| basket.balance(w) > 0).count() as u32;
        assert_eq!(basket.holders(), real, "step {step}");
        most = most.max(real);
    }
    println!("{failed} of 3000 failed, at most {most} holders");
    assert!(most >= 4 && failed > 10 && failed < 250);
}

// ---- names -----------------------------------------------------------------------------------------------------------

/// Fixed. Names that show nothing, break the line or turn the text around them.
#[test]
fn names_that_hide_something_are_refused() {
    let s = scene();
    for name in [
        "\u{202e}thgiL tsriF",
        "Good\u{2067}",
        " ",
        "\u{200b}",
        "\u{3164}",
        "Safe\u{2028}Verified",
        "Safe\u{2029}Verified",
        "\u{feff}A",
    ] {
        assert!(s.book.try_publish(&s.bob, &text(&s.e, name), &0, &s.mix(1)).is_err(), "{name:?}");
        assert!(s.book.try_sign_as(&s.bob, &text(&s.e, name)).is_err(), "{name:?}");
    }
}

/// A contract cannot tell who is meant. A page has to show names as plain text, cut off what sticks out, and show the address.
#[test]
fn known_names_can_imitate_somebody_else() {
    let s = scene();
    for name in [
        "Cairn",
        "Cairn\u{200d}",
        "C\u{430}irn",
        "Cairn No. 1",
        "<img src=x onerror=alert(1)>",
        "a\u{337}\u{337}\u{337}\u{337}\u{337}\u{337}",
    ] {
        assert!(s.book.try_publish(&s.bob, &text(&s.e, name), &0, &s.mix(1)).is_ok(), "{name:?}");
        assert!(s.book.try_sign_as(&s.bob, &text(&s.e, name)).is_ok(), "{name:?}");
    }
}

// ---- numbers ---------------------------------------------------------------------------------------------------------

/// Publishes only if the next number is the one it wants. Also makes many mixes in one transaction.
#[contract]
struct Sniper;

#[contractimpl]
impl Sniper {
    pub fn snipe(e: &Env, book: Address, want: u32, name: String, components: Vec<Component>) {
        let book = BookClient::new(e, &book);
        assert_eq!(book.count() + 1, want);
        book.publish(&e.current_contract_address(), &name, &0, &components);
    }
    pub fn flood(e: &Env, book: Address, number: u32, components: Vec<Component>, times: u32) {
        let book = BookClient::new(e, &book);
        let mix = book.card(&number).mix;
        (1..=times).for_each(|i| {
            book.change(&number, &(mix + i), &components);
        });
    }
}

#[test]
fn known_a_contract_can_wait_for_the_number_it_wants() {
    let s = scene();
    let sniper = SniperClient::new(&s.e, &s.e.register(Sniper, ()));
    let try_it = || sniper.try_snipe(&s.book.address, &4, &text(&s.e, "Lucky"), &s.mix(1)).is_ok();
    assert!(!try_it());
    s.book.publish(&s.bob, &text(&s.e, "Two"), &0, &s.mix(1));
    s.book.publish(&s.bob, &text(&s.e, "Three"), &0, &s.mix(1));
    assert!(try_it());
    assert_eq!((s.book.count(), s.book.card(&4).maker), (4, sniper.address.clone()));
}

// ---- limits ----------------------------------------------------------------------------------------------------------

/// Whether the last call fits into what mainnet allows a transaction to compute and hold.
fn fits(e: &Env, what: &str) -> bool {
    let r = e.cost_estimate().resources();
    let entries = r.memory_read_entries + r.disk_read_entries + r.write_entries;
    println!(
        "{what}: {:.1}M cpu, {:.1} MB, {entries} entries, {} written, {} bytes written, {} event bytes",
        r.instructions as f64 / 1e6,
        r.mem_bytes as f64 / 1e6,
        r.write_entries,
        r.write_bytes,
        r.contract_events_size_bytes
    );
    r.instructions < 400_000_000
        && r.mem_bytes < 41_943_040
        && entries <= 400
        && r.write_entries <= 200
        && r.write_bytes <= 132_096
        && r.contract_events_size_bytes < 16_384
}

/// Fixed. A manager who was hired for one card could make so many changes that its history fitted into no transaction, for ever.
/// Now it is read in parts.
#[test]
fn a_manager_cannot_make_the_history_of_a_card_unreadable() {
    let e = env();
    let (t, book, maker) = (assets(&e, 8), new_book(&e), Address::generate(&e));
    let eight = recipe_of(&e, &t.iter().map(|a| (a, i128::MAX)).collect::<std::vec::Vec<_>>());
    book.publish(&maker, &text(&e, "Mine"), &0, &eight);
    let vandal = SniperClient::new(&e, &e.register(Sniper, ()));
    book.assign(&1, &vandal.address);
    book.accept(&1, &1);
    for _ in 0..11 {
        vandal.flood(&book.address, &1, &eight, &20);
    }
    let last = book.card(&1).mix;
    assert!(fits(&e, "card()") && last == 221);
    for first in [1, 76, 151] {
        assert_eq!(book.mixes(&1, &first, &75).len(), 75.min(last - first + 1));
        assert!(fits(&e, "75 mixes"));
    }
}

/// As large as a card can really get: every name full, an open invitation, shares, holders and skipped claims in the basket.
#[test]
fn publish_change_and_the_largest_page_fit() {
    let e = env();
    let (mut t, book, user) = (assets(&e, 8), new_book(&e), Address::generate(&e));
    t.sort();
    t.iter().for_each(|a| give(&e, a, &user, i64::MAX as i128 / 2));
    let recipe = recipe_of(&e, &t.iter().map(|a| (a, ONE)).collect::<std::vec::Vec<_>>());
    let (long, name) = (text(&e, &"\u{337}".repeat(24)), text(&e, &"\u{337}".repeat(16)));
    for i in 0..75 {
        let (maker, manager) = (Address::generate(&e), Address::generate(&e));
        let number = book.publish(&maker, &long, &u32::MAX, &recipe);
        assert!(i > 0 || fits(&e, "publish 8"));
        book.assign(&number, &manager);
        book.accept(&number, &1);
        book.assign(&number, &Address::generate(&e));
        book.change(&number, &2, &recipe);
        assert!(i > 0 || fits(&e, "change 8"));
        [maker, manager].iter().for_each(|who| book.sign_as(who, &name));
        let basket = BasketClient::new(&e, &book.basket_of(&number, &2));
        basket.mint(&user, &user, &(2 * ONE));
        basket.burn(&user, &ONE);
    }
    for limit in [1, 40, 75] {
        let page = book.page(&u32::MAX, &limit);
        assert!(page.len() == limit && page.iter().all(|r| r.holders == 1 && r.supply == ONE));
        assert!(fits(&e, &format!("page of {limit}")));
    }
}

/// `buy` names an address, and an address that nobody made yet can be known in advance. It is still refused until it exists.
#[test]
fn a_future_address_is_not_a_basket_yet() {
    let s = scene();
    let e = &s.e;
    // Where the second mix of card 1 will be, computed without asking the book.
    let mut salt = [0; 32];
    (salt[3], salt[7]) = (1, 2);
    let salt = soroban_sdk::BytesN::from_array(e, &salt);
    let future = e.deployer().with_address(s.book.address.clone(), salt).deployed_address();
    assert!(!s.book.is_basket(&future));
    assert_eq!(s.book.change(&1, &2, &s.mix(5)), future);
    assert!(s.book.is_basket(&future));
    // A recipe may name its own future address. Nobody can ever fill it, and the pages still work.
    let mut salt = [0; 32];
    (salt[3], salt[7]) = (2, 1);
    let salt = soroban_sdk::BytesN::from_array(e, &salt);
    let itself = e.deployer().with_address(s.book.address.clone(), salt).deployed_address();
    s.book.publish(&s.bob, &text(e, "Snake"), &0, &vec![e, Component { token: itself.clone(), units: ONE }]);
    assert_eq!(s.book.basket_of(&2, &1), itself);
    assert!(BasketClient::new(e, &itself).try_mint(&s.bob, &s.bob, &ONE).is_err());
    assert_eq!((s.book.page(&9, &9).len(), s.book.mixes(&2, &1, &75).len(), s.book.is_basket(&itself)), (2, 1, true));
}
