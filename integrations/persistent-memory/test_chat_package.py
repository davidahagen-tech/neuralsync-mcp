"""Provider-free package acceptance: no installation or remote connection."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile
from build_chat_package import ENDPOINT, SERVER, pack

checks = []
with tempfile.TemporaryDirectory(prefix='ns-pm1-chat-') as temp:
    root = Path(temp)
    first, second = root/'a', root/'b'
    plugin = pack(first, ENDPOINT)
    pack(second, ENDPOINT)
    for name in ('plugin.zip', 'claude-chat-skill.zip'):
        assert (first/name).read_bytes() == (second/name).read_bytes()
        with zipfile.ZipFile(first/name) as archive:
            names = archive.namelist()
            assert len(names) == len(set(names))
            assert all(not Path(n).is_absolute() and '..' not in Path(n).parts for n in names)
            assert all(not n.endswith(('.py','.sh','.ts','.env')) for n in names)
        checks.append(name + ': reproducible, no path escape or executable transport')
    for bad in (ENDPOINT+'?token=x', ENDPOINT+'#x', ENDPOINT.replace('https:', 'http:'),
                'https://example.com/mcp', ENDPOINT.replace('https://','https://user:pass@')):
        try:
            pack(root/'rejected', bad)
            raise AssertionError('Unqualified endpoint accepted')
        except ValueError:
            assert not (root/'rejected').exists()
    checks.append('wrong endpoint, credentials, query, fragment and plain HTTP rejected before output')
    before = (first/'PACKAGE.json').read_bytes()
    try:
        pack(first, ENDPOINT)
        raise AssertionError('Existing release overwritten')
    except ValueError:
        assert (first/'PACKAGE.json').read_bytes() == before
    checks.append('preexisting package preserved')
    portable = json.loads((plugin/'mcp.json').read_text())
    compat = json.loads((plugin/'.mcp.json').read_text())
    assert portable['mcpServers'] == {SERVER: {'type':'streamable-http','url':ENDPOINT}}
    assert compat['mcpServers'] == {SERVER: {'type':'http','url':ENDPOINT}}
    manifest = json.loads((plugin/'plugin.json').read_text())
    assert manifest['$schema'] == 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json'
    assert set(manifest) <= {'$schema','name','version','description','author'}
    assert not (plugin/'hooks').exists()
    assert all('hooks' not in json.loads(p.read_text()) for p in plugin.rglob('*.json'))
    combined = '\n'.join(p.read_text() for p in plugin.rglob('*') if p.is_file())
    assert all(secret not in combined for secret in ('viralbrain','e608188a','access_token','refresh_token','Authorization:'))
    checks.append('one endpoint, portable/native transports, no hooks or Owner credentials/scope')
    ruby = """
require 'yaml'; require 'json'
s=File.read(ARGV[0]); f=s.match(/\\A---\\n(.*?)\\n---/m); raise 'frontmatter' unless f
h=YAML.safe_load(f[1]); raise 'fields' unless h.keys.sort==['description','name']
raise 'name' unless h['name']=='continue-project' && h['name'].length<=64
raise 'description' unless h['description'].is_a?(String) && h['description'].length<=1024 && h['description'] !~ /[<>]/
ui=YAML.safe_load(File.read(ARGV[1])); raise 'ui' unless ui['interface']['default_prompt'].include?('$continue-project')
puts JSON.generate({frontmatter:true,ui:true})
"""
    subprocess.run(['ruby','-ryaml','-e',ruby,str(plugin/'skills/continue-project/SKILL.md'),
                    str(plugin/'skills/continue-project/agents/openai.yaml')], check=True, capture_output=True)
    checks.append('skill YAML and UI YAML parse with system YAML; name/description bounds valid')
    for entry in json.loads((first/'PACKAGE.json').read_text())['files']:
        data = (plugin/entry['path']).read_bytes()
        assert hashlib.sha256(data).hexdigest()==entry['sha256'] and len(data)==entry['bytes']
    checks.append('every packaged source byte matches manifest hash')
print(json.dumps({'passed':len(checks),'checks':checks,'provider_calls':0,
                  'installed':False,'ordinary_chat_accepted':False},indent=2))
