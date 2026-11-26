"""Local explorer operations. Arguments are JSON, never shell command text."""
import ctypes
import errno
import json
import os
from pathlib import Path
import subprocess
import sys

READ = ['git', '--no-optional-locks', '-c', 'core.fsmonitor=false']
LIMIT = 20000


def git(root, args):
    r = subprocess.run(READ + args, cwd=root, capture_output=True, timeout=20)
    return r.returncode, r.stdout.decode('utf-8', 'replace')


def inside(root, value, existing=False):
    root = Path(root).resolve()
    p = Path(value)
    p = p if p.is_absolute() else root / p
    # Resolve the parent to reject ../ and parent symlinks escaping the project,
    # but preserve the final component so a symlink itself can be renamed safely.
    p = p.parent.resolve() / p.name
    p.relative_to(root)
    if p == root:
        raise ValueError('Select a file or folder inside the project, not the project root')
    if existing and not os.path.lexists(p):
        raise ValueError('The selected item no longer exists')
    return p


def rename_exclusive(source, destination):
    if os.path.lexists(destination):
        raise FileExistsError('Destination already exists; nothing was overwritten')
    libc = ctypes.CDLL(None, use_errno=True)
    if sys.platform == 'darwin':
        function = libc.renamex_np
        function.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint]
        result = function(os.fsencode(source), os.fsencode(destination), 4)  # RENAME_EXCL
    elif sys.platform.startswith('linux') and hasattr(libc, 'renameat2'):
        function = libc.renameat2
        function.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
        result = function(-100, os.fsencode(source), -100, os.fsencode(destination), 1)
    else:
        raise ValueError('Atomic move without overwrite is unsupported on this platform')
    if result:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code))


def run(action, args):
    root = Path(args['root']).resolve()
    if not root.is_dir():
        raise ValueError('Project folder is unavailable')
    if action == 'list':
        folder = root if not args.get('path') else inside(root, args['path'], True)
        entries = []
        with os.scandir(folder) as stream:
            for item in stream:
                if item.name == '.git':
                    continue
                try:
                    info = item.stat(follow_symlinks=False)
                    entries.append({'name': item.name, 'dir': item.is_dir(follow_symlinks=False),
                                    'link': item.is_symlink(), 'size': info.st_size, 'mtime': info.st_mtime})
                except OSError:
                    continue
                if len(entries) >= 2001:
                    break
        return {'entries': entries[:2000], 'truncated': len(entries) > 2000}
    if action == 'index':
        code, tracked = git(root, ['ls-files', '-c', '-o', '--exclude-standard', '-z'])
        if code == 0:
            paths = list(dict.fromkeys(p for p in tracked.split('\0') if p))
        else:
            paths = []
            for folder, directories, files in os.walk(root, followlinks=False):
                directories[:] = [d for d in directories if d not in {'.git', 'node_modules', '__pycache__', '.venv', '.cache'}]
                for name in files:
                    paths.append(str((Path(folder)/name).relative_to(root)))
                    if len(paths) > LIMIT:
                        break
                if len(paths) > LIMIT:
                    break
        return {'paths': paths[:LIMIT], 'truncated': len(paths) > LIMIT,
                'description': 'Git ignore rules applied' if code == 0 else 'Common dependency/cache folders excluded'}
    if action == 'status':
        code, top = git(root, ['rev-parse', '--show-toplevel'])
        if code:
            return {'repo': None, 'marks': {}, 'branch': None}
        repo = Path(top.strip())
        _, branch = git(repo, ['symbolic-ref', '--short', '-q', 'HEAD'])
        _, text = git(repo, ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all'])
        marks = {}
        for entry in text.split('\0'):
            if len(entry) >= 4:
                path = repo / entry[3:]
                try:
                    rel = str(path.relative_to(root))
                except ValueError:
                    continue
                xy = entry[:2]
                marks[rel] = '?' if xy == '??' else 'U' if 'U' in xy else 'D' if 'D' in xy else 'A' if 'A' in xy else 'M'
        return {'repo': str(repo), 'marks': marks, 'branch': branch.strip() or 'detached HEAD'}
    if action == 'diff':
        path = inside(root, args['path'])
        code, repo = git(root, ['rev-parse', '--show-toplevel'])
        if code:
            raise ValueError('This project is not a Git repository')
        repo = Path(repo.strip())
        rel = str(path.relative_to(repo))
        tracked, _ = git(repo, ['ls-files', '--error-unmatch', '--', rel])
        if tracked and path.is_file():
            if path.stat().st_size > 1024*1024:
                raise ValueError('File is too large for the inline diff')
            _, text = git(repo, ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-color', '--', '/dev/null', str(path)])
        else:
            head, _ = git(repo, ['rev-parse', '--verify', 'HEAD'])
            args = ['diff', '--no-ext-diff', '--no-textconv', '--no-color']
            if head == 0:
                _, text = git(repo, args + ['HEAD', '--', rel])
            else:
                _, staged = git(repo, args + ['--cached', '--', rel])
                _, unstaged = git(repo, args + ['--', rel])
                text = staged + unstaged
        return {'text': text[:300000] or 'No saved changes against Git HEAD.', 'truncated': len(text) > 300000}
    if action in ('create-file', 'create-folder'):
        path = inside(root, args['path'])
        if action == 'create-file':
            with path.open('x', encoding='utf-8'):
                pass
        else:
            path.mkdir()
        return {'path': str(path)}
    if action in ('rename', 'move'):
        source = inside(root, args['source'], True)
        if action == 'rename':
            name = args['name'].strip()
            if name in ('', '.', '..') or '/' in name or '\\' in name:
                raise ValueError('Rename takes one filename; use Move to choose another folder')
            destination = source.with_name(name)
        else:
            destination = inside(root, args['destination'])
        destination = inside(root, destination)
        rename_exclusive(source, destination)
        return {'source': str(source), 'path': str(destination)}
    raise ValueError('Unknown explorer action')


if __name__ == '__main__':
    try:
        print(json.dumps(run(sys.argv[1], json.loads(sys.argv[2])), ensure_ascii=False))
    except Exception as error:
        print(json.dumps({'error': str(error)}, ensure_ascii=False))
        sys.exit(1)
