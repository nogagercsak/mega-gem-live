class Player:
    def __init__(self, name, isHuman):
        self.name = name
        self.coins = 0
        self.hand = []
        self.missions = []
        self.loans = []
        self.investments = []    
        self.collection = []
        self.isHuman = isHuman


    def maxBid(self, auction):
        # most this player can bid
        maxBid = self.coins
        if auction['type'] == 'loan':
            maxBid += auction['amount']
        return maxBid

    def canBid(self, bid, auction):
        return bid <= self.maxBid(auction)

    def makeBid(self, bid):
        self.coins -= bid
        return bid

    def addGem(self, gem):
        self.hand.append(gem)

    def addCoins(self, coins):
        self.coins += coins

    def revealGem(self, gem):
        gemIndex = self.hand.index(gem)
        return self.hand.pop(gemIndex)

    def totalLoans(self):
        total = 0
        for loan in self.loans:
            total += loan
        return total

    def totalInvestmentPayout(self):
        total = 0
        for investment in self.investments:
            total += investment['locked'] + investment['amount']
        return total