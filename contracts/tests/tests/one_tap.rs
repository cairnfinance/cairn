use basket::BasketClient;
use cairn_tests::*;
use one_tap::{OneTapClient, OneTapError};
use recipe::Component;
use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, Ledger as _},
    vec, Address, Env, Error, Symbol, Vec,
};

const LATER: u64 = 2_000_000;
const CASH: i128 = 1_000_000 * ONE;

/// Real Soroswap pools: every asset against the pay token at 1 to 2, `n` components, one user with cash.
struct World<'a> {
    e: Env,
    cash: Address,
    t: std::vec::Vec<Address>,
    recipe: Vec<Component>,
    router: SoroswapRouterClient<'a>,
    shelf: Shelf<'a>,
    tap: OneTapClient<'a>,
    user: Address,
}

fn world<'a>(n: u32) -> World<'a> {
    let e = env();
    let mut t = assets(&e, n + 1);
    let cash = t.remove(n as usize / 2);
    let (router, shelf) = (soroswap(&e), Shelf::new(&e));
    for token in &t {
        pool(&e, &router, &cash, 1_000_000 * ONE, token, 2_000_000 * ONE);
    }
    let tap = OneTapClient::new(&e, &e.register(wasm::ONE_TAP, (&shelf.book.address, &router.address)));
    let user = Address::generate(&e);
    give(&e, &cash, &user, CASH);
    let parts: std::vec::Vec<(&Address, i128)> = t.iter().map(|a| (a, 2 * ONE)).collect();
    let recipe = recipe_of(&e, &parts);
    World { e, cash, t, recipe, router, shelf, tap, user }
}

impl<'a> World<'a> {
    fn paths(&self, buying: bool) -> Vec<Vec<Address>> {
        Vec::from_iter(
            &self.e,
            self.recipe.iter().map(|c| match (c.token == self.cash, buying) {
                (true, _) => vec![&self.e],
                (_, true) => vec![&self.e, self.cash.clone(), c.token],
                (_, false) => vec![&self.e, c.token, self.cash.clone()],
            }),
        )
    }
    fn basket(&self) -> BasketClient<'a> {
        BasketClient::new(&self.e, &self.shelf.basket(&self.recipe))
    }
    fn buy(&self, shares: i128, max: i128) -> i128 {
        self.tap.buy(&self.user, &self.shelf.basket(&self.recipe), &shares, &self.cash, &max, &self.paths(true), &LATER)
    }
    fn assert_tap_is_empty(&self) {
        for token in self.t.iter().chain([&self.cash, &self.basket().address]) {
            assert_eq!(held(&self.e, token, &self.tap.address), 0);
        }
    }
}

fn error<T: core::fmt::Debug, X: core::fmt::Debug>(r: Result<T, Result<Error, X>>) -> Error {
    r.unwrap_err().unwrap()
}

#[test]
fn buy_then_sell_and_nothing_stays_behind() {
    let w = world(5);
    let spent = w.buy(10 * ONE, 100 * ONE);
    assert!(spent > 50 * ONE && spent < 51 * ONE, "{spent}"); // 5 swaps worth 10 each, plus the pool's 0.3%
    assert_eq!(held(&w.e, &w.cash, &w.user), CASH - spent);
    assert_eq!(w.basket().balance(&w.user), 10 * ONE);
    w.assert_tap_is_empty();

    // The user never needed to hold any of the five assets.
    w.t.iter().for_each(|token| assert_eq!(held(&w.e, token, &w.user), 0));

    let got =
        w.tap.sell(&w.user, &w.shelf.basket(&w.recipe), &(10 * ONE), &w.cash, &(49 * ONE), &w.paths(false), &LATER);
    assert!(got > 49 * ONE && got < spent, "{got}");
    assert_eq!(held(&w.e, &w.cash, &w.user), CASH - spent + got);
    assert_eq!(w.basket().total_supply(), 0);
    w.assert_tap_is_empty();
}

/// Our own code with a good recipe, but from outside the book, and a contract that only pretends.
#[test]
fn a_basket_that_is_not_in_the_book_is_refused() {
    let w = world(2);
    w.buy(ONE, 100 * ONE);
    let copy = w.e.register(wasm::BASKET, (w.recipe.clone(), basket::Card { number: 1, mix: 1 }));
    let elsewhere = Shelf::new(&w.e).basket(&w.recipe);
    for fake in [copy, elsewhere, w.t[0].clone(), w.user.clone()] {
        let r = w.tap.try_buy(&w.user, &fake, &ONE, &w.cash, &(100 * ONE), &w.paths(true), &LATER);
        assert_eq!(error(r), OneTapError::NotABasket.into());
        let r = w.tap.try_sell(&w.user, &fake, &ONE, &w.cash, &0, &w.paths(false), &LATER);
        assert_eq!(error(r), OneTapError::NotABasket.into());
    }
    assert_eq!(w.shelf.book.count(), 1); // and buying made nothing new
}

/// The manager changes the mix. Ann's money stays where it is, and she sells the old basket when she likes.
#[test]
fn an_old_mix_can_still_be_sold_and_bought() {
    let mut w = world(3);
    w.buy(5 * ONE, 100 * ONE);
    let old = w.basket();
    let before: std::vec::Vec<i128> = w.t.iter().map(|t| held(&w.e, t, &old.address)).collect();
    let next = recipe_of(&w.e, &[(&w.t[0], ONE)]);
    let new = w.shelf.book.change(&1, &2, &next);
    assert_ne!(new, old.address);
    assert_eq!(w.t.iter().map(|t| held(&w.e, t, &old.address)).collect::<std::vec::Vec<_>>(), before);
    assert_eq!((old.balance(&w.user), held(&w.e, &new, &w.user)), (5 * ONE, 0));
    let sell = |paths| w.tap.sell(&w.user, &old.address, &ONE, &w.cash, &(ONE * 5 / 2), &paths, &LATER);
    assert!(sell(w.paths(false)) > 0);
    w.buy(ONE, 100 * ONE); // also still for sale, for who wants it
    w.recipe = next;
    w.tap.buy(&w.user, &new, &ONE, &w.cash, &(10 * ONE), &w.paths(true), &LATER);
    assert_eq!((old.balance(&w.user), held(&w.e, &new, &w.user)), (5 * ONE, ONE));
}

#[test]
fn one_signature_covers_everything() {
    let (w, basket) = {
        let w = world(5);
        let basket = w.basket().address;
        (w, basket)
    };
    let signed = |name: &str, inner: &Address, inner_name: &str| {
        let auths = w.e.auths();
        assert_eq!(auths.len(), 1);
        assert_eq!(auths[0].0, w.user);
        let call = |f: &AuthorizedFunction| match f {
            AuthorizedFunction::Contract((c, n, _)) => (c.clone(), n.clone()),
            _ => panic!(),
        };
        assert_eq!(call(&auths[0].1.function), (w.tap.address.clone(), Symbol::new(&w.e, name)));
        let subs = &auths[0].1.sub_invocations;
        assert_eq!(subs.len(), 1);
        assert_eq!(call(&subs[0].function), (inner.clone(), Symbol::new(&w.e, inner_name)));
    };
    w.buy(ONE, 100 * ONE);
    signed("buy", &w.cash, "transfer");
    w.tap.sell(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &0, &w.paths(false), &LATER);
    signed("sell", &basket, "redeem");
    w.e.set_auths(&[]);
    assert!(w
        .tap
        .try_buy(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &(100 * ONE), &w.paths(true), &LATER)
        .is_err());
}

#[test]
fn the_limits_are_exact() {
    let w = world(3);
    let (shares, paths) = (10 * ONE, w.paths(true));
    let cost: i128 = paths.iter().map(|p| w.router.router_get_amounts_in(&(20 * ONE), &p).get(0).unwrap()).sum();
    let buy = |max: i128| w.tap.try_buy(&w.user, &w.shelf.basket(&w.recipe), &shares, &w.cash, &max, &paths, &LATER);
    assert!(buy(cost - 1).is_err());
    assert_eq!(held(&w.e, &w.cash, &w.user), CASH); // a failed purchase costs nothing
    assert_eq!(w.basket().total_supply(), 0);
    assert_eq!(buy(cost).unwrap().unwrap(), cost);

    let sell = |min: i128| {
        w.tap.try_sell(&w.user, &w.shelf.basket(&w.recipe), &shares, &w.cash, &min, &w.paths(false), &LATER)
    };
    assert_eq!(error(sell(cost)), OneTapError::ReturnsTooLittle.into()); // the pool fee makes this impossible
    assert_eq!(w.basket().balance(&w.user), shares);
    assert!(sell(cost * 98 / 100).is_ok());
}

#[test]
fn the_pay_token_can_be_part_of_the_basket() {
    let mut w = world(3);
    w.recipe = recipe_of(&w.e, &[(&w.t[0], ONE), (&w.cash, 4 * ONE), (&w.t[2], ONE)]);
    let spent = w.buy(ONE, 10 * ONE);
    assert!(spent > 5 * ONE && spent < 6 * ONE, "{spent}");
    assert_eq!(held(&w.e, &w.cash, &w.basket().address), 4 * ONE);
    w.assert_tap_is_empty();
    // Here no swap notices the overspend, so the contract itself must.
    w.recipe = recipe_of(&w.e, &[(&w.cash, 4 * ONE)]);
    let r = w.tap.try_buy(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &(4 * ONE - 1), &w.paths(true), &LATER);
    assert_eq!(error(r), OneTapError::CostsTooMuch.into());
    assert_eq!(w.buy(ONE, 4 * ONE), 4 * ONE);
    let got = w.tap.sell(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &(4 * ONE), &w.paths(false), &LATER);
    assert_eq!(got, 4 * ONE);
    w.assert_tap_is_empty();
}

#[test]
fn a_late_transaction_does_nothing() {
    let w = world(1);
    w.buy(ONE, 10 * ONE);
    w.e.ledger().with_mut(|l| l.timestamp = LATER);
    let r = w.tap.try_buy(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &(10 * ONE), &w.paths(true), &LATER);
    assert_eq!(error(r), OneTapError::DeadlinePassed.into());
    let r = w.tap.try_sell(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &0, &w.paths(false), &LATER);
    assert_eq!(error(r), OneTapError::DeadlinePassed.into());
}

#[test]
fn paths_must_match_the_recipe() {
    let w = world(3);
    let good = w.paths(true);
    let mut short = good.clone();
    short.pop_back();
    let mut swapped = good.clone();
    swapped.set(0, good.get(1).unwrap());
    let mut backwards = good.clone();
    backwards.set(0, w.paths(false).get(0).unwrap());
    for bad in [short, swapped, backwards] {
        let r = w.tap.try_buy(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &(100 * ONE), &bad, &LATER);
        assert_eq!(error(r), OneTapError::WrongPaths.into());
    }
    assert_eq!(held(&w.e, &w.cash, &w.user), CASH);
}

#[test]
fn a_frozen_asset_can_be_left_behind_when_selling() {
    let w = world(3);
    w.buy(4 * ONE, 100 * ONE);
    let (i, gone) = (1, w.recipe.get(1).unwrap());
    freeze(&w.e, &gone.token, &w.basket().address, true);
    let mut paths = w.paths(false);
    let sell = |paths: &Vec<Vec<Address>>, min: i128| {
        w.tap.try_sell(&w.user, &w.shelf.basket(&w.recipe), &(4 * ONE), &w.cash, &min, paths, &LATER)
    };
    assert!(sell(&paths, 0).is_err());
    paths.set(i, vec![&w.e]);
    assert_eq!(error(sell(&paths, 9 * ONE)), OneTapError::ReturnsTooLittle.into()); // still counts against the minimum
    let got = sell(&paths, 7 * ONE).unwrap().unwrap();
    assert!(got > 7 * ONE && got < 8 * ONE, "{got}"); // two of the three, 4 each
    w.assert_tap_is_empty();
    assert_eq!(w.basket().claims(&w.user).get(0).unwrap().amount, 4 * gone.units / ONE * ONE);
    freeze(&w.e, &gone.token, &w.basket().address, false);
    assert_eq!(w.basket().collect(&w.user, &gone.token, &(4 * ONE), &(8 * ONE)), 8 * ONE);
}

/// The pay token, one asset bought on the way, and a share of a real Soroswap pool the user joined beforehand.
#[test]
fn the_user_can_bring_a_pool_share() {
    let mut w = world(2);
    give(&w.e, &w.t[1], &w.user, 200 * ONE);
    w.router.add_liquidity(&w.cash, &w.t[1], &(100 * ONE), &(200 * ONE), &0, &0, &w.user, &LATER);
    let share = w.router.router_pair_for(&w.cash, &w.t[1]);
    let (cash, shares) = (held(&w.e, &w.cash, &w.user), held(&w.e, &share, &w.user));
    assert!(shares > 100 * ONE, "{shares}");
    w.recipe = recipe_of(&w.e, &[(&w.cash, ONE), (&w.t[0], 2 * ONE), (&share, 3 * ONE)]);
    let paths = |buying: bool| {
        let mut paths = w.paths(buying);
        paths.set(w.recipe.iter().position(|c| c.token == share).unwrap() as u32, vec![&w.e]);
        paths
    };
    let buy = |n: i128| {
        w.tap.try_buy(&w.user, &w.shelf.basket(&w.recipe), &(n * ONE), &w.cash, &(100 * ONE), &paths(true), &LATER)
    };

    // Too few pool shares: nothing happens at all, although everything else was affordable.
    assert!(buy(shares / (3 * ONE) + 1).is_err());
    assert_eq!((held(&w.e, &w.cash, &w.user), held(&w.e, &share, &w.user)), (cash, shares));

    let spent = buy(10).unwrap().unwrap();
    assert_fits(&w.e, "buy with a pool share brought along");
    assert_eq!(w.e.auths().len(), 1); // still one signature, now covering two transfers
    assert_eq!(w.e.auths()[0].1.sub_invocations.len(), 2);
    assert!(spent > 20 * ONE && spent < 21 * ONE, "{spent}"); // 10 of the pay token, 10 for the swap, nothing for the share
    assert_eq!(held(&w.e, &w.cash, &w.user), cash - spent);
    assert_eq!(held(&w.e, &share, &w.user), shares - 30 * ONE);
    w.basket().backing().iter().for_each(|b| assert_eq!(b.held, Some(b.required)));
    w.assert_tap_is_empty();
    assert_eq!(held(&w.e, &share, &w.tap.address), 0);

    // Selling leaves the share behind as a claim, and collecting brings it home.
    w.tap.sell(&w.user, &w.shelf.basket(&w.recipe), &(10 * ONE), &w.cash, &(19 * ONE), &paths(false), &LATER);
    assert_eq!(w.basket().collect(&w.user, &share, &(10 * ONE), &(30 * ONE)), 30 * ONE);
    assert_eq!(held(&w.e, &share, &w.user), shares);
    w.assert_tap_is_empty();
}

#[test]
fn a_longer_path_works_both_ways() {
    let mut w = world(2);
    let far = assets(&w.e, 1).remove(0);
    pool(&w.e, &w.router, &w.t[0], 1_000_000 * ONE, &far, 1_000_000 * ONE);
    w.recipe = recipe_of(&w.e, &[(&far, ONE)]);
    let there = vec![&w.e, vec![&w.e, w.cash.clone(), w.t[0].clone(), far.clone()]];
    let back = vec![&w.e, vec![&w.e, far, w.t[0].clone(), w.cash.clone()]];
    w.tap.buy(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &ONE, &there, &LATER);
    w.assert_tap_is_empty();
    w.tap.sell(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &0, &back, &LATER);
    w.assert_tap_is_empty();
}

#[test]
fn one_bad_part_undoes_the_whole_purchase() {
    let w = world(3);
    w.shelf.basket(&w.recipe);
    freeze(&w.e, &w.t[2], &w.basket().address, true);
    assert!(w
        .tap
        .try_buy(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &(100 * ONE), &w.paths(true), &LATER)
        .is_err());
    assert_eq!(held(&w.e, &w.cash, &w.user), CASH);
    assert_eq!(w.basket().total_supply(), 0);
    w.assert_tap_is_empty();
}

#[test]
fn a_stranger_cannot_take_what_someone_left_in_the_contract() {
    let w = world(2);
    give(&w.e, &w.cash, &w.tap.address, 7);
    give(&w.e, &w.t[0], &w.tap.address, 7);
    w.buy(ONE, 10 * ONE);
    w.tap.sell(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &0, &w.paths(false), &LATER);
    assert_eq!(held(&w.e, &w.cash, &w.tap.address), 7);
    assert_eq!(held(&w.e, &w.t[0], &w.tap.address), 7);
}

#[test]
fn a_short_basket_is_only_sold_with_the_short_asset_left_behind() {
    let w = world(2);
    w.buy(10 * ONE, 100 * ONE);
    claw(&w.e, &w.t[0], &w.basket().address, 5 * ONE); // a quarter of it
    let mut paths = w.paths(false);
    let sell = |paths: &Vec<Vec<Address>>| {
        w.tap.try_sell(&w.user, &w.shelf.basket(&w.recipe), &(10 * ONE), &w.cash, &0, paths, &LATER)
    };
    assert!(sell(&paths).is_err()); // even with no minimum
    assert_eq!(w.basket().balance(&w.user), 10 * ONE);
    paths.set(w.recipe.iter().position(|c| c.token == w.t[0]).unwrap() as u32, vec![&w.e]);
    let got = sell(&paths).unwrap().unwrap();
    assert!(got > 9 * ONE && got < 10 * ONE, "{got}");
    w.assert_tap_is_empty();
    assert_eq!(collect_all(&w.basket(), &w.user, &w.t[0]), Ok(15 * ONE));
}

/// Five assets, none with a direct pool: every swap goes through one token in the middle.
#[test]
fn five_assets_with_detours_fit_in_one_transaction() {
    let mut w = world(5);
    let middle = assets(&w.e, 1).remove(0);
    pool(&w.e, &w.router, &w.cash, 1_000_000 * ONE, &middle, 1_000_000 * ONE);
    let far = assets(&w.e, 5);
    far.iter().for_each(|t| pool(&w.e, &w.router, &middle, 1_000_000 * ONE, t, 1_000_000 * ONE));
    w.recipe = recipe_of(&w.e, &far.iter().map(|t| (t, ONE)).collect::<std::vec::Vec<_>>());
    let there = Vec::from_iter(&w.e, w.recipe.iter().map(|c| vec![&w.e, w.cash.clone(), middle.clone(), c.token]));
    let back = Vec::from_iter(&w.e, w.recipe.iter().map(|c| vec![&w.e, c.token, middle.clone(), w.cash.clone()]));
    w.tap.buy(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &(10 * ONE), &there, &LATER);
    assert_fits(&w.e, "create and buy 5 with detours");
    w.tap.sell(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &0, &back, &LATER);
    assert_fits(&w.e, "sell 5 with detours");
}

#[test]
fn the_biggest_basket_fits_in_one_transaction() {
    let w = world(8);
    let check = |what: &str| assert_fits(&w.e, what);
    w.buy(ONE, 100 * ONE);
    check("create and buy 8");
    w.buy(ONE, 100 * ONE);
    check("buy 8");
    w.basket().redeem(&w.user, &w.user, &ONE, &none(&w.e));
    check("redeem 8");
    w.tap.sell(&w.user, &w.shelf.basket(&w.recipe), &ONE, &w.cash, &0, &w.paths(false), &LATER);
    check("sell 8");
}
