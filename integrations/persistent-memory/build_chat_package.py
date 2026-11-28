"""Package the existing continuity contract; never install, connect or deploy.

The only accepted endpoint is the approved isolated Phase B release. A production
profile requires its own reviewed source change and release authorization.
"""
from pathlib import Path
from urllib.parse import urlsplit
import argparse
import hashlib
import json
import shutil
import zipfile

ROOT = Path(__file__).resolve().parent
ENDPOINT = 'https://ns-session-qualification--reviewsession-task-phase.davidahagen-tech.deno.net/mcp'
SERVER = 'neuralsynch_phase_b_qualification'
SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/'


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + '\n')


def pack(out: Path, endpoint: str):
    url = urlsplit(endpoint)
    if endpoint != ENDPOINT or url.username or url.password or url.query or url.fragment:
        raise ValueError('Only the exact isolated endpoint is qualified by this package')
    if out.exists():
        raise ValueError('Use a new output directory; existing release evidence is preserved')
    plugin = out / 'neuralsynch-continuity'
    plugin.mkdir(parents=True)
    identity = {'name': 'neuralsynch-continuity', 'version': '0.1.1',
                'author': {'name': 'NeuralSynch'},
                'description': 'Isolated NeuralSynch project continuity qualification.'}
    write_json(plugin / 'plugin.json', {'$schema': SCHEMA + 'plugin.schema.json',
                                       **identity})
    write_json(plugin / 'mcp.json', {'$schema': SCHEMA + 'mcp.schema.json',
                                    'mcpServers': {SERVER: {'type': 'streamable-http', 'url': endpoint}}})
    # Compatibility files reference the same endpoint, with normal host OAuth.
    # There are no tokens, headers, command transports or lifecycle hooks.
    write_json(plugin / '.mcp.json', {'mcpServers': {SERVER: {'type': 'http', 'url': endpoint}}})
    write_json(plugin / '.claude-plugin/plugin.json', identity)
    write_json(plugin / '.codex-plugin/plugin.json', {**identity,
               'skills': './skills/', 'mcpServers': './.mcp.json'})
    shutil.copytree(ROOT / 'skills', plugin / 'skills')
    shutil.copyfile(ROOT / 'CHAT-HOST-SETUP.md', plugin / 'README.md')
    entries = []
    for path in sorted(plugin.rglob('*')):
        if path.is_file():
            entries.append({'path': path.relative_to(plugin).as_posix(),
                            'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                            'bytes': path.stat().st_size})
    for name, base in [('plugin.zip', plugin),
                       ('claude-chat-skill.zip', plugin / 'skills/continue-project')]:
        with zipfile.ZipFile(out / name, 'w', zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(base.rglob('*')):
                if path.is_file():
                    info = zipfile.ZipInfo((Path(base.name) / path.relative_to(base)).as_posix(),
                                           date_time=(2026, 11, 27, 0, 0, 0))
                    info.compress_type = zipfile.ZIP_DEFLATED
                    info.external_attr = 0o100644 << 16
                    archive.writestr(info, path.read_bytes())
    write_json(out / 'PACKAGE.json', {
        'schema': 'neuralsynch.pm1-chat-package.v1', 'endpoint': endpoint,
        'server': SERVER, 'isolated_only': True, 'installed': False,
        'funding': 'closed', 'lifecycle_hooks': False,
        'authentication': 'normal host OAuth; no packaged credential',
        'ordinary_chat_acceptance': 'pending actual host connection and conversation',
        'files': entries,
        'archives': {p.name: {'sha256': hashlib.sha256(p.read_bytes()).hexdigest(),
                             'bytes': p.stat().st_size} for p in sorted(out.glob('*.zip'))},
    })
    return plugin


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--endpoint', default=ENDPOINT)
    args = parser.parse_args()
    print(pack(args.output.resolve(), args.endpoint))
