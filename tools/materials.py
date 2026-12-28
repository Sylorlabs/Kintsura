#!/usr/bin/env python3
"""List material signatures or emit copyable Zag for a file in demo/."""
import argparse
import difflib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
DEFAULTS = dict(x='x', y='y', w='w', h='h', heat='1.0', hit_x='160.0', hit_y='80.0', seconds='0.5')


def catalog():
    source = (ROOT / 'zk/presets.zag').read_text()
    rules = re.findall(r'^// preset: (.+)\npub fn (\w+)\(([^)]*)\) ([\w.]+) \{', source, re.M)
    if not rules or len(rules) != source.count('// preset: '):
        raise ValueError('Unrecognized preset signature in zk/presets.zag')
    result = {}
    for help_text, name, args, returns in rules:
        if name in result:
            raise ValueError(f'Duplicate preset {name}')
        params = [a.split(':')[0].strip() for a in args.split(',')]
        values = ', '.join(DEFAULTS[key] for key in params)
        result[name] = dict(name=name, description=help_text, parameters=args, returns=returns,
                            reads_backdrop=returns == 'glass.Glass', expression=f'presets.{name}({values})')
    return result


def example(entry):
    pane = entry['reads_backdrop']
    target = '../render/glass.zag' if pane else '../zk/material.zag'
    alias = 'glass' if pane else 'mat'
    args = 'x: f64, y: f64' + (', w: f64, h: f64' if pane else '')
    return (f'@import("../zk/presets.zag") as presets\n@import("{target}") as {alias}\n\n'
            f'pub fn custom({args}) {entry["returns"]} {{\n'
            f'    let material: {entry["returns"]} = {entry["expression"]};\n'
            '    return material;\n}\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('name', nargs='?', help='preset to inspect or copy')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--json', action='store_true', help='machine-readable catalog')
    group.add_argument('--example', action='store_true', help='emit an editable function')
    args = parser.parse_args()
    items = catalog()
    if args.name:
        if args.name not in items:
            near = difflib.get_close_matches(args.name, items, n=1)
            parser.error(f'unknown preset {args.name!r}. Try ' + (near[0] if near else ', '.join(items)))
        items = {args.name: items[args.name]}
    if args.example:
        if not args.name:
            parser.error('--example needs a preset name')
        print(example(items[args.name]), end='')
    elif args.json:
        print(json.dumps(list(items.values()), indent=2))
    else:
        for item in items.values():
            print(item['expression'], '->', item['returns'], ' ', item['description'])


if __name__ == '__main__':
    main()
