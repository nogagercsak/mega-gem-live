# one live table: who is sitting at it, the lobby settings, and the running game.
# nothing in here touches the network, so it can be tested on its own.
# a "connection" is any object with a send(message) method.
import random
import secrets
import time
import constants
from bot import PersonSeat, makeBots
from game import Game

takeoverSeconds = 8    # how long a dropped player has before a bot plays for them
hostSeconds = 30       # how long a dropped host has before the next player can host
lobbySeconds = 120     # how long a dropped player keeps their place in the lobby
revealSeconds = 3      # extra time on the timer while browsers animate the last round
emptyRoomSeconds = 600 # how long a room with nobody connected is kept


class RoomError(Exception):
    # a problem worth showing to the player
    pass


class Person:
    def __init__(self, name):
        self.name = name
        self.token = secrets.token_urlsafe(16) # proves who they are when they reconnect
        self.connection = None
        self.droppedAt = None
        self.seat = None # their PersonSeat while a game is running

    def goneFor(self, now):
        if self.connection is not None:
            return 0
        return now - self.droppedAt


class Room:
    def __init__(self, code, clock=time.monotonic):
        self.code = code
        self.clock = clock
        self.people = []
        self.settings = {'chart': 'A', 'difficulty': 2, 'tableSize': 4, 'timer': 0}
        self.game = None # None while in the lobby
        self.deadline = None
        self.turnKey = None # which turn the deadline belongs to
        self.emptySince = clock()

    ############################################################
    # people coming and going
    ############################################################

    def join(self, name, connection):
        if self.game is not None:
            raise RoomError('That game has already started.')
        if len(self.people) >= self.settings['tableSize']:
            raise RoomError('That table is full. The host can add a seat.')
        person = Person(self.uniqueName(name))
        self.people.append(person)
        self.connect(person, connection)
        return person

    def uniqueName(self, name):
        name = ' '.join(str(name).split())[:constants.maxNameLength].strip()
        name = ''.join(c for c in name if c.isprintable())
        if name == '':
            raise RoomError('Enter a name first.')
        taken = [person.name.lower() for person in self.people]
        taken += [botName.lower() for botName in constants.botNames]
        result = name
        number = 2
        while result.lower() in taken:
            suffix = f' {number}'
            result = name[:constants.maxNameLength - len(suffix)] + suffix
            number += 1
        return result

    def findPerson(self, token):
        for person in self.people:
            if isinstance(token, str) and secrets.compare_digest(person.token.encode(), token.encode()):
                return person
        return None

    def connect(self, person, connection):
        old = person.connection
        if old is not None and old is not connection:
            old.send({'type': 'replaced'}) # same seat opened somewhere else
        person.connection = connection
        person.droppedAt = None
        self.emptySince = None
        if person.seat is not None:
            person.seat.isHuman = True
        self.update()

    def disconnect(self, person, connection):
        # ignore the closing of a connection that was already replaced
        if person.connection is not connection:
            return
        person.connection = None
        person.droppedAt = self.clock()
        if not self.anyoneConnected():
            self.emptySince = self.clock()
        self.update()

    def leave(self, person):
        # leaving is final: a bot keeps the seat for the rest of the game
        if person.seat is not None:
            person.seat.isHuman = False
        self.people.remove(person)
        person.connection = None
        if not self.anyoneConnected():
            self.emptySince = self.clock()
        self.update()

    def anyoneConnected(self):
        return any(person.connection is not None for person in self.people)

    def isFinished(self):
        # safe to forget about this room
        if len(self.people) == 0:
            return True
        return self.emptySince is not None and self.clock() - self.emptySince > emptyRoomSeconds

    def host(self):
        # the first person to join, unless they have been gone a while
        now = self.clock()
        for person in self.people:
            if person.goneFor(now) <= hostSeconds:
                return person
        return self.people[0] if self.people else None

    ############################################################
    # lobby
    ############################################################

    def requireHost(self, person):
        if person is not self.host():
            raise RoomError('Only the host can do that.')

    def changeSetting(self, person, name, value):
        self.requireHost(person)
        if self.game is not None:
            raise RoomError('The game has already started.')
        allowed = {
            'chart': constants.chartLetters,
            'difficulty': constants.difficultyLevels,
            'tableSize': constants.tableSizes,
            'timer': constants.timerChoices
        }
        if name not in allowed or type(value) not in (int, str) or value not in allowed[name]:
            raise RoomError('That is not a valid setting.')
        if name == 'tableSize' and value < len(self.people):
            raise RoomError('There are more people than that at the table.')
        self.settings[name] = value
        self.update()

    def start(self, person):
        self.requireHost(person)
        if self.game is not None:
            raise RoomError('The game has already started.')
        seats = []
        for someone in self.people:
            someone.seat = PersonSeat(someone.name)
            seats.append(someone.seat)
        seats += makeBots(self.settings['difficulty'], self.settings['tableSize'] - len(seats))
        random.shuffle(seats) # seat order breaks ties, so don't always favor the same people
        self.game = Game(seats, self.settings['chart'])
        self.update()

    def backToLobby(self, person):
        self.requireHost(person)
        if self.game is None or self.game.phase != 'gameOver':
            raise RoomError('The game is not over yet.')
        self.game = None
        for someone in self.people:
            someone.seat = None
        self.update()

    ############################################################
    # playing
    ############################################################

    def checkTurn(self, person, roundNumber, phase):
        # the round number stops a double-click from bidding on the next card too
        game = self.game
        if game is None or game.phase != phase or game.roundNumber != roundNumber:
            return None
        index = game.players.index(person.seat)
        return index if index in game.waitingFor() else None

    def bid(self, person, roundNumber, amount):
        index = self.checkTurn(person, roundNumber, 'bidding')
        if index is None:
            return
        if type(amount) is not int or not self.game.setBid(index, amount):
            most = person.seat.maxBid(self.game.currentAuction)
            raise RoomError(f'You can only bid up to ${most}')
        self.update()

    def reveal(self, person, roundNumber, color):
        if self.checkTurn(person, roundNumber, 'chooseGem') is None:
            return
        if color not in person.seat.hand:
            raise RoomError('Pick a gem from your hand.')
        self.game.revealGem(color)
        self.update()

    def advance(self):
        # play every move that doesn't need a person
        game = self.game
        while game.phase != 'gameOver' and len(game.waitingFor()) == 0:
            if not any(player.isHuman for player in game.players):
                return # everyone is away, so pause instead of letting bots finish the game
            if game.phase == 'bidding':
                game.makeBotBids()
                game.resolveAuction(game.findWinningBid())
            else: # an absent player won and has to reveal
                winner = game.players[game.lastWinnerIndex]
                game.revealGem(winner.chooseGemToReveal(game))

    def playForSlowPlayers(self):
        game = self.game
        for index in game.waitingFor():
            if game.phase == 'bidding':
                game.setBid(index, 0)
            else:
                game.revealGem(random.choice(game.players[index].hand))

    def restartClock(self):
        # a new turn gets a fresh timer; no timer while the table is empty
        game = self.game
        running = (game is not None and game.phase != 'gameOver' and self.settings['timer'] > 0
                   and self.anyoneConnected())
        if not running:
            self.deadline = None
            self.turnKey = None
        elif self.turnKey != (game.roundNumber, game.phase):
            self.turnKey = (game.roundNumber, game.phase)
            self.deadline = self.clock() + self.settings['timer']
            if game.lastRound is not None:
                self.deadline += revealSeconds

    def tick(self):
        # called about twice a second by the server
        now = self.clock()
        changed = False
        if self.game is None:
            for person in list(self.people):
                if person.goneFor(now) > lobbySeconds and self.anyoneConnected():
                    self.people.remove(person)
                    changed = True
        else:
            for person in self.people:
                if person.seat.isHuman and person.goneFor(now) > takeoverSeconds:
                    person.seat.isHuman = False
                    changed = True
            if self.deadline is not None and now >= self.deadline:
                self.playForSlowPlayers()
                changed = True
        # the host can change just because time passed
        if self.people and self.lastHost is not self.host():
            changed = True
        if changed:
            self.update()

    ############################################################
    # telling everyone what they are allowed to see
    ############################################################

    lastHost = None

    def update(self):
        if self.game is not None:
            self.advance()
        self.restartClock()
        self.lastHost = self.host()
        for person in self.people:
            if person.connection is not None:
                person.connection.send(self.viewFor(person))

    def viewFor(self, person):
        view = {
            'type': 'state',
            'code': self.code,
            'settings': self.settings.copy(),
            'isHost': person is self.host(),
            'hostName': self.host().name,
            'people': [{'name': someone.name,
                        'you': someone is person,
                        'host': someone is self.host(),
                        'connected': someone.connection is not None} for someone in self.people],
            'game': None
        }
        if self.game is not None:
            view['game'] = self.gameViewFor(person)
        return view

    def gameViewFor(self, person):
        game = self.game
        you = game.players.index(person.seat)
        waiting = game.waitingFor()
        connected = [someone.seat for someone in self.people if someone.connection is not None]
        players = []
        for i in range(len(game.players)):
            player = game.players[i]
            isPerson = isinstance(player, PersonSeat)
            players.append({
                'name': player.name,
                'isBot': not isPerson,
                'away': isPerson and player not in connected,
                'coins': player.coins,
                'handSize': len(player.hand), # other hands stay secret, only the size is shared
                'collection': player.collection,
                'missions': player.missions,
                'loans': player.totalLoans(),
                'payout': player.totalInvestmentPayout(),
                'waiting': i in waiting,
                'score': game.getScore(player) if game.phase == 'gameOver' else None
            })
        # only your own bid is sent while bidding is still open
        yourBid = game.bids[you] if game.phase == 'bidding' else None
        timeLeft = None
        if self.deadline is not None:
            timeLeft = max(0, self.deadline - self.clock())
        return {
            'phase': game.phase,
            'round': game.roundNumber,
            'you': you,
            'hand': person.seat.hand,
            'yourBid': yourBid,
            'maxBid': person.seat.maxBid(game.currentAuction),
            'players': players,
            'auction': game.currentAuction,
            'auctionGems': game.auctionGems,
            'deckSize': len(game.gemDeck),
            'missions': game.missions,
            'display': game.valuedGems,
            'values': {color: game.gemValue(color) for color in constants.colors},
            'lastRound': game.lastRound,
            'timeLeft': timeLeft,
            'ranking': [game.players.index(p) for p in game.getRanking()] if game.phase == 'gameOver' else None
        }
