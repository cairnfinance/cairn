//! Buying and selling a whole basket with one token. The rules that protect the user live here, once; the contracts on top
//! only add how to swap on one exchange.
#![no_std]
use recipe::{amount_in, keep_alive, Component};
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contractclient, contracterror, contracttype, panic_with_error,
    token::TokenClient,
    vec, Address, Env, IntoVal, Symbol, TryFromVal, Val, Vec,
};

#[allow(dead_code)]
#[contractclient(name = "BookClient")]
trait Book {
    fn is_basket(e: Env, address: Address) -> bool;
}

#[allow(dead_code)]
#[contractclient(name = "BasketClient")]
trait Basket {
    fn components(e: Env) -> Vec<Component>;
    fn mint(e: Env, from: Address, to: Address, shares: i128);
    fn redeem(e: Env, from: Address, to: Address, shares: i128, skip: Vec<Address>) -> Vec<i128>;
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum OneTapError {
    DeadlinePassed = 20,
    /// There must be one path per component, and it must lead to the right token.
    WrongPaths = 21,
    /// It would cost more than `max_pay`.
    CostsTooMuch = 22,
    /// It would return less than `min_get`.
    ReturnsTooLittle = 23,
    /// Not a basket of the book this contract belongs to.
    NotABasket = 24,
}

#[contracttype]
enum Key {
    Book,
    Router,
}

pub fn set_up(e: &Env, book: &Address, router: &Address) {
    e.storage().instance().set(&Key::Book, book);
    e.storage().instance().set(&Key::Router, router);
}

pub fn router(e: &Env) -> Address {
    get(e, Key::Router)
}

/// One step of a path, in whatever form the exchange wants it.
pub trait Step: Clone + IntoVal<Env, Val> + TryFromVal<Env, Val> {}
impl<T: Clone + IntoVal<Env, Val> + TryFromVal<Env, Val>> Step for T {}

/// What the user signed. `token` is what they pay with or receive.
pub struct Order<S> {
    pub user: Address,
    pub basket: Address,
    pub shares: i128,
    pub token: Address,
    pub paths: Vec<Vec<S>>,
    pub deadline: u64,
}

/// `swap(token, path, amount, left)` buys exactly `amount` of `token` for at most `left` and returns the cost.
/// A component with an empty path is not swapped for: the user brings the exact amount, on top of `max_pay`. That is how a pool
/// share gets in, which no exchange sells.
pub fn buy<S: Step>(
    e: &Env,
    order: Order<S>,
    max_pay: i128,
    swap: impl Fn(&Address, Vec<S>, i128, i128) -> i128,
) -> i128 {
    let (basket, components) = start(e, &order);
    let this = e.current_contract_address();

    // The full limit is pulled, not the exact cost, because the user signs before the exact cost is known.
    let pay = TokenClient::new(e, &order.token);
    pay.transfer(&order.user, &this, &max_pay);

    let mut spent = 0;
    let mut deposits = Vec::new(e);
    for (c, path) in components.iter().zip(order.paths.iter()) {
        let amount = amount_in(e, c.units, order.shares);
        if c.token == order.token {
            spent += amount;
        } else if path.is_empty() {
            TokenClient::new(e, &c.token).transfer(&order.user, &this, &amount);
        } else {
            spent += swap(&c.token, path, amount, max_pay - spent);
        }
        if spent > max_pay {
            panic_with_error!(e, OneTapError::CostsTooMuch);
        }
        deposits.push_back(allow_transfer(e, &c.token, &order.basket, amount));
    }
    e.authorize_as_current_contract(deposits);
    basket.mint(&this, &order.user, &order.shares);
    if spent < max_pay {
        pay.transfer(&this, &order.user, &(max_pay - spent));
    }
    spent
}

/// `swap(token, path, amount)` sells exactly `amount` of `token` and returns what came back. It needs no limit of its own:
/// `min_get` covers the total. A component with an empty path is not sold: the user keeps it as a claim on the basket, so one
/// frozen or worthless asset cannot stop the sale of the rest.
pub fn sell<S: Step>(e: &Env, order: Order<S>, min_get: i128, swap: impl Fn(&Address, Vec<S>, i128) -> i128) -> i128 {
    let (basket, components) = start(e, &order);
    let this = e.current_contract_address();
    let mut skip = Vec::new(e);
    for (c, path) in components.iter().zip(order.paths.iter()) {
        if path.is_empty() && c.token != order.token {
            skip.push_back(c.token);
        }
    }
    let amounts = basket.redeem(&order.user, &this, &order.shares, &skip);

    let mut received = 0;
    for ((c, path), amount) in components.iter().zip(order.paths.iter()).zip(amounts.iter()) {
        if c.token == order.token {
            received += amount;
        } else if amount > 0 {
            received += swap(&c.token, path, amount);
        }
    }
    if received < min_get {
        panic_with_error!(e, OneTapError::ReturnsTooLittle);
    }
    TokenClient::new(e, &order.token).transfer(&this, &order.user, &received);
    received
}

fn start<'a, S: Step>(e: &Env, order: &Order<S>) -> (BasketClient<'a>, Vec<Component>) {
    order.user.require_auth();
    if e.ledger().timestamp() >= order.deadline {
        panic_with_error!(e, OneTapError::DeadlinePassed);
    }
    keep_alive(e);
    // Before anything is moved, and before the basket itself is asked anything.
    if !BookClient::new(e, &get(e, Key::Book)).is_basket(&order.basket) {
        panic_with_error!(e, OneTapError::NotABasket);
    }
    let basket = BasketClient::new(e, &order.basket);
    let components = basket.components();
    if order.paths.len() != components.len() {
        panic_with_error!(e, OneTapError::WrongPaths);
    }
    (basket, components)
}

/// Lets the next contract called move exactly `amount` of `token` from here to `to`, once.
pub fn allow_transfer(e: &Env, token: &Address, to: &Address, amount: i128) -> InvokerContractAuthEntry {
    InvokerContractAuthEntry::Contract(SubContractInvocation {
        context: ContractContext {
            contract: token.clone(),
            fn_name: Symbol::new(e, "transfer"),
            args: (e.current_contract_address(), to, amount).into_val(e),
        },
        sub_invocations: vec![e],
    })
}

fn get(e: &Env, key: Key) -> Address {
    e.storage().instance().get(&key).unwrap()
}
