import React,{createContext,useContext,useEffect,useLayoutEffect,useState} from 'react';
import {Moon,Sun} from 'lucide-react';
type Theme='light'|'dark';
const key='sv_theme';
const valid=(value:unknown):value is Theme=>value==='light'||value==='dark';
function savedTheme():Theme|null{try{const value=localStorage.getItem(key);return valid(value)?value:null;}catch{return null;}}
const systemDark=()=>window.matchMedia?.('(prefers-color-scheme: dark)').matches??false;
const ThemeContext=createContext<{theme:Theme;toggle:()=>void}|null>(null);

export function ThemeProvider({children}:{children:React.ReactNode}){
 const [choice,setChoice]=useState<Theme|null>(savedTheme),[system,setSystem]=useState(systemDark);
 const theme:Theme=choice||(system?'dark':'light');
 useLayoutEffect(()=>{document.documentElement.dataset.theme=theme;document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#0f1917':'#205944');},[theme]);
 useEffect(()=>{
  const media=window.matchMedia?.('(prefers-color-scheme: dark)');
  const changed=()=>setSystem(media?.matches??false);
  const stored=(event:StorageEvent)=>{if(event.key===key||event.key===null)setChoice(savedTheme());};
  media?.addEventListener('change',changed);window.addEventListener('storage',stored);
  return()=>{media?.removeEventListener('change',changed);window.removeEventListener('storage',stored);};
 },[]);
 function toggle(){const next=theme==='dark'?'light':'dark';setChoice(next);try{localStorage.setItem(key,next);}catch{/* The toggle remains usable when storage is unavailable. */}}
 return <ThemeContext.Provider value={{theme,toggle}}>{children}</ThemeContext.Provider>;
}

export function ThemeToggle({compact=false}:{compact?:boolean}){
 const context=useContext(ThemeContext);if(!context)throw Error('ThemeToggle requiere ThemeProvider.');
 const dark=context.theme==='dark',label=dark?'Activar modo claro':'Activar modo nocturno';
 return <button type="button" className={'theme-toggle '+(compact?'compact':'')} onClick={context.toggle} title={label} aria-label={label}>
  {dark?<Sun size={19} aria-hidden="true"/>:<Moon size={19} aria-hidden="true"/>}<span>{dark?'Modo claro':'Modo nocturno'}</span>
 </button>;
}
