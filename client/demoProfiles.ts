import type {Principal,Role} from '../shared/types';
interface DemoProfile {label:string;email:string;description:string;role:Role;registerId:string|null}
export const demoProfiles:ReadonlyArray<DemoProfile>=[
 {label:'Proveedor del servicio',email:'proveedor@demo.local',description:'Gestión del servicio',role:'provider',registerId:null},
 {label:'Administrador · El Sol',email:'admin.sol@demo.local',description:'Ventas, inventario y comprobantes',role:'admin',registerId:null},
 {label:'Caja 01 · El Sol',email:'caja1.sol@demo.local',description:'Punto de venta · caja 01',role:'cashier',registerId:'sol-1'},
 {label:'Caja 02 · El Sol',email:'caja2.sol@demo.local',description:'Punto de venta · caja 02',role:'cashier',registerId:'sol-2'},
];
export function demoPrincipal(email:unknown):Principal&{registerId:string|null}{
 const profile=demoProfiles.find(p=>p.email===email);
 if(!profile)throw Object.assign(Error('Selecciona un perfil de demostración disponible.'),{status:400});
 return {id:'public-'+profile.email,name:profile.label,email:profile.email,role:profile.role,tenantId:profile.role==='provider'?null:'sol',registerId:profile.registerId};
}
