const $=id=>document.getElementById(id);
const fileInput=$('fileInput'), result=$('resultCanvas'), original=$('originalCanvas'), ctx=result.getContext('2d',{willReadFrequently:true});
let sourceImage=null, sourceName='imagen', ratio=1, deferredPrompt=null, currentView='result', rawImageData=null, bgPickMode=false, bgSample=null, cropMode=false, cropStart=null, cropEnd=null;
const settings=['brightness','contrast','exposure','highlights','shadows','sharpness','gamma','threshold','strength'];
const presets={wood:{method:'fs',contrast:22,brightness:4,gamma:.9,threshold:128,hint:'Madera clara: prueba Floyd–Steinberg y contraste alto. Ajusta según veta y tono.'},mdf:{method:'atkinson',contrast:30,brightness:8,gamma:.85,threshold:135,hint:'MDF: suele agradecer contraste alto. Comprueba el tono real de tu tablero.'},slate:{method:'jarvis',contrast:18,brightness:0,gamma:1.05,threshold:128,hint:'Pizarra: prueba tramado Jarvis y realiza una muestra para controlar el acabado.'},leather:{method:'fs',contrast:15,brightness:5,gamma:1,threshold:128,hint:'Cuero: empieza con tramado suave y poca densidad; prueba en una zona sobrante.'},anodized:{method:'threshold',contrast:35,brightness:0,gamma:1,threshold:140,hint:'Aluminio anodizado: el resultado depende mucho del recubrimiento y del equipo.'},custom:{hint:'Ajusta manualmente todos los parámetros.'}};
function setVal(id,v){$(id).value=v;if($(id+'Out'))updateOutput(id)}
function updateOutput(id){const v=$(id).value;const suffix={strength:'%',gamma:''};$(id+'Out').textContent=id==='gamma'?Number(v).toFixed(2):v+(suffix[id]||'')}
function applyPreset(){const p=presets[$('preset').value];if(!p)return;if(p.method)setVal('method',p.method);['contrast','brightness','gamma','threshold'].forEach(k=>{if(p[k]!==undefined)setVal(k,p[k])});['exposure','highlights','shadows','sharpness'].forEach(k=>setVal(k,0));$('presetHint').textContent=p.hint;render()}
$('preset').addEventListener('change',applyPreset);
settings.forEach(id=>$(id).addEventListener('input',()=>{updateOutput(id);$('preset').value='custom';$('presetHint').textContent=presets.custom.hint;render()}));
// Los desplegables y casillas se actualizan con el evento change.
$('method').addEventListener('change',()=>{$('preset').value='custom';$('presetHint').textContent=presets.custom.hint;render()});
$('invert').addEventListener('change',()=>{ $('preset').value='custom'; $('presetHint').textContent=presets.custom.hint; render() });
$('resetBtn').onclick=()=>{if(rawImageData){original.getContext('2d').putImageData(rawImageData,0,0);bgSample=null;cancelCrop();$('bgStatus').textContent='Imagen original restaurada.'}['brightness','contrast','exposure','highlights','shadows','sharpness'].forEach(k=>setVal(k,0));setVal('threshold',128);setVal('gamma',1);setVal('strength',100);$('method').value='fs';$('invert').checked=false;$('preset').value='wood';applyPreset()};
fileInput.addEventListener('change',e=>loadFile(e.target.files[0]));
function loadFile(file){if(!file)return;if(!file.type.startsWith('image/')){alert('Selecciona un archivo de imagen.');return}const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{sourceImage=img;sourceName=file.name.replace(/\.[^.]+$/,'')||'grabado';ratio=img.width/img.height;$('emptyState').hidden=true;original.hidden=false;result.hidden=false;const max=1800,s=Math.min(1,max/Math.max(img.width,img.height));const w=Math.round(img.width*s),h=Math.round(img.height*s);[original,result].forEach(c=>{c.width=w;c.height=h});original.getContext('2d').drawImage(img,0,0,w,h);rawImageData=original.getContext('2d').getImageData(0,0,w,h);bgSample=null;bgLastPoint=null;cropMode=false;cropStart=cropEnd=null;$('cropSelection').hidden=true;setBgEnabled(true);setVectorEnabled(true);$('transformStatus').textContent='Puedes girar, reflejar o seleccionar un área para recortar.';$('bgStatus').textContent='Pulsa «Seleccionar fondo» y después toca el fondo en la vista previa.';$('canvasStage').classList.add('checker');$('widthMm').value=100;$('heightMm').value=(100*h/w).toFixed(1);$('imageInfo').textContent=`${file.name} · ${img.width} × ${img.height} px`;$('downloadPng').disabled=false;$('downloadSvg').disabled=false;URL.revokeObjectURL(url);render();updateSize()};img.onerror=()=>alert('No se pudo abrir esta imagen.');img.src=url}
const drop=$('dropZone');['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.style.background='#edf6ef'}));['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.style.background=''}));drop.addEventListener('drop',e=>loadFile(e.dataTransfer.files[0]));
function adjustTone(gray,w,h){
 const exposure=Number($('exposure').value)/50;
 const highlights=Number($('highlights').value)/100;
 const shadows=Number($('shadows').value)/100;
 const gain=Math.pow(2,exposure);
 for(let i=0;i<gray.length;i++){
   let v=Math.max(0,Math.min(255,gray[i]*gain));
   const n=v/255;
   v += shadows*85*Math.pow(1-n,2);
   v += highlights*85*Math.pow(n,2);
   gray[i]=Math.max(0,Math.min(255,v));
 }
 const amount=Number($('sharpness').value)/100;
 if(amount>0 && w>2 && h>2){
   const src=gray.slice();
   for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
     const p=y*w+x;
     const blur=(src[p-w-1]+2*src[p-w]+src[p-w+1]+2*src[p-1]+4*src[p]+2*src[p+1]+src[p+w-1]+2*src[p+w]+src[p+w+1])/16;
     gray[p]=Math.max(0,Math.min(255,src[p]+(src[p]-blur)*amount*1.8));
   }
 }
}
function applyDither(gray,w,h,method){
const thr=Number($('threshold').value),strength=Number($('strength').value)/100;
if(method==='gray'){for(let p=0;p<gray.length;p++)gray[p]=Math.max(0,Math.min(255,gray[p]));}
else if(method==='threshold'){for(let p=0;p<gray.length;p++)gray[p]=gray[p]<thr?0:255;}
else if(method==='bayer'){const b=[[0,48,12,60,3,51,15,63],[32,16,44,28,35,19,47,31],[8,56,4,52,11,59,7,55],[40,24,36,20,43,27,39,23],[2,50,14,62,1,49,13,61],[34,18,46,30,33,17,45,29],[10,58,6,54,9,57,5,53],[42,26,38,22,41,25,37,21]];for(let y=0;y<h;y++)for(let x=0;x<w;x++){let p=y*w+x;gray[p]=(gray[p]<(b[y%8][x%8]+.5)*4*strength+thr-128)?0:255}}
else{let matrix,div;if(method==='atkinson'){matrix=[[1,0,1/8],[2,0,1/8],[-1,1,1/8],[0,1,1/8],[1,1,1/8],[0,2,1/8]];div=1}else if(method==='jarvis'){matrix=[[1,0,7/48],[2,0,5/48],[-2,1,3/48],[-1,1,5/48],[0,1,7/48],[1,1,5/48],[2,1,3/48],[-2,2,1/48],[-1,2,3/48],[0,2,5/48],[1,2,3/48],[2,2,1/48]];div=1}else if(method==='stucki'){matrix=[[1,0,8/42],[2,0,4/42],[-2,1,2/42],[-1,1,4/42],[0,1,8/42],[1,1,4/42],[2,1,2/42],[-2,2,1/42],[-1,2,2/42],[0,2,4/42],[1,2,2/42],[2,2,1/42]];div=1}else{matrix=[[1,0,7/16],[-1,1,3/16],[0,1,5/16],[1,1,1/16]];div=1}
for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=y*w+x,old=gray[p],neu=old<thr?0:255,err=(old-neu)*strength;gray[p]=neu;for(const [dx,dy,f] of matrix){const nx=x+dx,ny=y+dy;if(nx>=0&&nx<w&&ny>=0&&ny<h)gray[ny*w+nx]+=err*f/div}}}

return gray;
}
function render(){if(!sourceImage)return;const w=original.width,h=original.height;result.width=w;result.height=h;const src=original.getContext('2d').getImageData(0,0,w,h),d=src.data;let gray=new Float32Array(w*h);const bright=Number($('brightness').value),contrast=Number($('contrast').value),gamma=Number($('gamma').value),inv=$('invert').checked;const cf=(259*(contrast+255))/(255*(259-contrast));for(let i=0,p=0;i<d.length;i+=4,p++){let y=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];y=cf*(y-128)+128+bright;gray[p]=Math.max(0,Math.min(255,y))}
adjustTone(gray,w,h);
for(let p=0;p<gray.length;p++){let y=255*Math.pow(Math.max(0,Math.min(255,gray[p]))/255,1/gamma);gray[p]=inv?255-y:y}
const method=$('method').value;gray=applyDither(gray,w,h,method);
const out=ctx.createImageData(w,h);for(let p=0,i=0;p<gray.length;p++,i+=4){const v=Math.max(0,Math.min(255,gray[p]));out.data[i]=out.data[i+1]=out.data[i+2]=v;out.data[i+3]=src.data[i+3]}ctx.putImageData(out,0,0);updateComparison(gray,w,h);$('pixelInfo').textContent=`${w} × ${h} px`;drawView();updateSize()}
function updateComparison(baseGray,w,h){
 if(!sourceImage)return;
 const items=[['compareFs','fs'],['compareAtkinson','atkinson'],['compareJarvis','jarvis'],['compareStucki','stucki']];
 for(const [id,method] of items){
   const c=$(id);c.width=w;c.height=h;
   const data=applyDither(baseGray.slice(),w,h,method);
   const image=c.getContext('2d').createImageData(w,h),alpha=original.getContext('2d').getImageData(0,0,w,h).data;
   for(let p=0,i=0;p<data.length;p++,i+=4){const v=Math.max(0,Math.min(255,data[p]));image.data[i]=image.data[i+1]=image.data[i+2]=v;image.data[i+3]=alpha[p*4+3]}
   c.getContext('2d').putImageData(image,0,0);
 }
}
function setBgEnabled(enabled){['pickBgBtn','bgTolerance','removeBgBtn','restoreBgBtn'].forEach(id=>$(id).disabled=!enabled);['rotateLeftBtn','rotateRightBtn','flipHBtn','flipVBtn','cropModeBtn'].forEach(id=>$(id).disabled=!enabled);$('applyCropBtn').disabled=true;$('cancelCropBtn').disabled=true;}

function updateRawFromCanvas(canvas){rawImageData=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);original.width=canvas.width;original.height=canvas.height;original.getContext('2d').putImageData(rawImageData,0,0);ratio=canvas.width/canvas.height;if($('lockRatio').checked){$('heightMm').value=(Number($('widthMm').value)/ratio).toFixed(1)}bgSample=null;bgLastPoint=null;$('bgStatus').textContent='La imagen ha cambiado. Si necesitas quitar el fondo, selecciónalo de nuevo.';render();updateSize()}
function transformImage(kind){if(!rawImageData)return;cancelCrop();const w=rawImageData.width,h=rawImageData.height,src=document.createElement('canvas');src.width=w;src.height=h;src.getContext('2d').putImageData(rawImageData,0,0);const out=document.createElement('canvas'),c=out.getContext('2d');if(kind==='left'||kind==='right'){out.width=h;out.height=w;c.translate(out.width/2,out.height/2);c.rotate((kind==='right'?90:-90)*Math.PI/180);c.drawImage(src,-w/2,-h/2)}else{out.width=w;out.height=h;c.translate(kind==='h'?w:0,kind==='v'?h:0);c.scale(kind==='h'?-1:1,kind==='v'?-1:1);c.drawImage(src,0,0)}updateRawFromCanvas(out);if(kind==='left'||kind==='right'){const old=$('widthMm').value;$('widthMm').value=$('heightMm').value;$('heightMm').value=old} updateSize();$('transformStatus').textContent='Orientación actualizada. El resultado y la exportación ya reflejan el cambio.';}
$('rotateLeftBtn').onclick=()=>transformImage('left');$('rotateRightBtn').onclick=()=>transformImage('right');$('flipHBtn').onclick=()=>transformImage('h');$('flipVBtn').onclick=()=>transformImage('v');
function cancelCrop(){cropMode=false;cropStart=cropEnd=null;$('cropSelection').hidden=true;$('canvasStage').classList.remove('crop-mode');$('applyCropBtn').disabled=true;$('cancelCropBtn').disabled=true;$('cropModeBtn').disabled=!rawImageData}
$('cropModeBtn').onclick=()=>{if(!rawImageData)return;bgPickMode=false;$('canvasStage').classList.remove('pick-bg');cropMode=true;cropStart=cropEnd=null;$('cropSelection').hidden=true;$('canvasStage').classList.add('crop-mode');$('cropModeBtn').disabled=true;$('cancelCropBtn').disabled=false;$('transformStatus').textContent='Arrastra sobre la imagen para marcar el área que quieres conservar.';currentView='original';document.querySelectorAll('.view-toggle button').forEach(b=>b.classList.toggle('active',b.dataset.view==='original'));drawView()};
$('cancelCropBtn').onclick=()=>{cancelCrop();$('transformStatus').textContent='Recorte cancelado.'};
function cropPoint(e){const canvas=original.getBoundingClientRect(),stage=$('canvasStage').getBoundingClientRect();const x=Math.max(0,Math.min(canvas.width,(e.clientX-canvas.left))),y=Math.max(0,Math.min(canvas.height,(e.clientY-canvas.top)));return {x,y,stageX:canvas.left-stage.left+x,stageY:canvas.top-stage.top+y,scaleX:original.width/canvas.width,scaleY:original.height/canvas.height}}
$('canvasStage').addEventListener('pointerdown',e=>{if(!cropMode||e.target!==original)return;cropStart=cropPoint(e);cropEnd=cropStart;$('cropSelection').hidden=false;$('canvasStage').setPointerCapture(e.pointerId);updateCropBox()});
$('canvasStage').addEventListener('pointermove',e=>{if(!cropMode||!cropStart)return;cropEnd=cropPoint(e);updateCropBox()});
$('canvasStage').addEventListener('pointerup',e=>{if(!cropMode||!cropStart)return;cropEnd=cropPoint(e);updateCropBox();const a=cropStart,b=cropEnd;const x=Math.round(Math.min(a.x,b.x)*a.scaleX),y=Math.round(Math.min(a.y,b.y)*a.scaleY),w=Math.round(Math.abs(a.x-b.x)*a.scaleX),h=Math.round(Math.abs(a.y-b.y)*a.scaleY);$('cropSelection').dataset.rect=[x,y,w,h].join(',');$('applyCropBtn').disabled=w<8||h<8;$('transformStatus').textContent=w>=8&&h>=8?`Área seleccionada: ${w} × ${h} px.`:'Selecciona un área más grande.'});
function updateCropBox(){const a=cropStart,b=cropEnd;if(!a||!b)return;const el=$('cropSelection');el.style.left=Math.min(a.stageX,b.stageX)+'px';el.style.top=Math.min(a.stageY,b.stageY)+'px';el.style.width=Math.abs(a.stageX-b.stageX)+'px';el.style.height=Math.abs(a.stageY-b.stageY)+'px'}
$('applyCropBtn').onclick=()=>{const rect=$('cropSelection').dataset.rect;if(!rect||!rawImageData)return;const [x,y,w,h]=rect.split(',').map(Number);if(w<8||h<8)return;const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rawImageData.data),rawImageData.width,rawImageData.height),-x,-y);updateRawFromCanvas(c);cancelCrop();$('transformStatus').textContent=`Recorte aplicado: ${w} × ${h} px. Puedes seguir ajustando la imagen.`};

$('bgTolerance').addEventListener('input',()=>{$('bgToleranceOut').textContent=$('bgTolerance').value});
$('pickBgBtn').addEventListener('click',()=>{if(!rawImageData)return;bgPickMode=true;$('canvasStage').classList.add('pick-bg');$('bgStatus').textContent='Ahora haz clic sobre el color del fondo en la imagen.';currentView='original';document.querySelectorAll('.view-toggle button').forEach(b=>b.classList.toggle('active',b.dataset.view==='original'));drawView()});
function canvasPoint(event,canvas){const r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(canvas.width-1,Math.floor((event.clientX-r.left)*canvas.width/r.width))),y:Math.max(0,Math.min(canvas.height-1,Math.floor((event.clientY-r.top)*canvas.height/r.height)))}}
function sampleBackground(event){if(!bgPickMode||!rawImageData)return;const canvas=event.currentTarget,{x,y}=canvasPoint(event,canvas),idx=(y*canvas.width+x)*4,d=rawImageData.data;bgSample=[d[idx],d[idx+1],d[idx+2]];bgPickMode=false;$('canvasStage').classList.remove('pick-bg');$('bgStatus').textContent=`Color seleccionado: RGB ${bgSample.join(', ')}. Pulsa «Eliminar fondo».`;}
[result,original].forEach(c=>c.addEventListener('click',sampleBackground));
$('removeBgBtn').addEventListener('click',()=>{if(!rawImageData||!bgSample){$('bgStatus').textContent='Primero selecciona un punto del fondo.';return;}const w=original.width,h=original.height,src=rawImageData.data,out=new ImageData(new Uint8ClampedArray(src),w,h),data=out.data,tol=Number($('bgTolerance').value),tol2=tol*tol*3,seen=new Uint8Array(w*h),stack=[];const x0=Math.floor(w/2),y0=Math.floor(h/2);/* El punto elegido se guarda en coordenadas normalizadas del clic. */const start=bgLastPoint||{x:x0,y:y0};stack.push(start.y*w+start.x);while(stack.length){const q=stack.pop();if(q<0||q>=w*h||seen[q])continue;seen[q]=1;const i=q*4,dr=data[i]-bgSample[0],dg=data[i+1]-bgSample[1],db=data[i+2]-bgSample[2];if(dr*dr+dg*dg+db*db>tol2)continue;data[i+3]=0;const x=q%w,y=(q/w)|0;for(const n of [x>0?q-1:-1,x<w-1?q+1:-1,y>0?q-w:-1,y<h-1?q+w:-1])if(n>=0&&!seen[n]){seen[n]=1;stack.push(n)}}original.getContext('2d').putImageData(out,0,0);$('bgStatus').textContent='Fondo eliminado en la zona conectada. Puedes ajustar la tolerancia y repetir desde el original.';render()});
$('restoreBgBtn').addEventListener('click',()=>{if(!rawImageData)return;original.getContext('2d').putImageData(rawImageData,0,0);bgSample=null;$('bgStatus').textContent='Imagen original restaurada. Selecciona de nuevo el fondo si lo necesitas.';render()});
let bgLastPoint=null;function rememberBgPoint(event){if(!bgPickMode)return;const pt=canvasPoint(event,event.currentTarget);bgLastPoint=pt;sampleBackground(event)}[result,original].forEach(c=>{c.removeEventListener('click',sampleBackground);c.addEventListener('click',rememberBgPoint)});
function drawView(){const mode=currentView;result.hidden=mode==='original'||mode==='split';original.hidden=mode==='result'||mode==='split';$('splitView').hidden=mode!=='split';if(mode==='split'&&sourceImage){copyCanvas(original,$('splitOriginal'));copyCanvas(result,$('splitResult'))}}
function copyCanvas(a,b){b.width=a.width;b.height=a.height;b.getContext('2d').drawImage(a,0,0)}
document.querySelectorAll('.view-toggle button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.view-toggle button').forEach(x=>x.classList.toggle('active',x===b));currentView=b.dataset.view;drawView()});
$('widthMm').addEventListener('input',()=>{if($('lockRatio').checked&&sourceImage)$('heightMm').value=(Number($('widthMm').value)/ratio).toFixed(1);updateSize()});
$('heightMm').addEventListener('input',()=>{if($('lockRatio').checked&&sourceImage)$('widthMm').value=(Number($('heightMm').value)*ratio).toFixed(1);updateSize()});
$('dpi').addEventListener('change',updateSize);
function updateSize(){const w=Math.max(1,Math.round(Number($('widthMm').value)*Number($('dpi').value)/25.4)),h=Math.max(1,Math.round(Number($('heightMm').value)*Number($('dpi').value)/25.4));$('outputSize').textContent=`Salida: ${w} × ${h} px`;return {w,h}}
function exportCanvas(){const {w,h}=updateSize();const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(result,0,0,w,h);return c}
$('downloadPng').onclick=()=>{if(!sourceImage)return;exportCanvas().toBlob(blob=>saveBlob(blob,sourceName+'_pepitas-laser.png'))};
$('downloadSvg').onclick=()=>{if(!sourceImage)return;const c=exportCanvas(),url=c.toDataURL('image/png'),svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${$('widthMm').value}mm" height="${$('heightMm').value}mm" viewBox="0 0 ${c.width} ${c.height}"><image width="${c.width}" height="${c.height}" href="${url}"/></svg>`;saveBlob(new Blob([svg],{type:'image/svg+xml'}),sourceName+'_pepitas-laser.svg')};
function saveBlob(blob,name){const a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}
let deferredInstall;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;$('installBtn').hidden=false});$('installBtn').onclick=async()=>{if(deferredInstall){deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;$('installBtn').hidden=true}};
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
updateSize();['brightness','contrast','gamma','threshold','strength'].forEach(updateOutput);applyPreset();

// Vectorización 1.5.3: procesamiento limitado para evitar bloqueos en imágenes grandes.
let vectorSvgText='';
function setVectorEnabled(on){
 ['vectorSource','vectorThreshold','vectorSpeckles','vectorizeBtn','vectorInvert'].forEach(id=>$(id).disabled=!on);
 if(!on){$('downloadVectorSvg').disabled=true;vectorSvgText='';$('vectorStatus').textContent='Carga una imagen en la parte superior para activar la vectorización.';}
 else {$('vectorStatus').textContent='Imagen cargada. Se recomienda empezar con «Imagen original». Ajusta el umbral y pulsa «Crear trazados SVG».';}
}
function vectorOutput(){ $('vectorThresholdOut').textContent=$('vectorThreshold').value; $('vectorSpecklesOut').textContent=$('vectorSpeckles').value+' px'; }
['vectorThreshold','vectorSpeckles'].forEach(id=>$(id).addEventListener('input',()=>{vectorOutput();vectorSvgText='';$('downloadVectorSvg').disabled=true;}));
$('vectorInvert').addEventListener('change',()=>{vectorSvgText='';$('downloadVectorSvg').disabled=true;});
async function vectorizeImage(){
 if(!sourceImage){$('vectorStatus').textContent='Primero carga una imagen en la parte superior.';return;}
 const source=$('vectorSource').value==='original'?original:result;
 if(!source.width||!source.height){$('vectorStatus').textContent='No hay una imagen válida para vectorizar.';return;}
 $('vectorizeBtn').disabled=true;$('downloadVectorSvg').disabled=true;vectorSvgText='';
 $('vectorStatus').textContent='Preparando imagen…';
 await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,30)));
 try{
  // Reducir el tamaño de trabajo para que la vectorización no bloquee el navegador.
  const maxSide=650,scale=Math.min(1,maxSide/Math.max(source.width,source.height));
  const w=Math.max(1,Math.round(source.width*scale)),h=Math.max(1,Math.round(source.height*scale));
  const tmp=document.createElement('canvas');tmp.width=w;tmp.height=h;
  const tc=tmp.getContext('2d',{willReadFrequently:true});
  if(!tc)throw new Error('No se pudo crear el lienzo de procesamiento.');
  tc.drawImage(source,0,0,w,h);
  const px=tc.getImageData(0,0,w,h).data,threshold=Number($('vectorThreshold').value),invert=$('vectorInvert').checked;
  const mask=new Uint8Array(w*h);
  for(let i=0,p=0;i<px.length;i+=4,p++){
   const lum=.2126*px[i]+.7152*px[i+1]+.0722*px[i+2];
   mask[p]=(px[i+3]>16&&(invert?lum>=threshold:lum<threshold))?1:0;
  }
  // Filtrado de componentes pequeños, con recorrido acotado al lienzo reducido.
  const minArea=Number($('vectorSpeckles').value),seen=new Uint8Array(mask.length),stack=[];
  if(minArea>1){
   for(let p=0;p<mask.length;p++){
    if(!mask[p]||seen[p])continue;
    stack.length=0;stack.push(p);seen[p]=1;const comp=[];
    while(stack.length){
     const q=stack.pop();comp.push(q);const x=q%w,y=(q/w)|0;
     const ns=[x?q-1:-1,x<w-1?q+1:-1,y?q-w:-1,y<h-1?q+w:-1];
     for(const n of ns)if(n>=0&&mask[n]&&!seen[n]){seen[n]=1;stack.push(n);}
    }
    if(comp.length<minArea)for(const q of comp)mask[q]=0;
   }
  }
  // Fusiona tramos iguales en filas consecutivas. Límite de complejidad para evitar congelaciones.
  const active=new Map(),rects=[],MAX_RECTS=18000;
  for(let y=0;y<h;y++){
   const runs=[];let x=0;
   while(x<w){
    while(x<w&&!mask[y*w+x])x++;
    if(x>=w)break;
    const x0=x;while(x<w&&mask[y*w+x])x++;
    runs.push([x0,x]);
   }
   const current=new Set();
   for(const run of runs){
    const key=run[0]+','+run[1];current.add(key);
    if(active.has(key))active.get(key).h++;
    else active.set(key,{x:run[0],y,w:run[1]-run[0],h:1});
   }
   for(const [key,rect] of active){
    if(!current.has(key)){rects.push(rect);active.delete(key);}
   }
   if(rects.length+active.size>MAX_RECTS)throw new Error('La imagen genera demasiados detalles. Usa la imagen original, reduce el tamaño o simplifica el dibujo antes de vectorizar.');
  }
  for(const rect of active.values())rects.push(rect);
  if(!rects.length)throw new Error('No se encontraron zonas oscuras. Cambia el umbral o activa «Invertir zonas negras y blancas».');
  if(rects.length>MAX_RECTS)throw new Error('El dibujo es demasiado complejo. Simplifica la imagen o aumenta el tamaño mínimo de detalles.');
  const paths=rects.map(r=>`M${r.x} ${r.y}h${r.w}v${r.h}h-${r.w}Z`).join('');
  const mmW=Math.max(1,Number($('widthMm').value)||100),mmH=Math.max(1,Number($('heightMm').value)||100);
  vectorSvgText=`<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${mmW}mm" height="${mmH}mm" viewBox="0 0 ${w} ${h}">\n<path d="${paths}" fill="#000000" fill-rule="evenodd"/>\n</svg>`;
  $('downloadVectorSvg').disabled=false;
  $('vectorStatus').textContent=`Vectorización completada: ${rects.length} formas · ${w} × ${h} px. SVG listo para exportar.`;
 }catch(err){
  console.error('Error de vectorización:',err);
  $('vectorStatus').textContent=err.message||'No se pudo vectorizar esta imagen. Prueba con otra imagen.';
 }finally{$('vectorizeBtn').disabled=false;}
}
$('vectorizeBtn').addEventListener('click',()=>{vectorizeImage();});
$('downloadVectorSvg').addEventListener('click',()=>{
 if(!vectorSvgText){$('vectorStatus').textContent='Primero pulsa «Crear trazados SVG».';return;}
 saveBlob(new Blob([vectorSvgText],{type:'image/svg+xml;charset=utf-8'}),sourceName+'_vector.svg');
});
vectorOutput();setVectorEnabled(!!sourceImage);
