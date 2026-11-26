"""Forward a file to one specific TTT process over its native local socket."""
import base64
import json
import os
from pathlib import Path
import socket
import sys
import tempfile


def base36(value):
    result = ''
    while value:
        value, digit = divmod(value, 36)
        result = '0123456789abcdefghijklmnopqrstuvwxyz'[digit] + result
    return result or '0'


def forward(pid, path):
    if pid <= 0 or not Path(path).is_absolute():
        raise ValueError('A TTT process ID and an absolute file path are required')
    directory = Path(tempfile.gettempdir()) / ('ttt-' + str(os.getuid()))
    candidates = list(directory.glob('*-' + base36(pid) + '.sock'))
    if len(candidates) != 1:
        raise ValueError('This editor has no file-forwarding socket. Reopen it with reuseWindow enabled.')
    info = directory.stat()
    if info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError('Unsafe TTT socket directory')
    request = {'jsonrpc': '2.0', 'id': 1, 'method': 'open.v1',
               'params': [{'Path': base64.b64encode(os.fsencode(path)).decode(), 'Line': 0, 'Col': 0}]}
    body = json.dumps(request).encode()
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(8)
        client.connect(str(candidates[0]))
        client.sendall(('Content-Length: %d\r\n\r\n' % len(body)).encode() + body)
        data = b''
        while b'\r\n\r\n' not in data:
            chunk = client.recv(4096)
            if not chunk:
                raise ValueError('TTT closed the forwarding connection')
            data += chunk
        header, response = data.split(b'\r\n\r\n', 1)
        length = next(int(line.split(b':', 1)[1]) for line in header.split(b'\r\n')
                      if line.lower().startswith(b'content-length:'))
        while len(response) < length:
            chunk = client.recv(4096)
            if not chunk:
                raise ValueError('Incomplete TTT forwarding response')
            response += chunk
        result = json.loads(response[:length])
    if result.get('error'):
        raise ValueError(result['error'].get('message', str(result['error'])))
    if result.get('result') != pid:
        raise ValueError('A different editor answered the forwarding request')
    return {'pid': pid, 'file': path, 'opened': True}


if __name__ == '__main__':
    try:
        print(json.dumps(forward(int(sys.argv[1]), sys.argv[2])))
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
