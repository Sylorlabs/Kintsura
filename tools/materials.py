#!/usr/bin/env python3
"""List material signatures or emit copyable Sylor for a file in demo/."""
import argparse
import difflib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
DEFAULTS = dict(x='x', y='y', w='w', h='h', heat='1.0', pressure='0.8', hit_x='160.0', hit_y='80.0', seconds='0.5',
                from_x='32.0', from_y='60.0', to_x='220.0', to_y='92.0')
STROKES = {
    'brush': ('terrain', 'brush', 'grass_defaults', 'Grass', {
        'radius': 'influence in px', 'bend': 'strength from 0 to 1', 'recovery': 'seconds to rest'}),
    'rake': ('terrain', 'rake', 'sand_defaults', 'Sand', {
        'radius': 'groove radius in px', 'depth': 'depth in px', 'settle': 'seconds to rest, 0 keeps the groove'}),
    'pour': ('syrup', 'ribbon', 'defaults', 'Syrup', {
        'radius': 'initial radius in px', 'height': 'height in px', 'viscosity': 'positive time multiplier'}),
}


def controls(name):
    # Extract actual defaults rather than maintaining a second set of values.
    module, _, factory, typename, descriptions = STROKES[name]
    source = (ROOT / f'zk/{module}.syl').read_text()
    body = source.split(f'pub fn {factory}() {typename} {{', 1)[1].split('}', 1)[0]
    fields = re.findall(r'\.(\w+)\s*=\s*([0-9.]+)', body)
    descriptions = dict(descriptions, seed='texture variation')
    if {k for k, _ in fields} != set(descriptions):
        raise ValueError(f'Update controls for {name}')
    return {k: dict(default=float(v), description=descriptions[k]) for k, v in fields}


def catalog():
    source = (ROOT / 'zk/presets.syl').read_text()
    rules = re.findall(r'^// preset: (.+)\npub fn (\w+)\(([^)]*)\) ([\w.]+) \{', source, re.M)
    if not rules or len(rules) != source.count('// preset: '):
        raise ValueError('Unrecognized preset signature in zk/presets.syl')
    result = {}
    for help_text, name, args, returns in rules:
        if name in result:
            raise ValueError(f'Duplicate preset {name}')
        params = [a.split(':')[0].strip() for a in args.split(',')]
        values = ', '.join(DEFAULTS[key] for key in params)
        result[name] = dict(name=name, description=help_text, parameters=args, returns=returns,
                            reads_backdrop=returns == 'glass.Glass', expression=f'presets.{name}({values})')
        if name in STROKES:
            result[name]['controls'] = controls(name)
            result[name]['advanced_example'] = f'tools/materials.py {name} --example --advanced'
    return result


def example(entry, advanced=False):
    if advanced:
        name = entry['name']
        module, function, factory, typename, _ = STROKES[name]
        lines = [f'@import("../zk/{module}.syl") as {module}',
                 '@import("../zk/material.syl") as mat', '',
                 f'pub fn custom({entry["parameters"]}) mat.Surface {{',
                 f'    let options: {module}.{typename} = {module}.{factory}();']
        for field, spec in entry['controls'].items():
            lines.append(f'    options.{field} = {spec["default"]}; // {spec["description"]}')
        lines.append(f'    return {module}.{function}(x, y, from_x, from_y, to_x, to_y, seconds, options);')
        return chr(10).join(lines + ['}', ''])
    pane = entry['reads_backdrop']
    target = '../render/glass.syl' if pane else '../zk/material.syl'
    alias = 'glass' if pane else 'mat'
    args = 'x: f64, y: f64' + (', w: f64, h: f64' if pane else '')
    return (f'@import("../zk/presets.syl") as presets\n@import("{target}") as {alias}\n\n'
            f'pub fn custom({args}) {entry["returns"]} {{\n'
            f'    let material: {entry["returns"]} = {entry["expression"]};\n'
            '    return material;\n}\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('name', nargs='?', help='preset to inspect or copy')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--json', action='store_true', help='machine-readable catalog')
    group.add_argument('--example', action='store_true', help='emit an editable function')
    parser.add_argument('--advanced', action='store_true', help='show tunable brush, rake or pour options')
    parser.add_argument('--live', action='store_true', help='stateful material recipes and runnable examples (docs/MATTER.md)')
    args = parser.parse_args()
    if args.live:
        source = (ROOT / 'zk/matter.syl').read_text()
        names = re.findall(r'^pub fn (\w+)\(\) Recipe', source, re.M)
        if args.advanced or args.example:
            parser.error('--live emits a complete editable program by default')
        if args.name and args.name not in names:
            parser.error('live recipes: ' + ', '.join(names))
        entries = [dict(name=n, expression=f'matter.{n}()', example=f'tools/materials.py {n} --live',
                        guide='docs/MATTER.md', controls=['motion.viscosity', 'motion.tension',
                        'motion.yield_stress', 'medium.ior', 'medium.absorption', 'medium.scatter',
                        'medium.transmission', 'surface.base', 'surface.emission', 'surface.metal',
                        'surface.normal', 'surface.roughness']) for n in names if not args.name or n==args.name]
        if args.json:
            print(json.dumps(entries, indent=2))
        elif args.name:
            print((ROOT / 'tools/live_example.syl.txt').read_text().replace('PRESET',args.name), end='')
        else:
            for e in entries:
                print(e['example'])
        return
    if args.advanced and args.name not in STROKES:
        parser.error('--advanced needs brush, rake or pour')
    items = catalog()
    if args.name:
        if args.name not in items:
            near = difflib.get_close_matches(args.name, items, n=1)
            parser.error(f'unknown preset {args.name!r}. Try ' + (near[0] if near else ', '.join(items)))
        items = {args.name: items[args.name]}
    if args.example:
        if not args.name:
            parser.error('--example needs a preset name')
        print(example(items[args.name], args.advanced), end='')
    elif args.json:
        print(json.dumps(list(items.values()), indent=2))
    else:
        for item in items.values():
            print(item['expression'], '->', item['returns'], ' ', item['description'])
            if 'controls' in item:
                print('    Customize with', item['advanced_example'])
                if args.advanced:
                    for field, spec in item['controls'].items():
                        print(f'    {field} = {spec["default"]}  {spec["description"]}')


if __name__ == '__main__':
    main()
