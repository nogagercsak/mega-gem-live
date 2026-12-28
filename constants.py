colors = ['pink', 'green', 'purple', 'yellow', 'blue']
valueCharts = {
    'A': [0, 4, 8, 12, 16, 20],
    'B': [20, 16, 12, 8, 4, 0],
    'C': [0, 2, 5, 9, 14, 20],
    'D': [20, 18, 15, 11, 6, 0],
    'E': [0, 4, 10, 18, 6, 0]
}
chartLetters = ['A', 'B', 'C', 'D', 'E']

chartDescriptions = {
    'A': 'The more of a color revealed, the more it\'s worth',
    'B': 'The more of a color revealed, the less it\'s worth',
    'C': 'Slow start, big payoff at 5 revealed',
    'D': 'Holds value, then crashes at the end',
    'E': 'Peaks at 3 revealed, worthless at 5'
}

setupTable = {3: (35, 5), 4: (25, 4), 5: (20, 3)} # (starting coins, gems in hand)

# mission cards
missionsDealt = 4
pendantPoints = 5
crownPoints = 10
shieldDifferentPoints = 10 # 4 different colors
shieldPairsPoints = 15 # 2 pairs

# live tables
tableSizes = [3, 4, 5]
timerChoices = [0, 20, 40, 60] # seconds per turn, 0 = no timer
botNames = ['Prue', 'Frida', 'McDouble', 'Gemma']
maxNameLength = 12

difficultyLevels = [1, 2, 3]
difficultyNames = {1: 'EASY', 2: 'MEDIUM', 3: 'HARD'}

# how to Play pages
rulesPages = [
    {'title': 'The Goal',
     'lines': ['Finish the game with the most money.',
               'Win auctions to collect gems and complete missions.',
               'Use loans to have more coins to bid with.',
               'Use investments to make money.',
               'What gems are worth depends on hidden information!']},
    {'title': 'Your Hand Is Secret',
     'lines': ['Everyone starts with a few secret gems in their hand.',
               'Hand gems never score. Each one ends up in the Value Display.',
               'The Value Display decides what every gem is worth,',
               'so your hand is a sneak peek at the final values.']},
    {'title': 'Each Round',
     'lines': ['1. An auction card is flipped.',
               '2. Everyone bids in secret. The highest bid wins and pays.',
               '3. The winner reveals one gem from their hand.',
               '4. New gems are flipped up for the next auction.',
               '5. Anyone with a mission\'s gems completes it.',
               'Ties go to the player closest to the left of the last winner.']},
    {'title': 'Auction Cards',
     'lines': ['Treasure: win 1 or 2 gems for your collection.',
               'Loan: get the loan minus your bid now, then repay the full loan at the end.',
               'Invest: your bid is locked until the end, then you get it back plus the card\'s amount.',
               'If you are bidding on 1 gem, you are bidding on the leftmost gem.']},
    {'title': 'Gem Values and Missions',
     'lines': ['At the end, count each color in the Value Display.',
               'Look up that count on the value chart.',
               'Every gem of that color in your collection is worth that much.',
               'Missions: collect the gems shown to earn bonus coins.',
               'The same gems can complete more than one mission.']},
    {'title': 'Strategies and Tips',
     'lines': ['Try to guess the value of gems based off your hand.',
               'If you have a lot of one color, check the chart to see if that makes the color worth',
               'more or less.',
               'Coins count as points, so never bid more than a gem is worth.',
               'Be thoughtful of what gem you decide to reveal since you are giving your',
               'opponents information.']},
    {'title': 'Playing Live',
     'lines': ['Set your bid with the buttons or the up / down arrows, then press BID or Enter.',
               'Bids stay secret until everyone at the table has bid.',
               'If you win, click a gem in your hand (or press its number) to reveal it.',
               'With a turn timer on, a missed bid counts as $0 and a missed reveal is random.',
               'If someone disconnects, a bot plays for them until they come back.']}
]
