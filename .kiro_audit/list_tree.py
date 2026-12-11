import os, sys

def list_tree(root, skip_dirs=None, extensions=None, max_depth=None, out=None):
    if skip_dirs is None:
        skip_dirs = set()
    if out is None:
        out = sys.stdout
    for dirpath, dirs, files in os.walk(root):
        rel = os.path.relpath(dirpath, root)
        depth = 0 if rel == '.' else rel.count(os.sep) + 1
        if max_depth is not None and depth > max_depth:
            dirs[:] = []
            continue
        dirs[:] = sorted([d for d in dirs if d not in skip_dirs])
        for f in sorted(files):
            if extensions is None or any(f.endswith(e) for e in extensions):
                print(os.path.join(rel, f), file=out)

SKIP = {'Binaries','Intermediate','DerivedDataCache','__pycache__','.git','node_modules','.venv','.python','dist'}

if len(sys.argv) < 2:
    roots = [
        r'd:\RandomShit\unreal',
        r'd:\RandomShit\python\src',
        r'd:\RandomShit\scripts',
        r'd:\RandomShit\docs',
        r'd:\RandomShit\dashboard',
        r'd:\RandomShit\integration',
        r'd:\RandomShit\data',
        r'd:\RandomShit\models',
        r'd:\RandomShit\runs',
    ]
    for r in roots:
        if os.path.exists(r):
            print(f"\n=== {r} ===")
            list_tree(r, skip_dirs=SKIP, max_depth=6)
        else:
            print(f"\n=== {r} === [NOT FOUND]")
else:
    list_tree(sys.argv[1], skip_dirs=SKIP, max_depth=int(sys.argv[2]) if len(sys.argv) > 2 else None)
