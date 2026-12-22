//! The book of cards. A card is a basket that somebody published: a number, a name, the person who made it and the person who
//! manages it. Every mix of a card is a basket token of its own that never changes, so a manager can offer a new mix but can
//! never touch money that is already in an old one.
//!
//! The address of a token follows from the card and the mix alone, so the book keeps no list of tokens.
#![no_std]
use recipe::{keep_alive, Component};
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, deploy::DeployerWithAddress,
    panic_with_error, Address, BytesN, ContractExecutable, Env, Executable, String, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum BookError {
    NoSuchCard = 30,
    NoSuchMix = 31,
    /// Empty, too long, not text, or with characters that nobody can see.
    BadName = 32,
    NobodyInvited = 33,
    /// The card has another mix by now than the one this was signed for.
    MixMoved = 34,
}

#[contracttype]
enum Key {
    BasketWasm,
    Count,
    Card(u32),
    /// The name somebody goes by.
    Name(Address),
}

#[contracttype]
#[derive(Clone)]
struct Card {
    name: String,
    look: u32,
    maker: Address,
    manager: Address,
    invited: Option<Address>,
    /// How many mixes there were. The current one is the last.
    mix: u32,
}

/// A card as a page shows it. `made`, `supply`, `holders` and `components` are those of the current mix. Names nobody signed are
/// empty.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Row {
    pub number: u32,
    pub name: String,
    pub look: u32,
    pub maker: Address,
    pub maker_name: String,
    pub manager: Address,
    pub manager_name: String,
    pub invited: Option<Address>,
    pub mix: u32,
    pub basket: Address,
    pub made: u64,
    pub supply: i128,
    pub holders: u32,
    pub components: Vec<Component>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Mix {
    pub basket: Address,
    pub since: u64,
    pub components: Vec<Component>,
}

/// The same as in the basket.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Place {
    pub number: u32,
    pub mix: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct Summary {
    pub made: u64,
    pub supply: i128,
    pub holders: u32,
    pub components: Vec<Component>,
}

#[allow(dead_code)]
#[contractclient(name = "BasketClient")]
trait Basket {
    fn card(e: Env) -> Place;
    fn summary(e: Env) -> Summary;
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Publish {
    #[topic]
    pub number: u32,
    #[topic]
    pub maker: Address,
    pub name: String,
    pub basket: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Change {
    #[topic]
    pub number: u32,
    pub manager: Address,
    pub mix: u32,
    pub basket: Address,
}

/// Who manages a card now, and who may take over.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Manage {
    #[topic]
    pub number: u32,
    pub manager: Address,
    pub invited: Option<Address>,
}

#[contract]
pub struct Book;

#[contractimpl]
impl Book {
    pub fn __constructor(e: &Env, basket_wasm: BytesN<32>) {
        e.storage().instance().set(&Key::BasketWasm, &basket_wasm);
    }

    /// Publishes a card with its first mix, and returns its number. `look` is for the page that draws the card, and means nothing
    /// here. Two people who publish in the same moment get in each
    /// other's way: the second transaction fails, because the number it had in mind is taken, and has to be sent again.
    pub fn publish(e: &Env, maker: Address, name: String, look: u32, components: Vec<Component>) -> u32 {
        maker.require_auth();
        keep_alive(e);
        check_name(e, &name, 48);
        let number = Self::count(e) + 1;
        e.storage().instance().set(&Key::Count, &number);
        let card =
            Card { name: name.clone(), look, maker: maker.clone(), manager: maker.clone(), invited: None, mix: 1 };
        save(e, number, &card);
        let basket = make(e, number, 1, components);
        Publish { number, maker, name, basket }.publish(e);
        number
    }

    /// The manager offers a new mix, as number `mix` of the card. It is a new basket. Who holds an older one keeps all of it, and
    /// decides alone what to do. Naming the number keeps changes in the order they were signed.
    pub fn change(e: &Env, number: u32, mix: u32, components: Vec<Component>) -> Address {
        let mut card = load(e, number);
        card.manager.require_auth();
        keep_alive(e);
        card.mix += 1;
        same_mix(e, mix, card.mix);
        save(e, number, &card);
        let basket = make(e, number, mix, components);
        Change { number, manager: card.manager, mix, basket: basket.clone() }.publish(e);
        basket
    }

    /// The maker invites somebody to manage the card. Until they accept, the manager stays. Naming the maker takes the role back
    /// at once. An open invitation is replaced.
    pub fn assign(e: &Env, number: u32, manager: Address) {
        let mut card = load(e, number);
        card.maker.require_auth();
        if manager == card.maker {
            card.manager = manager.clone();
        }
        card.invited = (manager != card.manager).then_some(manager);
        manage(e, number, card);
    }

    /// The invited person takes over the card with the mix they saw. Otherwise a maker could change it before the answer lands,
    /// and show a name under a mix its owner never agreed to.
    pub fn accept(e: &Env, number: u32, mix: u32) {
        let mut card = load(e, number);
        let Some(invited) = card.invited else { panic_with_error!(e, BookError::NobodyInvited) };
        invited.require_auth();
        same_mix(e, mix, card.mix);
        card.manager = invited;
        card.invited = None;
        manage(e, number, card);
    }

    /// The manager gives the role back to the maker.
    pub fn resign(e: &Env, number: u32) {
        let mut card = load(e, number);
        card.manager.require_auth();
        card.manager = card.maker.clone();
        manage(e, number, card);
    }

    /// Sets the name `who` goes by. Names are not unique, so a page should show the address too.
    pub fn sign_as(e: &Env, who: Address, name: String) {
        who.require_auth();
        keep_alive(e);
        check_name(e, &name, 32);
        e.storage().persistent().set(&Key::Name(who), &name);
    }

    /// How many cards there are. They have the numbers 1 to this.
    pub fn count(e: &Env) -> u32 {
        e.storage().instance().get(&Key::Count).unwrap_or(0)
    }

    pub fn card(e: &Env, number: u32) -> Row {
        row(e, number)
    }

    pub fn name_of(e: &Env, who: Address) -> String {
        e.storage().persistent().get(&Key::Name(who)).unwrap_or_else(|| String::from_str(e, ""))
    }

    pub fn basket_of(e: &Env, number: u32, mix: u32) -> Address {
        if mix == 0 || mix > load(e, number).mix {
            panic_with_error!(e, BookError::NoSuchMix);
        }
        deployer(e, number, mix).deployed_address()
    }

    /// True only for the baskets of this book: the same code can be put elsewhere, but not at the address of its card and mix.
    pub fn is_basket(e: &Env, address: Address) -> bool {
        keep_alive(e); // one-tap asks this for every purchase, which is what keeps the book alive
        let ours = Executable::Wasm(basket_wasm(e));
        // Only our own code is ever called. It can still sit on junk that somebody stored before switching to our code.
        address.executable() == Some(ours)
            && matches!(BasketClient::new(e, &address).try_card(),
                Ok(Ok(place)) if deployer(e, place.number, place.mix).deployed_address() == address)
    }

    /// Up to `limit` mixes of a card, oldest first, from mix `first` up.
    pub fn mixes(e: &Env, number: u32, first: u32, limit: u32) -> Vec<Mix> {
        let mut out = Vec::new(e);
        for mix in (first.max(1)..=load(e, number).mix).take(limit as usize) {
            let basket = deployer(e, number, mix).deployed_address();
            let Summary { made, components, .. } = BasketClient::new(e, &basket).summary();
            out.push_back(Mix { basket, since: made, components });
        }
        out
    }

    /// Up to `limit` cards, newest first, from number `last` down.
    pub fn page(e: &Env, last: u32, limit: u32) -> Vec<Row> {
        let mut out = Vec::new(e);
        for number in (1..=last.min(Self::count(e))).rev().take(limit as usize) {
            out.push_back(row(e, number));
        }
        out
    }
}

fn row(e: &Env, number: u32) -> Row {
    let Card { name, look, maker, manager, invited, mix } = load(e, number);
    let basket = deployer(e, number, mix).deployed_address();
    let Summary { made, supply, holders, components } = BasketClient::new(e, &basket).summary();
    let (maker_name, manager_name) = (Book::name_of(e, maker.clone()), Book::name_of(e, manager.clone()));
    Row {
        number,
        name,
        look,
        maker,
        maker_name,
        manager,
        manager_name,
        invited,
        mix,
        basket,
        made,
        supply,
        holders,
        components,
    }
}

fn make(e: &Env, number: u32, mix: u32, components: Vec<Component>) -> Address {
    recipe::check(e, &components); // the basket checks too, but its error would not come through
    let code = ContractExecutable::Wasm(basket_wasm(e));
    deployer(e, number, mix).deploy_contract(code, (components, Place { number, mix }))
}

fn deployer(e: &Env, number: u32, mix: u32) -> DeployerWithAddress {
    let mut salt = [0; 32];
    salt[..4].copy_from_slice(&number.to_be_bytes());
    salt[4..8].copy_from_slice(&mix.to_be_bytes());
    e.deployer().with_current_contract(BytesN::from_array(e, &salt))
}

fn basket_wasm(e: &Env) -> BytesN<32> {
    e.storage().instance().get(&Key::BasketWasm).unwrap()
}

fn load(e: &Env, number: u32) -> Card {
    e.storage().persistent().get(&Key::Card(number)).unwrap_or_else(|| panic_with_error!(e, BookError::NoSuchCard))
}

fn save(e: &Env, number: u32, card: &Card) {
    e.storage().persistent().set(&Key::Card(number), card);
}

fn manage(e: &Env, number: u32, card: Card) {
    keep_alive(e);
    save(e, number, &card);
    Manage { number, manager: card.manager, invited: card.invited }.publish(e);
}

fn same_mix(e: &Env, signed: u32, actual: u32) {
    if signed != actual {
        panic_with_error!(e, BookError::MixMoved);
    }
}

fn check_name(e: &Env, name: &String, most: usize) {
    let (mut buffer, length) = ([0; 48], name.len() as usize);
    if length == 0 || length > most {
        panic_with_error!(e, BookError::BadName);
    }
    name.copy_into_slice(&mut buffer[..length]);
    let good = |text: &str| !text.trim().is_empty() && !text.chars().any(|c| c.is_control() || unseen(c));
    if !core::str::from_utf8(&buffer[..length]).is_ok_and(good) {
        panic_with_error!(e, BookError::BadName);
    }
}

/// Characters that show nothing or turn the text around them. The joiners stay, because Hindi and emoji need them.
fn unseen(c: char) -> bool {
    matches!(c, '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{3164}' | '\u{feff}')
}
