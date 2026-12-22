//! From an independent review: random attacks on two nested baskets with one hostile slot. The passive holder must never lose anything.
use cairn_tests::*;
use proptest::prelude::*;
use soroban_sdk::{testutils::Address as _, Address, Vec};

#[derive(Clone, Debug)]
enum Op {
    /// basket, payer, receiver, shares
    Mint(usize, usize, usize, i128),
    /// basket, holder, receiver (3 = the inner basket, 4 = the outer basket), part of the balance, skips
    Redeem(usize, usize, usize, u8, u8),
    /// basket, holder, token, part of the claim
    Collect(usize, usize, usize, u8),
    Burn(usize, usize, u8),
    BurnFrom(usize, usize, usize, u8),
    Send(usize, usize, usize, u8),
    Gift(usize, usize, i128),
    Claw(usize, usize, u8),
    Mood(u8),
}

fn amount() -> impl Strategy<Value = i128> {
    prop_oneof![1..4i128, 1..5_000i128, 1..60 * ONE]
}

fn op() -> impl Strategy<Value = Op> {
    let (d, w) = (0..2usize, 1..4usize); // person 0 never acts
    prop_oneof![
        6 => (d.clone(), w.clone(), 0..5usize, amount()).prop_map(|(d, a, b, s)| Op::Mint(d, a, b, s)),
        6 => (d.clone(), w.clone(), 0..6usize, 1..=255u8, 0..8u8).prop_map(|(d, a, b, p, s)| Op::Redeem(d, a, b, p, s)),
        4 => (d.clone(), w.clone(), 0..3usize, 1..=255u8).prop_map(|(d, a, t, p)| Op::Collect(d, a, t, p)),
        1 => (d.clone(), w.clone(), 1..=255u8).prop_map(|(d, a, p)| Op::Burn(d, a, p)),
        1 => (d.clone(), w.clone(), w.clone(), 1..=255u8).prop_map(|(d, a, b, p)| Op::BurnFrom(d, a, b, p)),
        1 => (d.clone(), w.clone(), 0..6usize, 1..=255u8).prop_map(|(d, a, b, p)| Op::Send(d, a, b, p)),
        2 => (d.clone(), 0..2usize, amount()).prop_map(|(d, t, a)| Op::Gift(d, t, a)),
        1 => (d, 0..2usize, 1..=255u8).prop_map(|(d, t, p)| Op::Claw(d, t, p)),
        4 => (0..6u8).prop_map(Op::Mood),
    ]
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 6, failure_persistence: None, ..Default::default() })]

    #[test]
    fn nobody_moves_the_value_of_someone_who_does_nothing(
        units in [1..5 * ONE, 1..1_000i128, 1..100 * ONE, 1..5 * ONE],
        ops in prop::collection::vec(op(), 1..45),
        first in amount(),
    ) {
        let e = env();
        let t = assets(&e, 2);
        let bad = e.register(Hostile, ());
        let hostile = HostileClient::new(&e, &bad);
        let inner = new_basket(&e, &recipe_of(&e, &[(&t[0], units[0]), (&t[1], units[1]), (&bad, units[2])]));
        let outer = new_basket(&e, &recipe_of(&e, &[(&inner.address, units[3]), (&t[0], units[1])]));
        let baskets = [&inner, &outer];
        let mut who: std::vec::Vec<Address> = (0..4).map(|_| Address::generate(&e)).collect();
        for w in &who {
            t.iter().for_each(|a| give(&e, a, w, 10_000_000 * ONE));
            hostile.give(w, &(10_000_000 * ONE));
        }
        who.extend([inner.address.clone(), outer.address.clone()]);
        for w in &who[..4] {
            inner.mint(w, w, &(first * 20 + 7 * units[3]));
        }
        for d in baskets { d.mint(&who[0], &who[0], &first); }
        let world = |token: &Address| who.iter().map(|w| held(&e, token, w)).sum::<i128>();

        // Per basket and honest token: what the basket holds and how many shares have a right to it.
        let honest: [std::vec::Vec<(Address, i128)>; 2] = baskets.map(|d| {
            d.components().iter().filter(|c| c.token != bad).map(|c| (c.token, c.units)).collect()
        });
        let entitled = |d: usize, token: &Address| {
            baskets[d].total_supply()
                + who.iter().map(|w| baskets[d].claims(w).iter().filter(|c| c.token == *token).map(|c| c.shares).sum::<i128>()).sum::<i128>()
        };
        let books = || -> std::vec::Vec<(usize, Address, i128, i128, i128)> {
            (0..2).flat_map(|d| honest[d].iter().map(|(tok, u)| (d, tok.clone(), *u, held(&e, tok, &baskets[d].address), entitled(d, tok))).collect::<std::vec::Vec<_>>()).collect()
        };
        let worth = |b: &(usize, Address, i128, i128, i128)| {
            let s = baskets[b.0].balance(&who[0]);
            let full = s * b.2 / ONE;
            if b.3 * ONE < b.2 * b.4 { s * b.3 / b.4 } else { full }
        };

        for op in ops {
            hostile.set(&Mood::Honest, &inner.address);
            let before = books();
            let mine: std::vec::Vec<i128> = before.iter().map(worth).collect();
            let sums: std::vec::Vec<i128> = t.iter().map(world).collect();
            let part = |d: usize, a: usize, p: u8| baskets[d].balance(&who[a]) * p as i128 / 255;
            let mut moved = [0i128; 2];
            let mut clawed = None;
            match op {
                Op::Mood(m) => {
                    // A hostile step: whatever it does, somebody redeems and mints in the middle of it.
                    let mood = [Mood::TakesACut, Mood::MovesNothing, Mood::ClaimsToHoldALot, Mood::ClaimsToHoldNothing, Mood::Broken, Mood::Reenters][m as usize];
                    hostile.set(&mood, &inner.address);
                    let _ = inner.try_mint(&who[1], &who[2], &ONE);
                    let s = part(0, 1, 60);
                    if s > 0 { let _ = inner.try_redeem(&who[1], &who[2], &s, &none(&e)); }
                    let _ = collect_all(&inner, &who[1], &bad);
                    hostile.set(&Mood::Honest, &inner.address);
                }
                Op::Mint(d, a, b, s) => { let _ = baskets[d].try_mint(&who[a], &who[b], &s); }
                Op::Redeem(d, a, b, p, mask) => {
                    let s = part(d, a, p);
                    let skip = Vec::from_iter(&e, baskets[d].components().iter().enumerate().filter(|(i, _)| mask >> i & 1 == 1).map(|(_, c)| c.token));
                    if s > 0 { let _ = baskets[d].try_redeem(&who[a], &who[b], &s, &skip); }
                }
                Op::Collect(d, a, i, p) => {
                    if let Some(c) = baskets[d].claims(&who[a]).get(i as u32) {
                        let _ = baskets[d].try_collect(&who[a], &c.token, &(c.shares * p as i128 / 255), &0);
                    }
                }
                Op::Burn(d, a, p) => { let s = part(d, a, p); if s > 0 { baskets[d].burn(&who[a], &s); } }
                Op::BurnFrom(d, a, b, p) => {
                    let s = part(d, a, p);
                    if s > 0 { baskets[d].approve(&who[a], &who[b], &s, &2_000); baskets[d].burn_from(&who[b], &who[a], &s); }
                }
                Op::Send(d, a, b, p) => baskets[d].transfer(&who[a], &who[b], &part(d, a, p)),
                Op::Gift(d, i, a) => { give(&e, &t[i], &baskets[d].address, a); moved[i] = a; }
                Op::Claw(d, i, p) => {
                    let a = held(&e, &t[i], &baskets[d].address) * p as i128 / 255;
                    if a > 0 { claw(&e, &t[i], &baskets[d].address, a); moved[i] = -a; clawed = Some((d, t[i].clone())); }
                }
            }
            for i in 0..2 { prop_assert_eq!(world(&t[i]), sums[i] + moved[i], "tokens appeared or vanished"); }
            let after = books();
            for ((b, a), was) in before.iter().zip(&after).zip(&mine) {
                let row = baskets[b.0].backing().iter().find(|x| x.token == b.1).unwrap();
                prop_assert_eq!(row.required, (b.2 * a.4 + ONE - 1) / ONE);
                if clawed.as_ref() == Some(&(b.0, b.1.clone())) { continue; }
                prop_assert!(worth(a) >= *was, "basket {} lost value: {:?} -> {:?}", b.0, b, a);
                let whole = a.3 * ONE >= a.2 * a.4;
                prop_assert!(whole || a.4 == 0 || a.3 * b.4 >= b.3 * a.4, "worse for those who stay");
            }
        }

        // Everybody can leave, hostile slot or not, and is paid what the books say.
        hostile.set(&Mood::Broken, &inner.address);
        for d in [1, 0] {
            for w in &who[..4] {
                let s = baskets[d].balance(w);
                if s > 0 { baskets[d].redeem(w, w, &s, &short_of(baskets[d])); }
            }
        }
    }
}
