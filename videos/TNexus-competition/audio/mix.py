from pathlib import Path
from subprocess import run
here=Path(__file__).resolve().parent
old=here.parent.parent/'TNexus-pitch'/'assets'
args=['ffmpeg','-v','error','-y']
for src in ('music','click','chime'):
 args+=['-i',str(old/(src+'.mp3'))]
clicks=[8.10,22.12,38.14,56.10,61.35,72.10]
filters=['[0:a]aresample=48000,asplit=2[pre][post]','[pre]atrim=end=40,asetpts=PTS-STARTPTS[p1]','[post]atrim=start=20,asetpts=PTS-STARTPTS[p2]','[p1][p2]concat=n=2:v=0:a=1,volume=3.5dB[bg]','[1:a]aresample=48000,volume=-5dB,asplit=6[c0][c1][c2][c3][c4][c5]']
for i,at in enumerate(clicks):
 filters.append(f'[c{i}]adelay={round(at*1000)}:all=1[d{i}]')
filters+=['[2:a]aresample=48000,volume=-3dB,adelay=77000:all=1[end]','[bg][d0][d1][d2][d3][d4][d5][end]amix=inputs=8:normalize=0:duration=first,volume=6dB,afade=in:d=0.22,afade=out:st=79.35:d=0.65[out]']
run(args+['-filter_complex',';'.join(filters),'-map','[out]','-ar','48000','-ac','2',str(here/'mix.wav')],check=True)


