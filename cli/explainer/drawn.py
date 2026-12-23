"""Shots already drawn, kept between builds, so a build draws only what changed (build.py build --keep DIR).

Each shot's frames are one small video named by a fingerprint of everything its picture is made from. Same fingerprint:
the shot is used as it is. Anything else, a field nobody thought of included, draws the shot again. The pieces are then
joined without encoding them a second time. Never edited by hand; deleting the folder only costs one full build.
"""
import hashlib, json, os, subprocess, sys

# Fields of a shot that say how it is made or how it sounds, not what is on screen.
NOT_SEEN = {'line', 'picture', 'refs', 'card', 'whoosh'}
# Fields that are drawn over the background, or say how the shot ends: the shot before it, joining into it, shows none.
OVER_IT = {'id', 'intent', 'tags', 'flows', 'overlay', 'caption', 'join', 'exit'}


def seen(shot): return {k: v for k, v in shot.items() if k not in NOT_SEEN}
def behind(shot): return {k: v for k, v in shot.items() if k not in NOT_SEEN | OVER_IT}


def fingerprint(*parts): return hashlib.sha256(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()[:24]


_marks = {}
def mark(path):
    """What a file holds: its content, or for a folder of rendered frames its names, sizes and times (thousands of PNGs)."""
    if path not in _marks:
        if os.path.isdir(path):
            _marks[path] = fingerprint(sorted((e.name, e.stat().st_size, e.stat().st_mtime_ns) for e in os.scandir(path)))
        elif os.path.exists(path):
            h = hashlib.sha256()
            with open(path, 'rb') as f:
                for block in iter(lambda: f.read(1 << 20), b''): h.update(block)
            _marks[path] = h.hexdigest()[:24]
        else: _marks[path] = None
    return _marks[path]


def tools():
    """The programs that draw and encode: pieces made by another version do not join cleanly."""
    import PIL
    v = subprocess.run(['ffmpeg', '-version'], capture_output=True, text=True).stdout.split('\n')[0]
    here = os.path.dirname(os.path.abspath(__file__))
    return [v, PIL.__version__, *(mark(os.path.join(here, f)) for f in ('build.py', 'host.py', 'drawn.py'))]


def join(pieces, frames, out):
    """The pieces one after another, copied as they are."""
    lst = out + '.list.txt'
    try:
        with open(lst, 'w') as f:
            for p in pieces: f.write("file '" + os.path.abspath(p).replace("'", "'\\''") + "'\n")
        r = subprocess.run(['ffmpeg', '-nostdin', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', out])
        got = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', out], capture_output=True, text=True).stdout.strip().strip(',')
    finally:
        if os.path.exists(lst): os.remove(lst)
    if r.returncode or got != str(frames):
        for p in pieces: os.path.exists(p) and os.remove(p)
        sys.exit(f'the shots could not be joined ({got or 0} of {frames} frames): the kept shots are cleared, build again to draw them all')
