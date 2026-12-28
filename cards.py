import constants

def buildMissions():
    # all 30 mission cards from the rules
    missions = []
    colors = constants.colors

    # shields (4 gems)
    missions.append({'name': 'Shield',
                     'points': constants.shieldDifferentPoints,
                     'kind': 'differentAny', 
                     'size': 4})
    missions.append({'name': 'Shield',
                     'points': constants.shieldPairsPoints,
                     'kind': 'twoPairs'})

    # pendants (2 gems)
    missions.append({'name': 'Pendant', 
                     'points': constants.pendantPoints,
                     'kind': 'sameAny', 
                     'size': 2})
    for color in colors:
        missions.append({'name': 'Pendant', 
                         'points': constants.pendantPoints,
                         'kind': 'specific', 
                         'gems': [color, color]})
        
    for i in range(len(colors)):
        for j in range(i + 1, len(colors)):
            missions.append({'name': 'Pendant',
                             'points': constants.pendantPoints,
                             'kind': 'specific',
                             'gems': [colors[i], colors[j]]})

    # crowns (3 gems)
    missions.append({'name': 'Crown', 
                     'points': constants.crownPoints,
                     'kind': 'sameAny', 
                     'size': 3})
    
    missions.append({'name': 'Crown', 
                     'points': constants.crownPoints,
                     'kind': 'differentAny', 
                     'size': 3})
    
    for i in range(len(colors)):
        for j in range(i + 1, len(colors)):
            for k in range(j + 1, len(colors)):
                missions.append({'name': 'Crown',
                                 'points': constants.crownPoints,
                                 'kind': 'specific',
                                 'gems': [colors[i], colors[j], colors[k]]})
    return missions

def countColors(gems):
    # e.g. ['blue', 'blue', 'pink'] -> {'blue': 2, 'pink': 1, 'green': 0, ...}
    counts = dict()

    for color in constants.colors:
        counts[color] = 0

    for gem in gems:
        counts[gem] += 1
        
    return counts

def missionIsComplete(mission, counts):
    # counts = how many of each color the player has in their collection
    kind = mission['kind']

    if kind == 'specific':
        needed = countColors(mission['gems'])
        for color in constants.colors:
            if counts[color] < needed[color]:
                return False
        return True

    elif kind == 'sameAny':
        for color in constants.colors:
            if counts[color] >= mission['size']:
                return True
        return False

    elif kind == 'differentAny':
        numColors = 0
        for color in constants.colors:
            if counts[color] > 0:
                numColors += 1
        return numColors >= mission['size']

    elif kind == 'twoPairs':
        numPairs = 0
        for color in constants.colors:
            numPairs += counts[color] // 2
        return numPairs >= 2

    return False