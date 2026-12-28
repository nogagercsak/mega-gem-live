# web server: serves the page and passes messages between browsers and rooms
import asyncio
import json
import os
import random
from pathlib import Path
from aiohttp import web, WSMsgType
import constants
from room import Room, RoomError

staticFolder = Path(__file__).parent / 'static'
codeLetters = 'ABCDEFGHJKMNPQRSTUVWXYZ' # no I, L or O, they look like 1 and 0
maxRooms = 500
rooms = dict()


class Connection:
    # messages wait in a queue so one slow browser can't hold up the table
    def __init__(self, socket):
        self.socket = socket
        self.queue = asyncio.Queue()

    def send(self, message):
        # turn it into text now, because the game may change before it is sent
        self.queue.put_nowait(json.dumps(message))

    async def sendAll(self):
        try:
            while True:
                await self.socket.send_str(await self.queue.get())
        except ConnectionError:
            pass # the reading side notices the closed socket and cleans up


def makeRoom():
    if len(rooms) >= maxRooms:
        raise RoomError('The server is full right now. Try again later.')
    while True:
        code = ''.join(random.choice(codeLetters) for i in range(4))
        if code not in rooms:
            rooms[code] = Room(code)
            return rooms[code]


def enterRoom(message, connection):
    # the first message on a connection has to pick a seat
    kind = message.get('type')
    code = str(message.get('code', '')).strip().upper()
    if kind == 'create':
        room = makeRoom()
        try:
            person = room.join(message.get('name', ''), connection)
        except RoomError:
            del rooms[room.code]
            raise
    elif kind == 'join':
        if code not in rooms:
            raise RoomError(f'No table with the code {code[:8]}.')
        room = rooms[code]
        person = room.join(message.get('name', ''), connection)
    elif kind == 'resume':
        room = rooms.get(code)
        person = room.findPerson(message.get('token')) if room else None
        if person is None:
            connection.send({'type': 'gone'})
            return None, None
        room.connect(person, connection)
    else:
        return None, None
    connection.send({'type': 'joined', 'code': room.code, 'token': person.token, 'name': person.name})
    return room, person


def handleMessage(room, person, message):
    kind = message.get('type')
    if kind == 'setting':
        room.changeSetting(person, message.get('name'), message.get('value'))
    elif kind == 'start':
        room.start(person)
    elif kind == 'bid':
        room.bid(person, message.get('round'), message.get('amount'))
    elif kind == 'reveal':
        room.reveal(person, message.get('round'), message.get('color'))
    elif kind == 'lobby':
        room.backToLobby(person)


async def handleSocket(request):
    socket = web.WebSocketResponse(heartbeat=15, max_msg_size=4096)
    await socket.prepare(request)
    connection = Connection(socket)
    sender = asyncio.create_task(connection.sendAll())
    room = None
    person = None
    try:
        async for packet in socket:
            if packet.type != WSMsgType.TEXT:
                continue
            try:
                message = json.loads(packet.data)
            except ValueError:
                continue
            if not isinstance(message, dict):
                continue
            try:
                if person is None:
                    room, person = enterRoom(message, connection)
                elif person.connection is not connection:
                    break # this seat was opened in another tab
                elif message.get('type') == 'leave':
                    room.leave(person)
                    room = None
                    person = None
                else:
                    handleMessage(room, person, message)
            except RoomError as error:
                connection.send({'type': 'error', 'message': str(error)})
    finally:
        if person is not None:
            room.disconnect(person, connection)
        sender.cancel()
    return socket


async def runClock(app):
    async def loop():
        while True:
            await asyncio.sleep(0.5)
            for code in list(rooms):
                try:
                    rooms[code].tick()
                    if rooms[code].isFinished():
                        del rooms[code]
                except Exception as error: # one broken room shouldn't stop the others
                    print(f'room {code}: {error!r}', flush=True)
    task = asyncio.create_task(loop())
    yield
    task.cancel()


async def handleHome(request):
    return web.FileResponse(staticFolder / 'index.html', headers={'Cache-Control': 'no-cache'})


async def handleRules(request):
    # charts and rules text live in constants.py, so the page asks for them
    return web.json_response({
        'colors': constants.colors,
        'charts': constants.valueCharts,
        'chartDescriptions': constants.chartDescriptions,
        'difficultyNames': constants.difficultyNames,
        'tableSizes': constants.tableSizes,
        'timerChoices': constants.timerChoices,
        'botNames': constants.botNames,
        'maxNameLength': constants.maxNameLength,
        'rulesPages': constants.rulesPages
    })


async def handleHealth(request):
    return web.Response(text='ok')


def makeApp():
    app = web.Application()
    app.router.add_get('/', handleHome)
    app.router.add_get('/rules.json', handleRules)
    app.router.add_get('/healthz', handleHealth)
    app.router.add_get('/ws', handleSocket)
    app.router.add_static('/static', staticFolder)
    app.cleanup_ctx.append(runClock)
    return app


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8000))
    print(f'MegaGem Live is running at http://localhost:{port}', flush=True)
    web.run_app(makeApp(), port=port, print=None)
