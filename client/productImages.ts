/** Photos supplied in the project's imagenes/ folder; copied unchanged into public/products/. */
export interface ProductImage {src:string;position:string;fit:'cover'|'contain';background:string}
export const productImages:Record<string,ProductImage>={
 'FL-001':{src:'/products/rosa-roja.jpg',position:'50% 31%',fit:'cover',background:'#091e2a'},
 'FL-002':{src:'/products/rosa-blanca.jpg',position:'50% 31%',fit:'cover',background:'#080a08'},
 'FL-003':{src:'/products/girasol.jpg',position:'45% 45%',fit:'cover',background:'#476336'},
 'FL-004':{src:'/products/tulipan.jpg',position:'50% 50%',fit:'contain',background:'#16371c'},
 'FL-005':{src:'/products/ramo-rosas-clasico.jpg',position:'50% 50%',fit:'contain',background:'#f0efea'},
 'FL-006':{src:'/products/ramo-girasoles.jpg',position:'50% 50%',fit:'contain',background:'#252826'},
 'FL-007':{src:'/products/box-rosas-premium.jpg',position:'50% 50%',fit:'contain',background:'#dedbd8'},
 'FL-008':{src:'/products/arreglo-floral-mesa.jpg',position:'50% 50%',fit:'contain',background:'#d6c9b5'},
 'FL-009':{src:'/products/orquidea-maceta.jpg',position:'50% 50%',fit:'contain',background:'#5a5147'},
 'FL-010':{src:'/products/tarjeta-dedicatoria.jpg',position:'50% 50%',fit:'contain',background:'#eff0f5'},
 'FL-011':{src:'/products/globo-ocasion.jpg',position:'50% 50%',fit:'contain',background:'#fff'},
 'FL-012':{src:'/products/box-floral-especial.jpg',position:'50% 50%',fit:'contain',background:'#d0b9ac'},
};
