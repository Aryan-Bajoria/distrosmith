# Product film

Re-render: `node render.cjs frames 0 3600`, then `python3 audio.py && python3 master.py music.wav 1.15 drums=0.5 wet=0.24 bass=0.6 pad=1.2 arp=1.3 fx=0.9 air=5 trim=0.62`, then join the frames and `music.wav` with ffmpeg at 60 fps.
