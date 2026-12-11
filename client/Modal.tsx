import React,{useEffect,useId,useLayoutEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';

export function Modal({title,subtitle,children,onClose,receipt=false}:{
 title:string;subtitle?:string;children:React.ReactNode;onClose:()=>void;receipt?:boolean;
}){
 const panel=useRef<HTMLDivElement>(null),backdrop=useRef<HTMLDivElement>(null),close=useRef(onClose);
 const id=useId();close.current=onClose;
 useLayoutEffect(()=>{
  const viewport=window.visualViewport;
  const resize=()=>{
   const node=backdrop.current;if(!node)return;
   node.style.setProperty('--dialog-height',`${viewport?.height??window.innerHeight}px`);
   node.style.setProperty('--dialog-width',`${viewport?.width??window.innerWidth}px`);
   node.style.setProperty('--dialog-top',`${viewport?.offsetTop??0}px`);
   node.style.setProperty('--dialog-left',`${viewport?.offsetLeft??0}px`);
  };
  resize();window.addEventListener('resize',resize);viewport?.addEventListener('resize',resize);viewport?.addEventListener('scroll',resize);
  return()=>{window.removeEventListener('resize',resize);viewport?.removeEventListener('resize',resize);viewport?.removeEventListener('scroll',resize);};
 },[]);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  const overflow=document.body.style.overflow,padding=document.body.style.paddingRight;
  const scrollbar=Math.max(0,window.innerWidth-document.documentElement.clientWidth);
  if(scrollbar)document.body.style.paddingRight=`${(parseFloat(getComputedStyle(document.body).paddingRight)||0)+scrollbar}px`;
  document.body.style.overflow='hidden';
  const elements=()=>Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled):not([type="hidden"]),textarea:not(:disabled),select:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])')||[]).filter(el=>el.getClientRects().length>0);
  (elements()[0]||panel.current)?.focus({preventScroll:true});
  const key=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();close.current();}
   if(event.key!=='Tab')return;
   const list=elements(),first=list[0],last=list.at(-1);
   if(!first){event.preventDefault();panel.current?.focus({preventScroll:true});return;}
   if(event.shiftKey&&(document.activeElement===first||!panel.current?.contains(document.activeElement))){event.preventDefault();last?.focus();}
   else if(!event.shiftKey&&(document.activeElement===last||!panel.current?.contains(document.activeElement))){event.preventDefault();first.focus();}
  };
  document.addEventListener('keydown',key);
  return()=>{document.body.style.overflow=overflow;document.body.style.paddingRight=padding;document.removeEventListener('keydown',key);if(previous?.isConnected)previous.focus({preventScroll:true});};
 },[]);
 // A body portal avoids fixed positioning being trapped by animated/transformed page ancestors.
 return createPortal(<div ref={backdrop} className="modal-backdrop" onClick={event=>{if(event.target===event.currentTarget)close.current();}}>
  <div ref={panel} className={'modal responsive-modal '+(receipt?'receipt-modal':'')} role="dialog" aria-modal="true" aria-labelledby={id+'-title'} aria-describedby={subtitle?id+'-subtitle':undefined} tabIndex={-1}>
   <div className="modal-title"><div><h2 id={id+'-title'}>{title}</h2>{subtitle&&<p id={id+'-subtitle'}>{subtitle}</p>}</div><button type="button" className="icon-btn" onClick={()=>close.current()} aria-label="Cerrar diálogo"><X size={21}/></button></div>
   <div className="modal-content">{children}</div>
  </div>
 </div>,document.body);
}
