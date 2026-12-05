const Jimp=require('jimp'),path=require('path')
function loadProofFont(info){
 const glyphs=require('./proof-glyphs'),zlib=require('zlib')
 const needed=Array.from(new Set(Array.from('预约空间地点姓名学号现场签到未填写?'+Object.values(info).join(''))))
 const width=480,height=Math.max(32,Math.ceil(needed.length/16)*32),page=new Jimp(width,height,0xffffff00),chars={}
 needed.forEach((char,i)=>{const entry=glyphs[char.codePointAt(0)]||glyphs[63],alpha=zlib.inflateSync(Buffer.from(entry[1],'base64')),x=i%16*30,y=Math.floor(i/16)*32
  for(let row=0;row<32;row++)for(let col=0;col<30;col++)page.bitmap.data[((y+row)*width+x+col)*4+3]=alpha[row*30+col]
  chars[char]={x,y,width:30,height:32,xoffset:0,yoffset:0,xadvance:entry[0],page:0,chnl:15}
 })
 return {chars,kernings:{},pages:[page],common:{lineHeight:32}}
}
function layout(photoWidth,photoHeight,contentHeight){
 const margin=Math.max(12,Math.round(Math.min(photoWidth,photoHeight)*.025))
 const landscape=photoWidth>photoHeight
 const scale=Math.min((photoWidth-margin*2)*(landscape?.74:.94)/720,(photoHeight-margin*2)*.56/contentHeight,1.2)
 const width=Math.max(1,Math.round(720*scale)),height=Math.max(1,Math.round(contentHeight*scale))
 return {width,height,x:margin,y:photoHeight-height-margin}
}
module.exports=async function(image,info){
 const font=loadProofFont(info)
 const clock=font
 image.scaleToFit(1200,1200)
 const width=720,padding=36
 const wrap=(raw,size,maxWidth=width-padding*2)=>{const lines=[];let line='';for(const char of String(raw||'未填写')){if(Jimp.measureText(font,line+char)*(size/22)>maxWidth){lines.push(line);line=char}else line+=char}if(line)lines.push(line);return lines}
 const title=wrap(info.roomName,28,410),place=wrap(info.location,24,500),name=wrap(info.userName,27,500),number=wrap(info.studentId,27,500)
 const titleHeight=title.length*36,placeHeight=Math.max(44,place.length*32+12),nameHeight=Math.max(44,name.length*36+8),numberHeight=Math.max(44,number.length*36+8)
 const headerHeight=Math.max(116,titleHeight+62)
 const height=headerHeight+placeHeight+nameHeight+numberHeight+76
 const bounds=layout(image.bitmap.width,image.bitmap.height,height)
 const panel=image.clone().crop(bounds.x,bounds.y,bounds.width,bounds.height).resize(width,height).blur(14)
 const glaze=new Jimp(width,height,0xffffff00)
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const cool=Math.max(0,1-Math.hypot(x/width,y/height)),warm=Math.max(0,(x/width+y/height-1)*.7)
  glaze.setPixelColor(Jimp.rgbaToInt(Math.round(248-cool*12),Math.round(250-cool*3),Math.round(250-warm*23),226),x,y)
 }
 panel.composite(glaze,0,0)
 const rect=(w,h,c,x,y)=>panel.composite(new Jimp(w,h,c),x,y)
 const centered=(value,y,size,color,bold=false,source=font,left=0,moduleWidth=width)=>{
  const tw=Math.max(1,Jimp.measureText(source,String(value))),lh=32
  const text=new Jimp(tw+4,lh,0xffffff00);text.print(source,1,0,String(value))
  text.scan(0,0,text.bitmap.width,text.bitmap.height,function(x,y,i){this.bitmap.data[i]=color[0];this.bitmap.data[i+1]=color[1];this.bitmap.data[i+2]=color[2]})
  if(bold){const copy=text.clone();text.composite(copy,1,0)}
  const ratio=size/22;text.resize(Math.max(1,Math.round(text.bitmap.width*ratio)),Math.round(lh*ratio))
  panel.composite(text,left+Math.round((moduleWidth-text.bitmap.width)/2),y)
 }
 const navy=[26,67,94],teal=[36,113,125],gold=[147,105,48],green=[40,116,90]
 // 保留左侧空间、右侧时间及标签/内容分区，各模块内部居中。
 const titleWidth=440,timeLeft=476,timeWidth=208
 centered('预约空间',20,21,gold,true,font,24,titleWidth)
 let y=54
 for(const line of title){centered(line,y,28,navy,true,font,24,titleWidth);y+=36}
 rect(timeWidth,58,0x347d93ed,timeLeft,20)
 centered(String(info.time).slice(11,16),26,36,[255,255,255],true,clock,timeLeft,timeWidth)
 centered(String(info.time).slice(0,10),87,21,teal,false,font,timeLeft,timeWidth)
 rect(width-48,2,0x8bb8c5aa,24,headerHeight)
 y=headerHeight+12
 const labelLeft=24,labelWidth=102,valueLeft=140,valueWidth=556
 const row=(label,lines,rowHeight,size,color,background)=>{
  rect(labelWidth,rowHeight-4,background,labelLeft,y)
  centered(label,y+(rowHeight-30)/2,22,teal,true,font,labelLeft,labelWidth)
  const textHeight=lines.length*(size+8)
  let lineY=y+(rowHeight-textHeight)/2
  for(const line of lines){centered(line,lineY,size,color,true,font,valueLeft,valueWidth);lineY+=size+8}
  y+=rowHeight
 }
 row('地点',place,placeHeight,24,teal,0xe0eef3aa)
 row('姓名',name,nameHeight,27,navy,0xe6edf5aa)
 row('学号',number,numberHeight,27,gold,0xf5ead7bb)
 rect(width-48,42,0xd8eee4dd,24,height-54)
 centered('现场签到',height-50,25,green,true,font,24,width-48)
 const radius=24
 panel.scan(0,0,width,height,function(x,y,i){const dx=x<radius?radius-x:x>=width-radius?x-width+radius+1:0,dy=y<radius?radius-y:y>=height-radius?y-height+radius+1:0;if(dx&&dy&&dx*dx+dy*dy>radius*radius)this.bitmap.data[i+3]=0})
 panel.resize(bounds.width,bounds.height)
 const silhouette=panel.clone().scan(0,0,bounds.width,bounds.height,function(x,y,i){this.bitmap.data[i]=23;this.bitmap.data[i+1]=57;this.bitmap.data[i+2]=76;this.bitmap.data[i+3]=Math.round(this.bitmap.data[i+3]*.15)})
 const shadow=new Jimp(bounds.width+32,bounds.height+32,0xffffff00).composite(silhouette,16,16).blur(10)
 image.composite(shadow,bounds.x-14,bounds.y-10)
 image.composite(panel,bounds.x,bounds.y)
 return image.quality(88).getBufferAsync(Jimp.MIME_JPEG)
}
module.exports.layout=layout
