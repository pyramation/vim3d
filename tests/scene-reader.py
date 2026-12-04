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

    scene.write_bytes(b'vim3d 2\ninclude part.vim3d\0suffix\nadd cube\nm 1\0suffix 2 3\n'
                      b'begin draw\n1\0suffix\nend\n')
    include_problem = b"scene.vim3d:2: include: no file 'part.vim3d\0suffix'\n"
    check(cwd, '--expand', b'scene.vim3d:3\tadd\tcube\nscene.vim3d:4\tm\t1\0suffix\t2\t3\n'
          b'scene.vim3d:5\tbegin\tdraw\nscene.vim3d:6\t1\0suffix\nscene.vim3d:7\tend\n',
          include_problem, 2)
    check(cwd, '--check', stderr=include_problem + b"scene.vim3d:4: m: '1\0suffix' is not a number\n"
          b"scene.vim3d:6: '1\0suffix' in a point is not a number\nscene.vim3d: 3 problems\n", status=2)

    scene.write_bytes(b'vim3d 2\nrepeat ""\nadd cube\nend\nrepeat 9999999999999999999999\n'
                      b'add cube\nend\nrepeat\nend\nrepeat 0\nadd cube\nend\n')
    check(cwd, '--expand', stderr=b''.join(
        b'scene.vim3d:%d: repeat <times>, then lines, then end\n' % line for line in (2, 5, 8)
    ), status=2)

    scene.write_bytes(b'vim3d 2\ndefine tag A B LONG\nname $A\nend\ntag $B result unused\n')
    check(cwd, '--expand', b'scene.vim3d:3\tname\tresult\n')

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

print('scene-reader: long lines, bytes, repeat counts, define expansion and source locations passed')
