import React,{useEffect,useRef,useState} from 'react';
import {Flower2,Leaf,Sun,Gift,NotebookPen} from 'lucide-react';
import type {Product} from '../shared/types';
import {productImages} from './productImages';

/** Reveal once on entry. Respect reduced motion and leave no observer running afterward. */
export function Reveal({children,className=''}:{children:React.ReactNode;className?:string}){
 const target=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  let observer:IntersectionObserver|undefined;
  const show=()=>{setVisible(true);observer?.disconnect();};
  if(media.matches||!('IntersectionObserver' in window))show();
  else{observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))show();},{threshold:.08});if(target.current)observer.observe(target.current);}
  const preference=()=>{if(media.matches)show();};media.addEventListener('change',preference);
  return()=>{observer?.disconnect();media.removeEventListener('change',preference);};
 },[]);
 return <div ref={target} className={'visual-reveal '+className} data-visible={visible}>{children}</div>;
}

/** The accessible label always gives the actual final value, never an intermediate count. */
export function AnimatedNumber({value,currency=false}:{value:number;currency?:boolean}){
 const [display,setDisplay]=useState(value),previous=useRef(value);
 const format=(number:number)=>new Intl.NumberFormat('es-PE',currency?{style:'currency',currency:'PEN'}:{maximumFractionDigits:0}).format(currency?number/100:number);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)'),start=previous.current;
  previous.current=value;let frame=0;
  const finish=()=>{cancelAnimationFrame(frame);setDisplay(value);};
  if(media.matches||start===value){finish();return;}
  const begin=performance.now();
  const tick=(time:number)=>{const progress=Math.min(1,(time-begin)/500),eased=1-Math.pow(1-progress,3);setDisplay(Math.round(start+(value-start)*eased));if(progress<1)frame=requestAnimationFrame(tick);};
  frame=requestAnimationFrame(tick);media.addEventListener('change',finish);
  return()=>{cancelAnimationFrame(frame);media.removeEventListener('change',finish);};
 },[value]);
 return <span className="animated-number"><span className="visual-sr-only">{format(value)}</span><span aria-hidden="true">{format(display)}</span></span>;
}

/** Local referential photos with a decorative fallback if no image is configured or loading fails. */
export function ProductArtwork({product}:{product:Product}){
 const photo=productImages[product.sku];
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[photo?.src]);
 if(photo&&!failed)return <div className="catalog-photo" style={{background:photo.background}}><img src={photo.src} alt={`Imagen referencial de ${product.name}`} loading="lazy" decoding="async" style={{objectFit:photo.fit,objectPosition:photo.position}} onError={()=>setFailed(true)}/><span>Imagen referencial</span></div>;
 const yellow=product.icon==='sunflower',plant=product.icon==='plant',box=product.icon==='gift',card=product.icon==='card';
 const Icon=yellow?Sun:card?NotebookPen:box?Gift:Flower2;
 return <div className={'botanical-art '+(yellow?'gold':plant?'sage':box?'rose':card?'paper':'petal')} aria-hidden="true">
  <span className="art-halo"/><span className="art-stem stem-one"/><span className="art-stem stem-two"/>
  <Leaf className="art-leaf leaf-one" strokeWidth={1.2}/><Leaf className="art-leaf leaf-two" strokeWidth={1.2}/>
  {(product.category==='Ramos'||product.category==='Arreglos')&&<><Icon className="art-flower flower-side left" strokeWidth={1.2}/><Icon className="art-flower flower-side right" strokeWidth={1.2}/><span className="art-wrap"/></>}
  {plant&&<span className="art-pot"/>}<Icon className="art-flower flower-main" strokeWidth={1.25}/>
 </div>;
}
