import player
import random
import cards
import constants

class Bot(player.Player):

    def __init__(self, name):
        super().__init__(name, False)

    def chooseGemToReveal(self, game):
        # winning a gem with the highest bid hints that you hold more of that color,
        # so reveal the color the others already suspect instead of giving away something new
        suspected = None
        biggestBoost = 0

        if max(game.lastRound['bids']) > 0: # winning with $0 doesn't hint at anything
            for color in game.lastRound['gemsTaken']:
                if color not in self.hand:
                    continue
                boost = self.handBoost(game, color)
                if boost > biggestBoost:
                    biggestBoost = boost
                    suspected = color

        if suspected is not None:
            return suspected
        return self.leastUsefulGem(game)

    def leastUsefulGem(self, game):
        # nothing is suspected, so reveal the color with the fewest gems left to win,
        # since knowing its value helps the others the least
        return min(self.hand, key=lambda color: self.gemsStillToWin(game, color))

    def gemsStillToWin(self, game, color):
        # the most gems of this color that could still be auctioned, as far as this bot knows
        seen = game.valuedGems[color] + self.hand.count(color)
        for player in game.players:
            seen += player.collection.count(color)
        return 6 - seen

    def handBoost(self, game, color):
        # how much more this color looks worth when you can see this bot's hand.
        # zero or negative means the hand is no reason to bid high (e.g. on chart B)
        numOfGem = min(game.valuedGems[color] + self.hand.count(color), 5)
        return game.valueChart[numOfGem] - game.gemValue(color)

    def chooseBid(self, game):

        auction = game.currentAuction

        if auction['type'] == 'treasure':
            return self.treasureBid(game)
        elif auction['type'] == 'invest':
            return self.investBid(game)
        elif auction['type'] == 'loan':
            return self.loanBid(game)

    def treasureBid(self, game):
        bid = random.randint(0, 5)
        return min(bid, self.coins)

    def estimateValue(self, game, color, useHand):
        # what a color should be worth at the end of the game. Every hand gem ends up in the
        # Value Display, so add the number of this color you'd expect in the hidden hands.
        known = game.valuedGems[color]
        hidden = sum(len(player.hand) for player in game.players)
        if useHand:
            known += self.hand.count(color)
            hidden -= len(self.hand)

        seen = known + game.auctionGems.count(color)
        for player in game.players:
            seen += player.collection.count(color)

        expected = known
        if hidden > 0:
            expected += hidden * (6 - seen) / (hidden + len(game.gemDeck))
        expected = min(expected, 5)

        # expected is rarely a whole number, so blend the two nearest values on the chart
        low = int(expected)
        high = min(low + 1, 5)
        return game.valueChart[low] + (expected - low) * (game.valueChart[high] - game.valueChart[low])

    def missionPoints(self, game):
        # points from every mission this bot would complete by winning the current auction
        numGems = min(game.currentAuction['gems'], len(game.auctionGems))
        counts = cards.countColors(self.collection + game.auctionGems[:numGems])

        points = 0
        for mission in game.missions:
            if cards.missionIsComplete(mission, counts):
                points += mission['points']
        return points

    def loanBid(self, game):
        loanValue = game.currentAuction['amount']

        if len(game.gemDeck) >= 9 or len(game.gemDeck) <= 4:
            return min(int(0.20*loanValue), self.coins)
        else:
            return min(int(0.40*loanValue), self.coins)
    
    def investBid(self, game):
        gemsLeft = len(game.gemDeck) + len(game.auctionGems)
        myShare = gemsLeft / len(game.players)
        reserve = 6 * myShare # the coins expected to spend on gems for the rest of the game
        bid = int(self.coins - reserve)
        return max(bid, 0)
    



# plays like a beginner: values gems sensibly from what everyone can see, but ignores its
# own hand and the missions, pays too much for gems and loans, and skips investments
class superSimpleBot(Bot):

    bidShare = 1

    def treasureBid(self, game):

        numGemsForAuction = min(game.currentAuction['gems'], len(game.auctionGems))

        totalEV = 0
        for color in game.auctionGems[:numGemsForAuction]:
            totalEV += self.estimateValue(game, color, useHand=False)

        return min(int(totalEV * self.bidShare), self.coins)

    def loanBid(self, game):
        return min(int(0.8 * game.currentAuction['amount']), self.coins)

    def investBid(self, game):
        return 0

# a beginner who is careful with gems, so not every easy bot bids the same
class cautiousBot(superSimpleBot):

    bidShare = 0.3

# estimates EV from what everyone can see + its own hand + missions
class simpleBot(Bot):

    bidShare = 0.75

    def treasureBid(self, game):

        numGemsForAuction = min(game.currentAuction['gems'], len(game.auctionGems))

        totalEV = self.missionPoints(game)
        for color in game.auctionGems[:numGemsForAuction]:
            totalEV += self.estimateValue(game, color, useHand=True)

        return min(int(totalEV * self.bidShare), self.coins)


# runs simulations to try and predict EV of gem
class MonteCarloBot(Bot):

    def leastUsefulGem(self, game):
        # this bot estimates values well without the display, so it reveals the color
        # that makes the others bid the least on the gems still to come
        def effectOnBids(color):
            numOfGem = min(game.valuedGems[color] + 1, 5)
            change = game.valueChart[numOfGem] - game.gemValue(color)
            return change * self.gemsStillToWin(game, color)

        return min(self.hand, key=effectOnBids)

    def getGemsLefts(self, game):

        unrevealedGems = []

        for color in constants.colors:
            for i in range(6):
                unrevealedGems.append(color)

        for gem in self.hand:
            unrevealedGems.remove(gem)

        for player in game.players:
            for gem in player.collection:
                unrevealedGems.remove(gem)

        for gem in game.auctionGems:
            unrevealedGems.remove(gem)

        for gem in game.valuedGems:
            for i in range(game.valuedGems[gem]):
                unrevealedGems.remove(gem)

        return unrevealedGems

    def oneSimulation(self, game, unrevealedGems):

        random.shuffle(unrevealedGems)

        expectedToBeValued = unrevealedGems[len(game.gemDeck):]

        gemsEV = {}
        for color in constants.colors:

            numOfGem = expectedToBeValued.count(color)
            numOfGem += self.hand.count(color)
            numOfGem += game.valuedGems[color]

            if numOfGem > 5:
                numOfGem = 5

            gemsEV[color] = game.valueChart[numOfGem]

        return gemsEV

    def manySimulations(self, game, unrevealedGems, trials):

        avgGemsEV = dict()
        for color in constants.colors:
            avgGemsEV[color] = 0

        for trial in range(trials):
            oneResult = self.oneSimulation(game, unrevealedGems)
            for gem in oneResult:
                avgGemsEV[gem] += oneResult[gem]

        for gem in avgGemsEV:
            avgGemsEV[gem] /= trials

        return avgGemsEV

    def treasureBid(self, game):

        auction = game.currentAuction

        unrevealedGems = self.getGemsLefts(game)
        avgGemsEV = self.manySimulations(game, unrevealedGems, 300)

        numGemsForAuction = min(auction['gems'], len(game.auctionGems))

        totalEV = 0

        for i in range(numGemsForAuction):
            totalEV += avgGemsEV[game.auctionGems[i]]
            
        totalEV += self.missionPoints(game)
        bid = int(totalEV * 0.5)

        return min(bid, self.coins)


# a seat for a real person. While they are connected the game waits for them.
# If they disconnect, isHuman is switched off and simpleBot's strategy plays their seat.
class PersonSeat(simpleBot):

    def __init__(self, name):
        super().__init__(name)
        self.isHuman = True


def makeBots(difficulty, count):
    lineups = {
        1: [cautiousBot, superSimpleBot, superSimpleBot, cautiousBot],
        2: [simpleBot, MonteCarloBot, cautiousBot, simpleBot],
        3: [MonteCarloBot, MonteCarloBot, MonteCarloBot, MonteCarloBot]
    }
    return [lineups[difficulty][i](constants.botNames[i]) for i in range(count)]
