import player
import random
import constants

class Bot(player.Player):

    def __init__(self, name):
        super().__init__(name, False)

    def chooseGemToReveal(self, game):
        return random.choice(self.hand)
    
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
    



# calculates EV based off display value
class superSimpleBot(Bot):
    
    def treasureBid(self, game):
        
        auction = game.currentAuction

        numGemsForAuction = min(auction['gems'], len(game.auctionGems))

        totalEV = 0

        for gemIndex in range(numGemsForAuction):
            color = game.auctionGems[gemIndex]
            totalEV += game.gemValue(color)
            
        bid = int(totalEV * 0.75)

        return min(bid, self.coins)

# calculates EV based off display value + info in their hand
class simpleBot(Bot):

    def treasureBid(self, game):
        
        auction = game.currentAuction

        numGemsForAuction = min(auction['gems'], len(game.auctionGems))

        totalEV = 0

        for gemIndex in range(numGemsForAuction):

            color = game.auctionGems[gemIndex]
            numOfGem = game.valuedGems[color]
            numOfGem += self.hand.count(color)

            if numOfGem > 5:
                numOfGem = 5

            totalEV += game.valueChart[numOfGem]
            
        bid = int(totalEV * 0.75)

        return min(bid, self.coins)


# runs simulations to try and predict EV of gem
class MonteCarloBot(Bot):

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
            
        bid = int(totalEV * 0.5)

        return min(bid, self.coins)


# a seat for a real person. While they are connected the game waits for them.
# If they disconnect, isHuman is switched off and simpleBot's strategy plays their seat.
class PersonSeat(simpleBot):

    def __init__(self, name):
        super().__init__(name)
        self.isHuman = True


def makeBots(difficulty, count):
    # same lineups as the original game, plus a fourth bot for 5-player tables
    lineups = {
        1: [superSimpleBot, superSimpleBot, simpleBot, superSimpleBot],
        2: [simpleBot, superSimpleBot, MonteCarloBot, simpleBot],
        3: [MonteCarloBot, simpleBot, MonteCarloBot, MonteCarloBot]
    }
    return [lineups[difficulty][i](constants.botNames[i]) for i in range(count)]
