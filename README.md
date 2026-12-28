# MegaGem Live

The live multiplayer version of [MegaGem](https://github.com/nogagercsak/mega-gem-ai). Play in the browser with friends, with bots in any empty seats.

## Play on your computer

```
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python server.py
```

Open http://localhost:8000. People on the same Wi-Fi can use your computer's address instead, such as `http://192.168.1.20:8000`.
To try it alone, open the page in two tabs.

## Put it online (Render, free)

1. Push this folder to a GitHub repository.
2. On https://render.com, choose **New > Blueprint** and pick the repository. `render.yaml` has all the settings.
3. Share the address Render gives you.

Things to know:
- Games are kept in memory. Restarting or redeploying the server ends any games in progress.
- Run only one copy of the server, because players at a table must all reach the same one.
- A free Render service goes to sleep after 15 minutes without traffic, and the next visit takes about a minute to wake it. Open tables keep it awake.

## How a table works

- One person creates a table and shares the link or the 4-letter code. They are the host.
- The host picks 3, 4 or 5 seats, the value chart, the bot difficulty and an optional turn timer.
- Bots fill the empty seats. For a game with no bots, set the seats to the number of people (at least 3).
- With the timer on, a missed bid counts as $0 and a missed reveal is random.
- If someone disconnects, a bot plays for them after 8 seconds. They get their seat back when they return.
- If everyone disconnects, the game pauses. The table closes after 10 minutes.

## Files

- `game.py`, `bot.py`, `cards.py`, `player.py`, `constants.py`: the rules and bots from the original game
- `room.py`: one table (people, lobby settings, timer, bot takeover, what each player may see)
- `server.py`: web server and WebSocket messages
- `static/draw.js`: draws the table, ported from the original `draw.py`
- `static/app.js`: menus, clicks, keys, the connection, and playing each round out in steps
- `static/motion.js`: the animations (set `pace` lower to speed them up)
- `tests/`: run with `python -m unittest discover tests`

Credits for the art, fonts and rules are in `citations`.
