import sys,os,glob,subprocess
from PIL import Image,ImageDraw,ImageFont
d,out,robot=sys.argv[1:4]
labs=[l.rstrip('\n').split(' ',2) for l in open(d+'/labels.txt')]
font=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',20)
fs=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',14)
fr=sorted(glob.glob(d+'/f*.ppm'))
for i,f in enumerate(fr):
    im=Image.open(f).convert('RGB'); W,H=im.size
    lab=next((l[2] for l in labs if int(l[0])<=i<int(l[1])), '')
    dr=ImageDraw.Draw(im); dr.rectangle([0,0,W,32],fill=(20,24,30)); dr.text((10,3),lab,font=font,fill='white')
    dr.text((10,H-22),'%s  irtviewer (EusLisp model, kinematic)'%robot,font=fs,fill=(60,60,60))
    im.save(f.replace('.ppm','.png'))
subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate','25','-i',d+'/f%05d.png','-c:v','libx264','-pix_fmt','yuv420p','-crf','22',out],check=True)
Image.open(fr[len(fr)//3].replace('.ppm','.png')).save(out.replace('.mp4','.png'))
