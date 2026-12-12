export async function svgToPng(svgText,width=1000,height=1280,transparent=false){
 const blob=new Blob([svgText],{type:'image/svg+xml;charset=utf-8'});const url=URL.createObjectURL(blob);
 try{
  const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Nu am putut genera PNG-ul'));img.src=url;});
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');if(!transparent){ctx.fillStyle='#15101e';ctx.fillRect(0,0,width,height);}const match=svgText.match(/viewBox=[\"']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)[\"']/i);const originalWidth=Number(match?.[1])||420,originalHeight=Number(match?.[2])||535;const fit=Math.min(width/originalWidth,height/originalHeight);const w=originalWidth*fit,h=originalHeight*fit;ctx.drawImage(img,(width-w)/2,(height-h)/2,w,h);
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!png)throw Error('PNG failed');return png;
 }finally{URL.revokeObjectURL(url);}
}
