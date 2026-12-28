import constants
import random
import cards

class Game:
    def __init__(self, players, valueChart):
        self.players = players
        self.valueChart = constants.valueCharts[valueChart]

        self.gemDeck = []
        self.auctionGems = []
        self.valuedGems = dict()
        self.auctionDeck = []
        self.currentAuction = None
        self.missions = []

        self.phase = 'setup'
        self.bids = []
        self.lastWinnerIndex = None
        self.lastRound = None
        self.roundNumber = 0

        self.setUpGame()
        self.startRound()
    
    def setUpGame(self):

        # set up the gemDeck
        for color in constants.colors:
            for i in range(6):
                self.gemDeck.append(color)
        random.shuffle(self.gemDeck)

        # set up valuedGem
        for color in constants.colors:
            self.valuedGems[color] = 0
      
        coinsPerPlayer = constants.setupTable[len(self.players)][0]
        gemsPerPlayer = constants.setupTable[len(self.players)][1]

        # distribute gems among players based off num of players
        for player in self.players:
            for i in range(gemsPerPlayer):
                player.addGem(self.gemDeck.pop())

        # distribute coins among players based off num of players
        for player in self.players:
            player.addCoins(coinsPerPlayer)

        # reveal 2 gems
        self.auctionGems.append(self.gemDeck.pop())
        self.auctionGems.append(self.gemDeck.pop())

        # build and shuffle auction deck
        for i in range(5):
            self.auctionDeck.append({'type': 'treasure', 'gems': 2})

        for i in range(12):
            self.auctionDeck.append({'type': 'treasure', 'gems': 1})

        for i in range(2):
            self.auctionDeck.append({'type': 'loan', 'amount': 20})

        for i in range(2):
            self.auctionDeck.append({'type': 'loan', 'amount': 10})

        for i in range(2):
            self.auctionDeck.append({'type': 'invest', 'amount': 10})

        for i in range(2):
            self.auctionDeck.append({'type': 'invest', 'amount': 5})

        random.shuffle(self.auctionDeck)

        # get 4 mission cards
        allMissions = cards.buildMissions()
        random.shuffle(allMissions)
        for i in range(constants.missionsDealt):
            self.missions.append(allMissions.pop())

    def startRound(self):
        self.roundNumber += 1
        self.phase = 'bidding'
        self.currentAuction = self.auctionDeck.pop()
        self.bids = [None] * len(self.players)
    
    def setBid(self, playerIndex, amount):
        player = self.players[playerIndex]
        if amount < 0 or not player.canBid(amount, self.currentAuction):
            return False # illegal bid, nothing stored
        self.bids[playerIndex] = amount
        return True
    
    def waitingFor(self):
        # seats that have to act before the game can move on
        if self.phase == 'bidding':
            return [i for i in range(len(self.players)) if self.players[i].isHuman and self.bids[i] is None]
        if self.phase == 'chooseGem' and self.players[self.lastWinnerIndex].isHuman:
            return [self.lastWinnerIndex]
        return []

    def findWinningBid(self):

        # any bids that are None are set to 0
        for i in range(len(self.bids)):
            if self.bids[i] == None:
                self.bids[i] = 0

        highestBid = max(self.bids) # find the highest bid value
        winnersIndexes = []

        for i in range(len(self.bids)): # find all indicies with that bid value
            if self.bids[i] == highestBid:
                winnersIndexes.append(i)

        if len(winnersIndexes) == 1: # if there is just one winner, return that index
            return winnersIndexes[0]

        if self.lastWinnerIndex == None: # if there is a tie for the first time, return a ranom winner
            return random.choice(winnersIndexes)

        # tie-break: the tied player closest to the left of the last winner wins
        # check each seat once, starting one to the left of the last winner.
        # the last offset (numPlayers) lands back on the last winner, so they are checked last.
        for offset in range(1, len(self.players) + 1):
            seat = (self.lastWinnerIndex + offset) % len(self.players)  # % wraps around the table (so seat 4 becomes seat 0 with 4 players)
            if seat in winnersIndexes: # the first tied player we reach is the winner
                return seat

    def resolveAuction(self, winnerIndex):

        card = self.currentAuction

        self.lastWinnerIndex = winnerIndex
        winner = self.players[winnerIndex]
        bidAmount = self.bids[winnerIndex]
        winner.makeBid(bidAmount)

        gemsTaken = []

        # get the tie count for the highest bid
        tieCount = 0
        for bid in self.bids:
            if bid == bidAmount:
                tieCount += 1

        if card['type'] == 'treasure':
            # move the auctioned gems/gem from the gem row into the winner's collection
            numGems = min(self.currentAuction['gems'], len(self.auctionGems))
            for i in range(numGems):
                gem = self.auctionGems.pop(0)
                winner.collection.append(gem)
                gemsTaken.append(gem)

        elif card['type'] == 'loan':
            winner.addCoins(card['amount'])
            winner.loans.append(card['amount'])

        elif card['type'] == 'invest':
            winner.investments.append({'amount': card['amount'], 'locked': bidAmount})


        # record this round so the UI can show what happened.
        # the revealed gem is filled in later by revealGem.
        self.lastRound = {
            'bids': list(self.bids),
            'winnerIndex': winnerIndex,
            'auction': self.currentAuction,
            'gemsTaken': gemsTaken,
            'revealed': None,
            'wasTie': tieCount > 1
        }

        # if winner's hand is empty, they don't have a card to reveal
        if len(winner.hand) == 0:
            self.endRound()
            return

        if not winner.isHuman:
            self.revealGem(winner.chooseGemToReveal(self))
            
        else:
            self.phase = 'chooseGem'

    def revealGem(self, color):
        # the last auction's winner reveals one gem from their hand
        winner = self.players[self.lastWinnerIndex]

        # a winner with an empty hand skips revealing
        if len(winner.hand) == 0:
            self.endRound()
            return

        # only allow revealing a gem the winner actually has
        if color not in winner.hand:
            return

        # move the gem from the winner's hand into the Value Display
        winner.revealGem(color)
        self.valuedGems[color] += 1
        self.lastRound['revealed'] = color # add gem to last round info

        self.endRound()

    def refillGems(self):
        # refill the gem row back up to 2, as long as the deck has gems left
        while len(self.auctionGems) < 2 and len(self.gemDeck) > 0:
            self.auctionGems.append(self.gemDeck.pop())

    def makeBotBids(self):
        for i in range(len(self.players)):
            player = self.players[i]
            # someone who bid and then disconnected keeps the bid they made
            if not player.isHuman and self.bids[i] is None:
                bid = player.chooseBid(self)
                if not self.setBid(i, bid):
                    self.setBid(i, 0)

    def checkMissions(self):
        # only the auction winner's collection changed, so only they can have newly completed a mission this round
        winner = self.players[self.lastWinnerIndex]
        counts = cards.countColors(winner.collection)
        for mission in list(self.missions):
            if cards.missionIsComplete(mission, counts):
                winner.missions.append(mission)
                self.missions.remove(mission)

    def isGameOver(self):
        # all gems have been auctioned off
        if len(self.gemDeck) == 0 and len(self.auctionGems) == 0:
            return True
        return False

    def revealRemainingHands(self):
        # at game end, every player must reveal any gems still in their hand into the Value Display (this can change gem values)
        for player in self.players:
            while len(player.hand) > 0:
                gem = player.hand.pop()
                self.valuedGems[gem] += 1

    def endRound(self):
        self.checkMissions()
        self.refillGems()
        if self.isGameOver():
            self.revealRemainingHands()
            self.phase = 'gameOver'
        else:
            self.startRound()

    def gemValue(self, color):
        numOfGem = self.valuedGems[color]
        if numOfGem > 5:
            numOfGem = 5
        return self.valueChart[numOfGem]

    def getScore(self, player):
        totalScore = player.coins 

        for gem in player.collection:
            totalScore += self.gemValue(gem)

        for mission in player.missions:
            totalScore += mission['points']

        for loan in player.loans:
            totalScore -= loan

        for investment in player.investments:
            totalScore += investment['locked'] + investment['amount']
        
        return totalScore

    def getRanking(self):
        # players ordered from highest score to lowest
        remaining = list(self.players)
        rankings = []
        while len(remaining) > 0:
            # find the best player who hasn't been ranked yet
            best = remaining[0]
            for player in remaining:
                if self.getScore(player) > self.getScore(best):
                    best = player
            rankings.append(best)
            remaining.remove(best)
        return rankings
