use basket::BasketClient;
use book::{BookClient, BookError, Row};
use cairn_tests::*;
use recipe::{Component, RecipeError};
use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::{Address as _, Ledger as _, MockAuth, MockAuthInvoke},
    vec, Address, Env, Error, IntoVal, String, Symbol, Val, Vec,
};

fn text(e: &Env, s: &str) -> String {
    String::from_str(e, s)
}

fn error<T: core::fmt::Debug, X: core::fmt::Debug>(r: Result<T, Result<Error, X>>) -> Error {
    r.unwrap_err().unwrap()
}

/// One card with one asset, and everybody who might want something from it.
struct Scene<'a> {
    e: Env,
    book: BookClient<'a>,
    t: std::vec::Vec<Address>,
    maker: Address,
    ann: Address,
    bob: Address,
    stranger: Address,
}

fn scene<'a>() -> Scene<'a> {
    let e = env();
    let (t, book) = (assets(&e, 3), new_book(&e));
    let [maker, ann, bob, stranger] = [(); 4].map(|_| Address::generate(&e));
    book.publish(&maker, &text(&e, "First Light"), &7, &recipe_of(&e, &[(&t[0], ONE), (&t[1], ONE)]));
    Scene { e, book, t, maker, ann, bob, stranger }
}

impl Scene<'_> {
    fn mix(&self, units: i128) -> Vec<Component> {
        recipe_of(&self.e, &[(&self.t[1], units)])
    }
    fn hand_over(&self, to: &Address) {
        self.book.assign(&1, to);
        self.book.accept(&1, &self.row().mix);
    }
    fn row(&self) -> Row {
        self.book.card(&1)
    }
}

// ---- publishing ------------------------------------------------------------------------------------------------------

#[test]
fn a_card_shows_what_was_published() {
    let s = scene();
    let basket = BasketClient::new(&s.e, &s.book.basket_of(&1, &1));
    let row = Row {
        number: 1,
        name: text(&s.e, "First Light"),
        look: 7,
        maker: s.maker.clone(),
        maker_name: text(&s.e, ""),
        manager: s.maker.clone(),
        manager_name: text(&s.e, ""),
        invited: None,
        mix: 1,
        basket: basket.address.clone(),
        made: s.e.ledger().timestamp(),
        supply: 0,
        holders: 0,
        components: recipe_of(&s.e, &[(&s.t[0], ONE), (&s.t[1], ONE)]),
    };
    assert_eq!(s.row(), row);
    assert_eq!(basket.name(), text(&s.e, "Cairn No. 1"));

    s.book.sign_as(&s.maker, &text(&s.e, "Cairn"));
    s.t.iter().for_each(|t| give(&s.e, t, &s.ann, 9 * ONE));
    basket.mint(&s.ann, &s.ann, &(2 * ONE));
    let name = text(&s.e, "Cairn");
    assert_eq!(s.row(), Row { maker_name: name.clone(), manager_name: name, supply: 2 * ONE, holders: 1, ..row });
}

#[test]
fn numbers_count_up_and_the_same_mix_can_be_published_twice() {
    let s = scene();
    let mut seen = std::vec![s.book.basket_of(&1, &1)];
    for n in 2..=12 {
        s.e.ledger().with_mut(|l| l.timestamp += 5);
        assert_eq!(s.book.publish(&s.ann, &text(&s.e, "Same"), &0, &s.mix(ONE)), n);
        let basket = s.book.basket_of(&n, &1);
        assert!(!seen.contains(&basket));
        let client = BasketClient::new(&s.e, &basket);
        assert_eq!(client.card(), basket::Card { number: n, mix: 1 });
        assert_eq!((client.made(), client.symbol()), (s.e.ledger().timestamp(), text(&s.e, &format!("CAIRN{n}"))));
        seen.push(basket);
    }
    assert_eq!(s.book.count(), 12);
}

#[test]
fn a_failed_publish_leaves_no_gap() {
    let s = scene();
    let (e, name) = (&s.e, text(&s.e, "Good"));
    assert!(s.book.try_publish(&s.ann, &text(e, ""), &0, &s.mix(ONE)).is_err());
    assert!(s.book.try_publish(&s.ann, &name, &0, &s.mix(0)).is_err());
    assert!(s.book.try_publish(&s.ann, &name, &0, &vec![e]).is_err());
    assert!(s.book.try_change(&1, &(s.row().mix + 1), &vec![e]).is_err());
    e.set_auths(&[]);
    assert!(s.book.try_publish(&s.ann, &name, &0, &s.mix(ONE)).is_err());
    assert_eq!((s.book.count(), s.row().mix), (1, 1));
    assert_eq!(error(s.book.try_card(&2)), BookError::NoSuchCard.into());
    e.mock_all_auths();
    assert_eq!(s.book.publish(&s.ann, &name, &0, &s.mix(ONE)), 2);
    s.book.change(&1, &(s.row().mix + 1), &s.mix(5));
    assert_eq!(s.row().mix, 2);
}

#[test]
fn bad_recipes_say_what_is_wrong() {
    let e = env();
    let (t, book, ann) = (assets(&e, 9), new_book(&e), Address::generate(&e));
    let c = |i: usize, units: i128| Component { token: t[i].clone(), units };
    let cases = [
        (vec![&e], RecipeError::WrongSize),
        (Vec::from_iter(&e, (0..9).map(|i| c(i, 1))), RecipeError::WrongSize),
        (vec![&e, c(1, 1), c(0, 1)], RecipeError::NotAscending),
        (vec![&e, c(0, 1), c(0, 2)], RecipeError::NotAscending),
        (vec![&e, c(0, 0)], RecipeError::UnitsNotPositive),
        (vec![&e, c(0, 1), c(1, -5)], RecipeError::UnitsNotPositive),
    ];
    for (recipe, wrong) in cases {
        assert_eq!(error(book.try_publish(&ann, &text(&e, "Odd"), &0, &recipe)), wrong.into());
    }
    assert_eq!(book.count(), 0);
}

#[test]
fn names_are_text_of_the_right_length() {
    let s = scene();
    let e = &s.e;
    let publish = |name: &String| s.book.try_publish(&s.ann, name, &0, &s.mix(ONE)).is_ok();
    let sign = |name: &String| s.book.try_sign_as(&s.ann, name).is_ok();
    let long = "x".repeat(49);
    for good in ["A", "Gold & Dollars", "नमस्ते", "क्\u{200d}ष", "👩\u{200d}🌾", "🪨🌊", &long[..32]]
    {
        assert!(publish(&text(e, good)) && sign(&text(e, good)), "{good}");
        assert_eq!(s.book.name_of(&s.ann), text(e, good));
    }
    assert!(publish(&text(e, &long[..48])) && !publish(&text(e, &long)));
    assert!(!sign(&text(e, &long[..33])));
    let before = s.book.name_of(&s.ann);
    for bad in ["", "two\nlines", "tab\t", "\0", "\u{7f}", "\u{85}", " ", "\u{3000}"] {
        assert!(!publish(&text(e, bad)) && !sign(&text(e, bad)), "{bad:?}");
    }
    let broken = String::from_bytes(e, &[b'a', 0xff, 0xfe]); // not text at all
    assert_eq!(error(s.book.try_publish(&s.ann, &broken, &0, &s.mix(ONE))), BookError::BadName.into());
    assert!(!sign(&broken));
    assert_eq!((s.book.name_of(&s.ann), s.book.name_of(&s.stranger)), (before, text(e, "")));
}

// ---- who may do what -------------------------------------------------------------------------------------------------

/// Tries one call five times, each time on a fresh scene and signed by somebody else. Returns who got through.
fn who_can(prepare: fn(&Scene), function: &str, args: fn(&Scene) -> Vec<Val>) -> std::vec::Vec<&'static str> {
    let names = ["maker", "ann", "bob", "stranger", "nobody"];
    let can = |i: usize| {
        let s = scene();
        prepare(&s);
        let (args, before) = (args(&s), s.row());
        let invoke =
            MockAuthInvoke { contract: &s.book.address, fn_name: function, args: args.clone(), sub_invokes: &[] };
        match [&s.maker, &s.ann, &s.bob, &s.stranger].get(i) {
            Some(who) => s.e.mock_auths(&[MockAuth { address: who, invoke: &invoke }]),
            None => s.e.set_auths(&[]),
        };
        let r = s.e.try_invoke_contract::<Val, Error>(&s.book.address, &Symbol::new(&s.e, function), args);
        assert!(r.is_ok() || s.row() == before); // who may not, changes nothing
        r.is_ok()
    };
    (0..5).filter(|i| can(*i)).map(|i| names[i]).collect()
}

fn untouched(_: &Scene) {}
fn ann_is_invited(s: &Scene) {
    s.book.assign(&1, &s.ann);
}
fn ann_manages(s: &Scene) {
    s.hand_over(&s.ann);
}
/// Bob managed the card once. Now Ann does.
fn ann_follows_bob(s: &Scene) {
    s.hand_over(&s.bob);
    s.hand_over(&s.ann);
}
/// Ann managed the card, and the maker took it back.
fn ann_was_removed(s: &Scene) {
    s.hand_over(&s.ann);
    s.book.assign(&1, &s.maker);
}
fn ann_resigned(s: &Scene) {
    s.hand_over(&s.ann);
    s.book.resign(&1);
}
/// Bob was invited, and then Ann instead of him.
fn ann_instead_of_bob(s: &Scene) {
    s.book.assign(&1, &s.bob);
    s.book.assign(&1, &s.ann);
}

#[test]
fn only_the_right_person_can_do_each_thing() {
    let number = |s: &Scene| -> Vec<Val> { vec![&s.e, 1u32.into_val(&s.e)] };
    let new_mix = |s: &Scene| -> Vec<Val> { (1u32, 2u32, s.mix(5)).into_val(&s.e) };
    let yes = |s: &Scene| -> Vec<Val> { (1u32, 1u32).into_val(&s.e) };
    let invite_bob = |s: &Scene| -> Vec<Val> { (1u32, &s.bob).into_val(&s.e) };
    // The state, then who can change the mix, who can accept, and who can resign.
    type Case = (fn(&Scene), &'static [&'static str], &'static [&'static str], &'static [&'static str]);
    let cases: [Case; 7] = [
        (untouched, &["maker"], &[], &["maker"]),
        (ann_is_invited, &["maker"], &["ann"], &["maker"]),
        (ann_manages, &["ann"], &[], &["ann"]),
        (ann_follows_bob, &["ann"], &[], &["ann"]),
        (ann_was_removed, &["maker"], &[], &["maker"]),
        (ann_resigned, &["maker"], &[], &["maker"]),
        (ann_instead_of_bob, &["maker"], &["ann"], &["maker"]),
    ];
    for (i, (state, change, accept, resign)) in cases.into_iter().enumerate() {
        assert_eq!(who_can(state, "change", new_mix), change, "change, case {i}");
        assert_eq!(who_can(state, "accept", yes), accept, "accept, case {i}");
        assert_eq!(who_can(state, "resign", number), resign, "resign, case {i}");
        assert_eq!(who_can(state, "assign", invite_bob), ["maker"], "assign, case {i}");
    }
    let publish = |s: &Scene| -> Vec<Val> { (&s.ann, text(&s.e, "Hers"), 0u32, s.mix(ONE)).into_val(&s.e) };
    let sign = |s: &Scene| -> Vec<Val> { (&s.ann, text(&s.e, "Ann")).into_val(&s.e) };
    assert_eq!(who_can(untouched, "publish", publish), ["ann"]);
    assert_eq!(who_can(untouched, "sign_as", sign), ["ann"]);
}

#[test]
fn an_invitation_changes_nothing_until_it_is_accepted() {
    let s = scene();
    let roles = || (s.row().manager, s.row().invited);
    let (maker, ann, bob) = (s.maker.clone(), s.ann.clone(), s.bob.clone());
    assert_eq!(error(s.book.try_accept(&1, &1)), BookError::NobodyInvited.into());
    s.book.assign(&1, &ann);
    assert_eq!(roles(), (maker.clone(), Some(ann.clone())));
    s.book.assign(&1, &bob); // replaces it
    assert_eq!(roles(), (maker.clone(), Some(bob.clone())));
    s.book.accept(&1, &s.row().mix);
    assert_eq!(roles(), (bob.clone(), None));
    s.book.assign(&1, &ann);
    assert_eq!(roles(), (bob.clone(), Some(ann.clone())));
    s.book.assign(&1, &bob); // he already is, so this only takes the invitation back
    assert_eq!(roles(), (bob.clone(), None));
    s.book.assign(&1, &ann);
    s.book.assign(&1, &maker); // at once, and nobody is invited any more
    assert_eq!(roles(), (maker.clone(), None));
    assert_eq!(error(s.book.try_accept(&1, &1)), BookError::NobodyInvited.into());
    s.hand_over(&ann);
    s.book.resign(&1);
    assert_eq!(roles(), (maker, None));
}

#[test]
fn maker_name_number_and_look_never_change() {
    let s = scene();
    let fixed = || (s.row().number, s.row().maker, s.row().name, s.row().look);
    let before = fixed();
    s.hand_over(&s.ann);
    s.book.change(&1, &(s.row().mix + 1), &s.mix(3));
    s.book.publish(&s.bob, &text(&s.e, "Another"), &0, &s.mix(3));
    s.book.sign_as(&s.maker, &text(&s.e, "New name"));
    s.book.resign(&1);
    s.book.assign(&1, &s.bob);
    s.book.accept(&1, &s.row().mix);
    assert_eq!(fixed(), before);
    assert_eq!(before, (1, s.maker.clone(), text(&s.e, "First Light"), 7));
}

// ---- changing the mix ------------------------------------------------------------------------------------------------

#[test]
fn a_new_mix_moves_nobodys_money() {
    let s = scene();
    let (e, old) = (&s.e, BasketClient::new(&s.e, &s.book.basket_of(&1, &1)));
    s.t.iter().for_each(|t| give(e, t, &s.bob, 10 * ONE));
    old.mint(&s.bob, &s.bob, &(4 * ONE));
    let was = (old.components(), old.backing(), old.total_supply(), old.balance(&s.bob), old.symbol());

    s.hand_over(&s.ann);
    e.ledger().with_mut(|l| l.timestamp += 100);
    let new = BasketClient::new(e, &s.book.change(&1, &(s.row().mix + 1), &s.mix(7)));
    assert_eq!((old.components(), old.backing(), old.total_supply(), old.balance(&s.bob), old.symbol()), was);
    assert_eq!((new.total_supply(), new.holders(), new.balance(&s.bob)), (0, 0, 0));
    assert_eq!((new.symbol(), new.name()), (text(e, "CAIRN1.2"), old.name()));
    assert_eq!((s.row().mix, s.row().basket, s.row().components), (2, new.address.clone(), s.mix(7)));
    assert!(s.book.is_basket(&old.address) && s.book.is_basket(&new.address));

    // The manager's signature is worth nothing at a basket. The old one can still be made, and still gives everything back.
    old.mint(&s.bob, &s.bob, &ONE);
    let args: Vec<Val> = (&s.bob, &s.ann, ONE, none(e)).into_val(e);
    let invoke = MockAuthInvoke { contract: &old.address, fn_name: "redeem", args, sub_invokes: &[] };
    e.mock_auths(&[MockAuth { address: &s.ann, invoke: &invoke }]);
    assert!(old.try_redeem(&s.bob, &s.ann, &ONE, &none(e)).is_err());
    e.mock_all_auths();
    assert_eq!(old.redeem(&s.bob, &s.bob, &(5 * ONE), &none(e)), vec![e, 5 * ONE, 5 * ONE]);
    s.t.iter().for_each(|t| assert_eq!(held(e, t, &s.bob), 10 * ONE));
}

#[test]
fn the_history_keeps_every_mix() {
    let s = scene();
    let start = s.e.ledger().timestamp();
    for i in 1..5u64 {
        s.e.ledger().with_mut(|l| l.timestamp = start + i * 1_000);
        s.book.change(&1, &(s.row().mix + 1), &s.mix(i as i128));
    }
    let mixes = s.book.mixes(&1, &1, &75);
    assert_eq!(mixes.len(), 5);
    for (i, m) in mixes.iter().enumerate() {
        assert_eq!((m.basket, m.since), (s.book.basket_of(&1, &(i as u32 + 1)), start + i as u64 * 1_000));
        assert!(i == 0 || m.components == s.mix(i as i128));
    }
    let some = |first: u32, limit: u32| {
        s.book.mixes(&1, &first, &limit).iter().map(|m| m.basket).collect::<std::vec::Vec<_>>()
    };
    let all: std::vec::Vec<_> = mixes.iter().map(|m| m.basket).collect();
    assert_eq!((some(0, 9), some(2, 2), some(5, 9)), (all.clone(), all[1..3].to_vec(), all[4..].to_vec()));
    assert!(some(6, 9).is_empty() && some(1, 0).is_empty());
    for wrong in [0, 6] {
        assert_eq!(error(s.book.try_basket_of(&1, &wrong)), BookError::NoSuchMix.into());
    }
    assert_eq!(error(s.book.try_basket_of(&2, &1)), BookError::NoSuchCard.into());
}

// ---- reading ---------------------------------------------------------------------------------------------------------

#[test]
fn pages_run_from_the_newest_down() {
    let s = scene();
    for n in 2..=7 {
        assert_eq!(s.book.publish(&s.ann, &text(&s.e, "More"), &0, &s.mix(ONE)), n);
    }
    let page =
        |last: u32, limit: u32| s.book.page(&last, &limit).iter().map(|r| r.number).collect::<std::vec::Vec<_>>();
    assert_eq!(page(u32::MAX, 3), [7, 6, 5]);
    assert_eq!(page(4, 3), [4, 3, 2]);
    assert_eq!(page(1, 3), [1]);
    assert_eq!(page(7, 100), [7, 6, 5, 4, 3, 2, 1]);
    assert!(page(0, 3).is_empty() && page(7, 0).is_empty());
    assert_eq!(s.book.page(&1, &1).get(0).unwrap(), s.row());
}

/// Nobody pays for a card's entries after the first 120 days. Reading them still works.
#[test]
fn an_old_card_is_still_found() {
    let s = scene();
    s.book.sign_as(&s.maker, &text(&s.e, "Cairn"));
    let before = s.row();
    s.e.ledger().with_mut(|l| l.sequence_number += 400 * DAY);
    assert_eq!((s.row(), s.book.page(&9, &9).len(), s.book.mixes(&1, &1, &75).len()), (before, 1, 1));
    s.book.change(&1, &(s.row().mix + 1), &s.mix(2));
    assert_eq!(s.row().mix, 2);
}

// ---- is_basket -------------------------------------------------------------------------------------------------------

#[contracttype]
enum Said {
    Card,
}

/// Says it is whichever card it was told to be.
#[contract]
struct Impostor;

#[contractimpl]
impl Impostor {
    pub fn __constructor(e: &Env, card: basket::Card) {
        e.storage().instance().set(&Said::Card, &card);
    }
    pub fn card(e: &Env) -> basket::Card {
        e.storage().instance().get(&Said::Card).unwrap()
    }
}

#[test]
fn only_baskets_of_the_book_are_baskets() {
    let s = scene();
    let (e, card) = (&s.e, basket::Card { number: 1, mix: 1 });
    let real = s.book.basket_of(&1, &1);
    assert!(s.book.is_basket(&real));
    let copy = e.register(wasm::BASKET, (s.mix(ONE), card.clone())); // the very same code, made elsewhere
    assert_eq!(BasketClient::new(e, &copy).name(), BasketClient::new(e, &real).name()); // it looks the same
    let other_book = new_book(e);
    other_book.publish(&s.maker, &text(e, "Elsewhere"), &0, &s.mix(ONE));
    let wrong = [
        copy,
        e.register(Impostor, (card,)),
        other_book.basket_of(&1, &1),
        new_basket(e, &s.mix(ONE)).address,
        s.t[0].clone(),
        s.book.address.clone(),
        Address::generate(e),
    ];
    wrong.iter().for_each(|a| assert!(!s.book.is_basket(a), "{a:?}"));
}
