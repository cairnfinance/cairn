//! Buys or sells a whole basket with one token through Soroswap, in one transaction. Holds nothing in between.
#![no_std]
pub use one_tap_core::OneTapError;
use one_tap_core::{allow_transfer, router, Order};
use soroban_sdk::{contract, contractclient, contractimpl, panic_with_error, vec, Address, Env, Vec};

/// The part of Soroswap's router that is used here.
#[allow(dead_code)]
#[contractclient(name = "RouterClient")]
trait Router {
    fn router_pair_for(e: Env, token_a: Address, token_b: Address) -> Address;
    fn router_get_amounts_in(e: Env, amount_out: i128, path: Vec<Address>) -> Vec<i128>;
    fn swap_tokens_for_exact_tokens(
        e: Env,
        amount_out: i128,
        amount_in_max: i128,
        path: Vec<Address>,
        to: Address,
        deadline: u64,
    ) -> Vec<i128>;
    fn swap_exact_tokens_for_tokens(
        e: Env,
        amount_in: i128,
        amount_out_min: i128,
        path: Vec<Address>,
        to: Address,
        deadline: u64,
    ) -> Vec<i128>;
}

#[contract]
pub struct OneTap;

#[contractimpl]
impl OneTap {
    pub fn __constructor(e: &Env, book: Address, router: Address) {
        one_tap_core::set_up(e, &book, &router);
    }

    /// Buys `shares` of the basket for at most `max_pay`. `paths[i]` runs from `pay_token` to component `i` of the basket, and is
    /// ignored where the component is `pay_token` itself. Returns what it cost.
    ///
    /// An empty path for any other component means the user brings it: the exact amount is pulled from them and does not count
    /// towards `max_pay` or the returned cost.
    #[allow(clippy::too_many_arguments)]
    pub fn buy(
        e: &Env,
        user: Address,
        basket: Address,
        shares: i128,
        pay_token: Address,
        max_pay: i128,
        paths: Vec<Vec<Address>>,
        deadline: u64,
    ) -> i128 {
        let (router, this) = (RouterClient::new(e, &router(e)), e.current_contract_address());
        let order = Order { user, basket, shares, token: pay_token.clone(), paths, deadline };
        one_tap_core::buy(e, order, max_pay, |token, path, amount, _| {
            check_path(e, &path, &pay_token, token);
            let cost = router.router_get_amounts_in(&amount, &path).first_unchecked();
            allow_swap(e, &router, &path, cost);
            router.swap_tokens_for_exact_tokens(&amount, &cost, &path, &this, &deadline);
            cost
        })
    }

    /// Sells `shares` of the basket for at least `min_get`. `paths[i]` runs from component `i` to `get_token`, and is
    /// ignored where the component is `get_token` itself. An empty path leaves that component behind as a claim on the basket,
    /// for the user to `collect`. Returns what the user received.
    #[allow(clippy::too_many_arguments)]
    pub fn sell(
        e: &Env,
        user: Address,
        basket: Address,
        shares: i128,
        get_token: Address,
        min_get: i128,
        paths: Vec<Vec<Address>>,
        deadline: u64,
    ) -> i128 {
        let (router, this) = (RouterClient::new(e, &router(e)), e.current_contract_address());
        let order = Order { user, basket, shares, token: get_token.clone(), paths, deadline };
        one_tap_core::sell(e, order, min_get, |token, path, amount| {
            check_path(e, &path, token, &get_token);
            allow_swap(e, &router, &path, amount);
            router.swap_exact_tokens_for_tokens(&amount, &0, &path, &this, &deadline).last_unchecked()
        })
    }
}

fn check_path(e: &Env, path: &Vec<Address>, from: &Address, to: &Address) {
    if path.first().as_ref() != Some(from) || path.last().as_ref() != Some(to) {
        panic_with_error!(e, OneTapError::WrongPaths);
    }
}

/// Lets the router move `amount` of the first token of `path` out of this contract, once, into the first pair.
fn allow_swap(e: &Env, router: &RouterClient, path: &Vec<Address>, amount: i128) {
    let (from, next) = (path.get_unchecked(0), path.get_unchecked(1));
    let pair = router.router_pair_for(&from, &next);
    e.authorize_as_current_contract(vec![e, allow_transfer(e, &from, &pair, amount)]);
}
