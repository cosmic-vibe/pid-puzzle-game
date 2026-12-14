import pathlib
src = pathlib.Path('src')
r = lambda f: (src / f).read_text()
l1 = "(() => {\n" + r('engine.js') + "\n" + r('l1-def.js') + "\n})();\n"
board = "const SBX = (() => {\n" + r('chem.js') + "\n" + r('flow.js') + "\n" + r('missions.js') + "\n" + r('board.js').replace('const SBX = (() => {', 'return (() => {', 1) + "\n})();\n"
app = "\n".join([r('core.js'), r('ui-kit.js'), l1, r('l2.js'), r('l3.js'), r('l4.js'), board, r('ui.js')])
out = r('index.html').replace('/*APP*/', app)
pathlib.Path('index.html').write_text(out)
print(len(out))
