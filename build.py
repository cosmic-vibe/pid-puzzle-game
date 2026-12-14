import pathlib
src = pathlib.Path('src')
r = lambda f: (src / f).read_text()
l1 = "(() => {\n" + r('engine.js') + "\n" + r('l1-def.js') + "\n})();\n"
app = "\n".join([r('core.js'), r('ui-kit.js'), l1, r('l2.js'), r('l3.js'), r('l4.js'), r('ui.js')])
out = r('index.html').replace('/*APP*/', app)
pathlib.Path('index.html').write_text(out)
print(len(out))
