/* Boardcraft 8.8.20.62 — one photo-coordinate scene for Studio and frozen proofs.
 * The frame maps reference millimeters to image pixels. It never measures wood.
 * Photos are presentation evidence; Carvewright artwork/CNC geometry is untouched. */
(function(root,factory){
  'use strict';
  const api=factory(typeof module==='object'&&module.exports?require('./carvewright_core.js'):root.CarvewrightCore);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.BoardcraftPhoto=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Design){
  'use strict';
  const VERSION='boardcraft-photo-v1',MAX_PHOTO_BYTES=1024*1024;
  const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
  const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
  const xml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const matrixText=m=>'matrix('+m.join(' ')+')';
  function fields(value,allowed,label,errors){
    if(!plain(value)){errors.push(label+' must be a plain object.');return false;}
    const names=Reflect.ownKeys(value);
    for(const name of names){const d=Object.getOwnPropertyDescriptor(value,name);if(typeof name!=='string'||!allowed.includes(name)||!d||!Object.prototype.hasOwnProperty.call(d,'value')||!d.enumerable)errors.push('Invalid '+label+' property.');}
    for(const name of allowed)if(!Object.prototype.hasOwnProperty.call(value,name))errors.push('Missing '+label+' field: '+name+'.');
    return !errors.length;
  }
  // Validate the bounded payload in a single scan, including its decoded byte count.
  function encodedImage(value,mime,limit){
    const prefix='data:'+mime+';base64,';
    if(typeof value!=='string'||!value.startsWith(prefix))return false;
    const size=value.length-prefix.length;
    if(!size||size%4||size>4*Math.ceil(limit/3))return false;
    const padding=value.endsWith('==')?2:value.endsWith('=')?1:0;
    if(size/4*3-padding>limit)return false;
    return !/[^A-Za-z0-9+/]/.test(value.slice(prefix.length,value.length-padding));
  }
  function photoErrors(photo,errors){
    if(!plain(photo)){errors.push('Choose a normalized board photograph.');return;}
    // Normalization and byte checksums are verified by the request owner. This
    // synchronous renderer accepts only bounded inert JPEG data, never URLs/SVG.
    for(const key of ['id','mime','dataUrl','sha256','width','height']){const d=Object.getOwnPropertyDescriptor(photo,key);if(!d||!Object.prototype.hasOwnProperty.call(d,'value')||!d.enumerable){errors.push('Photograph fields must be plain data.');return;}}
    if(typeof photo.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(photo.id))errors.push('Invalid board photograph identity.');
    if(photo.mime!=='image/jpeg'||!encodedImage(photo.dataUrl,'image/jpeg',MAX_PHOTO_BYTES))errors.push('Board photograph must be a bounded normalized JPEG copy.');
    if(typeof photo.sha256!=='string'||!/^[a-f0-9]{64}$/.test(photo.sha256))errors.push('Board photograph needs its source checksum.');
    if(!Number.isSafeInteger(photo.width)||!Number.isSafeInteger(photo.height)||!finite(photo.width,1,1600)||!finite(photo.height,1,1600))errors.push('Invalid normalized board photograph dimensions.');
  }
  function inputErrors(design,photo,turns,errors){
    photoErrors(photo,errors);
    if(!Number.isInteger(turns)||turns<0||turns>3)errors.push('Choose a whole quarter-turn orientation.');
    if(!plain(design?.stock)||!finite(design.stock.widthMm,25.4,3048)||!finite(design.stock.heightMm,25.4,3048))errors.push('Enter valid reference layout dimensions.');
  }
  function oriented(photo,turns){return {width:turns%2?photo.height:photo.width,height:turns%2?photo.width:photo.height};}
  function frameInRegion(design,photo,quarterTurns,region){
    const p=oriented(photo,quarterTurns),ratio=design.stock.widthMm/design.stock.heightMm;
    const width=Math.min(region.w*p.width,region.h*p.height*ratio),height=width/ratio;
    return {x:region.x+(region.w-width/p.width)/2,y:region.y+(region.h-height/p.height)/2,w:width/p.width,h:height/p.height};
  }
  function rotateRegion(r,turns){
    return [r,{x:1-r.y-r.h,y:r.x,w:r.h,h:r.w},{x:1-r.x-r.w,y:1-r.y-r.h,w:r.w,h:r.h},{x:r.y,y:1-r.x-r.w,w:r.h,h:r.w}][turns];
  }
  function photoRegion(photo,quarterTurns,area){
    // Evidence describes pixels in the ORIGINAL photograph. It is a disposable
    // visual suggestion, never a measured stock boundary or placement approval.
    if(!plain(area)||area.photoId!==photo.id||!['woodwright-inset-candidate','woodwright-face-candidate','customer-selected-frame','operator-marked-face'].includes(area.source)||area.requiresVisualReview!==true||area.productionCertified!==false||!plain(area.region))return null;
    const r=area.region;
    if(!finite(r.x,0,1)||!finite(r.y,0,1)||!finite(r.w,.000001,1)||!finite(r.h,.000001,1)||r.x+r.w>1+1e-9||r.y+r.h>1+1e-9)return null;
    return rotateRegion(r,quarterTurns);
  }
  function usableRegion(photo,turns,area){
    // The older editor could create this tag just by saving its default frame.
    if(area?.source==='customer-selected-frame')return null;
    return photoRegion(photo,turns,area);
  }
  function markFace(photo,board){
    return {photoId:photo.id,region:{...rotateRegion(board.frame,(4-board.quarterTurns)%4)},
      source:'operator-marked-face',requiresVisualReview:true,productionCertified:false};
  }
  function candidateFrame(design,photo,quarterTurns,area){
    const region=photoRegion(photo,quarterTurns,area);
    if(!region)return null;
    const p=oriented(photo,quarterTurns);
    const f=frameInRegion(design,photo,quarterTurns,region);
    // Woodwright already inset this rectangle from the live edges. Map the
    // usable design area into it once. The outside frame still fits the photo.
    if(area.source==='woodwright-inset-candidate'&&area.fit==='stock-interior'){
      const {widthMm,heightMm,marginMm}=design.stock;
      if(finite(marginMm,0,Math.min(widthMm,heightMm)/2)&&2*marginMm<Math.min(widthMm,heightMm)){
        const cx=region.x+region.w/2,cy=region.y+region.h/2;
        const scale=Math.min(region.w*p.width/(widthMm-2*marginMm),region.h*p.height/(heightMm-2*marginMm),
          2*Math.min(cx,1-cx)*p.width/widthMm,2*Math.min(cy,1-cy)*p.height/heightMm);
        f.w=widthMm*scale/p.width;
        f.h=heightMm*scale/p.height;
        f.x=Math.max(0,cx-f.w/2);
        f.y=Math.max(0,cy-f.h/2);
      }
    }
    return f.w*p.width>=1&&f.h*p.height>=1?f:null;
  }
  function initialFrame(design,photo,quarterTurns=0,boardArea=null){
    const errors=[];inputErrors(design,photo,quarterTurns,errors);if(errors.length)throw Error(errors.join(' '));
    // The no-evidence form remains the full-photo limit for manual Studio scale
    // controls. createBoard supplies the smaller unconfirmed starting fallback.
    return candidateFrame(design,photo,quarterTurns,boardArea)||frameInRegion(design,photo,quarterTurns,{x:0,y:0,w:1,h:1});
  }
  function createBoard(design,photo,quarterTurns=0,boardArea=null){
    const base=initialFrame(design,photo,quarterTurns),candidate=candidateFrame(design,photo,quarterTurns,boardArea);
    const frame=candidate||{x:base.x+base.w*.1,y:base.y+base.h*.1,w:base.w*.8,h:base.h*.8};
    return {photoId:photo.id,quarterTurns,frame,frameConfirmed:false,dimensionsStatus:'reference-unconfirmed'};
  }
  function validate(design,photo,board,fonts,options){
    const errors=[];
    if(!fields(board,['photoId','quarterTurns','frame','frameConfirmed','dimensionsStatus'],'board placement',errors))return {ok:false,errors};
    inputErrors(design,photo,board.quarterTurns,errors);
    if(board.photoId!==photo?.id)errors.push('The board placement refers to a different photograph.');
    if(typeof board.frameConfirmed!=='boolean'||(options?.requireConfirmed===true&&board.frameConfirmed!==true))errors.push('Choose the layout area on this photograph.');
    if(board.dimensionsStatus!=='reference-unconfirmed')errors.push('Photo placement does not confirm physical measurements.');
    if(!fields(board.frame,['x','y','w','h'],'layout frame',errors))return {ok:false,errors};
    const f=board.frame;
    if(!finite(f.x,0,1)||!finite(f.y,0,1)||!finite(f.w,0.000001,1)||!finite(f.h,0.000001,1)||f.x+f.w>1+1e-9||f.y+f.h>1+1e-9)errors.push('Keep the complete layout frame inside the photograph.');
    if(!errors.length){
      const p=oriented(photo,board.quarterTurns),sx=f.w*p.width/design.stock.widthMm,sy=f.h*p.height/design.stock.heightMm;
      if(f.w*p.width<1||f.h*p.height<1||Math.abs(sx-sy)>Math.max(sx,sy)*1e-7)errors.push('The layout frame must keep the reference design proportions. Reset the area after changing its dimensions.');
    }
    if(fonts){try{const v=Design.validate(design,fonts);if(!v.ok)errors.push(...v.errors);}catch(_){errors.push('The vector design is unavailable.');}}
    return {ok:!errors.length,errors};
  }
  function checkHandoff(design,photo,board,area,fonts){
    const check=validate(design,photo,board,fonts);
    if(!check.ok)throw Error(check.errors.join(' '));
    const region=usableRegion(photo,board.quarterTurns,area);
    if(!region)throw Error('Outline the usable wood in Board, then choose Use this area.');
    const layout=Design.layout(design,fonts);
    if(!layout.ok)throw Error(layout.errors.join(' '));
    const ink=layout.bounds;
    if(layout.blank||!ink||![ink.xMin,ink.yMin,ink.xMax,ink.yMax].every(Number.isFinite)){
      throw Error('Add lettering or artwork before using this design.');
    }
    // The proof renderer maps stock millimeters into this same oriented frame.
    const f=board.frame, sx=f.w/design.stock.widthMm, sy=f.h/design.stock.heightMm;
    const inside=f.x+sx*ink.xMin>=region.x-1e-8 && f.y+sy*ink.yMin>=region.y-1e-8 &&
      f.x+sx*ink.xMax<=region.x+region.w+1e-8 && f.y+sy*ink.yMax<=region.y+region.h+1e-8;
    if(!inside)throw Error('Part of the design falls outside the usable wood. Move or resize it, or choose Reset area in Board.');
  }
  function scene(design,photo,board,fonts){
    const checked=validate(design,photo,board,fonts);if(!checked.ok)throw Error(checked.errors.join(' '));
    if(!fonts||!Design?.layout)throw Error('Exact vector lettering assets are unavailable.');
    const layout=Design.layout(design,fonts);
    if(!Array.isArray(layout.glyphs)||!layout.glyphs.every(g=>typeof g.d==='string'&&Array.isArray(g.matrix)&&g.matrix.length===6&&g.matrix.every(Number.isFinite)))throw Error('The vector artwork contains invalid coordinates.');
    const p=oriented(photo,board.quarterTurns),f=board.frame,framePixels={x:f.x*p.width,y:f.y*p.height,w:f.w*p.width,h:f.h*p.height};
    const scale=framePixels.w/design.stock.widthMm,matrix=[scale,0,0,scale,framePixels.x,framePixels.y];
    const photoTransform=[[1,0,0,1,0,0],[0,1,-1,0,photo.height,0],[-1,0,0,-1,photo.width,photo.height],[0,-1,1,0,0,photo.width]][board.quarterTurns];
    const photoSvg='<image x="0" y="0" width="'+photo.width+'" height="'+photo.height+'" preserveAspectRatio="xMidYMid meet" transform="'+matrixText(photoTransform)+'" href="'+xml(photo.dataUrl)+'"/>';
    const artworkSvg='<g transform="'+matrixText(matrix)+'" fill="'+xml(design.appearance.ink)+'" fill-rule="nonzero">'+Design.renderPaths({ok:true,glyphs:layout.glyphs})+'</g>';
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+p.width+'" height="'+p.height+'" viewBox="0 0 '+p.width+' '+p.height+'" role="img" aria-label="'+xml(design.title||'Sign design')+' on your board photograph"><title>'+xml(design.title||'Sign design')+'</title>'+photoSvg+artworkSvg+'</svg>';
    return {svg,width:p.width,height:p.height,matrix,photoTransform,framePixels,photoSvg,artworkSvg};
  }
  function toStockPoint(matrix,point){
    if(!Array.isArray(matrix)||matrix.length!==6||!matrix.every(Number.isFinite)||matrix[0]<=0||matrix[1]!==0||matrix[2]!==0||matrix[3]!==matrix[0]||!Number.isFinite(point?.x)||!Number.isFinite(point?.y))throw Error('Invalid photo-to-artwork coordinate mapping.');
    return {x:(point.x-matrix[4])/matrix[0],y:(point.y-matrix[5])/matrix[3]};
  }
  return Object.freeze({version:VERSION,encodedImage,initialFrame,createBoard,validate,usableRegion,markFace,checkHandoff,scene,toStockPoint});
});
