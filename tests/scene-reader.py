from json import loads
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory


binary = Path(__file__).resolve().parents[1] / 'src' / 'vim3d'


def check(cwd, mode, stdout=b'', stderr=b'', status=0):
    actual = run([binary, mode, 'scene.vim3d'], cwd=cwd, capture_output=True, timeout=10)
    assert actual.returncode == status, actual
    assert actual.stdout == stdout, actual.stdout
    assert actual.stderr == stderr, actual.stderr


with TemporaryDirectory() as cwd:
    scene = Path(cwd) / 'scene.vim3d'
    part = Path(cwd) / 'part.vim3d'
    part.write_bytes(b'#' + b' ' * 510 + b'not_a_command\r\nadd cube\r\n')
    name = b'x' * 1500
    scene.write_bytes(b'vim3d 2\r\ninclude part.vim3d\r\nname ' + name + b'\r\nm 1 2 3')
    check(cwd, '--expand', b'part.vim3d:2\tadd\tcube\nscene.vim3d:3\tname\t' + name
          + b'\nscene.vim3d:4\tm\t1\t2\t3\n')
    check(cwd, '--check', b'scene.vim3d: fine\n')

    scene.write_bytes(b'add "' + name + b'\r\nadd "last')
    check(cwd, '--expand', b'scene.vim3d:1\tadd\t' + name + b'\r\n\nscene.vim3d:2\tadd\tlast\n')

    scene.write_bytes(b'vim3d 2\ninclude part.vim3d\0suffix\n\0quit\nm 1 2 3\0suffix\n')
    check(cwd, '--expand', b'part.vim3d:2\tadd\tcube\nscene.vim3d:4\tm\t1\t2\t3\n')
    check(cwd, '--check', b'scene.vim3d: fine\n')

    scene.write_bytes(b'add "cube\0ignored\nadd sphere')
    check(cwd, '--expand', b'scene.vim3d:1\tadd\tcube\nscene.vim3d:2\tadd\tsphere\n')

    scene.write_bytes(b'vim3d 2\nrepeat ""\nadd cube\nend\nrepeat 9999999999999999999999\n'
                      b'add cube\nend\nrepeat\nend\nrepeat 0\nadd cube\nend\n')
    check(cwd, '--expand', stderr=b''.join(
        b'scene.vim3d:%d: repeat <times>, then lines, then end\n' % line for line in (2, 5, 8)
    ), status=2)

    scene.write_bytes(b'vim3d 2\ndefine tag A B LONG\nname $A\nend\ntag $B result unused\n')
    check(cwd, '--expand', b'scene.vim3d:3\tname\t$B\n')

    part.write_bytes(b'vim3d 2\ndefine tag\nadd cube\n')
    scene.write_bytes(b'vim3d 2\ninclude part.vim3d\ntag\n')
    check(cwd, '--expand', b'scene.vim3d:3\ttag\n', b'part.vim3d:2: define with no end\n', 2)

    part.write_bytes(b'begin draw\n')
    scene.write_bytes(b'vim3d 2\ninclude part.vim3d\n1 2 3\n')
    check(cwd, '--check', stderr=b'part.vim3d:1: begin with no end\nscene.vim3d: 1 problem\n', status=2)

    camera = b'c' * 3000
    light = b'l' * 3000
    cube = b'g' * 70000
    save = Path(cwd) / 'saved.vim3d'
    save.write_bytes(b'previous save\n')
    scene.write_bytes(b'add camera\nname ' + camera + b'\nadd light\nname ' + light
                      + b'\nadd cube\nname ' + cube + b'\nsave saved.vim3d\n')
    check(cwd, '--no-window')
    saved = save.read_bytes()
    for kind, label in ((b'camera', camera), (b'light', light), (b'cube', cube)):
        assert b'add ' + kind + b'\nname ' + label + b'\n' in saved, kind
    assert saved.count(b'\nmatrix ') == 4

    scene.write_bytes(b'add light\nname ' + light + b'\npinfo\nadd cube\nname ' + cube
                      + b'\npinfo\nadd channel\nname ' + b'q' * 3000 + b'\npinfo\nls\n')
    check(cwd, '--no-window')

    mesh = Path(cwd) / 'objects' / 'objs' / 'shape.obj'
    mesh.parent.mkdir(parents=True)
    mesh.write_bytes(b'previous mesh\n')
    (Path(cwd) / 'directory.vim3d').mkdir()
    shape = b'add circleFace 1 6\nname shape\n'
    for dest in (b'missing/save.vim3d', b'directory.vim3d'):
        scene.write_bytes(shape + b'save ' + dest + b'\n')
        check(cwd, '--no-window')
        assert mesh.read_bytes() == b'previous mesh\n', dest

    scene.write_bytes(shape + b'save saved.vim3d\n')
    check(cwd, '--no-window')
    assert b'file objects/objs/shape.obj\n' in save.read_bytes()
    assert b'\nv ' in mesh.read_bytes()

    link = Path(cwd) / 'linked.vim3d'
    link.symlink_to(save.name)
    scene.write_bytes(b'add cube\nname symlink-target\nsave linked.vim3d\n')
    check(cwd, '--no-window')
    assert link.is_symlink()
    assert b'name symlink-target\n' in save.read_bytes()

    locked = Path(cwd) / 'locked'
    locked.mkdir()
    locked_save = locked / save.name
    locked_save.write_bytes(b'previous save\n')
    locked.chmod(0o555)
    try:
        scene.write_bytes(b'add cube\nname in-place\nsave locked/saved.vim3d\n')
        check(cwd, '--no-window')
        assert b'name in-place\n' in locked_save.read_bytes()
    finally:
        locked.chmod(0o755)

with TemporaryDirectory() as cwd:
    scene = Path(cwd) / 'scene.vim3d'
    scene.write_bytes(b'add cube\nname box\nexpr /obj/box/tx "$F"\nsave saved.vim3d\n')
    tail = b' is Spec 2; this vim3d reads Spec 1: run Spec 2 scenes with @vim3d/core\n'
    check(cwd, '--no-window', stderr=b'scene.vim3d:3: expr (an expression)' + tail
          + b'scene.vim3d: 1 problem\n', status=2)
    assert not (Path(cwd) / 'saved.vim3d').exists()

    for command in (b'import "east wing.vim3d" as east', b'at 3 import "east wing.vim3d" as east'):
        scene.write_bytes(b'add cube\n' + command + b'\nsave saved.vim3d\n')
        for mode in ('--no-window', '--check'):
            check(cwd, mode, stderr=b'scene.vim3d:2: import' + tail
                  + b'scene.vim3d: 1 problem\n', status=2)
        assert not (Path(cwd) / 'saved.vim3d').exists()

    (Path(cwd) / 'child.vim3d').write_bytes(b'add cube\nm 1 ch("x") 0\n')
    for strict in (b'', b'strict\n'):
        scene.write_bytes(strict + b'add sphere\nload child.vim3d\nsave saved.vim3d\nquit\n')
        check(cwd, '--no-window', stderr=b'child.vim3d:2: ch() (a channel read)' + tail
              + b'child.vim3d: 1 problem\n', status=2)
        assert not (Path(cwd) / 'saved.vim3d').exists()

    quoted = b'add cube\nname "ch(1)"\n'
    scene.write_bytes(quoted)
    check(cwd, '--expand', b'scene.vim3d:1\tadd\tcube\nscene.vim3d:2\tname\tch(1)\n')
    check(cwd, '--check', b'scene.vim3d: fine\n')
    scene.write_bytes(quoted + b'export quoted.json 1 quit\n')
    check(cwd, '--no-window', stderr=b'exported 1 frames\n')
    nodes = loads((Path(cwd) / 'quoted.json').read_bytes())['nodes']
    assert any(node['name'] == 'ch(1)' and node.get('mesh') for node in nodes), nodes

    scene.write_bytes(b'add cube\nname ch(1)\nadd sphere\ns ch(1)\nselect ch(1)\n'
                      b'add sphere\nat 0 s ch(1)\nat 0 name selected-cube\n')
    check(cwd, '--check', b'scene.vim3d: fine\n')
    scene.write_bytes(b'add cube\nname ch(1)\nadd sphere\ns ch(1)\nname selected-cube\n'
                      b'export unquoted.json 1 quit\n')
    check(cwd, '--no-window', stderr=b'exported 1 frames\n')
    nodes = loads((Path(cwd) / 'unquoted.json').read_bytes())['nodes']
    assert any(node['name'] == 'selected-cube' and node.get('mesh') for node in nodes), nodes
    assert all(node['name'] != 'ch(1)' for node in nodes), nodes

    literal = b'add cube\nname /obj/Deck\ns /obj/Deck'
    scene.write_bytes(literal)
    check(cwd, '--check', b'scene.vim3d: fine\n')
    scene.write_bytes(literal + b'\nadd sphere\nselect /obj/Deck\nname /obj/SelectedDeck\n'
                      b's Geo0\nat 0 select /obj/SelectedDeck\nat 0 m 2 0 0\n'
                      b'export deck.json 1 quit\n')
    check(cwd, '--check', b'scene.vim3d: fine\n')
    check(cwd, '--no-window', stderr=b'exported 1 frames\n')
    deck = loads((Path(cwd) / 'deck.json').read_bytes())
    positions = {node['name']: matrix[12] for node, matrix in
                 zip(deck['nodes'], deck['samples'][0]['matrices'])}
    assert positions == {'/obj/SelectedDeck': 2, 'Geo0': 0}, positions

    scene.write_bytes(b'lookat ch(1) $F 0 $F\nref /obj/box tx box tx\n')
    check(cwd, '--expand', stderr=b'scene.vim3d:1: $F (an expression variable)' + tail
          + b"scene.vim3d:2: '/obj/box' (a node path)" + tail, status=2)

    (Path(cwd) / 'ramp.chan').write_bytes(b'0 0\n1 1\n')
    scene.write_bytes(b'load channel ramp.chan\nname "/ch/ramp"\n'
                      b'add camera\nname "$F"\nadd light\nname "# key light"\n'
                      + quoted + b'register "ch(1)" ty "/ch/ramp" 1 10 0\nsave saved.vim3d\n')
    check(cwd, '--no-window')
    saved = (Path(cwd) / 'saved.vim3d').read_bytes()
    for name in (b'/ch/ramp', b'$F', b'# key light', b'ch(1)'):
        assert b'\nname "' + name + b'"\n' in saved, name
    assert b'\nregister "ch(1)" ty "/ch/ramp" ' in saved
    scene.write_bytes(saved)
    check(cwd, '--check', b'scene.vim3d: fine\n')
    scene.write_bytes(saved + b'export reloaded.json 1 quit\n')
    check(cwd, '--no-window', stderr=b'exported 1 frames\n')
    nodes = loads((Path(cwd) / 'reloaded.json').read_bytes())['nodes']
    assert {node['name'] for node in nodes} >= {'ch(1)', '# key light'}, nodes

with TemporaryDirectory() as cwd:
    directory = Path(cwd)
    scene = directory / 'scene.vim3d'
    scene.write_bytes(b'add cube\nname box\nadd channel\nc sine\nname "sine wave"\n'
                      b'register box tx "sine wave" 8 1 0\nsave saved.vim3d\n'
                      b'export original.json 3 quit\n')
    check(cwd, '--no-window', stderr=b'exported 3 frames\n')
    saved = (directory / 'saved.vim3d').read_bytes()
    scene.write_bytes(saved + b'export reloaded.json 3 quit\n')
    check(cwd, '--no-window', stderr=b'exported 3 frames\n')
    original = loads((directory / 'original.json').read_bytes())
    reloaded = loads((directory / 'reloaded.json').read_bytes())
    assert original['samples'][0]['matrices'] != original['samples'][1]['matrices']
    assert reloaded['samples'] == original['samples']
    scene.write_bytes(saved)
    check(cwd, '--check', b'scene.vim3d: fine\n')

    scene.write_bytes(saved + b'add channel\nname empty\nregister box ty empty 1 1 5\n'
                      b'export empty.json 3 quit\n')
    check(cwd, '--no-window', stderr=b'exported 3 frames\n')
    assert loads((directory / 'empty.json').read_bytes())['samples'] == reloaded['samples']

with TemporaryDirectory() as cwd:
    scene = Path(cwd) / 'scene.vim3d'
    scene.write_bytes(b'add geo\nname target\nadd channel\nname wave\n'
                      b'register target lookat wave\ndelete\nexport no-lookat.json 1 quit\n')
    check(cwd, '--no-window', stdout=b'deleting channel wave\n', stderr=b'exported 1 frames\n')

with TemporaryDirectory() as cwd:
    directory = Path(cwd)
    scene = directory / 'scene.vim3d'
    for invalid in (b'bogus', b'""'):
        scene.write_bytes(b'add cube\nname box\nadd channel\nname wave\n'
                          b'channel samples 0 7 0\nchannel samples 0 11 0 1 ' + invalid + b' 0\n'
                          b'register box ty wave 1 1 0\nexport malformed.json 2 quit\n')
        check(cwd, '--no-window', stderr=b'exported 2 frames\n')
        samples = loads((directory / 'malformed.json').read_bytes())['samples']
        assert [sample['matrices'][0][13] for sample in samples] == [7, 7], invalid

print('scene-reader: long lines, bytes, repeat counts, define expansion, Spec 2 stops and source locations passed')
print('scene-reader: procedural channel save/reload and empty channel playback passed')
