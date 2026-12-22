//! Buys or sells a whole basket with one token through Aquarius, in one transaction. Holds nothing in between.
#![no_std]
pub use one_tap_core::OneTapError;
use one_tap_core::{allow_transfer, router, Order};
use soroban_sdk::{contract, contractclient, contractimpl, panic_with_error, vec, Address, BytesN, Env, Vec};

/// The part of Aquarius's router that is used here. It pulls the input to itself and returns what it did not need.
/// One step of a path is the sorted tokens of a pool, the pool's index, and the token to take out.
#[allow(dead_code)]
#[contractclient(name = "RouterClient")]
trait Router {
    fn swap_chained(
        e: Env,
        user: Address,
        swaps_chain: Vec<(Vec<Address>, BytesN<32>, Address)>,
        token_in: Address,
        in_amount: u128,
        out_min: u128,
    ) -> u128;
    fn swap_chained_strict_receive(
        e: Env,
        user: Address,
        swaps_chain: Vec<(Vec<Address>, BytesN<32>, Address)>,
        token_in: Address,
        out_amount: u128,
        max_in: u128,
    ) -> u128;
}

#[contract]
pub struct OneTapAquarius;

#[contractimpl]
impl OneTapAquarius {
    pub fn __constructor(e: &Env, book: Address, router: Address) {
        one_tap_core::set_up(e, &book, &router);
    }

    /// Buys `shares` of the basket for at most `max_pay`. `paths[i]` ends at component `i`, and is ignored where the
    /// component is `pay_token` itself. Returns what it cost.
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
        paths: Vec<Vec<(Vec<Address>, BytesN<32>, Address)>>,
        deadline: u64,
    ) -> i128 {
        let (router, this) = (RouterClient::new(e, &router(e)), e.current_contract_address());
        let order = Order { user, basket, shares, token: pay_token.clone(), paths, deadline };
        one_tap_core::buy(e, order, max_pay, |token, path, amount, left| {
            check_path(e, &path, token);
            e.authorize_as_current_contract(vec![e, allow_transfer(e, &pay_token, &router.address, left)]);
            router.swap_chained_strict_receive(&this, &path, &pay_token, &unsigned(amount), &unsigned(left)) as i128
        })
    }

    /// Sells `shares` of the basket for at least `min_get`. `paths[i]` ends at `get_token`, and is ignored where the
    /// component is `get_token` itself. An empty path leaves that component behind as a claim on the basket, for the user to
    /// `collect`. Returns what the user received.
    #[allow(clippy::too_many_arguments)]
    pub fn sell(
        e: &Env,
        user: Address,
        basket: Address,
        shares: i128,
        get_token: Address,
        min_get: i128,
        paths: Vec<Vec<(Vec<Address>, BytesN<32>, Address)>>,
        deadline: u64,
    ) -> i128 {
        let (router, this) = (RouterClient::new(e, &router(e)), e.current_contract_address());
        let order = Order { user, basket, shares, token: get_token.clone(), paths, deadline };
        one_tap_core::sell(e, order, min_get, |token, path, amount| {
            check_path(e, &path, &get_token);
            e.authorize_as_current_contract(vec![e, allow_transfer(e, token, &router.address, amount)]);
            router.swap_chained(&this, &path, token, &unsigned(amount), &0) as i128
        })
    }
}

/// The router is told where a path starts, so only its end can be wrong.
fn check_path(e: &Env, path: &Vec<(Vec<Address>, BytesN<32>, Address)>, to: &Address) {
    if path.last().map(|step| step.2).as_ref() != Some(to) {
        panic_with_error!(e, OneTapError::WrongPaths);
    }
}

fn unsigned(n: i128) -> u128 {
    n.try_into().unwrap()
}
