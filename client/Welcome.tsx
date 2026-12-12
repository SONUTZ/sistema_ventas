import {asset} from './assets';
import React,{useState} from 'react';
import {Flower2,Leaf,ShieldCheck,ShoppingBasket,Truck,Store,Monitor,Check,CalendarDays,Cloud} from 'lucide-react';
import {publicPreview} from './preview';
import {Reveal} from './VisualEffects';
import {ThemeToggle} from './Theme';

export function Welcome({onEnter}:{onEnter:()=>void}) {
 const [mode,setMode]=useState<'counter'|'pickup'|'delivery'>('delivery');
 const modes=[['counter','Mostrador',Store],['pickup','Recojo',ShoppingBasket],['delivery','Delivery',Truck]] as const;
 return <div className="welcome">
  <header className="welcome-nav"><a className="welcome-brand" href={import.meta.env.BASE_URL}><span><Flower2 size={27}/></span><div>Sistema Ventas<small>PARA FLORERÍAS</small></div></a>
   <nav><a href="#pedidos">Tus pedidos</a><a href="#operacion">Cómo funciona</a></nav>
   <div className="welcome-nav-actions"><ThemeToggle compact/><button className="btn primary" onClick={onEnter}><span className="entry-long">{publicPreview?'Explorar demo':'Ingresar al sistema'}</span><span className="entry-short">{publicPreview?'Demo':'Ingresar'}</span></button></div></header>
  <main className="welcome-main">
   <section className="floral-hero"><img className="hero-photo" src={asset('florist-hero.webp')} alt="Ramo de rosas coral y follaje sobre una mesa de florería" fetchPriority="high"/>
    <div className="hero-shade"/><div className="hero-copy"><p className="hero-kicker"><Leaf size={16}/>EL CUIDADO ESTÁ EN LOS DETALLES</p>
     <h1>Haz florecer<br/>cada <em>venta.</em></h1><p>Tu catálogo, tus pedidos y tus cajas en un solo lugar. Más claridad para tu florería, más atención para cada detalle.</p>
     <div className="hero-actions"><button className="btn hero-cta" onClick={onEnter}><Flower2 size={19}/>{publicPreview?'Conocer el sistema':'Abrir mi florería'}</button><a className="hero-secondary" href="#pedidos">Explorar los pedidos</a></div>
     <small><ShieldCheck size={15}/>{publicPreview?'Demo pública · datos ficticios · sin cobros reales':'Prototipo local · datos de demostración'}</small></div>
    <div className="hero-order"><span className="hero-order-icon"><Flower2 size={25}/></span><div><small>PENSADO PARA TU FLORERÍA</small><strong>Un pedido, todos sus detalles.</strong><p>Flores · dedicatoria · entrega</p></div><span className="hero-check"><Check size={18}/></span></div>
   </section>
   <div className="floral-strip"><span><Flower2/>Flores y arreglos</span><span><CalendarDays/>Pedidos programados</span><span><ShoppingBasket/>Venta en varias cajas</span><span><Monitor/>Coordinador local</span></div>
   <Reveal><section className="welcome-orders" id="pedidos"><div className="welcome-section-copy"><p className="eyebrow">CADA PEDIDO TIENE SU HISTORIA</p><h2>Del mostrador<br/>a su <em>destino.</em></h2><p>Elige cómo se entrega y reúne la información que necesita tu equipo. Cambia de modalidad para explorar un ejemplo.</p>
    <div className="order-mode-tabs" aria-label="Explorar modalidad">{modes.map(([id,label,Icon])=><button key={id} onClick={()=>setMode(id)} aria-pressed={mode===id} className={mode===id?'selected':''}><Icon size={18}/>{label}</button>)}</div>
    <button className="text-btn" onClick={onEnter}>Explorar el punto de venta</button></div>
    <div className="showcase-order" key={mode}><div className="showcase-order-top"><span><Flower2 size={20}/>Pedido floral</span><span className="example-tag">EJEMPLO FICTICIO</span></div>
     <div className="showcase-product"><span className="bouquet-visual"><Flower2 size={46} strokeWidth={1.3}/><Leaf size={27}/></span><div><small>RAMOS</small><h3>Ramo de rosas clásico</h3><p>Un detalle que dice mucho.</p></div><strong>S/ 65.00</strong></div>
     <div className="showcase-fields"><div><span>Modalidad</span><strong>{mode==='counter'?'Entrega inmediata en tienda':mode==='pickup'?'Recojo programado':'Entrega a domicilio'}</strong></div>
      <div><span>{mode==='counter'?'Comprador':mode==='pickup'?'Contacto para recojo':'Destinataria'}</span><strong>{mode==='counter'?'Opcional en mostrador':mode==='pickup'?'Andrea · contacto de ejemplo':'Andrea · contacto de ejemplo'}</strong></div>
      {mode!=='counter'&&<div><span>Programación</span><strong>Fecha y hora elegidas por el cliente</strong></div>}
      {mode==='delivery'&&<div><span>Dirección</span><strong>Dirección y referencia de entrega</strong></div>}
      <div className="showcase-dedication"><span>Dedicatoria</span><p>“Que nunca te falten motivos para sonreír.”</p></div></div>
     <div className="showcase-order-footer"><ShieldCheck size={16}/>Datos del pedido guardados junto con la venta.</div>
    </div>
   </section></Reveal>
   <Reveal><section className="welcome-operation" id="operacion"><div><p className="eyebrow">UNA OPERACIÓN CONECTADA</p><h2>Tu equipo vende.<br/><em>El sistema coordina.</em></h2></div>
    <div className="operation-parts"><article><Store/><h3>En la florería</h3><p>Las cajas consultan un inventario compartido y registran cada cobro con sus datos de pedido.</p></article><article><Monitor/><h3>En tu red local</h3><p>El coordinador conserva ventas y stock en disco. Las cajas conectadas a esa red pueden vender durante un corte de internet.</p></article><article><Cloud/><h3>Cuando vuelve el enlace</h3><p>Los eventos pendientes se reintentan y el central de prueba confirma su recepción sin duplicados.</p></article></div>
    <p className="operation-note">{publicPreview?'Esta web muestra una demo de consulta. La venta y el inventario operativos se ejecutan en la instalación local.':'El coordinador y el central se ejecutan localmente en esta primera fase.'} Si falla el coordinador o la red local, se bloquea la confirmación de cobros.</p>
   </section></Reveal>
   <Reveal><section className="welcome-bottom"><Flower2 size={30}/><h2>Todo listo para el próximo detalle.</h2><button className="btn primary" onClick={onEnter}>{publicPreview?'Explorar la demostración':'Ingresar a mi florería'}</button></section></Reveal>
  </main><footer className="welcome-footer"><span>Sistema Ventas · Florerías</span><span>Prototipo funcional · Datos ficticios</span></footer>
 </div>;
}
