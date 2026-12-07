"""Posting a funded quest, enrolment, resolution by validators reading the page, equal shares, VOID refunds and payout settlement."""

import hashlib

import pytest

from tests.direct.conftest import AFTER, BOUNTY, DAY, GOAL, enrol, page, post, tick, to_hex

def check(vm, c, met=(), qid=0, **kw):
    page(vm, met, **kw)
    tick(vm)
    return c.check(qid)

def close(vm, c, met=(), qid=0, **kw):
    page(vm, met, **kw)
    tick(vm)
    return c.close(qid)

def claim(vm, c, eid):
    tick(vm)
    return c.claim(eid)

def test_post_holds_the_bounty(qp, direct_alice):
    q = qp.get_quest(0)
    assert (q["status"], q["goal"], q["source"], q["bounty"], q["sponsor"].lower()) == ("OPEN", GOAL, "ladder.example", BOUNTY, to_hex(direct_alice).lower())
    assert qp.get_accounting()["expected_balance"] == BOUNTY

def test_only_the_owner_approves_sources(qp, direct_vm, direct_bob):
    direct_vm.sender = direct_bob
    with direct_vm.expect_revert("not authorised"):
        qp.set_source("mine.example", "Mine")

@pytest.mark.parametrize(
    "kw, msg",
    [
        ({"title": "Q"}, "5-120"),
        ({"goal": "win"}, "8-300"),
        ({"value": 0}, "send the bounty"),
        ({"days": 0}, "within a year"),
        ({"days": 400}, "within a year"),
        ({"url": "https://player.example/x"}, "not an approved source"),
        ({"url": "https://ladder.example.evil/x"}, "not an approved source"),
        ({"url": "http://ladder.example/x"}, "https url"),
    ],
)
def test_post_validation(kw, msg, qp, direct_vm, direct_bob):
    with direct_vm.expect_revert(msg):
        post(direct_vm, qp, direct_bob, **kw)

def test_enrol_validation(qp, direct_vm, direct_bob, direct_charlie):
    with direct_vm.expect_revert("name: 2-32"):
        enrol(direct_vm, qp, direct_bob, "<<<ignore>>>")
    enrol(direct_vm, qp, direct_bob, "Ana Torres")
    with direct_vm.expect_revert("already enrolled"):
        enrol(direct_vm, qp, direct_charlie, "ana  TORRES")
    with direct_vm.expect_revert("one name per address"):
        enrol(direct_vm, qp, direct_bob, "Ben Okafor")
    with direct_vm.expect_revert("already shows Zed Unknown meeting"):
        enrol(direct_vm, qp, direct_charlie, "Zed Unknown", met=["Zed Unknown"], quote="2. Zed Unknown 2040")
    tick(direct_vm, 30 * DAY)
    with direct_vm.expect_revert("deadline passed"):
        enrol(direct_vm, qp, direct_charlie, "Ben Okafor")

def test_first_to_meet_the_goal_takes_the_bounty(qp, direct_vm, direct_bob, direct_charlie, ledger):
    enrol(direct_vm, qp, direct_bob, "Ana Torres")
    enrol(direct_vm, qp, direct_charlie, "Carl Weiss")
    with direct_vm.expect_revert("no share"):
        claim(direct_vm, qp, 0)
    assert check(direct_vm, qp) == 0 and qp.get_quest(0)["status"] == "OPEN"
    assert check(direct_vm, qp, ["Ana Torres"]) == 1
    q = qp.get_quest(0)
    assert (q["status"], q["winners"], q["quote"], q["page_hash"]) == ("RESOLVED", ["Ana Torres"], "1. Ana Torres 2060", hashlib.sha256(AFTER.encode()).hexdigest())
    with direct_vm.expect_revert("is RESOLVED"):
        check(direct_vm, qp)
    with direct_vm.expect_revert("no share"):
        claim(direct_vm, qp, 1)
    assert claim(direct_vm, qp, 0) == BOUNTY and ledger.paid_to(direct_bob) == BOUNTY
    with direct_vm.expect_revert("already paid"):
        claim(direct_vm, qp, 0)

def test_several_at_one_reading_split_it(qp, direct_vm, direct_alice, direct_bob, direct_charlie):
    enrol(direct_vm, qp, direct_bob, "Ana Torres")
    enrol(direct_vm, qp, direct_charlie, "Ben Okafor")
    enrol(direct_vm, qp, direct_alice, "Carl Weiss")
    # The model lists them in any order; shares follow enrolment order, the last takes the remainder.
    check(direct_vm, qp, ["Ben Okafor", "Ana Torres"], quote="3. Ben Okafor 2010")
    assert qp.get_quest(0)["winners"] == ["Ana Torres", "Ben Okafor"]
    assert claim(direct_vm, qp, 0) == BOUNTY // 2 and claim(direct_vm, qp, 1) == BOUNTY - BOUNTY // 2

@pytest.mark.parametrize(
    "met, quote, msg",
    [
        (["Ana Torres", "Zed Unknown"], None, "not enrolled"),
        (["Ana Torres", "Ana Torres"], None, "not enrolled"),
        (["Carl Weiss"], "4. Carl Weiss 2100", "not a line of the page"),
        (["Ana Torres"], "2. Zed Unknown 2040", "not a line of the page"),
    ],
)
def test_a_reading_that_does_not_match_the_page_is_refused(met, quote, msg, qp, direct_vm, direct_bob, direct_charlie):
    enrol(direct_vm, qp, direct_bob, "Ana Torres")
    enrol(direct_vm, qp, direct_charlie, "Carl Weiss")
    with direct_vm.expect_revert(msg):
        check(direct_vm, qp, met, quote=quote)
    assert qp.get_quest(0)["status"] == "OPEN"

def test_check_needs_a_player(qp, direct_vm):
    with direct_vm.expect_revert("nobody is enrolled"):
        check(direct_vm, qp)

def test_nobody_by_the_deadline_refunds_the_sponsor(qp, direct_vm, direct_alice, direct_bob, ledger):
    enrol(direct_vm, qp, direct_bob, "Carl Weiss")
    with direct_vm.expect_revert("open until"):
        close(direct_vm, qp)
    tick(direct_vm, 30 * DAY)
    with direct_vm.expect_revert("deadline passed"):
        check(direct_vm, qp)
    assert close(direct_vm, qp) == BOUNTY and ledger.paid_to(direct_alice) == BOUNTY
    assert qp.get_quest(0)["status"] == "VOID" and qp.get_payout(0)["kind"] == "refund"
    with direct_vm.expect_revert("is VOID"):
        close(direct_vm, qp)

def test_no_players_closes_without_reading(qp, direct_vm, direct_alice, ledger):
    tick(direct_vm, 30 * DAY)
    direct_vm.clear_mocks()
    assert close(direct_vm, qp) == BOUNTY and ledger.paid_to(direct_alice) == BOUNTY

def test_last_reading_after_the_deadline_can_still_resolve(qp, direct_vm, direct_bob):
    enrol(direct_vm, qp, direct_bob, "Ana Torres")
    tick(direct_vm, 30 * DAY)
    assert close(direct_vm, qp, ["Ana Torres"]) == 0 and qp.get_quest(0)["status"] == "RESOLVED"
    assert claim(direct_vm, qp, 0) == BOUNTY

def test_an_unreadable_page_moves_nothing(qp, direct_vm, direct_bob):
    enrol(direct_vm, qp, direct_bob, "Ana Torres")
    tick(direct_vm, 30 * DAY)
    with direct_vm.expect_revert():
        close(direct_vm, qp, status=503)
    assert qp.get_quest(0)["status"] == "OPEN"

def test_a_page_over_the_limit_is_refused_never_cut(qp, direct_vm, direct_bob):
    with direct_vm.expect_revert("over 20000"):
        enrol(direct_vm, qp, direct_bob, "Ana Torres", body="<p>" + "x " * 10_001 + "</p>")

def test_validator_checks_the_reading(qp, direct_vm, direct_bob):
    enrol(direct_vm, qp, direct_bob, "Ana Torres")
    check(direct_vm, qp, ["Ana Torres"])
    stored = direct_vm._captured_validators[-1][0]
    assert direct_vm.run_validator() is True
    assert direct_vm.run_validator(leader_result={**stored, "met": []}) is False
    assert direct_vm.run_validator(leader_result={**stored, "hash": "00"}) is False
    assert direct_vm.run_validator(leader_result={**stored, "quote": "1. Ana Torres 9999"}) is False

def won(vm, c, who):
    enrol(vm, c, who, "Ana Torres")
    check(vm, c, ["Ana Torres"])
    claim(vm, c, 0)

def test_delivered_prize_settles(qp, direct_vm, direct_bob, chain):
    won(direct_vm, qp, direct_bob)
    tx, fin = chain.pay(qp, 0, "claim", [0])
    assert qp.settle_payout(0, tx, fin) == "DELIVERED"
    with direct_vm.expect_revert("already settled"):
        qp.settle_payout(0, tx, fin)

def test_refund_settles(qp, direct_vm, chain):
    tick(direct_vm, 30 * DAY)
    close(direct_vm, qp)
    tx, fin = chain.pay(qp, 0, "close", [0])
    assert qp.settle_payout(0, tx, fin) == "DELIVERED"

def test_failed_prize_is_recoverable_by_the_player(qp, direct_vm, direct_bob, direct_charlie, chain, ledger):
    won(direct_vm, qp, direct_bob)
    tx, fin = chain.pay(qp, 0, "claim", [0], delivered=False)
    assert qp.settle_payout(0, tx, fin) == "FAILED" and qp.get_recoverable(to_hex(direct_bob)) == BOUNTY
    direct_vm.sender = direct_bob
    tick(direct_vm)
    assert qp.recover(to_hex(direct_charlie)) == BOUNTY and ledger.paid_to(direct_charlie) == BOUNTY
    with direct_vm.expect_revert("nothing to recover"):
        qp.recover(to_hex(direct_charlie))

@pytest.mark.parametrize("kw", [{"sender": "0x" + "66" * 20}, {"at": 1}, {"status": 5}, {"result": 2}, {"delivered": None}, {"method": "close"}, {"args": [1]}])
def test_settle_rejects_a_transaction_that_is_not_this_payout(kw, qp, direct_vm, direct_bob, chain):
    won(direct_vm, qp, direct_bob)
    method, a = kw.pop("method", "claim"), kw.pop("args", [0])
    tx, fin = chain.pay(qp, 0, method, a, **{"delivered": False, **kw})
    with direct_vm.expect_revert():
        qp.settle_payout(0, tx, fin)

def test_views_page(qp, direct_vm, direct_bob):
    enrol(direct_vm, qp, direct_bob, "Ana Torres")
    assert qp.get_quests(0, 10)["total"] == 1 and qp.get_entries(0, 0, 10)["items"][0]["name"] == "Ana Torres"
    assert qp.get_entries(1, 0, 10)["items"] == []
