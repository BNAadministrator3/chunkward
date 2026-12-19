"""Replay a synthetic Chunkward packet using only the Python standard library."""

import codecs
import json
import sys
from pathlib import Path


def read_chunks(source):
    packet = json.loads(source)
    if packet.get('format') != 'chunkward/1' or not packet.get('chunksHex'):
        raise ValueError('Expected a chunkward/1 packet')
    return [bytes.fromhex(part) for part in packet['chunksHex']]


def decode(chunks):
    decoder = codecs.getincrementaldecoder('utf-8')()
    text = ''.join(decoder.decode(part) for part in chunks)
    return text + decoder.decode(b'', final=True)


def compare(chunks, parser):
    return parser([b''.join(chunks)]) == parser(chunks)


def main():
    if len(sys.argv) > 2:
        raise SystemExit('Usage: python examples/replay.py [packet.json]')
    source = Path(sys.argv[1]).read_bytes() if sys.argv[1:] else sys.stdin.buffer.read()
    chunks = read_chunks(source)
    print('Chunk lengths:', [len(part) for part in chunks])
    print('Reset per read:', compare(chunks, lambda parts: ''.join(
        part.decode('utf-8', errors='replace') for part in parts)))
    stable = compare(chunks, decode)
    print('Keep decoder:', stable)
    return 0 if stable else 1


if __name__ == '__main__':
    sys.exit(main())
