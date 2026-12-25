import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const escape = s => s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const seconds = (m,s) => Number(m)*60 + Number(s)
const files = ['Huong-dan.md', 'assets/fonts']
const timing = {}
let play=`<style>@media screen{body{overflow:hidden;background:#111c30}section{display:none;transform-origin:top left}section.active{display:block}}</style><script>const a=[...document.querySelectorAll('section')];let i=0;function go(k){i=Math.min(Math.max(k,0),a.length-1);a.forEach((el,j)=>{el.classList.toggle('active',j===i);const video=el.querySelector('video');if(video&&i!==j)video.pause()});let z=Math.min(innerWidth/1600,innerHeight/900);a[i].style.transform='translate('+(innerWidth-1600*z)/2+'px,'+(innerHeight-900*z)/2+'px) scale('+z+')';location.hash=i+1}onresize=()=>go(i);go(+location.hash.slice(1)-1||0);onkeydown=e=>{if(['ArrowRight','PageDown',' '].includes(e.key))go(i+1);if(['ArrowLeft','PageUp'].includes(e.key))go(i-1);if(e.key==='Home')go(0);if(e.key==='f')document.documentElement.requestFullscreen();if(e.key==='n')alert(a[i].dataset.speakerNotes)};onclick=e=>{if(e.target.tagName!=='VIDEO')go(i+1)}</script>`
for (const [id,name,count,total,videoPage,video,length] of [
  ['Bao-ve','Bảo vệ',17,720,12,'TNexus-demo.mp4',60],
  ['Du-thi','Dự thi',16,540,9,'TeamNexus-80s.mp4',80],
]) {
  const {header,pages} = JSON.parse(readFileSync('slides/'+id+'.json','utf8'))
  if (pages.length !== count) throw Error(id+' sai số trang')
  let elapsed = 0
  let html = header
  let cues = '# TeamNexus • '+name+'\n\n'
  timing[id] = pages.map(({title,notes,body},i)=>{
    const page = i+1
    const time = notes.match(/^Thành viên (\d+)\s+(\d+):(\d+)–(\d+):(\d+)/)
    let duration = 0
    if (time) {
      const start = seconds(time[2],time[3])
      const end = seconds(time[4],time[5])
      if (start !== elapsed || end <= start) throw Error(id+' sai mốc '+page)
      elapsed = end
      duration = end-start
    } else if (!notes.startsWith('Phản biện B')) throw Error(id+' thiếu giờ trang '+page)
    if (page === videoPage ? !body.includes('src="'+video+'"') || duration !== length : body.includes('<video')) {
      throw Error(id+' sai video trang '+page)
    }
    html += '<section data-document-role="page" data-label="'+escape(title)+'" data-speaker-notes="'+escape(notes)+'">'+body+'</section>\n'
    cues += '## '+page+'. '+title+'\n\n'+notes+'\n\n'
    return {page,title,speaker:time ? Number(time[1]) : null,seconds:duration}
  })
  if (elapsed !== total) throw Error(id+' sai tổng thời lượng')
  const deck = 'TeamNexus-'+id+'.html'
  const script = 'Loi-dan-'+id+'.md'
  writeFileSync('output/'+deck,html+play+'</body></html>\n')
  writeFileSync('output/'+script,cues.trimEnd()+'\n')
  files.push(deck,script,...Array.from(html.matchAll(/(?:src|poster)="([^"]+)"/g),m=>m[1]))
}
writeFileSync('timing.json',JSON.stringify(timing,null,2)+'\n')
mkdirSync('build',{recursive:true})
const archive = 'TNexus-ngoai-tuyen.zip'
execFileSync(process.platform === 'win32' ? 'tar.exe' : 'bsdtar',
  ['-a','-cf','../build/'+archive,...new Set(files)],{cwd:'output'})
copyFileSync('build/'+archive,'output/'+archive)
