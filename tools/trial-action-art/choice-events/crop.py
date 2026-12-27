"""Deterministic production crop of the original illustrated event sheet."""
from pathlib import Path
from PIL import Image

here = Path(__file__).resolve().parent
destination = here.parents[2] / 'public' / 'assets' / 'trial-v1' / 'events'
atlas = Image.open(here / 'atlas.png')
assert atlas.size == (1536, 1024)
for i, name in enumerate(('inkstone', 'mirror', 'stele')):
    atlas.crop((512*i+3, 3, 512*(i+1)-3, 509)).resize((512, 512), Image.Resampling.LANCZOS).save(destination / f'trialx_{name}.webp', quality=87, method=6)
