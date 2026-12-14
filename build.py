import pathlib
s=pathlib.Path('src/index.html').read_text()
e=pathlib.Path('src/engine.js').read_text()
e=e.replace("if (typeof module !== 'undefined')","if (typeof module !== 'undefined' && module.exports)")
out=s.replace('/*ENGINE*/',e)
pathlib.Path('index.html').write_text(out)
print(len(out))
