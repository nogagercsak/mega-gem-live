# run with: python -m unittest discover tests
import os
import random
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import room as roomModule
from room import Room, RoomError


class FakeClock:
    now = 1000

    def __call__(self):
        return self.now


class FakeConnection:
    def __init__(self):
        self.messages = []

    def send(self, message):
        self.messages.append(message)

    def game(self):
        return self.messages[-1]['game']


def makeTable(numPeople, tableSize, **settings):
    clock = FakeClock()
    room = Room('TEST', clock)
    room.settings['tableSize'] = tableSize
    people = [room.join(f'P{i}', FakeConnection()) for i in range(numPeople)]
    for name in settings:
        room.changeSetting(people[0], name, settings[name])
    return room, people, clock


def takeTurns(room, people):
    # every connected person who is being waited for makes a random legal move
    for person in people:
        if room.game.phase == 'gameOver' or person.connection is None:
            continue
        if room.game.players.index(person.seat) in room.game.waitingFor():
            number = room.game.roundNumber
            if room.game.phase == 'bidding':
                room.bid(person, number, random.randint(0, person.seat.maxBid(room.game.currentAuction)))
            else:
                room.reveal(person, number, random.choice(person.seat.hand))


class RoomTests(unittest.TestCase):

    def testEveryMixFinishes(self):
        for size in (3, 4, 5):
            for numPeople in range(1, size + 1):
                for difficulty in (1, 2, 3):
                    with self.subTest(size=size, people=numPeople, difficulty=difficulty):
                        room, people, clock = makeTable(numPeople, size, difficulty=difficulty)
                        room.start(people[0])
                        self.assertEqual(len(room.game.players), size)
                        for turn in range(200):
                            if room.game.phase == 'gameOver':
                                break
                            takeTurns(room, people)
                            for player in room.game.players:
                                self.assertGreaterEqual(player.coins, 0)
                        self.assertEqual(room.game.phase, 'gameOver')
                        gems = sum(room.game.valuedGems.values()) + sum(len(p.collection) for p in room.game.players)
                        self.assertEqual(gems, 30)
                        room.backToLobby(people[0])
                        room.start(people[0])

    def testSecretsStaySecret(self):
        room, people, clock = makeTable(2, 3)
        room.start(people[0])
        room.bid(people[0], 1, 7)
        view = people[1].connection.game()
        self.assertEqual(view['hand'], people[1].seat.hand)
        self.assertIsNone(view['yourBid'])
        self.assertNotIn('bids', view)
        for player in view['players']:
            self.assertNotIn('hand', player)
            self.assertNotIn('bid', player)
        self.assertEqual(people[0].connection.game()['yourBid'], 7)

    def testBidRules(self):
        room, people, clock = makeTable(2, 3)
        room.start(people[0])
        room.game.currentAuction = {'type': 'treasure', 'gems': 1}
        for bad in (-1, 36, 2.5, '3', None, True):
            with self.assertRaises(RoomError):
                room.bid(people[0], 1, bad)
        room.game.currentAuction = {'type': 'loan', 'amount': 10}
        room.bid(people[0], 1, 45)
        room.bid(people[0], 1, 0) # already bid, so this is ignored
        self.assertEqual(room.game.bids[room.game.players.index(people[0].seat)], 45)
        room.bid(people[1], 1, 0)
        self.assertEqual(room.game.phase, 'chooseGem')
        room.bid(people[1], 1, 5) # late click from the previous turn
        self.assertEqual(room.game.phase, 'chooseGem')

    def testOnlyWinnerReveals(self):
        room, people, clock = makeTable(3, 3)
        room.start(people[0])
        for amount, person in enumerate(people):
            room.bid(person, 1, amount)
        room.reveal(people[0], 1, people[0].seat.hand[0])
        self.assertEqual(room.game.phase, 'chooseGem')
        room.reveal(people[2], 1, people[2].seat.hand[0])
        self.assertEqual(room.game.roundNumber, 2)

    def testBotTakesOverAndGivesBack(self):
        room, people, clock = makeTable(2, 3)
        room.start(people[0])
        room.disconnect(people[1], people[1].connection)
        room.bid(people[0], 1, 35 if room.game.currentAuction['type'] != 'loan' else 40)
        self.assertEqual(room.game.phase, 'bidding') # still inside the grace period
        clock.now += roomModule.takeoverSeconds + 1
        room.tick()
        self.assertNotEqual((room.game.roundNumber, room.game.phase), (1, 'bidding'))
        room.connect(people[1], FakeConnection())
        self.assertTrue(people[1].seat.isHuman)
        for turn in range(200):
            if room.game.phase == 'gameOver':
                break
            takeTurns(room, people)
        self.assertEqual(room.game.phase, 'gameOver')

    def testPausesWhenEverybodyIsGone(self):
        room, people, clock = makeTable(2, 4, timer=20)
        room.start(people[0])
        for person in people:
            room.disconnect(person, person.connection)
        clock.now += 100
        room.tick()
        room.tick()
        self.assertEqual(room.game.roundNumber, 1)
        self.assertFalse(room.isFinished())
        room.connect(people[0], FakeConnection())
        self.assertEqual(room.deadline, clock.now + 20)
        room.disconnect(people[0], people[0].connection)
        clock.now += roomModule.emptyRoomSeconds + 1
        self.assertTrue(room.isFinished())

    def testTimer(self):
        room, people, clock = makeTable(2, 3, timer=20)
        room.start(people[0])
        clock.now += 19
        room.tick()
        self.assertEqual((room.game.roundNumber, room.game.phase), (1, 'bidding'))
        room.bid(people[0], 1, 30)
        self.assertEqual(room.deadline, 1020) # one person bidding doesn't add time
        clock.now += 1
        room.tick()
        self.assertEqual(room.game.lastRound['bids'][room.game.players.index(people[1].seat)], 0)
        for turn in range(200):
            clock.now += 21
            room.tick()
        self.assertEqual(room.game.phase, 'gameOver')
        self.assertIsNone(room.deadline)

    def testLeaving(self):
        room, people, clock = makeTable(3, 3)
        room.start(people[0])
        room.leave(people[0]) # the host leaves, so the next person hosts
        self.assertIs(room.host(), people[1])
        self.assertIsNone(room.findPerson(people[0].token))
        for turn in range(200):
            if room.game.phase == 'gameOver':
                break
            takeTurns(room, people[1:])
        room.backToLobby(people[1])
        self.assertEqual(len(room.people), 2)

    def testLobbyRules(self):
        room, people, clock = makeTable(3, 4)
        with self.assertRaises(RoomError):
            room.start(people[1])
        with self.assertRaises(RoomError):
            room.changeSetting(people[1], 'chart', 'B')
        for name, value in (('chart', 'Z'), ('timer', 1), ('tableSize', '4'), ('timer', False), ('nope', 1)):
            with self.assertRaises(RoomError):
                room.changeSetting(people[0], name, value)
        twin = room.join('p1', FakeConnection())
        self.assertEqual(twin.name, 'p1 2')
        with self.assertRaises(RoomError):
            room.changeSetting(people[0], 'tableSize', 3)
        with self.assertRaises(RoomError):
            room.join('extra', FakeConnection())
        room.changeSetting(people[0], 'tableSize', 5)
        self.assertEqual(room.join('Prue', FakeConnection()).name, 'Prue 2') # not mistaken for a bot

    def testSecondTabTakesTheSeat(self):
        room, people, clock = makeTable(1, 3)
        first = people[0].connection
        second = FakeConnection()
        room.connect(people[0], second)
        self.assertEqual(first.messages[-1]['type'], 'replaced')
        room.disconnect(people[0], first) # the old tab closing changes nothing
        self.assertIs(people[0].connection, second)


if __name__ == '__main__':
    unittest.main()
