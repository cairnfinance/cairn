use basket::{Backing, BasketClient, BasketError, Claim};
use cairn_tests::*;
use recipe::{Component, RecipeError};
use soroban_sdk::{
    testutils::{
        storage::Instance as _, storage::Persistent as _, Address as _, Ledger as _, MockAuth, MockAuthInvoke,
    },
    vec, Address, Env, Error, IntoVal, String, Vec,
};

/// Three assets, a basket of them, and two people who have plenty of each.
struct World<'a> {
    e: Env,
    t: std::vec::Vec<Address>,
    basket: BasketClient<'a>,
    ann: Address,
    bob: Address,
}

const RICH: i128 = 1_000_000 * ONE;

fn world<'a>(units: [i128; 3]) -> World<'a> {
    let e = env();
    let t = assets(&e, 3);
    let basket = new_basket(&e, &recipe_of(&e, &[(&t[0], units[0]), (&t[1], units[1]), (&t[2], units[2])]));
    let (ann, bob) = (Address::generate(&e), Address::generate(&e));
    for token in &t {
        give(&e, token, &ann, RICH);
        give(&e, token, &bob, RICH);
    }
    World { e, t, basket, ann, bob }
}

fn error<T: core::fmt::Debug, X: core::fmt::Debug>(r: Result<T, Result<Error, X>>) -> Error {
    r.unwrap_err().unwrap()
}

#[test]
fn mint_and_redeem_move_the_exact_amounts() {
    let w = world([2 * ONE, 5, 30 * ONE]);
    w.basket.mint(&w.ann, &w.bob, &(3 * ONE));
    assert_eq!(w.basket.balance(&w.bob), 3 * ONE);
    assert_eq!(w.basket.total_supply(), 3 * ONE);
    for (token, amount) in w.t.iter().zip([6 * ONE, 15, 90 * ONE]) {
        assert_eq!(held(&w.e, token, &w.basket.address), amount);
        assert_eq!(held(&w.e, token, &w.ann), RICH - amount);
    }
    assert_eq!(w.basket.quote(&(3 * ONE)), vec![&w.e, 6 * ONE, 15, 90 * ONE]);
    let paid = w.basket.redeem(&w.bob, &w.ann, &(3 * ONE), &none(&w.e));
    assert_eq!(paid, vec![&w.e, 6 * ONE, 15, 90 * ONE]);
    assert_eq!(w.basket.total_supply(), 0);
    for token in &w.t {
        assert_eq!(held(&w.e, token, &w.basket.address), 0);
        assert_eq!(held(&w.e, token, &w.ann), RICH);
    }
}

#[test]
fn rounding_never_favours_the_caller() {
    let w = world([3, 1, ONE + 1]);
    // One raw share is worth a fraction of a unit: it costs a whole one and pays none.
    assert_eq!(w.basket.quote(&1), vec![&w.e, 1, 1, 2]);
    w.basket.mint(&w.ann, &w.ann, &1);
    assert_eq!(w.basket.redeem(&w.ann, &w.ann, &1, &none(&w.e)), vec![&w.e, 0, 0, 1]);
    // Splitting a deposit or a withdrawal never beats doing it at once.
    let before: std::vec::Vec<i128> = w.t.iter().map(|t| held(&w.e, t, &w.ann)).collect();
    for shares in [1, 7, ONE / 3, ONE - 1] {
        w.basket.mint(&w.ann, &w.ann, &shares);
    }
    w.basket.redeem(&w.ann, &w.ann, &w.basket.balance(&w.ann), &none(&w.e));
    for (token, b) in w.t.iter().zip(before) {
        assert!(held(&w.e, token, &w.ann) <= b);
    }
}

#[test]
fn donations_and_first_deposit_tricks_do_nothing() {
    let w = world([2 * ONE, 5 * ONE, 7]);
    w.basket.mint(&w.ann, &w.ann, &1);
    for token in &w.t {
        give(&w.e, token, &w.basket.address, 1_000_000 * ONE);
    }
    assert_eq!(w.basket.quote(&ONE), vec![&w.e, 2 * ONE, 5 * ONE, 7]);
    w.basket.mint(&w.bob, &w.bob, &ONE);
    assert_eq!(w.basket.balance(&w.bob), ONE);
    assert_eq!(w.basket.redeem(&w.ann, &w.ann, &1, &none(&w.e)), vec![&w.e, 2, 5, 0]);
    assert_eq!(w.basket.redeem(&w.bob, &w.bob, &ONE, &none(&w.e)), vec![&w.e, 2 * ONE, 5 * ONE, 7]);
}

#[test]
fn a_clawback_is_shared_whoever_leaves_first() {
    let w = world([2 * ONE, ONE, ONE]);
    w.basket.mint(&w.ann, &w.ann, &(30 * ONE));
    w.basket.mint(&w.bob, &w.bob, &(10 * ONE));
    claw(&w.e, &w.t[0], &w.basket.address, 20 * ONE); // a quarter of 80
    assert_eq!(
        w.basket.backing().get(0).unwrap(),
        Backing { token: w.t[0].clone(), required: 80 * ONE, held: Some(60 * ONE) }
    );
    // Nobody is paid less by surprise. The way out is to skip it, and then to accept a loss on purpose or to wait.
    let short = vec![&w.e, w.t[0].clone()];
    for (who, shares) in [(&w.ann, 30 * ONE), (&w.bob, 10 * ONE)] {
        assert_eq!(error(w.basket.try_redeem(who, who, &shares, &none(&w.e))), BasketError::Short.into());
        assert_eq!(w.basket.redeem(who, who, &shares, &short), vec![&w.e, 0, shares, shares]);
        let (half, left) = (shares / 2, shares * 3 / 4); // half of the claim at three quarters of 2 per share
        assert_eq!(error(w.basket.try_collect(who, &w.t[0], &half, &(left + 1))), BasketError::Short.into());
        assert_eq!(w.basket.claims(who).get(0).unwrap().shares, shares);
        assert_eq!(w.basket.collect(who, &w.t[0], &half, &left), left);
        assert_eq!(w.basket.collect(who, &w.t[0], &half, &left), left);
    }
    assert_eq!(held(&w.e, &w.t[0], &w.basket.address), 0);
}

#[test]
fn skipping_before_or_after_a_clawback_changes_nothing() {
    let w = world([2 * ONE, ONE, ONE]);
    w.basket.mint(&w.ann, &w.ann, &(30 * ONE));
    w.basket.mint(&w.bob, &w.bob, &(10 * ONE));
    w.basket.redeem(&w.ann, &w.ann, &(30 * ONE), &vec![&w.e, w.t[0].clone()]);
    claw(&w.e, &w.t[0], &w.basket.address, 20 * ONE);
    w.basket.redeem(&w.bob, &w.bob, &(10 * ONE), &vec![&w.e, w.t[0].clone()]);
    assert_eq!(collect_all(&w.basket, &w.bob, &w.t[0]), Ok(15 * ONE));
    assert_eq!(collect_all(&w.basket, &w.ann, &w.t[0]), Ok(45 * ONE));
}

#[test]
fn no_new_shares_while_the_basket_is_short() {
    let w = world([2 * ONE, ONE, ONE]);
    w.basket.mint(&w.ann, &w.ann, &ONE);
    claw(&w.e, &w.t[1], &w.basket.address, 1);
    assert_eq!(error(w.basket.try_mint(&w.bob, &w.bob, &ONE)), BasketError::Underbacked.into());
    give(&w.e, &w.t[1], &w.basket.address, 1); // anyone can make it whole
    w.basket.mint(&w.bob, &w.bob, &ONE);
}

#[test]
fn a_frozen_asset_is_skipped_and_collected_later() {
    let w = world([2 * ONE, 3 * ONE, 4 * ONE]);
    w.basket.mint(&w.ann, &w.ann, &(5 * ONE));
    w.basket.mint(&w.bob, &w.bob, &(5 * ONE));
    freeze(&w.e, &w.t[1], &w.basket.address, true);
    assert!(w.basket.try_redeem(&w.ann, &w.ann, &(5 * ONE), &none(&w.e)).is_err());

    let skip = vec![&w.e, w.t[1].clone()];
    assert_eq!(w.basket.redeem(&w.ann, &w.ann, &(5 * ONE), &skip), vec![&w.e, 10 * ONE, 0, 20 * ONE]);
    let claim = Claim { token: w.t[1].clone(), shares: 5 * ONE, amount: 15 * ONE };
    assert_eq!(w.basket.claims(&w.ann), vec![&w.e, claim]);
    assert_eq!(w.basket.backing().get(1).unwrap().required, 30 * ONE);
    assert!(w.basket.try_collect(&w.ann, &w.t[1], &(5 * ONE), &0).is_err());
    assert_eq!(w.basket.claims(&w.ann).len(), 1); // a failed attempt loses nothing

    freeze(&w.e, &w.t[1], &w.basket.address, false);
    for wrong in [0, -1, 5 * ONE + 1] {
        assert_eq!(error(w.basket.try_collect(&w.ann, &w.t[1], &wrong, &0)), BasketError::NothingToCollect.into());
    }
    assert_eq!(w.basket.collect(&w.ann, &w.t[1], &(2 * ONE), &(6 * ONE)), 6 * ONE); // in parts, if the holder likes
    assert_eq!(w.basket.claims(&w.ann).get(0).unwrap().shares, 3 * ONE);
    assert_eq!(w.basket.collect(&w.ann, &w.t[1], &(3 * ONE), &(9 * ONE)), 9 * ONE);
    assert_eq!(held(&w.e, &w.t[1], &w.ann), RICH);
    assert_eq!(w.basket.claims(&w.ann), Vec::new(&w.e));
    assert_eq!(error(w.basket.try_collect(&w.ann, &w.t[1], &1, &0)), BasketError::NothingToCollect.into());
    assert_eq!(w.basket.redeem(&w.bob, &w.bob, &(5 * ONE), &none(&w.e)), vec![&w.e, 10 * ONE, 15 * ONE, 20 * ONE]);
}

#[test]
fn skip_must_name_tokens_of_the_basket() {
    let w = world([ONE, ONE, ONE]);
    w.basket.mint(&w.ann, &w.ann, &(2 * ONE));
    let other = Address::generate(&w.e);
    let r = w.basket.try_redeem(&w.ann, &w.ann, &ONE, &vec![&w.e, other.clone()]);
    assert_eq!(error(r), BasketError::UnknownToken.into());
    assert_eq!(error(w.basket.try_collect(&w.ann, &other, &1, &0)), BasketError::UnknownToken.into());
    // Naming one twice counts once.
    w.basket.redeem(&w.ann, &w.ann, &ONE, &vec![&w.e, w.t[0].clone(), w.t[0].clone()]);
    assert_eq!(w.basket.claims(&w.ann).get(0).unwrap().shares, ONE);
}

#[test]
fn a_holder_without_a_trustline_can_still_leave() {
    let w = world([ONE, ONE, ONE]);
    let account = Address::from_str(&w.e, "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ");
    w.basket.mint(&w.ann, &account, &ONE); // shares need no trustline
    assert!(w.basket.try_redeem(&account, &account, &ONE, &none(&w.e)).is_err());
    let all = vec![&w.e, w.t[0].clone(), w.t[1].clone(), w.t[2].clone()];
    w.basket.redeem(&account, &account, &ONE, &all);
    assert_eq!(w.basket.claims(&account).len(), 3);
    assert!(w.basket.try_collect(&account, &w.t[0], &ONE, &0).is_err()); // still no trustline, claim intact
    assert_eq!(w.basket.claims(&account).len(), 3);
}

#[test]
fn only_the_owner_can_move_anything() {
    let w = world([ONE, ONE, ONE]);
    w.basket.mint(&w.ann, &w.ann, &(3 * ONE));
    w.basket.redeem(&w.ann, &w.ann, &ONE, &vec![&w.e, w.t[0].clone()]);
    w.e.set_auths(&[]);
    assert!(w.basket.try_mint(&w.ann, &w.bob, &ONE).is_err());
    assert!(w.basket.try_redeem(&w.ann, &w.bob, &ONE, &none(&w.e)).is_err());
    assert!(w.basket.try_collect(&w.ann, &w.t[0], &ONE, &0).is_err());
    assert!(w.basket.try_burn(&w.ann, &ONE).is_err());
    assert!(w.basket.try_burn_from(&w.bob, &w.ann, &ONE).is_err());

    // Bob signing for Ann's shares is no better than nobody signing.
    let args = (&w.ann, &w.bob, ONE, none(&w.e)).into_val(&w.e);
    let invoke = MockAuthInvoke { contract: &w.basket.address, fn_name: "redeem", args, sub_invokes: &[] };
    w.e.mock_auths(&[MockAuth { address: &w.bob, invoke: &invoke }]);
    assert!(w.basket.try_redeem(&w.ann, &w.bob, &ONE, &none(&w.e)).is_err());
    w.e.mock_auths(&[MockAuth { address: &w.ann, invoke: &invoke }]);
    w.basket.redeem(&w.ann, &w.bob, &ONE, &none(&w.e));
}

#[test]
fn mint_asks_for_a_signature_even_if_the_tokens_do_not() {
    let e = env();
    let (bad, ann) = (e.register(Hostile, ()), Address::generate(&e));
    HostileClient::new(&e, &bad).give(&ann, &ONE);
    let basket = new_basket(&e, &recipe_of(&e, &[(&bad, 1)]));
    e.set_auths(&[]);
    assert!(basket.try_mint(&ann, &ann, &ONE).is_err());
}

#[test]
fn burning_never_strands_the_assets() {
    let w = world([ONE, 2 * ONE, 3]);
    w.basket.mint(&w.ann, &w.ann, &(3 * ONE));
    w.basket.burn(&w.ann, &ONE);
    w.basket.approve(&w.ann, &w.bob, &ONE, &2_000);
    w.basket.burn_from(&w.bob, &w.ann, &ONE);
    assert_eq!(w.basket.total_supply(), ONE);
    assert_eq!(w.basket.claims(&w.bob), Vec::new(&w.e));
    assert_eq!(w.basket.collect(&w.ann, &w.t[1], &(2 * ONE), &(4 * ONE)), 4 * ONE);
    assert!(w.basket.try_burn_from(&w.bob, &w.ann, &1).is_err());
}

#[test]
fn bad_recipes_are_refused() {
    let e = env();
    let t = assets(&e, 9);
    let c = |i: usize, units: i128| Component { token: t[i].clone(), units };
    let build = |list: Vec<Component>| {
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| new_basket(&e, &list))).map(|_| ()).is_ok()
    };
    assert!(build(vec![&e, c(0, 1)]));
    assert!(build(Vec::from_iter(&e, (0..8).map(|i| c(i, 1)))));
    assert!(!build(vec![&e]));
    assert!(!build(Vec::from_iter(&e, (0..9).map(|i| c(i, 1)))));
    assert!(!build(vec![&e, c(1, 1), c(0, 1)]));
    assert!(!build(vec![&e, c(0, 1), c(0, 1)]));
    assert!(!build(vec![&e, c(0, 1), c(1, 0)]));
    assert!(!build(vec![&e, c(0, -1)]));
    let _ = RecipeError::WrongSize; // the exact codes are checked through the book
}

#[test]
fn zero_negative_and_huge_amounts_are_refused() {
    let w = world([i128::MAX, 1, 1]);
    for shares in [0, -1, i128::MIN] {
        assert_eq!(error(w.basket.try_mint(&w.ann, &w.ann, &shares)), BasketError::SharesNotPositive.into());
        let r = w.basket.try_redeem(&w.ann, &w.ann, &shares, &none(&w.e));
        assert_eq!(error(r), BasketError::SharesNotPositive.into());
        assert!(w.basket.try_quote(&shares).is_err());
        assert_eq!(error(w.basket.try_burn(&w.ann, &shares)), BasketError::SharesNotPositive.into());
        let r = w.basket.try_burn_from(&w.bob, &w.ann, &shares);
        assert_eq!(error(r), BasketError::SharesNotPositive.into());
    }
    assert!(w.basket.try_quote(&i128::MAX).is_err());
    assert!(w.basket.try_mint(&w.ann, &w.ann, &(2 * ONE)).is_err());
    assert_eq!(w.basket.total_supply(), 0);
}

#[test]
fn a_huge_deposit_by_an_issuer_cannot_jam_the_basket() {
    let w = world([ONE, ONE, ONE]);
    w.basket.mint(&w.ann, &w.ann, &ONE);
    give(&w.e, &w.t[0], &w.basket.address, i128::MAX - 3 * RICH);
    assert_eq!(w.basket.redeem(&w.ann, &w.ann, &ONE, &none(&w.e)), vec![&w.e, ONE, ONE, ONE]);
}

#[test]
fn a_hostile_token_cannot_touch_the_other_assets_in_the_basket() {
    let w = world([ONE, ONE, ONE]);
    let bad = w.e.register(Hostile, ());
    let hostile = HostileClient::new(&w.e, &bad);
    let basket = new_basket(&w.e, &recipe_of(&w.e, &[(&w.t[0], ONE), (&bad, ONE)]));
    let good = basket.components().iter().position(|c| c.token == w.t[0]).unwrap() as u32;
    for who in [&w.ann, &w.bob] {
        hostile.give(who, &(100 * ONE));
        basket.mint(who, who, &(10 * ONE));
    }

    // It cannot mint shares it did not deliver for.
    for mood in [Mood::TakesACut, Mood::MovesNothing, Mood::ClaimsToHoldNothing, Mood::Broken, Mood::Reenters] {
        hostile.set(&mood, &basket.address);
        assert!(basket.try_mint(&w.ann, &w.ann, &ONE).is_err(), "{mood:?}");
    }
    // Whatever it does, the good asset comes out in full, and skipping always works.
    for mood in [Mood::TakesACut, Mood::MovesNothing, Mood::ClaimsToHoldALot] {
        hostile.set(&mood, &basket.address);
        assert_eq!(basket.redeem(&w.ann, &w.ann, &ONE, &none(&w.e)).get(good), Some(ONE), "{mood:?}");
    }
    for mood in [Mood::Broken, Mood::Reenters, Mood::ClaimsToHoldNothing] {
        hostile.set(&mood, &basket.address);
        assert!(basket.try_redeem(&w.ann, &w.ann, &ONE, &none(&w.e)).is_err(), "{mood:?}");
        assert_eq!(basket.redeem(&w.ann, &w.ann, &ONE, &vec![&w.e, bad.clone()]).get(good), Some(ONE), "{mood:?}");
    }
    assert_eq!(basket.redeem(&w.bob, &w.bob, &(10 * ONE), &vec![&w.e, bad.clone()]).get(good), Some(10 * ONE));
    assert_eq!(held(&w.e, &w.t[0], &basket.address), 4 * ONE); // exactly Ann's last four shares
}

#[test]
fn the_name_says_which_card_and_which_mix() {
    let e = env();
    let recipe = recipe_of(&e, &[(&assets(&e, 1)[0], ONE)]);
    let most = u32::MAX;
    for (number, mix, symbol) in [
        (1, 1, "CAIRN1".into()),
        (17, 1, "CAIRN17".into()),
        (17, 2, "CAIRN17.2".into()),
        (100, 10, "CAIRN100.10".into()),
        (most, most, format!("CAIRN{most}.{most}")),
    ] {
        let card = basket::Card { number, mix };
        let basket = BasketClient::new(&e, &e.register(basket::Basket, (recipe.clone(), card.clone())));
        assert_eq!(basket.name(), String::from_str(&e, &format!("Cairn No. {number}")));
        assert_eq!(basket.symbol(), String::from_str(&e, &symbol));
        assert_eq!((basket.decimals(), basket.card(), basket.made()), (7, card, e.ledger().timestamp()));
    }
}

#[test]
fn holders_are_counted_by_who_has_any() {
    let w = world([ONE, ONE, ONE]);
    let holders = |n: u32| assert_eq!(w.basket.holders(), n);
    holders(0);
    w.basket.mint(&w.ann, &w.ann, &(2 * ONE));
    w.basket.mint(&w.ann, &w.ann, &ONE);
    holders(1);
    w.basket.transfer(&w.ann, &w.ann, &(3 * ONE)); // everything, to herself
    w.basket.transfer(&w.ann, &w.bob, &0);
    w.basket.transfer(&w.bob, &w.bob, &0);
    holders(1);
    w.basket.transfer(&w.ann, &w.bob, &ONE);
    holders(2);
    w.basket.approve(&w.ann, &w.bob, &(2 * ONE), &2_000);
    w.basket.transfer_from(&w.bob, &w.ann, &w.bob, &ONE);
    holders(2);
    w.basket.burn_from(&w.bob, &w.ann, &ONE);
    holders(1);
    w.basket.redeem(&w.bob, &w.ann, &ONE, &none(&w.e));
    w.basket.transfer(&w.bob, &w.ann, &ONE);
    holders(1);
    w.basket.burn(&w.ann, &ONE);
    holders(0);
    assert_eq!(w.basket.claims(&w.ann).len(), 3); // who only waits for claims holds no shares
    let s = w.basket.summary();
    assert_eq!((s.made, s.supply, s.holders, s.components), (w.basket.made(), 0, 0, w.basket.components()));
}

#[test]
fn ordinary_use_keeps_a_basket_alive() {
    let w = world([ONE, ONE, ONE]);
    w.basket.mint(&w.ann, &w.ann, &(9 * ONE));
    let left = |e: &Env| e.as_contract(&w.basket.address, || e.storage().instance().get_ttl());
    let uses: [&dyn Fn(); 4] = [
        &|| w.basket.mint(&w.ann, &w.ann, &ONE),
        &|| w.basket.transfer(&w.ann, &w.bob, &ONE),
        &|| w.basket.burn(&w.ann, &ONE),
        &|| {
            w.basket.redeem(&w.ann, &w.ann, &ONE, &vec![&w.e, w.t[0].clone()]);
        },
    ];
    for (i, act) in uses.iter().enumerate() {
        w.e.ledger().with_mut(|l| l.sequence_number += if i == 0 { 100 * DAY } else { 5 * DAY });
        let before = left(&w.e);
        assert!(before < 21 * DAY, "{i}");
        act();
        assert_eq!(left(&w.e), before + DAY, "{i}"); // one day, however long it was quiet
        act();
        assert_eq!(left(&w.e), before + 2 * DAY, "{i}");
    }
    let key = w.e.as_contract(&w.basket.address, || w.e.storage().persistent().all().len());
    assert!(key >= 3); // balances, supply and the claim live outside the instance
}

mod random {
    use super::*;
    use proptest::prelude::*;

    #[derive(Clone, Debug)]
    enum Op {
        Mint(usize, i128),
        /// Shares as a part of the balance, and which tokens to skip.
        Redeem(usize, u8, u8),
        Collect(usize, usize),
        Transfer(usize, u8),
        Burn(usize, u8),
        Donate(usize, i128),
    }

    fn op() -> impl Strategy<Value = Op> {
        prop_oneof![
            4 => (0..2usize, 1..50 * ONE).prop_map(|(w, s)| Op::Mint(w, s)),
            4 => (0..2usize, 1..=255u8, 0..8u8).prop_map(|(w, p, s)| Op::Redeem(w, p, s)),
            3 => (0..2usize, 0..3usize).prop_map(|(w, t)| Op::Collect(w, t)),
            1 => (0..2usize, 1..=255u8).prop_map(|(w, p)| Op::Transfer(w, p)),
            1 => (0..2usize, 1..=255u8).prop_map(|(w, p)| Op::Burn(w, p)),
            1 => (0..3usize, 1..1_000i128).prop_map(|(t, a)| Op::Donate(t, a)),
        ]
    }

    /// Applies the operations and returns the donations and the number of operations that round.
    fn run(w: &World, ops: &[Op]) -> ([i128; 3], i128) {
        let (who, none) = ([&w.ann, &w.bob], none(&w.e));
        let part = |i: usize, p: u8| w.basket.balance(who[i]) * p as i128 / 255;
        let (mut donated, mut rounded) = ([0; 3], 0);
        for op in ops {
            match *op {
                Op::Mint(i, shares) => w.basket.mint(who[i], who[i], &shares),
                Op::Redeem(i, p, mask) if part(i, p) > 0 => {
                    let mut skip = none.clone();
                    (0..3).filter(|t| mask >> t & 1 == 1).for_each(|t| skip.push_back(w.t[t].clone()));
                    w.basket.redeem(who[i], who[i], &part(i, p), &skip);
                }
                Op::Collect(i, t) => {
                    let _ = collect_all(&w.basket, who[i], &w.t[t]);
                }
                Op::Transfer(i, p) => w.basket.transfer(who[i], who[1 - i], &part(i, p)),
                Op::Burn(i, p) if part(i, p) > 0 => w.basket.burn(who[i], &part(i, p)),
                Op::Donate(t, amount) => {
                    give(&w.e, &w.t[t], &w.basket.address, amount);
                    donated[t] += amount;
                }
                _ => {}
            }
            rounded += 1;
        }
        (donated, rounded)
    }

    /// Everyone takes everything out. Returns what each person got of each token.
    fn leave(w: &World, order: [usize; 2]) -> [[i128; 3]; 2] {
        let mut got = [[0; 3]; 2];
        for i in order {
            let who = [&w.ann, &w.bob][i];
            let before: std::vec::Vec<i128> = w.t.iter().map(|t| held(&w.e, t, who)).collect();
            if w.basket.balance(who) > 0 {
                w.basket.redeem(who, who, &w.basket.balance(who), &short_of(&w.basket));
            }
            for c in w.basket.claims(who).iter() {
                let _ = collect_all(&w.basket, who, &c.token); // refused when it is worth less than one raw unit
            }
            for t in 0..3 {
                got[i][t] = held(&w.e, &w.t[t], who) - before[t];
            }
        }
        got
    }

    #[derive(Clone, Debug)]
    enum Move {
        Mint(usize, usize, i128),
        Send(usize, usize, u8),
        SendFor(usize, usize, u8),
        Redeem(usize, usize, u8, u8),
        Burn(usize, u8),
        Collect(usize, usize),
    }

    /// Five addresses, one of them the basket itself. Parts of 0 and of everything are likely, because that is where counts go wrong.
    fn a_move() -> impl Strategy<Value = Move> {
        let (w, p) = (0..5usize, prop_oneof![Just(0u8), Just(255u8), any::<u8>()]);
        prop_oneof![
            3 => (0..4usize, w.clone(), prop_oneof![Just(1), 1..9 * ONE]).prop_map(|(a, b, s)| Move::Mint(a, b, s)),
            4 => (0..4usize, w.clone(), p.clone()).prop_map(|(a, b, p)| Move::Send(a, b, p)),
            2 => (0..4usize, w.clone(), p.clone()).prop_map(|(a, b, p)| Move::SendFor(a, b, p)),
            3 => (0..4usize, w, p.clone(), 0..8u8).prop_map(|(a, b, p, s)| Move::Redeem(a, b, p, s)),
            1 => (0..4usize, p).prop_map(|(a, p)| Move::Burn(a, p)),
            1 => (0..4usize, 0..3usize).prop_map(|(a, t)| Move::Collect(a, t)),
        ]
    }

    proptest! {
        #![proptest_config(ProptestConfig { cases: 40, failure_persistence: None, ..Default::default() })]

        /// Whatever happens, the count is the number of addresses that have shares.
        #[test]
        fn the_count_of_holders_is_always_right(moves in prop::collection::vec(a_move(), 1..60)) {
            let w = world([ONE, 7, 3 * ONE]);
            let mut who = std::vec![w.ann.clone(), w.bob.clone()];
            for _ in 0..2 {
                let new = Address::generate(&w.e);
                w.t.iter().for_each(|t| give(&w.e, t, &new, RICH));
                who.push(new);
            }
            who.push(w.basket.address.clone());
            let part = |a: usize, p: u8| w.basket.balance(&who[a]) * p as i128 / 255;
            for m in moves {
                match m {
                    Move::Mint(a, b, s) => w.basket.mint(&who[a], &who[b], &s),
                    Move::Send(a, b, p) => w.basket.transfer(&who[a], &who[b], &part(a, p)),
                    Move::SendFor(a, b, p) => {
                        w.basket.approve(&who[a], &who[3 - a], &part(a, p), &2_000);
                        w.basket.transfer_from(&who[3 - a], &who[a], &who[b], &part(a, p));
                    }
                    Move::Redeem(a, b, p, mask) => {
                        let skip = (0..3).filter(|t| mask >> t & 1 == 1).map(|t| w.t[t].clone());
                        let _ = w.basket.try_redeem(&who[a], &who[b], &part(a, p), &Vec::from_iter(&w.e, skip));
                    }
                    Move::Burn(a, p) => { let _ = w.basket.try_burn(&who[a], &part(a, p)); }
                    Move::Collect(a, t) => { let _ = collect_all(&w.basket, &who[a], &w.t[t]); }
                }
                let real = who.iter().filter(|a| w.basket.balance(a) > 0).count() as u32;
                prop_assert_eq!(w.basket.holders(), real);
                prop_assert_eq!(w.basket.total_supply(), who.iter().map(|a| w.basket.balance(a)).sum::<i128>());
            }
        }
    }

    proptest! {
        #![proptest_config(ProptestConfig { cases: 48, failure_persistence: None, ..Default::default() })]

        /// The basket always holds what it owes, never more than one raw unit per operation above it, and can always be emptied.
        #[test]
        fn the_basket_holds_exactly_what_it_owes(
            units in [1..5 * ONE, 1..1_000i128, 1..1_000 * ONE],
            ops in prop::collection::vec(op(), 1..25),
            order in prop_oneof![Just([0, 1]), Just([1, 0])],
        ) {
            let w = world(units);
            let (donated, rounded) = run(&w, &ops);
            for (b, d) in w.basket.backing().iter().zip(donated) {
                prop_assert!(b.held.unwrap() - d >= b.required, "{b:?}");
                prop_assert!(b.held.unwrap() - d <= b.required + rounded, "{b:?}");
            }
            leave(&w, order);
            prop_assert_eq!(w.basket.total_supply(), 0);
            for b in w.basket.backing().iter() {
                prop_assert!(b.required <= 2, "{b:?}"); // at most such a crumb for each of the two
            }
        }

        /// With whole units there is nothing to round, so deposits equal shares times units to the last digit.
        #[test]
        fn whole_units_match_to_the_last_digit(
            units in [1..9i128, 1..9i128, 1..9i128],
            ops in prop::collection::vec(op(), 1..25),
        ) {
            let w = world(units.map(|u| u * ONE));
            let (donated, _) = run(&w, &ops);
            for (b, d) in w.basket.backing().iter().zip(donated) {
                prop_assert_eq!(b.held.unwrap() - d, b.required);
            }
        }

        /// After a clawback each person's share of what is left matches their share of what was owed, in either order.
        #[test]
        fn a_shortfall_is_shared_in_proportion(
            ops in prop::collection::vec(op(), 1..20),
            taken in 1..=1_000i128,
            order in prop_oneof![Just([0, 1]), Just([1, 0])],
        ) {
            let w = world([3 * ONE, 7, 11 * ONE]);
            let ops: std::vec::Vec<Op> = ops.into_iter().filter(|o| !matches!(o, Op::Donate(..))).collect();
            run(&w, &ops);
            let owed = |who: &Address, t: usize| {
                let waiting = w.basket.claims(who).iter().find(|c| c.token == w.t[t]).map_or(0, |c| c.shares);
                w.basket.balance(who) + waiting
            };
            let (ann, bob) = (owed(&w.ann, 0), owed(&w.bob, 0));
            let before = held(&w.e, &w.t[0], &w.basket.address);
            if before * taken / 1_000 > 0 {
                claw(&w.e, &w.t[0], &w.basket.address, before * taken / 1_000);
            }
            let left = held(&w.e, &w.t[0], &w.basket.address);
            let got = leave(&w, order);
            if ann + bob > 0 {
                for (mine, got) in [(ann, got[0][0]), (bob, got[1][0])] {
                    let fair = left * mine / (ann + bob);
                    prop_assert!((got - fair).abs() <= 3, "got {got}, fair {fair}");
                }
                prop_assert!(got[0][0] + got[1][0] <= left);
            }
        }
    }
}
